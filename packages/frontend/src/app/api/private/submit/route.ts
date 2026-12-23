import { getSessionFromHeader } from "@/lib/auth/session";
import { privateSubmission } from "@/lib/privateUsage/schema";
import { savePrivateUsage } from "@/lib/privateUsage/store";

const MAX_BYTES = 3_000_000;
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const send = (body: object, status: number) => Response.json(body, { status, headers });
  const user = await getSessionFromHeader(request);
  if (!user) return send({ error: "Owner API token required" }, 401);
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return send({ error: "Expected JSON" }, 415);
  }
  if (Number(request.headers.get("content-length")) > MAX_BYTES) {
    return send({ error: "Submission too large" }, 413);
  }
  const reader = request.body?.getReader();
  if (!reader) return send({ error: "Body required" }, 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return send({ error: "Submission too large" }, 413);
    }
    chunks.push(value);
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return send({ error: "Invalid JSON" }, 400);
  }
  const parsed = privateSubmission.safeParse(body);
  if (!parsed.success) return send({ error: "Invalid private usage payload" }, 400);
  const updated = await savePrivateUsage(user.id, parsed.data);
  return send({ updated, unchanged: parsed.data.sessions.length - updated }, 200);
}
