import { NextResponse } from "next/server";
import { clearSession } from "@/lib/auth/session";
import { privateOrigin } from "@/lib/auth/owner";
import { viewerCredentials } from "@/lib/auth/viewerPassword";

export async function POST(request: Request) {
  const origin = privateOrigin();
  if (!origin || request.headers.get("origin") !== origin) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const config = viewerCredentials();
  if (config) await clearSession(config.namespace);
  return NextResponse.redirect(new URL("/", origin), 303);
}
