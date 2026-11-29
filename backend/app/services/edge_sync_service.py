"""
PUBLIQ Edge Server Synchronization Engine
Synchronizes local restaurant edge database events to Cloud with idempotency,
conflict resolution, and exponential backoff.
"""

import time
import logging
import threading
import requests
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models import Order, AuditLog, Invoice

logger = logging.getLogger("edge_sync_service")

class EdgeSyncEngine:
    def __init__(self, cloud_api_url: str = "https://publiq-backend-5oyh.onrender.com/api/v1", poll_interval: int = 15):
        self.cloud_api_url = cloud_api_url.rstrip("/")
        self.poll_interval = poll_interval
        self._running = False
        self._thread = None
        self._backoff = 2

    def start(self):
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(target=self._run_loop, daemon=True, name="EdgeSyncThread")
        self._thread.start()
        logger.info(f"[EdgeSyncEngine] Started sync daemon targeting {self.cloud_api_url}")

    def stop(self):
        self._running = False
        if self._thread:
            self._thread.join(timeout=3)
            logger.info("[EdgeSyncEngine] Stopped sync daemon.")

    def _is_cloud_reachable(self) -> bool:
        try:
            res = requests.get(f"{self.cloud_api_url}/health", timeout=5)
            return res.status_code == 200
        except Exception:
            return False

    def _run_loop(self):
        while self._running:
            try:
                if self._is_cloud_reachable():
                    self._sync_pending_orders()
                    self._backoff = 2
                else:
                    self._backoff = min(self._backoff * 2, 60)
            except Exception as e:
                logger.warning(f"[EdgeSyncEngine] Loop iteration error: {e}")
                self._backoff = min(self._backoff * 2, 60)

            time.sleep(min(self.poll_interval, self._backoff))

    def _sync_pending_orders(self):
        db: Session = SessionLocal()
        try:
            # Query orders placed locally at edge that have not been acknowledged by Cloud
            pending_orders = db.query(Order).filter(
                (Order.sync_status == "SAVED_LOCALLY") | (Order.sync_status == "WAITING_SYNC")
            ).all()

            if not pending_orders:
                return

            logger.info(f"[EdgeSyncEngine] Found {len(pending_orders)} pending order(s) to sync to cloud.")

            for order in pending_orders:
                payload = {
                    "session_id": order.qr_session_id or f"edge-sess-{order.id[:8]}",
                    "outlet_id": order.outlet_id,
                    "dining_channel": order.dining_channel.value if hasattr(order.dining_channel, 'value') else str(order.dining_channel),
                    "table_number": order.table_number,
                    "customer_name": order.customer_name,
                    "customer_phone": order.customer_phone,
                    "special_instructions": order.special_instructions,
                    "payment_method": order.payment_method.value if hasattr(order.payment_method, 'value') else str(order.payment_method),
                    "client_order_id": order.client_order_id or order.id,
                    "idempotency_key": order.idempotency_key or f"EDGE-IDEMP-{order.id}",
                    "sync_source": "LOCAL_EDGE"
                }

                try:
                    resp = requests.post(
                        f"{self.cloud_api_url}/orders",
                        json=payload,
                        headers={
                            "X-Client-Order-ID": payload["client_order_id"],
                            "X-Idempotency-Key": payload["idempotency_key"]
                        },
                        timeout=10
                    )

                    if resp.status_code in (200, 201):
                        order.sync_status = "SYNCED"
                        db.commit()
                        logger.info(f"[EdgeSyncEngine] Successfully synced order {order.order_number} to Cloud.")
                    elif resp.status_code == 400 and "already exists" in resp.text.lower():
                        # Already recorded in cloud due to idempotency
                        order.sync_status = "SYNCED"
                        db.commit()
                    else:
                        logger.warning(f"[EdgeSyncEngine] Cloud sync responded {resp.status_code} for order {order.order_number}")
                except Exception as ex:
                    logger.warning(f"[EdgeSyncEngine] Network error syncing order {order.order_number}: {ex}")
                    break  # Stop processing further orders until next reachability check
        finally:
            db.close()
