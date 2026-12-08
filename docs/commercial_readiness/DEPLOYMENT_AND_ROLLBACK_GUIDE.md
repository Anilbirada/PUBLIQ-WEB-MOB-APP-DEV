# 15. DEPLOYMENT AND ROLLBACK GUIDE

## 1. Environment Configuration (Production)
Set on Render / Docker host:
- `ENVIRONMENT=production`
- `SECRET_KEY=<64-char-cryptographic-random>`
- `QR_TOKEN_SALT=<64-char-cryptographic-random>`
- `DATABASE_URL=<postgresql-16-url>`
- `WEB_BASE_URL=https://publiq-frontend.onrender.com`
- `API_BASE_URL=https://publiq-backend-5oyh.onrender.com`
- Optional live integrations: `ZOMATO_WEBHOOK_SECRET`, `SWIGGY_WEBHOOK_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`.

## 2. Safe Migration & Deployment Steps
1. Merge `qa/commercial-product-readiness` into `main` after review.
2. Take a PostgreSQL backup before deploy: `pg_dump "$DATABASE_URL" -Fc -f publiq_pre_deploy.dump`.
3. Deploy Backend (`uvicorn app.main:app`) — `Base.metadata.create_all` and `run_safe_schema_migrations()` run non-destructively at startup.
4. Deploy Frontend (`npm run build && npm run start`).
5. Verify `/api/v1/health`, `/onboarding`, `/admin/enterprise`, `/admin/platform`.

## 3. Rollback Procedure
1. In Render Dashboard, trigger **Rollback to previous deploy** on `publiq-backend` and `publiq-frontend`.
2. If DB restore is needed: `pg_restore --clean --if-exists -d "$DATABASE_URL" publiq_pre_deploy.dump`.
