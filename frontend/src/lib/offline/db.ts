// PUBLIQ Client-Side IndexedDB Storage Manager
// Enterprise-grade offline persistence for menu, orders, tables, and sync queue

const DB_NAME = "PubliqOfflineDB";
const DB_VERSION = 1;

export interface OfflineOrderRecord {
  client_order_id: string;
  created_at: string;
  payload: any;
  items_preview: Array<{
    name: string;
    quantity: number;
    price: number;
    department?: string;
  }>;
  table_number: string;
  customer_name: string;
  customer_phone: string;
  total_amount: number;
  payment_method: string;
  sync_status: "SAVED_LOCALLY" | "WAITING_SYNC" | "SYNCING" | "SYNCED" | "FAILED";
  server_order_id?: string | null;
  server_order_number?: string | null;
  retry_count: number;
  last_error?: string | null;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB is not supported in this browser environment."));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;

      // 1. Menu Catalog Cache Store
      if (!db.objectStoreNames.contains("menu_catalog")) {
        db.createObjectStore("menu_catalog", { keyPath: "key" });
      }

      // 2. Offline Orders Queue Store
      if (!db.objectStoreNames.contains("offline_orders")) {
        const orderStore = db.createObjectStore("offline_orders", { keyPath: "client_order_id" });
        orderStore.createIndex("sync_status", "sync_status", { unique: false });
        orderStore.createIndex("created_at", "created_at", { unique: false });
      }

      // 3. Local Order History Store
      if (!db.objectStoreNames.contains("local_order_history")) {
        const historyStore = db.createObjectStore("local_order_history", { keyPath: "id" });
        historyStore.createIndex("created_at", "created_at", { unique: false });
      }

      // 4. App Config Store (tables, brand details, outlets)
      if (!db.objectStoreNames.contains("app_config")) {
        db.createObjectStore("app_config", { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// -----------------------------------------------------------------------------
// MENU CATALOG METHODS
// -----------------------------------------------------------------------------

export async function cacheMenuCatalog(categories: any[], items: any[]): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction("menu_catalog", "readwrite");
    const store = tx.objectStore("menu_catalog");
    const now = Date.now();

    store.put({ key: "categories", data: categories, updatedAt: now });
    store.put({ key: "items", data: items, updatedAt: now });

    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("[IndexedDB] Could not cache menu catalog:", err);
  }
}

export async function getCachedMenuCatalog(): Promise<{ categories: any[] | null; items: any[] | null; updatedAt?: number }> {
  try {
    const db = await openDB();
    const tx = db.transaction("menu_catalog", "readonly");
    const store = tx.objectStore("menu_catalog");

    return new Promise((resolve) => {
      const catReq = store.get("categories");
      const itemReq = store.get("items");

      tx.oncomplete = () => {
        resolve({
          categories: catReq.result ? catReq.result.data : null,
          items: itemReq.result ? itemReq.result.data : null,
          updatedAt: catReq.result ? catReq.result.updatedAt : undefined
        });
      };

      tx.onerror = () => {
        resolve({ categories: null, items: null });
      };
    });
  } catch (_) {
    return { categories: null, items: null };
  }
}

// -----------------------------------------------------------------------------
// APP CONFIG & VENUE TABLES METHODS
// -----------------------------------------------------------------------------

export async function cacheAppConfig(key: string, data: any): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction("app_config", "readwrite");
    tx.objectStore("app_config").put({ key, data, updatedAt: Date.now() });
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("[IndexedDB] Could not cache app config:", err);
  }
}

export async function getCachedAppConfig<T = any>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    const tx = db.transaction("app_config", "readonly");
    const req = tx.objectStore("app_config").get(key);
    return new Promise((resolve) => {
      req.onsuccess = () => resolve(req.result ? req.result.data : null);
      req.onerror = () => resolve(null);
    });
  } catch (_) {
    return null;
  }
}

// -----------------------------------------------------------------------------
// OFFLINE ORDER QUEUE METHODS
// -----------------------------------------------------------------------------

export async function enqueueOfflineOrder(order: OfflineOrderRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(["offline_orders", "local_order_history"], "readwrite");
  
  // 1. Put in queue
  tx.objectStore("offline_orders").put(order);

  // 2. Also record in local order history for instant user inspection
  tx.objectStore("local_order_history").put({
    id: order.client_order_id,
    order_number: `OFFLINE-${order.client_order_id.substring(0, 8).toUpperCase()}`,
    table_number: order.table_number,
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    total_amount: order.total_amount,
    payment_method: order.payment_method,
    order_status: "SAVED_LOCALLY",
    sync_status: order.sync_status,
    created_at: order.created_at,
    items: order.items_preview
  });

  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPendingOrders(): Promise<OfflineOrderRecord[]> {
  try {
    const db = await openDB();
    const tx = db.transaction("offline_orders", "readonly");
    const store = tx.objectStore("offline_orders");
    const req = store.getAll();

    return new Promise((resolve) => {
      req.onsuccess = () => {
        const all: OfflineOrderRecord[] = req.result || [];
        const pending = all.filter((o) => o.sync_status === "SAVED_LOCALLY" || o.sync_status === "WAITING_SYNC" || o.sync_status === "FAILED");
        resolve(pending);
      };
      req.onerror = () => resolve([]);
    });
  } catch (_) {
    return [];
  }
}

export async function updateOfflineOrderStatus(
  clientOrderId: string,
  updates: Partial<OfflineOrderRecord>
): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(["offline_orders", "local_order_history"], "readwrite");
  const store = tx.objectStore("offline_orders");
  const req = store.get(clientOrderId);

  return new Promise((resolve, reject) => {
    req.onsuccess = () => {
      if (req.result) {
        const merged: OfflineOrderRecord = { ...req.result, ...updates };
        store.put(merged);

        // Update local history
        const histStore = tx.objectStore("local_order_history");
        const histReq = histStore.get(clientOrderId);
        histReq.onsuccess = () => {
          if (histReq.result) {
            histStore.put({
              ...histReq.result,
              server_order_id: merged.server_order_id || histReq.result.server_order_id,
              order_number: merged.server_order_number || histReq.result.order_number,
              sync_status: merged.sync_status,
              order_status: merged.sync_status === "SYNCED" ? "WAITING_APPROVAL" : histReq.result.order_status
            });
          }
        };
      }
      resolve();
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getLocalOrderHistory(): Promise<any[]> {
  try {
    const db = await openDB();
    const tx = db.transaction("local_order_history", "readonly");
    const store = tx.objectStore("local_order_history");
    const req = store.getAll();

    return new Promise((resolve) => {
      req.onsuccess = () => {
        const items = req.result || [];
        // sort newest first
        items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        resolve(items);
      };
      req.onerror = () => resolve([]);
    });
  } catch (_) {
    return [];
  }
}
