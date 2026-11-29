"use client";

import { useEffect } from "react";
import { initBackgroundSync } from "../lib/offline/syncEngine";

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((registration) => {
          console.log("[PWA] ServiceWorker registered with scope:", registration.scope);
        })
        .catch((error) => {
          console.warn("[PWA] ServiceWorker registration failed:", error);
        });

      // Start background sync listener
      initBackgroundSync();
    }
  }, []);

  return null;
}
