"use client";

import React, { useEffect, useState } from "react";
import { Wifi, WifiOff, RefreshCw, AlertTriangle, CheckCircle2 } from "lucide-react";
import { getPendingOfflineOrdersCount, syncPendingOrdersNow } from "../lib/offline/syncEngine";

export function NetworkStatusBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSlow, setIsSlow] = useState<boolean>(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  const checkPendingQueue = async () => {
    try {
      const count = await getPendingOfflineOrdersCount();
      setPendingCount(count);
    } catch (_) {
      // IndexedDB might not be initialized yet
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);

    // Check Network Information API if supported
    const nav = navigator as any;
    const connection = nav.connection || nav.mozConnection || nav.webkitConnection;
    if (connection) {
      const updateConnection = () => {
        const slow = connection.effectiveType === "slow-2g" || connection.effectiveType === "2g";
        setIsSlow(slow);
      };
      updateConnection();
      connection.addEventListener("change", updateConnection);
    }

    const handleOnline = () => {
      setIsOnline(true);
      setSyncFeedback("Network restored! Synchronizing queued data...");
      setTimeout(() => {
        handleManualSync();
      }, 500);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setSyncFeedback(null);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    checkPendingQueue();
    const interval = setInterval(checkPendingQueue, 5000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearInterval(interval);
    };
  }, []);

  const handleManualSync = async () => {
    if (isSyncing || !navigator.onLine) return;
    setIsSyncing(true);
    try {
      const result = await syncPendingOrdersNow();
      if (result.synced > 0) {
        setSyncFeedback(`Successfully synchronized ${result.synced} offline order(s)!`);
        setTimeout(() => setSyncFeedback(null), 4000);
      } else if (result.failed > 0) {
        setSyncFeedback(`${result.failed} order(s) pending retry.`);
      }
      await checkPendingQueue();
    } catch (e: any) {
      setSyncFeedback(e?.message || "Sync attempt failed.");
    } finally {
      setIsSyncing(false);
    }
  };

  // If online, not slow, and no pending orders and no sync feedback, hide banner
  if (isOnline && !isSlow && pendingCount === 0 && !syncFeedback) {
    return null;
  }

  return (
    <aside aria-label="Network and synchronization status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-full max-w-lg px-4 pointer-events-none">
      <div
        className={`pointer-events-auto rounded-xl shadow-2xl p-3 border text-xs flex items-center justify-between gap-3 backdrop-blur-md transition-all duration-300 ${
          !isOnline
            ? "bg-[#0F172A]/95 border-amber-500/60 text-amber-200"
            : isSlow
            ? "bg-[#1E293B]/95 border-yellow-500/60 text-yellow-200"
            : syncFeedback?.includes("Successfully")
            ? "bg-[#064E3B]/95 border-emerald-500/60 text-emerald-200"
            : "bg-[#0F172A]/95 border-sky-500/60 text-sky-200"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {!isOnline ? (
            <WifiOff className="w-4 h-4 text-amber-400 flex-shrink-0 animate-pulse" />
          ) : isSlow ? (
            <AlertTriangle className="w-4 h-4 text-yellow-400 flex-shrink-0" />
          ) : syncFeedback?.includes("Successfully") ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          ) : (
            <Wifi className="w-4 h-4 text-sky-400 flex-shrink-0" />
          )}

          <div className="truncate">
            <span className="font-semibold block truncate">
              {!isOnline
                ? "Offline Mode Active"
                : isSlow
                ? "Slow Connection Detected"
                : syncFeedback || "Connected"}
            </span>
            <span className="text-[11px] opacity-80 block truncate">
              {!isOnline
                ? pendingCount > 0
                  ? `${pendingCount} order(s) stored locally in IndexedDB`
                  : "Browsing cached menu & venue data"
                : pendingCount > 0
                ? `${pendingCount} order(s) waiting for cloud sync`
                : "All operations synchronized with restaurant server"}
            </span>
          </div>
        </div>

        {/* Action Button */}
        {isOnline && pendingCount > 0 && (
          <button
            onClick={handleManualSync}
            disabled={isSyncing}
            className="flex-shrink-0 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            <span>{isSyncing ? "Syncing..." : "Sync Now"}</span>
          </button>
        )}
      </div>
    </aside>
  );
}
