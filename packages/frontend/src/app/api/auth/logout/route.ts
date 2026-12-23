import { NextResponse } from "next/server";
import { clearSession } from "@/lib/auth/session";
import { privateOrigin } from "@/lib/auth/owner";

export async function POST(request: Request) {
  const origin = privateOrigin();
  if (!origin || request.headers.get("origin") !== origin) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  await clearSession();
  return NextResponse.redirect(new URL("/", origin), 303);
}
