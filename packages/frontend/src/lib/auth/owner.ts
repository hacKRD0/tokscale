export function ownerGitHubId(): number | null {
  const value = process.env.OWNER_GITHUB_ID;
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function isOwner(githubId: number | null): boolean {
  return githubId !== null && githubId === ownerGitHubId();
}

export function privateOrigin(): string | null {
  try {
    const url = new URL(process.env.APP_URL ?? "");
    const host = url.hostname.replace(/\.$/, "");
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(host);
    if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
        host === "tokscale.ai" || host.endsWith(".tokscale.ai") ||
        url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}
