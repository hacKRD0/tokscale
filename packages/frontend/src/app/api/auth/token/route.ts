import { NextResponse } from "next/server";
import { authenticatePersonalToken } from "@/lib/auth/personalTokens";
import { getBearerToken } from "@/lib/auth/bearerToken";
import { ownerGitHubId } from "@/lib/auth/owner";

export async function GET(request: Request) {
  try {
    const token = getBearerToken(request.headers.get("Authorization"));
    const githubId = ownerGitHubId();
    if (!token || githubId === null) {
      return NextResponse.json(
        { error: "Missing or invalid Authorization header" },
        { status: 401 }
      );
    }

    const authResult = await authenticatePersonalToken(token, {
      touchLastUsedAt: false,
      githubId,
    });

    if (authResult.status === "invalid") {
      return NextResponse.json({ error: "Invalid API token" }, { status: 401 });
    }

    if (authResult.status === "expired") {
      return NextResponse.json(
        { error: "API token has expired" },
        { status: 401 }
      );
    }

    return NextResponse.json({
      user: {
        username: authResult.username,
        displayName: authResult.displayName,
        avatarUrl: authResult.avatarUrl,
      },
    });
  } catch (error) {
    console.error("Token auth error:", error);
    return NextResponse.json(
      { error: "Failed to validate token" },
      { status: 500 }
    );
  }
}
