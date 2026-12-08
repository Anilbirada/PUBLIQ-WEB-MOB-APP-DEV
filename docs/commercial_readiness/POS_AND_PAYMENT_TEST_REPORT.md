# 6. POS AND PAYMENT TEST REPORT

## Verified Workflows (`test_publiq_3_enterprise_e2e.py::test_v3_02`, `test_order_persistence_e2e.py`, `test_waiter_api.py`)
- Tax configuration retrieval & creation (`GET/POST /api/v1/enterprise/pos/tax-config`).
- Coupon creation & discount validation (`POST /api/v1/enterprise/pos/coupons`, `/validate`).
- Bill hold & resume (`POST /api/v1/enterprise/pos/bills/hold`, `/{id}/resume`).
- Split & partial payments (`POST /api/v1/enterprise/pos/payments/record`) with idempotency-key duplicate prevention and overpayment blocking.
- Manager-approved bill cancellations and refunds (`POST /api/v1/enterprise/pos/bills/cancel`, `/refund`) — Cashiers rejected (`403`), Managers authorized (`200`) with `AuditLog` trail.
- Consolidated multi-customer table billing, dual-department GST invoicing, and strict table release protection (`400` if unpaid orders exist).
