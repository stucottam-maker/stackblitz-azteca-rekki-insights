import { NextRequest, NextResponse } from "next/server";

const marketingHosts = new Set(["kommee.co.uk", "www.kommee.co.uk"]);

export function middleware(request: NextRequest) {
  const hostname = (request.headers.get("host") || "").split(":")[0].toLowerCase();
  const launchApp = request.nextUrl.searchParams.get("app") === "1";
  const agent = request.headers.get("user-agent") || "";
  const nativeWebView = /; wv\)|\bKommeeAndroid\b/i.test(agent);

  const blocked = ["/welcome", "/pricing", "/join", "/checkout", "/billing", "/subscribe", "/subscription", "/features", "/solutions", "/integrations", "/about", "/demo"];
  if (/\bKommeeAndroid\b/i.test(agent) && blocked.some(path => request.nextUrl.pathname === path || request.nextUrl.pathname.startsWith(path + "/"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "?app=1";
    const response = NextResponse.redirect(url);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Vary", "User-Agent");
    return response;
  }
  if (marketingHosts.has(hostname) && request.nextUrl.pathname === "/" && !launchApp && !nativeWebView) {
    const url = request.nextUrl.clone();
    url.pathname = "/welcome";
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
