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

const androidMarketingRoutes = ["/welcome", "/pricing", "/join", "/checkout", "/billing", "/subscribe", "/subscription", "/signup", "/features", "/solutions", "/integrations", "/about", "/demo", "/connect"];

function isAndroidMarketingRoute(path: string) {
  return androidMarketingRoutes.some(root => path === root || path.startsWith(root + "/"));
}

export default function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthScreen = pathname === "/login" || pathname === "/reset-password";
  const [marketingRoot, setMarketingRoot] = useState<boolean | null>(null);
  const [nativeKommee, setNativeKommee] = useState(false);

  useEffect(() => {
    const native = /\bKommeeAndroid\b/i.test(navigator.userAgent);
    setNativeKommee(native);
    if (!native) return;
    if (isAndroidMarketingRoute(pathname)) {
      window.location.replace("/?app=1");
      return;
    }
    // UI navigation guard only; never use user-agent for authorization.
    const guard = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!anchor) return;
      try {
        const url = new URL(anchor.getAttribute("href") || "", window.location.href);
        const stripe = url.hostname === "stripe.com" || url.hostname.endsWith(".stripe.com");
        const kommee = url.origin === window.location.origin || ["kommee.co.uk", "www.kommee.co.uk"].includes(url.hostname);
        if (stripe || (kommee && isAndroidMarketingRoute(url.pathname))) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      } catch {
        // Leave malformed URL handling to the browser.
      }
    };
    document.addEventListener("click", guard, true);
    return () => document.removeEventListener("click", guard, true);
  }, [pathname]);


  useEffect(() => {
    const host = window.location.hostname.toLowerCase();
    const isPublicHost = host === "kommee.co.uk" || host === "www.kommee.co.uk";
    const launchApp = new URLSearchParams(window.location.search).get("app") === "1";
    const nativeWebView = /; wv\)|\bKommeeAndroid\b/i.test(navigator.userAgent);
    setMarketingRoot(isPublicHost && !launchApp && !nativeWebView);
  }, [pathname]);

  if (nativeKommee && isAndroidMarketingRoute(pathname)) return null;

  const publicMarketingRoute = ["/welcome", "/pricing", "/demo", "/join", "/connect", "/privacy-policy", "/delete-account"].includes(pathname);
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
