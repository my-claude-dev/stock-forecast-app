import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, isValidSessionToken } from "@/lib/auth/session";

/**
 * Cookie-based session gate. This app is only ever opened by its one user,
 * often as an iOS "Add to Home Screen" PWA — and standalone PWAs on iOS
 * run in a browsing context isolated from Safari, where the native Basic
 * Auth credential prompt frequently never appears on a 401 at all. A
 * signed session cookie (issued by /login) works everywhere a normal page
 * navigation does, PWA included.
 */
export default function proxy(request: NextRequest) {
  const secret = process.env.SESSION_SECRET;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  // Fail closed: without a configured secret, no session can be valid.
  if (secret && isValidSessionToken(token, secret)) {
    return NextResponse.next();
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("redirectTo", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Protect every route, including all pages and API routes. The PWA
  // manifest, icons, and service worker script are deliberately excluded:
  // some browsers fetch the manifest/icons without credentials (per the Web
  // App Manifest spec), so gating them can silently break "Add to Home
  // Screen". None of these expose anything sensitive (just the app name,
  // icon, and generic caching logic) — actual pages, stock data, and the
  // forecast logic all stay behind the session gate. /login must stay
  // reachable so there's somewhere to authenticate. Next.js's own internal
  // static/image assets are excluded too, since they're fetched alongside
  // an already-authenticated page load.
  matcher: [
    "/((?!_next/static|_next/image|manifest\\.webmanifest|sw\\.js|icons/|icon$|apple-icon$|login$).*)",
  ],
};
