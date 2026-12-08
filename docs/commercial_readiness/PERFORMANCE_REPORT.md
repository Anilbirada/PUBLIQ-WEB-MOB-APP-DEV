# 12. PERFORMANCE REPORT

## Verified Benchmarks
- `test_menu_catalog_latency`: `< 2.50s` (full catalog with variants).
- `test_category_listing_latency`: `< 1.50s`.
- `test_waiter_dashboard_latency`: `< 0.35s`.
- `test_waiter_tables_latency`: `< 0.35s` (N+1 queries eliminated via batched active order + item loading in `waiter.py`).
- `test_burst_request_throughput`: 30 sequential `/api/v1/menu` requests `< 2.0s` avg.
- `test_v3_05`: `GET /api/v1/enterprise/reports/run/SALES_DAILY` `< 500ms`.
