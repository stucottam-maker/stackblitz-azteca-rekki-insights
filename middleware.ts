import { NextRequest, NextResponse } from "next/server";

const marketingHosts = new Set(["kommee.co.uk", "www.kommee.co.uk"]);

export function middleware(request: NextRequest) {
  const hostname = (request.headers.get("host") || "").split(":")[0].toLowerCase();
  const launchApp = request.nextUrl.searchParams.get("app") === "1";
  const agent = request.headers.get("user-agent") || "";
  const nativeWebView = /; wv\)|\bKommeeAndroid\b/i.test(agent);

  // Native Android is a consumption-only client. This is navigation policy, not authorization.
  const nativeKommee = /\bKommeeAndroid\b/i.test(agent);
  const pathname = request.nextUrl.pathname;
  const marketingRoots = ["/welcome", "/pricing", "/join", "/checkout", "/billing", "/subscribe", "/subscription", "/signup", "/features", "/solutions", "/integrations", "/about", "/demo", "/connect"];
  if (nativeKommee && marketingRoots.some(root => pathname === root || pathname.startsWith(root + "/"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "?app=1";
    const response = NextResponse.redirect(url);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Vary", "User-Agent");
    return response;
  }

  if (pathname === "/" && marketingHosts.has(hostname) && !launchApp && !nativeWebView) {
    const url = request.nextUrl.clone();
    url.pathname = "/welcome";
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/", "/welcome/:path*", "/pricing/:path*", "/join/:path*", "/checkout/:path*", "/billing/:path*", "/subscribe/:path*", "/subscription/:path*", "/signup/:path*", "/features/:path*", "/solutions/:path*", "/integrations/:path*", "/about/:path*", "/demo/:path*", "/connect/:path*"] };
