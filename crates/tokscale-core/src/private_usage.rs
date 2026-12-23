//! Path-free daily session snapshots for the private receiver. Collection and
//! pricing still belong to the normal graph scanner.
use crate::sessions::{self, CostSource, UnifiedMessage};
use crate::{ReportOptions, TokenBreakdown};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap};
use std::path::Path;

pub const BUCKET_TIMEZONE: &str = "America/Denver";

pub fn current_bucket_date() -> chrono::NaiveDate {
    chrono::Utc::now().with_timezone(&chrono_tz::America::Denver).date_naive()
}

pub fn identity(kind: &str, value: &str) -> String {
    format!(
        "{:x}",
        Sha256::digest(format!("usage-ledger:{kind}\0{value}"))
    )
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDay {
    pub day: String,
    pub client: String,
    pub session: String,
    pub parent: Option<String>,
    pub cells: Vec<UsageCell>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageCell {
    repository: Option<String>,
    repository_label: Option<String>,
    worktree: Option<String>,
    worktree_label: Option<String>,
    provider: String,
    model: String,
    variant: Option<String>,
    input: i64,
    output: i64,
    cache_read: i64,
    cache_write: i64,
    reasoning: i64,
    messages: i64,
    reported_cost: f64,
    estimated_cost: f64,
    unclassified_cost: f64,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, PartialOrd, Ord)]
struct Workspace {
    repository: Option<String>,
    repository_label: Option<String>,
    worktree: Option<String>,
    worktree_label: Option<String>,
}

#[derive(Default)]
struct OpenCodeMetadata {
    sessions: HashMap<String, (Option<String>, Option<String>)>,
    variants: HashMap<String, String>,
}

impl OpenCodeMetadata {
    fn load(home: &str, options: &ReportOptions) -> Self {
        let mut metadata = Self::default();
        let paths = crate::scanner::discover_all_opencode_dbs(
            home,
            options.use_env_roots,
            &options.scanner_settings.opencode_db_paths,
        );
        for path in paths {
            let Some(db) = sessions::utils::open_readonly_sqlite_snapshot(&path) else {
                continue;
            };
            for table in ["session", "session_v2"] {
                let query = format!(
                    "SELECT s.id, nullif(s.parent_id, ''), p.worktree FROM {table} s LEFT JOIN project p ON p.id = s.project_id AND p.vcs = 'git'"
                );
                let fallback = format!("SELECT id, nullif(parent_id, ''), NULL FROM {table}");
                if let Ok(mut statement) = db.prepare(&query).or_else(|_| db.prepare(&fallback)) {
                    let rows = statement
                        .query_map([], |r| Ok((r.get::<_, String>(0)?, (r.get(1)?, r.get(2)?))));
                    if let Ok(rows) = rows {
                        metadata.sessions.extend(rows.flatten());
                    }
                }
            }
            for (table, condition) in [
                ("session_message", "type = 'assistant'"),
                ("message", "json_extract(data, '$.role') = 'assistant'"),
            ] {
                let query = format!(
                    "SELECT coalesce(json_extract(data, '$.id'), id), coalesce(json_extract(data, '$.model.variant'), json_extract(data, '$.variant')) FROM {table} WHERE json_valid(data) AND {condition}"
                );
                if let Ok(mut statement) = db.prepare(&query) {
                    let rows = statement.query_map([], |r| {
                        Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?))
                    });
                    if let Ok(rows) = rows {
                        metadata.variants.extend(
                            rows.flatten()
                                .filter_map(|(id, variant)| Some((id, variant?))),
                        );
                    }
                }
            }
        }
        metadata
    }
}

fn label(value: &str) -> String {
    value
        .chars()
        .filter(|ch| !ch.is_control())
        .take(180)
        .collect()
}

fn basename(path: &str) -> Option<String> {
    path.trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next()
        .map(label)
        .filter(|value| !value.is_empty())
}

fn git(path: &Path, args: &[&str]) -> Option<String> {
    let command = std::process::Command::new("git")
        .arg("-C")
        .arg(path)
        .args(args)
        .output()
        .ok()?;
    if !command.status.success() {
        return None;
    }
    let output = String::from_utf8(command.stdout).ok()?;
    let value = output.trim();
    (!value.is_empty() && !value.contains(['\r', '\n'])).then(|| value.to_owned())
}

fn remote_key(remote: &str) -> Option<String> {
    let (host, path) = if remote.contains("://") {
        let url = reqwest::Url::parse(remote).ok()?;
        let host = match url.port() {
            Some(port) => format!("{}:{port}", url.host_str()?),
            None => url.host_str()?.to_owned(),
        };
        (host, url.path().to_owned())
    } else {
        let (address, path) = remote.split_once(':')?;
        let host = address.rsplit('@').next()?;
        if !host.contains('.') || host.contains(['/', '\\']) {
            return None;
        }
        (host.to_owned(), path.to_owned())
    };
    let host = host.to_ascii_lowercase();
    let path = path.trim_matches('/').trim_end_matches(".git");
    if path.is_empty() {
        return None;
    }
    let path = if host == "github.com" {
        path.to_ascii_lowercase()
    } else {
        path.to_owned()
    };
    Some(format!("{host}/{path}"))
}

fn resolve_workspace(key: &str, project_root: Option<&str>) -> Workspace {
    let path = sessions::workspace_path_for_key(key);
    let mut worktree = path.clone();
    let mut repository = project_root.map(str::to_owned);
    if let Some(path) = path.as_deref().filter(|p| Path::new(p).is_absolute()) {
        let dir = Path::new(path);
        let root = git(dir, &["rev-parse", "--show-toplevel"]);
        if let Some(root) = root.as_ref() {
            worktree = Some(root.clone());
        }
        repository = sessions::workspace_repo_root_resolved(path)
            .or(repository)
            .or(root);
    }
    let worktree_key = worktree.as_deref().unwrap_or(key);
    let repository_key = repository.as_deref().unwrap_or(worktree_key);
    let remote = repository.as_ref().and_then(|root| {
        git(
            Path::new(root),
            &["config", "--local", "--get", "remote.origin.url"],
        )
        .and_then(|url| remote_key(&url))
    });
    Workspace {
        repository: Some(match &remote {
            Some(value) => identity("remote", value),
            None => identity("directory", repository_key),
        }),
        repository_label: remote
            .as_deref()
            .and_then(basename)
            .or_else(|| path.as_ref().and_then(|_| basename(repository_key))),
        worktree: Some(identity("worktree", worktree_key)),
        worktree_label: path.as_ref().and_then(|_| basename(worktree_key)),
    }
}

type Dimension = (Workspace, String, String, Option<String>);
type DayKey = (String, String, String);

#[derive(Default)]
pub(super) struct UsageFold {
    metadata: OpenCodeMetadata,
    workspaces: HashMap<(String, Option<String>), Workspace>,
    days: BTreeMap<DayKey, (Option<String>, BTreeMap<Dimension, UsageCell>)>,
}

impl UsageFold {
    pub(super) fn new(home: &str, options: &ReportOptions) -> Self {
        let metadata = if options
            .clients
            .as_ref()
            .is_none_or(|clients| clients.iter().any(|c| c == "opencode" || c == "synthetic"))
        {
            OpenCodeMetadata::load(home, options)
        } else {
            OpenCodeMetadata::default()
        };
        Self {
            metadata,
            ..Self::default()
        }
    }

    pub(super) fn add(&mut self, message: &UnifiedMessage) {
        let client = message.client.as_str();
        let session_id = message.session_id.as_str();
        let metadata = (client == "opencode")
            .then(|| self.metadata.sessions.get(session_id))
            .flatten();
        let parent = message
            .parent_session_id
            .as_ref()
            .map(|p| p.as_str())
            .or_else(|| metadata.and_then(|(parent, _)| parent.as_deref()));
        let project = metadata.and_then(|(_, root)| root.clone());
        let workspace = message
            .workspace_key
            .as_ref()
            .map(|key| {
                self.workspaces
                    .entry((key.to_string(), project.clone()))
                    .or_insert_with(|| resolve_workspace(key.as_str(), project.as_deref()))
                    .clone()
            })
            .unwrap_or_default();
        let variant = if client == "opencode" {
            message
                .dedup_key
                .as_ref()
                .and_then(|id| self.metadata.variants.get(id))
                .map(|value| label(value))
        } else {
            message
                .service_tier
                .as_ref()
                .map(|value| label(value.as_str()))
        };
        let session = identity(client, session_id);
        let day = self
            .days
            .entry((message.date.to_string(), client.to_owned(), session))
            .or_default();
        if day.0.is_none() {
            day.0 = parent
                .filter(|id| *id != session_id)
                .map(|id| identity(client, id));
        }
        let provider = label(message.provider_id.as_str());
        let model = label(message.model_id.as_str());
        let variant = variant.filter(|value| !value.is_empty());
        let cell = day
            .1
            .entry((
                workspace.clone(),
                provider.clone(),
                model.clone(),
                variant.clone(),
            ))
            .or_insert_with(|| UsageCell {
                repository: workspace.repository,
                repository_label: workspace.repository_label,
                worktree: workspace.worktree,
                worktree_label: workspace.worktree_label,
                provider: if provider.is_empty() {
                    "unknown".into()
                } else {
                    provider
                },
                model: if model.is_empty() {
                    "unknown".into()
                } else {
                    model
                },
                variant,
                ..UsageCell::default()
            });
        let TokenBreakdown {
            input,
            output,
            cache_read,
            cache_write,
            reasoning,
            ..
        } = message.tokens;
        cell.input += input.max(0);
        cell.output += output.max(0);
        cell.cache_read += cache_read.max(0);
        cell.cache_write += cache_write.max(0);
        cell.reasoning += reasoning.max(0);
        cell.messages += i64::from(message.message_count.max(0));
        if message.cost.is_finite() && message.cost >= 0.0 {
            match message.cost_source {
                CostSource::ProviderReported => cell.reported_cost += message.cost,
                CostSource::Estimated => cell.estimated_cost += message.cost,
                CostSource::Unknown => cell.unclassified_cost += message.cost,
            }
        }
    }

    pub(super) fn finish(self) -> Vec<SessionDay> {
        self.days
            .into_iter()
            .map(|((day, client, session), (parent, cells))| SessionDay {
                day,
                client,
                session,
                parent,
                cells: cells.into_values().collect(),
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonical_remote_ignores_credentials_transport_and_query() {
        let https = remote_key("https://user:password@github.com/Team/Demo.git?ignored=1");
        assert_eq!(https.as_deref(), Some("github.com/team/demo"));
        assert_eq!(https, remote_key("git@github.com:team/demo"));
        assert_eq!(https, remote_key("ssh://git@github.com/team/demo.git"));
        assert_eq!(remote_key("file:///private/directory"), None);
    }
}
