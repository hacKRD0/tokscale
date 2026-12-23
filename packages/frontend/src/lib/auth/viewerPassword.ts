import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const format = /^([a-f0-9]{32}):([a-f0-9]{128})$/;

export function viewerCredentials() {
  const username = process.env.LEDGER_VIEWER_USERNAME;
  const verifier = process.env.LEDGER_VIEWER_PASSWORD_HASH;
  const entry = verifier?.match(format);
  if (!username || !/^[a-zA-Z0-9_.-]{1,64}$/.test(username) || !entry) return null;
  return { username, salt: entry[1], digest: entry[2], namespace: `${username}:${verifier}` };
}

export async function verifyViewerPassword(username: string, password: string, config: NonNullable<ReturnType<typeof viewerCredentials>>) {
  const actual = await derive(password, Buffer.from(config.salt, "hex"), 64) as Buffer;
  return timingSafeEqual(actual, Buffer.from(config.digest, "hex")) && username === config.username;
}

export async function hashViewerPassword(password: string) {
  if (password.length < 16 || Buffer.byteLength(password) > 1024) throw new Error("Use a password of at least 16 characters and at most 1024 bytes");
  const salt = randomBytes(16);
  const digest = await derive(password, salt, 64) as Buffer;
  return `${salt.toString("hex")}:${digest.toString("hex")}`;
}
