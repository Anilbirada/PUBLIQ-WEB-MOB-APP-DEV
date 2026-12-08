# 11. FINAL REGRESSION REPORT (Branch `qa/commercial-product-readiness`, 2026-12-08)

## Executed Suites
- `cd backend; pytest -q --tb=short` (Task `task-12584`): **99 passed, 0 failed in 38.69s** across all test suites.
- `pytest tests/test_commercial_readiness_e2e.py tests/test_publiq_3_enterprise_e2e.py -v` (`task-12577`): **8 passed, 0 failed** in `11.52s`.
- `cmd /c "cd frontend && npx tsc --noEmit"`: **0 errors** (Exit code 0).
- `cmd /c "cd mobile && npx tsc --noEmit"`: **0 errors** (Exit code 0).
- `cmd /c "cd frontend && npm run build"` (`task-12569`): **Exit code 0** (44/44 static pages + dynamic routes built).
