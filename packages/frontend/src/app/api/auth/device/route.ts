import { NextResponse } from "next/server";
import { db, deviceCodes } from "@/lib/db";
import { generateDeviceCode, generateUserCode } from "@/lib/auth/utils";
import { ownerGitHubId, privateOrigin } from "@/lib/auth/owner";

const DEVICE_CODE_EXPIRY_SECONDS = 900; // 15 minutes
const POLL_INTERVAL_SECONDS = 5;

export async function POST(request: Request) {
  try {
    const baseUrl = privateOrigin();
    if (!baseUrl || ownerGitHubId() === null) {
      return NextResponse.json({ error: "Private instance is not configured" }, { status: 503 });
    }
    const body = await request.json().catch(() => ({}));
    const deviceName = typeof body?.deviceName === "string" ? body.deviceName.slice(0, 120) : "CLI";

    // Generate codes
    const deviceCode = generateDeviceCode();
    const userCode = generateUserCode();
    const expiresAt = new Date(Date.now() + DEVICE_CODE_EXPIRY_SECONDS * 1000);

    // Store in database
    await db.insert(deviceCodes).values({
      deviceCode,
      userCode,
      deviceName,
      expiresAt,
    });

    return NextResponse.json({
      deviceCode,
      userCode,
      verificationUrl: `${baseUrl}/device`,
      expiresIn: DEVICE_CODE_EXPIRY_SECONDS,
      interval: POLL_INTERVAL_SECONDS,
    });
  } catch (error) {
    console.error("Device code generation error:", error);
    return NextResponse.json(
      { error: "Failed to generate device code" },
      { status: 500 }
    );
  }
}
