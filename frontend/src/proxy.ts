import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const token = request.cookies.get("football-lab-token")?.value;
  if (!token) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("from", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/matches/:path*",
    "/match/:path*",
    "/odds/:path*",
    "/ai/:path*",
    "/trading/:path*",
    "/member/:path*",
    "/profile/:path*",
    "/favorites/:path*",
    "/follows/:path*",
    "/payment/:path*",
    "/admin/:path*",
  ],
};
