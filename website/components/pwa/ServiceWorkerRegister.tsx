"use client";

/**
 * Phase 5 PWA: registers /sw.js (offline shell; API/auth never cached,
 * see public/sw.js). Registration failures are silent — the app works
 * exactly as before without a service worker.
 */
import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "https:" &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1") {
      return;
    }
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Offline shell is an enhancement only; ignore failures.
    });
  }, []);
  return null;
}
