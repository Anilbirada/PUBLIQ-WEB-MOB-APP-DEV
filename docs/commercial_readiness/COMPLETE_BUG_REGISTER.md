# 9. COMPLETE BUG REGISTER (`qa/commercial-product-readiness`)

| Bug ID | Severity | Module | Description | Status |
|---|---|---|---|---|
| **BUG-CR-01** | P0 | Auth (`auth.py`) | `universal-login` alias shortcuts (`admin`, `waiter`, `guest`) and guest password bypasses were active without checking `ENVIRONMENT != "production"`. | **FIXED & VERIFIED** |
| **BUG-CR-02** | P0 | Auth (`waiter.py`) | `waiter_login` auto-reactivated deactivated employees (`is_active = False -> True`) and auto-provisioned standard PINs in production. | **FIXED & VERIFIED** |
| **BUG-CR-03** | P0 | Multi-Tenant (`security.py`) | `require_outlet_access()` silently returned when `outlet_id` or `target_outlet_id` was missing on restricted staff tokens. | **FIXED & VERIFIED** |
| **BUG-CR-04** | P1 | SaaS Onboarding (`saas_platform.py`) | Newly onboarded owners received shared default PIN `"9999"` when `pin_code` was omitted. | **FIXED & VERIFIED** |
| **BUG-CR-05** | P1 | WhatsApp (`enterprise_crm_integrations.py`) | `send_whatsapp_message` marked messages `SENT` whenever `WHATSAPP_ACCESS_TOKEN` was non-empty without calling Meta Graph API. | **FIXED & VERIFIED** |
| **BUG-CR-06** | P1 | Financial Reporting (`enterprise_erp_intelligence.py`) | `run_enterprise_report` summed `Expense.amount` across all outlets and included unpaid orders in `net_revenue`. | **FIXED & VERIFIED** |
| **BUG-CR-07** | P1 | Printers (`enterprise_pos_kds.py`) | Printer/job statuses used non-canonical `NOT_CONNECTED` / `FAILED_PRINTER_OFFLINE` instead of `CONFIGURED` / `FAILED`. | **FIXED & VERIFIED** |
