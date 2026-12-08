# 5. API–FRONTEND INTEGRATION REPORT

| Module | Backend Router | Frontend Route(s) | Status |
|---|---|---|---|
| Self-Service Onboarding | `/api/v1/saas/onboarding/register` | `/onboarding` | Connected & Verified |
| Platform Super-Admin | `/api/v1/saas/platform/*` | `/admin/platform` | Connected & Verified |
| Enterprise ERP Hub | `/api/v1/enterprise/*` | `/admin/enterprise` | Connected (AI BI, 84 Reports + CSV, Coupons, Held Bills, KDS Stations, Printers, Bar/Inventory Alerts, Aggregators, Tally, Multi-Outlet) |
| Waiter Portal & Mobile | `/api/v1/waiter/*` | `/waiter`, `mobile/src/*` | Connected & Verified |
| Customer Ordering | `/api/v1/menu`, `cart`, `orders`, `customers` | `/menu`, `/cart`, `/checkout`, `/track`, `/account` | Connected & Verified |
| KDS & Bar Display | `/api/v1/admin/operations/*`, `/api/v1/enterprise/kds/*` | `/admin/kot`, `/admin/bar` | Connected & Verified |
