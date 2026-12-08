# 8. EXTERNAL INTEGRATION STATUS (HONEST CLASSIFICATION)

| Integration | Mode / Architecture | Live Status | Reason / Requirement |
|---|---|---|---|
| **Zomato Partner API** | Webhook HMAC verifier + duplicate `external_order_id` guard + menu sync adapter | **BLOCKED (Sandbox Tested)** | Requires Zomato Partner API credentials & `ZOMATO_WEBHOOK_SECRET`. |
| **Swiggy Partner API** | Webhook HMAC verifier + duplicate `external_order_id` guard + menu sync adapter | **BLOCKED (Sandbox Tested)** | Requires Swiggy Partner API credentials & `SWIGGY_WEBHOOK_SECRET`. |
| **WhatsApp Business** | Real Meta Graph API (`graph.facebook.com/v19.0/{phone_number_id}/messages`) + opt-in/opt-out consent ledger | **BLOCKED (Consent & Sandbox Tested)** | Requires live `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`. Never marks queued sandbox messages as `SENT`. |
| **Tally Accounting** | Sales/Purchase/Expense/Ledger voucher batch export with SHA-256 duplicate-export hash guard | **BLOCKED (Offline Export Tested)** | Requires configured live Tally XML server for online sync (`EXPORTED_OFFLINE` used until connected). |
| **Physical Thermal Printers** | Printer device registry & print-job queue with states `CONFIGURED`, `CONNECTED`, `PRINTING`, `PRINTED`, `FAILED`, `OFFLINE` | **BLOCKED (Offline Queue Tested)** | Requires physical ESC/POS network/Bluetooth/USB printer hardware attached. |
