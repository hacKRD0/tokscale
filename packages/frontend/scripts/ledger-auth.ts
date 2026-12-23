import { db, getDb, users } from "../src/lib/db";
import { eq } from "drizzle-orm";
import { ownerGitHubId } from "../src/lib/auth/owner";
import { hashViewerPassword } from "../src/lib/auth/viewerPassword";
import { issuePersonalToken } from "../src/lib/auth/personalTokens";

const [command, argument] = process.argv.slice(2);
if (command === "hash-password") {
  const password = (await Bun.stdin.text()).replace(/\r?\n$/, "");
  console.log(await hashViewerPassword(password));
} else if (command === "create-owner" || command === "issue-token") {
  const githubId = ownerGitHubId();
  if (!githubId) throw new Error("Set LEDGER_OWNER_ID to the numeric data owner key");
  if (command === "create-owner") {
    await db.insert(users).values({ githubId, username: argument || "ledger-owner" })
      .onConflictDoNothing({ target: users.githubId });
    console.log("Usage owner is provisioned");
  } else {
    const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.githubId, githubId)).limit(1);
    if (!owner) throw new Error("Provision the usage owner first");
    console.log((await issuePersonalToken({ userId: owner.id, name: argument || "Usage Ledger device", ensureUniqueName: true })).token);
  }
  await getDb().$client.end();
} else {
  throw new Error("Usage: bun scripts/ledger-auth.ts hash-password | create-owner [name] | issue-token [device-name]");
}
