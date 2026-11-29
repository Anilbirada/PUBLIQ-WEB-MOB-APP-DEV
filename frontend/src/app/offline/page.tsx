"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { WifiOff, RefreshCw, UtensilsCrossed, ShoppingBag, ShieldCheck } from "lucide-react";

export default function OfflineFallbackPage() {
  const [isOnline, setIsOnline] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(false);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : false);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const handleRetry = () => {
    setChecking(true);
    setTimeout(() => {
      if (navigator.onLine) {
        window.location.href = "/";
      } else {
        setChecking(false);
      }
    }, 800);
  };

  return (
    <div className="min-h-[85vh] bg-[#0A0F1D] text-white flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full bg-[#131B2E] border border-amber-500/30 rounded-2xl p-6 sm:p-8 text-center shadow-2xl relative overflow-hidden">
        {/* Glow accent */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-1 bg-gradient-to-r from-transparent via-amber-400 to-transparent"></div>

        {/* Status Icon */}
        <div className="relative inline-block mb-6">
          <div className="w-20 h-20 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto">
            {isOnline ? (
              <RefreshCw className="w-10 h-10 text-emerald-400 animate-spin" />
            ) : (
              <WifiOff className="w-10 h-10 text-amber-400 animate-pulse" />
            )}
          </div>
          <span
            className={`absolute bottom-0 right-0 w-4 h-4 rounded-full border-2 border-[#131B2E] ${
              isOnline ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />
        </div>

        {/* Content */}
        <h1 className="text-2xl font-serif font-bold text-amber-200 mb-2">
          {isOnline ? "Connection Restored!" : "Working in Offline Mode"}
        </h1>
        <p className="text-slate-300 text-sm leading-relaxed mb-6">
          {isOnline
            ? "Your internet connection is back online. You can now synchronize pending orders with the central restaurant system."
            : "Temporary internet outage detected. PUBLIQ's offline engine allows you to browse cached menus and queue orders locally."}
        </p>

        {/* Offline Features Pill */}
        <div className="bg-slate-900/80 rounded-xl p-3.5 mb-6 border border-slate-700/60 text-xs text-slate-300 space-y-2 text-left">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <span>Local IndexedDB data persistence active</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>Orders will sync automatically upon reconnection</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-3">
          <button
            onClick={handleRetry}
            disabled={checking}
            className="w-full py-3 px-4 rounded-xl font-semibold bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 hover:brightness-110 active:scale-[0.98] transition flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? "animate-spin" : ""}`} />
            <span>{checking ? "Checking Connection..." : "Retry Connection"}</span>
          </button>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <Link
              href="/menu"
              className="py-2.5 px-3 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 flex items-center justify-center gap-1.5 transition"
            >
              <UtensilsCrossed className="w-3.5 h-3.5" />
              <span>Cached Menu</span>
            </Link>
            <Link
              href="/cart"
              className="py-2.5 px-3 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 flex items-center justify-center gap-1.5 transition"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Offline Cart</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
