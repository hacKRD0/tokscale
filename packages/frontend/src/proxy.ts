import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Keep the upstream public site in source, but expose only the private app's
// entry points. Data routes still validate the authenticated owner themselves.
const routes = new Set([
  "/", "/device", "/api/auth/github", "/api/auth/github/callback",
  "/api/auth/logout", "/api/auth/session", "/api/auth/token",
  "/api/auth/device", "/api/auth/device/authorize", "/api/auth/device/poll",
  "/api/private/submit",
]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/_next/static/") ||
      pathname.startsWith("/assets/logos/") || pathname.startsWith("/assets/clients/") ||
      pathname === "/usage-ledger.svg") {
    return NextResponse.next();
  }
  if (routes.has(pathname)) {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    return response;
  }
  return new NextResponse(null, { status: 404 });
}
