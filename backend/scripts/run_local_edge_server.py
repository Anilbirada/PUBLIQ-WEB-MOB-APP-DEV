"""
PUBLIQ Restaurant Local Edge Server Launcher
Allows full restaurant floor operations (Waiter, Kitchen KDS, Bar Dispenser, POS Billing)
to run autonomously on the local restaurant Wi-Fi network during internet outages,
and automatically synchronizes with the Cloud backend when internet returns.
"""

import os
import sys
import socket
import logging
import uvicorn

# Add backend directory to sys.path
backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.core.config import settings
from app.core.db_migrations import run_db_migrations
from app.services.edge_sync_service import EdgeSyncEngine

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("local_edge_server")

def get_local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"

def main():
    logger.info("=================================================================")
    logger.info("     PUBLIQ RESTAURANT LOCAL EDGE SERVER (OFFLINE ARCHITECTURE) ")
    logger.info("=================================================================")

    # 1. Ensure Local Database & Schema
    logger.info("Verifying local database tables & schema migrations...")
    try:
        run_db_migrations()
        logger.info("Local database schema is verified and ready.")
    except Exception as e:
        logger.error(f"Schema migration error: {e}")

    # 2. Start Cloud Background Sync Engine
    sync_engine = EdgeSyncEngine(
        cloud_api_url=os.getenv("CLOUD_API_URL", "https://publiq-backend-5oyh.onrender.com/api/v1"),
        poll_interval=15
    )
    sync_engine.start()

    local_ip = get_local_ip()
    port = int(os.getenv("EDGE_PORT", 8000))

    logger.info("-----------------------------------------------------------------")
    logger.info(f"Local Edge Server running on Restaurant Wi-Fi:")
    logger.info(f"  -> Local API:  http://{local_ip}:{port}/api/v1")
    logger.info(f"  -> Local Docs: http://{local_ip}:{port}/docs")
    logger.info(f"  -> Health:     http://{local_ip}:{port}/api/v1/health")
    logger.info("All staff devices on the local Wi-Fi can point to this Edge IP.")
    logger.info("All orders, kitchen KOTs, and bills will persist locally")
    logger.info("and synchronize with the cloud once internet connection resumes.")
    logger.info("-----------------------------------------------------------------")

    try:
        uvicorn.run("app.main:app", host="0.0.0.0", port=port, log_level="info")
    finally:
        sync_engine.stop()

if __name__ == "__main__":
    main()
