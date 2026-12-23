import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  exchangeCodeForToken,
  getGitHubUser,
  getGitHubUserEmail,
} from "@/lib/auth/github";
import { sanitizeAuthReturnTo } from "@/lib/auth/returnTo";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import {
  rewriteReturnToForRenamedUser,
  upsertGitHubUserProfile,
} from "@/lib/auth/syncGitHubUser";
import { isOwner, privateOrigin } from "@/lib/auth/owner";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");

  const baseUrl = privateOrigin();
  if (!baseUrl) return NextResponse.json({ error: "Invalid APP_URL" }, { status: 503 });

  // Handle OAuth errors
  if (error) {
    console.error("GitHub OAuth error:", error);
    return NextResponse.redirect(`${baseUrl}/?error=oauth_error`);
  }

  if (!code || !state) {
    return NextResponse.redirect(`${baseUrl}/?error=missing_params`);
  }

  // Validate CSRF state
  const cookieStore = await cookies();
  const storedStateRaw = cookieStore.get("oauth_state")?.value;

  if (!storedStateRaw) {
    return NextResponse.redirect(`${baseUrl}/?error=invalid_state`);
  }

  let storedState: { state: string; returnTo: string };
  try {
    storedState = JSON.parse(storedStateRaw);
  } catch {
    return NextResponse.redirect(`${baseUrl}/?error=invalid_state`);
  }

  if (storedState.state !== state) {
    return NextResponse.redirect(`${baseUrl}/?error=state_mismatch`);
  }

  // Clear the state cookie
  cookieStore.delete("oauth_state");

  try {
    // Exchange code for access token
    const accessToken = await exchangeCodeForToken(code);

    // Fetch user info from GitHub
    const githubUser = await getGitHubUser(accessToken);
    if (!isOwner(githubUser.id)) {
      return NextResponse.json({ error: "Owner access required" }, { status: 403 });
    }
    const email = githubUser.email || (await getGitHubUserEmail(accessToken));

    const { user, previousUsername } = await upsertGitHubUserProfile(
      {
        githubId: githubUser.id,
        login: githubUser.login,
        displayName: githubUser.name,
        avatarUrl: githubUser.avatar_url,
        email,
      },
    );

    // Create session
    const sessionToken = await createSession(user.id, {
      source: "web",
      userAgent: request.headers.get("user-agent") || undefined,
    });

    // Set session cookie
    await setSessionCookie(sessionToken);

    // Redirect to return URL
    const returnTo = rewriteReturnToForRenamedUser(
      sanitizeAuthReturnTo(storedState.returnTo),
      previousUsername,
      user.username,
    );
    return NextResponse.redirect(new URL(returnTo, baseUrl));
  } catch (err) {
    console.error("GitHub OAuth callback error:", err);
    return NextResponse.redirect(`${baseUrl}/?error=auth_failed`);
  }
}
