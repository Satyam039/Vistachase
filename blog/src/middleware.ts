import { NextResponse, type NextRequest } from "next/server";

/**
 * Quick gate for the admin panel: no session cookie, straight to the login page.
 * The cookie's signature is checked on the server by every admin page and action
 * (src/lib/admin/auth.ts); this only gives signed-out visitors a clean redirect.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/admin/login") return NextResponse.next();
  if (!request.cookies.has("tb_admin")) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
