import { NextResponse, type NextRequest } from "next/server";

const STAFF_COOKIE_NAME = "mynu_staff_session";

/**
 * First line of defense for `/admin/*`:
 * - Redirects `/admin/login` to `/login` cleanly.
 * - Redirects unauthenticated visitors away from `/admin` to `/login?next=...`.
 * Full HMAC signature verification, Supabase Auth checks, and RBAC permission checks
 * run server-side inside `app/admin/layout.tsx`, every admin page, and every Server Action.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === "/admin/login") {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    const hasDemoCookie = Boolean(request.cookies.get(STAFF_COOKIE_NAME)?.value);
    const hasSupabaseCookie = request.cookies
      .getAll()
      .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));

    if (!hasDemoCookie && !hasSupabaseCookie) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", `${pathname}${search}`);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
