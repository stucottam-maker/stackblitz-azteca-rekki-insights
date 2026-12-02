"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import AndroidWidgetSync from "./AndroidWidgetSync";
import AuthGate from "./AuthGate";
import BenditosSpanishPolish from "./BenditosSpanishPolish";
import InvoicePriceSync from "./InvoicePriceSync";
import Sidebar from "./Sidebar";
import { HostTenantLocaleBridge, WorkspaceTenantLocaleBridge } from "./TenantLocaleBridgeV2";
import WorkspaceProvider from "./WorkspaceProvider";

export default function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [nativePlayApp, setNativePlayApp] = useState<boolean | null>(null);
  const blockedRoutes = ["/welcome", "/pricing", "/join", "/checkout", "/billing", "/subscribe", "/subscription", "/features", "/solutions", "/integrations", "/about", "/demo"];
  const blockedPlayRoute = blockedRoutes.some(path => pathname === path || pathname.startsWith(path + "/"));
  useEffect(() => {
    const native = /\bKommeeAndroid\b/i.test(navigator.userAgent);
    setNativePlayApp(native);
    if (native && blockedPlayRoute) window.location.replace("/?app=1");
    if (!native) return;
    const guard = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!anchor) return;
      const url = new URL(anchor.getAttribute("href") || "", window.location.href);
      const paymentHost = url.hostname === "stripe.com" || url.hostname.endsWith(".stripe.com");
      const paymentPath = url.origin === window.location.origin && blockedRoutes.some(path => url.pathname === path || url.pathname.startsWith(path + "/"));
      if (paymentHost || paymentPath) { event.preventDefault(); event.stopImmediatePropagation(); }
    };
    document.addEventListener("click", guard, true);
    return () => document.removeEventListener("click", guard, true);
  }, [pathname, blockedPlayRoute]);
  const isAuthScreen = pathname === "/login" || pathname === "/reset-password";
  const [marketingRoot, setMarketingRoot] = useState<boolean | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("kommee-native-android", /\bKommeeAndroid\b/i.test(navigator.userAgent));
    return () => root.classList.remove("kommee-native-android");
  }, []);

  useEffect(() => {
    const host = window.location.hostname.toLowerCase();
    const isPublicHost = host === "kommee.co.uk" || host === "www.kommee.co.uk";
    const launchApp = new URLSearchParams(window.location.search).get("app") === "1";
    const nativeWebView = /; wv\)|\bKommeeAndroid\b/i.test(navigator.userAgent);
    setMarketingRoot(isPublicHost && !launchApp && !nativeWebView);
  }, [pathname]);

  if (blockedPlayRoute && nativePlayApp === true) return null;
  const publicMarketingRoute = ["/welcome", "/pricing", "/demo", "/join"].includes(pathname);
  if (publicMarketingRoute || (pathname === "/" && marketingRoot === true)) {
    return <>{children}</>;
  }
  if (pathname === "/" && marketingRoot === null) {
    return <div className="auth-loading-screen" role="status" aria-live="polite">Opening Kommee…</div>;
  }

  if (isAuthScreen) {
    return (
      <AuthGate>
        <HostTenantLocaleBridge />
        {children}
      </AuthGate>
    );
  }

  return (
    <AuthGate>
      <WorkspaceProvider>
        <WorkspaceTenantLocaleBridge />
        <BenditosSpanishPolish />
        <InvoicePriceSync />
        <AndroidWidgetSync />
        <div className={`app-shell app-shell-root metro-app-shell ${pathname === "/" ? "kommee-mobile-home-shell" : ""}`}>
          <Sidebar />
          <main className="main-content main-content-root">{children}</main>
        </div>
      </WorkspaceProvider>
    </AuthGate>
  );
}
