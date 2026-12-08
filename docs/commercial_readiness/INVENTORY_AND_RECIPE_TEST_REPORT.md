# 7. INVENTORY, BAR, AND RECIPE TEST REPORT

## Verified Workflows (`test_publiq_3_enterprise_e2e.py::test_v3_04`, `test_commercial_readiness_e2e.py::test_phase8_scenario3`)
- **Automated Bar Inventory:** 30ml / 60ml / custom pour deduction, automatic opening of sealed bottles when `open_bottle_remaining_ml` is insufficient, `BarPourEvent` + `LiquorTransaction` ledger, and duplicate pour prevention via `idempotency_key`.
- **Inventory Batches (FIFO / FEFO):** Batch receipt (`POST /api/v1/enterprise/inventory/batches`) with expiry dates, `StockMovement` ledger, and low-stock/expiry alerts (`/inventory/alerts`).
- **Recipe Engineering:** Recipe CRUD, idempotent automatic raw-material deduction on order (`POST /api/v1/enterprise/recipes/auto-deduct/{order_id}`), duplicate deduction skipping, and full reversal on cancellation/refund (`/recipes/reverse/{order_id}`).
- **Procurement:** Purchase Requisition -> Manager Approval -> GRN Stock Receipt -> Vendor Payment -> Supplier Ledger outstanding balance calculation (`3200 - 2000 = 1200`).
