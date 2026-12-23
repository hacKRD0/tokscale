import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthorizationUrl } from "@/lib/auth/github";
import { sanitizeAuthReturnTo } from "@/lib/auth/returnTo";
import { generateRandomString } from "@/lib/auth/utils";
import { ownerGitHubId, privateOrigin } from "@/lib/auth/owner";

export async function GET(request: Request) {
  if (!privateOrigin() || ownerGitHubId() === null || !process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET) {
    return NextResponse.json({ error: "Owner OAuth is not configured" }, { status: 503 });
  }
  const { searchParams } = new URL(request.url);
  const returnTo = sanitizeAuthReturnTo(searchParams.get("returnTo"));

  // Generate CSRF state
  const state = generateRandomString(32);

  // Store state and returnTo in cookie
  const cookieStore = await cookies();
  cookieStore.set(
    "oauth_state",
    JSON.stringify({ state, returnTo }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 10, // 10 minutes
      path: "/",
    }
  );

  // Redirect to GitHub
  return NextResponse.redirect(getAuthorizationUrl(state));
}
