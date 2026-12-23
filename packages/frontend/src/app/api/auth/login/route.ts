import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, privateLoginLimit, users } from "@/lib/db";
import { ownerGitHubId, privateOrigin } from "@/lib/auth/owner";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { viewerCredentials, verifyViewerPassword } from "@/lib/auth/viewerPassword";

const MAX_ATTEMPTS = 12;
const LIMIT_WINDOW = sql`interval '1 minute'`;

export async function POST(request: Request) {
  const origin = privateOrigin();
  const config = viewerCredentials();
  const ownerId = ownerGitHubId();
  if (!origin || !config || ownerId === null) return new Response("Viewer login is not configured", { status: 503 });
  if (request.headers.get("origin") !== origin) return new Response("Invalid origin", { status: 403 });
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    return new Response("Unsupported login form", { status: 415 });
  }
  const reader = request.body?.getReader();
  if (!reader) return new Response("Missing login form", { status: 400 });
  const chunks = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 8192) {
      await reader.cancel();
      return new Response("Login form too large", { status: 413 });
    }
    chunks.push(value);
  }
  const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
  const username = form.get("username") ?? "";
  const password = form.get("password") ?? "";
  const fail = (reason: string) => NextResponse.redirect(new URL(`/?login=${reason}`, origin), 303);
  if (!username || username.length > 64 || !password || Buffer.byteLength(password) > 1024) return fail("invalid");

  // One deliberately shared login: use a bounded, database-backed limit so
  // concurrent serverless instances cannot multiply password guesses.
  const limit = privateLoginLimit;
  const expired = sql`${limit.startedAt} <= now() - ${LIMIT_WINDOW}`;
  const [attempt] = await db.insert(limit).values({ key: "viewer", startedAt: sql`now()`, attempts: 1 })
    .onConflictDoUpdate({ target: limit.key, set: {
      startedAt: sql`case when ${expired} then now() else ${limit.startedAt} end`,
      attempts: sql`case when ${expired} then 1 else ${limit.attempts} + 1 end`,
    }, setWhere: sql`${expired} or ${limit.attempts} < ${MAX_ATTEMPTS}` })
    .returning({ key: limit.key });
  if (!attempt) return fail("limited");
  if (!await verifyViewerPassword(username, password, config)) return fail("invalid");

  const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.githubId, ownerId)).limit(1);
  if (!owner) return new Response("Usage account is not provisioned", { status: 503 });
  const token = await createSession(owner.id, { namespace: config.namespace });
  await setSessionCookie(token, config.namespace);
  return NextResponse.redirect(new URL("/", origin), 303);
}
