"use client";

import { useEffect, useState } from "react";
import { useAppLanguage } from "./AppLanguage";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
};

type PwaInstallButtonProps = {
  className?: string;
  compact?: boolean;
};

function isStandalone() {
  if (typeof window === "undefined") return false;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return window.matchMedia("(display-mode: standalone)").matches || iosStandalone;
}

function isNativeApp() {
  if (typeof window === "undefined") return false;
  const capacitor = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
  return Boolean(capacitor && (typeof capacitor.isNativePlatform === "function"
    ? capacitor.isNativePlatform()
    : ["android", "ios"].includes(capacitor.getPlatform?.() || "")));
}

export function useInstallCardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(display-mode: standalone)");
    const refresh = () => setVisible(!isNativeApp() && !isStandalone());
    const onInstalled = () => setVisible(false);
    refresh();
    media.addEventListener("change", refresh);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      media.removeEventListener("change", refresh);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return visible;
}

export default function PwaInstallButton({
  className = "secondary-inline-button",
  compact = false,
}: PwaInstallButtonProps) {
  const { t } = useAppLanguage();
  const [native, setNative] = useState(true);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const nativeApp = isNativeApp();
    setNative(nativeApp);
    if (nativeApp) return;
    setInstalled(isStandalone());

    if ("serviceWorker" in navigator) {
      const registerServiceWorker = () => {
        navigator.serviceWorker.register("/Sw.js", { scope: "/" }).catch((error) => {
          console.error("PWA service worker registration failed", error);
        });
      };

      if (document.readyState === "complete") {
        registerServiceWorker();
      } else {
        window.addEventListener("load", registerServiceWorker, { once: true });
      }
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (native) return null;
  if (installed) {
    return compact ? null : (
      <div className="pwa-installed-note" role="status">
        ✓ {t("Kommee is installed on this device")}
      </div>
    );
  }

  async function install() {
    if (installing) return;

    if (installPrompt) {
      try {
        setInstalling(true);
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setInstalled(true);
        }
        setInstallPrompt(null);
      } finally {
        setInstalling(false);
      }
      return;
    }

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const message = isIos
      ? "In Safari, tap Share, then Add to Home Screen."
      : "In Chrome, open the ⋮ menu and choose Install app or Add to Home screen. If that option is not shown yet, reload this page once and try again.";

    window.alert(t(message));
  }

  return (
    <button
      type="button"
      className={className}
      onClick={() => void install()}
      disabled={installing}
    >
      <span aria-hidden="true">⇩</span>
      <span>{t(installing ? "Installing…" : "Install app")}</span>
    </button>
  );
}
