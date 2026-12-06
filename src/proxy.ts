import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIES, verifySession } from "@/lib/session-token";

/**
 * Page guard for the clinic dashboard and family app. Redirects signed-out
 * visitors to the matching login page and keeps the clinic audit page for
 * clinic admins. This is a UX layer only — the Rust API enforces roles,
 * ownership and consent on every request.
 */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/family")) {
    const familySession = await verifySession(req.cookies.get(SESSION_COOKIES.family)?.value, "family");
    if (pathname === "/family/login") {
      return familySession ? NextResponse.redirect(new URL("/family", req.url)) : NextResponse.next();
    }
    if (!familySession) {
      const url = new URL("/family/login", req.url);
      if (pathname !== "/family") url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  const session = await verifySession(req.cookies.get(SESSION_COOKIES.clinic)?.value, "clinic");

  // Signed-in users never see the login page again — the dashboard is home.
  if (pathname === "/clinic/login") {
    return session ? NextResponse.redirect(new URL("/clinic", req.url)) : NextResponse.next();
  }
  if (!session) {
    const url = new URL("/clinic/login", req.url);
    if (pathname !== "/clinic") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (pathname.startsWith("/clinic/audit") && session.role !== "CLINIC_ADMIN") {
    return NextResponse.redirect(new URL("/clinic?denied=audit", req.url));
  }
  if (pathname.startsWith("/clinic/patients") && session.role === "CLINIC_ADMIN") {
    return NextResponse.redirect(new URL("/clinic", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/clinic", "/clinic/:path*", "/family", "/family/:path*"],
};
