import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { loginPath } from "@/lib/login-path";

const PUBLIC_PATHS = ["/login", "/api/auth", "/api/logout"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith("/_next") || // Next.js internal files
    pathname.includes(".") || // Files with extensions (e.g., .css, .js)
    pathname.startsWith("/favicon.ico") // Favicon
  ) {
    return NextResponse.next();
  }

  if (PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return NextResponse.next();
  }

  const url = req.nextUrl.clone();
  url.searchParams.delete("_rsc");
  const here = url.pathname + url.search;

  const token = req.cookies.get("token")?.value;
  const refuse = () =>
    pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Your session has ended. Please log in again." }, { status: 401 })
      : NextResponse.redirect(new URL(loginPath(here), req.url));

  if (!token) return refuse();

  try {
    await jwtVerify(token, new TextEncoder().encode(process.env.JWT_SECRET));
    // Lets the pages send an ended session to login and back here.
    const headers = new Headers(req.headers);
    headers.set("x-url", here);
    return NextResponse.next({ request: { headers } });
  } catch {
    return refuse();
  }
}
