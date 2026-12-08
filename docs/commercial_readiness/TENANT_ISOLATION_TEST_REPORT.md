# 4. TENANT & OUTLET ISOLATION TEST REPORT

## Scope
Tested with 3 independent newly onboarded restaurants in `backend/tests/test_commercial_readiness_e2e.py` (`test_phase3_and_phase6_three_tenants_isolation_and_all_84_reports`) and `backend/tests/test_saas_commercial_e2e.py`:
1. **Bengaluru Bistro** (Restaurant A)
2. **Mysuru Cafe** (Restaurant B)
3. **Hyderabad Bar** (Restaurant C)

## Verified Scenarios
- Restaurant A reading/updating Restaurant B settings (`GET/PUT /api/v1/saas/settings/{rest_b}`) -> **403 Forbidden**
- Restaurant A reading Restaurant B operational summary (`GET /api/v1/saas/tenants/{rest_b}/summary`) -> **403 Forbidden**
- Cashier in Outlet A querying Outlet B bar analytics (`GET /api/v1/enterprise/bar/analytics?outlet_id={outlet_b}`) -> **403 Forbidden**
- Staff token missing `outlet_id` attempting to query Outlet A -> **403 Forbidden**
- Platform Admin querying tenant operational summary without auditable support flow -> **403 Forbidden**
- Financial report isolation: Restaurant A has ₹1050 paid revenue + ₹200 expense; Restaurant C shows **₹0.00 revenue and ₹0.00 expense** across all `SALES_*`, `FIN_*`, `GST_*` reports.
