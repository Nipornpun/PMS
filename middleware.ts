import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const BASIC_AUTH_USER = process.env.BASIC_AUTH_USER;
const BASIC_AUTH_PASS = process.env.BASIC_AUTH_PASS;
const BASIC_AUTH_ENABLED = process.env.BASIC_AUTH_ENABLED;

export function middleware(req: NextRequest) {
  // If disabled or creds not provided, allow through
  if (!BASIC_AUTH_ENABLED || BASIC_AUTH_ENABLED === "false" || !BASIC_AUTH_USER || !BASIC_AUTH_PASS) {
    return NextResponse.next();
  }

  const { pathname } = req.nextUrl;
  // Extra guard even though matcher excludes these paths
  if (
    pathname.startsWith("/api/health") ||
    pathname.startsWith("/api/db/ping") ||
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/favicon.ico")
  ) {
    return NextResponse.next();
  }

  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Basic ")) {
    return new Response("Authentication required", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="KFO"' },
    });
  }

  const base64 = auth.slice(6);
  let decoded = "";
  try {
    // Edge runtime provides atob
    decoded = atob(base64);
  } catch {
    return new Response("Invalid authorization header", {
      status: 400,
    });
  }

  const [user, pass] = decoded.split(":");
  if (user === BASIC_AUTH_USER && pass === BASIC_AUTH_PASS) {
    return NextResponse.next();
  }

  return new Response("Unauthorized", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="KFO"' },
  });
}

export const config = {
  matcher: [
    // Protect everything except static assets and health checks
    "/((?!_next/static|_next/image|favicon.ico|api/health|api/db/ping).*)",
  ],
};
