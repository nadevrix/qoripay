"use client";

import { useEffect, useState } from "react";
import { Download, Share } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * Installs QoriPay as an app from the browser (PWA). Uses the native prompt where the browser
 * offers one, and shows the Safari steps on iPhone/iPad, which has no install prompt.
 */
export function InstallApp({ lang, className = "" }: { lang: "es" | "en"; className?: string }) {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const es = lang === "es";

  useEffect(() => {
    setInstalled(window.matchMedia("(display-mode: standalone)").matches);
    setIsIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) {
    return (
      <span className={`inline-flex items-center gap-2 rounded-full bg-[#19A974]/15 px-5 py-3 text-sm font-semibold text-[#0F7A52] ${className}`}>
        {es ? "App instalada" : "App installed"}
      </span>
    );
  }

  const onClick = async () => {
    if (prompt) {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
      setPrompt(null);
      return;
    }
    setShowIosHelp((v) => !v);
  };

  return (
    <div className={className}>
      <button type="button" onClick={() => void onClick()} className="cobalt-btn inline-flex items-center gap-2 rounded-full px-6 py-3.5 text-sm">
        <Download className="h-4 w-4" />
        {es ? "Instalar la app" : "Install the app"}
      </button>
      {showIosHelp && (
        <p role="status" className="mt-3 max-w-[38ch] text-sm text-[#16133B]/70">
          {isIos ? (
            <>
              {es ? "En Safari toca " : "In Safari tap "}
              <Share className="inline h-4 w-4 align-text-bottom" aria-label={es ? "Compartir" : "Share"} />
              {es ? " y luego «Agregar a inicio»." : " then “Add to Home Screen”."}
            </>
          ) : es ? (
            "Abre el menú del navegador y elige «Instalar QoriPay» o «Agregar a la pantalla de inicio»."
          ) : (
            "Open the browser menu and choose “Install QoriPay” or “Add to Home screen”."
          )}
        </p>
      )}
    </div>
  );
}
