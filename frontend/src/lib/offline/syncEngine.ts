// PUBLIQ Background Sync Engine
// Handles offline-to-cloud queue synchronization with idempotency guarantees

import {
  getPendingOrders,
  updateOfflineOrderStatus,
  OfflineOrderRecord
} from "./db";
import { API_BASE } from "../api";

let isSyncRunning = false;

export async function getPendingOfflineOrdersCount(): Promise<number> {
  const pending = await getPendingOrders();
  return pending.length;
}

export async function syncPendingOrdersNow(): Promise<{ synced: number; failed: number; reason?: string }> {
  if (typeof window === "undefined") {
    return { synced: 0, failed: 0, reason: "Non-browser environment" };
  }

  if (!navigator.onLine) {
    return { synced: 0, failed: 0, reason: "Offline" };
  }

  if (isSyncRunning) {
    return { synced: 0, failed: 0, reason: "Sync already in progress" };
  }

  isSyncRunning = true;
  let syncedCount = 0;
  let failedCount = 0;

  try {
    const pendingOrders = await getPendingOrders();
    if (pendingOrders.length === 0) {
      return { synced: 0, failed: 0 };
    }

    for (const order of pendingOrders) {
      try {
        await updateOfflineOrderStatus(order.client_order_id, {
          sync_status: "SYNCING"
        });

        // Attach client_order_id and idempotency key
        const syncPayload = {
          ...order.payload,
          client_order_id: order.client_order_id,
          idempotency_key: `IDEMP-${order.client_order_id}`,
          sync_source: "OFFLINE_CLIENT_SYNC"
        };

        const res = await fetch(`${API_BASE}/orders`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Client-Order-ID": order.client_order_id,
            "X-Idempotency-Key": `IDEMP-${order.client_order_id}`
          },
          body: JSON.stringify(syncPayload)
        });

        if (res.ok) {
          const data = await res.json();
          await updateOfflineOrderStatus(order.client_order_id, {
            sync_status: "SYNCED",
            server_order_id: data.id,
            server_order_number: data.order_number,
            last_error: null
          });
          syncedCount++;
        } else {
          let errText = "Failed to sync order.";
          try {
            const errJson = await res.json();
            errText = errJson.detail || errJson.message || errText;
          } catch (_) {}

          await updateOfflineOrderStatus(order.client_order_id, {
            sync_status: "FAILED",
            retry_count: order.retry_count + 1,
            last_error: errText
          });
          failedCount++;
        }
      } catch (networkErr: any) {
        await updateOfflineOrderStatus(order.client_order_id, {
          sync_status: "FAILED",
          retry_count: order.retry_count + 1,
          last_error: networkErr?.message || "Network timeout during sync"
        });
        failedCount++;
      }
    }
  } finally {
    isSyncRunning = false;
  }

  return { synced: syncedCount, failed: failedCount };
}

// Background auto-sync initializer
export function initBackgroundSync() {
  if (typeof window === "undefined") return;

  // Sync on online event
  window.addEventListener("online", () => {
    setTimeout(() => {
      syncPendingOrdersNow().catch(console.warn);
    }, 1000);
  });

  // Periodic heartbeat sync every 25 seconds
  setInterval(() => {
    if (navigator.onLine) {
      syncPendingOrdersNow().catch(console.warn);
    }
  }, 25000);
}
