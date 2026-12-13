import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const protectedPaths = [
  "/dashboard",
  "/tasks",
  "/chores",
  "/errands",
  "/workload",
  "/diary",
  "/couple",
  "/settings",
];

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const isApi = pathname.startsWith("/api/");

  // Cookie 認証を使う API の CSRF 対策。Origin がある場合は必ず同一 origin を要求する。
  if (isApi && !SAFE_METHODS.has(req.method)) {
    const origin = req.headers.get("origin");
    const fetchSite = req.headers.get("sec-fetch-site");

    if (fetchSite === "cross-site") {
      return NextResponse.json({ error: "Cross-site request is not allowed." }, { status: 403 });
    }

    if (origin) {
      try {
        if (new URL(origin).origin !== req.nextUrl.origin) {
          return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
        }
      } catch {
        return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
      }
    }
  }

  const requiresLogin = protectedPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
  if (requiresLogin && !req.cookies.get("session")?.value) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/:path*",
    "/dashboard/:path*",
    "/tasks/:path*",
    "/chores/:path*",
    "/errands/:path*",
    "/workload/:path*",
    "/diary/:path*",
    "/couple/:path*",
    "/settings/:path*",
  ],
};
