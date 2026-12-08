# 1. INITIAL FEATURE AUDIT (Baseline Commit `fed5fb4e` — 2026-12-08)

## Scope & Methodology
Inspected `backend/app/models/__init__.py`, `backend/app/models/enterprise_v3.py`, `backend/app/api/v1/router.py`, `backend/app/core/security.py`, `auth.py`, `waiter.py`, `enterprise_*.py`, `saas_platform.py`, `frontend/src/app/*`, and `mobile/src/*`.

## Module-by-Module Inventory
- **Authentication & User Management:** `auth.py`, `waiter.py`, `security.py`, `customers.py` (Login, OTP, Refresh rotation, Password reset, RBAC). *Gap found in baseline:* alias/guest shortcuts (`admin`, `guest`) and `require_outlet_access` missing-outlet-context bypass.
- **Customer App & QR Management:** `/menu`, `/cart`, `/checkout`, `/track`, `/account`, `/reservations`, `qr_sessions.py`, `qr_service.py`.
- **Waiter Portal (Web + Mobile):** `/waiter`, `mobile/src/`, `waiter.py` (7-stage floor plan, manual POS, QR approvals, table shift, dual-dept GST invoicing, consolidated dining session).
- **POS, KDS & Printers:** `admin_pos.py`, `admin_operations.py`, `enterprise_pos_kds.py`, `/admin/pos`, `/admin/kot`, `/admin/bar`, `/admin/enterprise`.
- **Bar, Inventory, Recipes & Procurement:** `admin_inventory.py`, `enterprise_inventory_erp.py`, `/admin/inventory/*`, `/admin/recipes`, `/admin/suppliers`.
- **CRM, Loyalty, Aggregators, WhatsApp, Tally:** `customers.py`, `enterprise_crm_integrations.py`.
- **Reporting, Multi-Outlet & AI BI:** `admin_bi.py`, `admin_reports.py`, `enterprise_erp_intelligence.py` (84-report catalog).
- **Commercial SaaS:** `saas_platform.py`, `/onboarding`, `/admin/platform`.
