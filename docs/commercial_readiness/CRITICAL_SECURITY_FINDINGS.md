# 3. CRITICAL SECURITY FINDINGS & REMEDIATION

| ID | Severity | Finding | Remediation Applied (`qa/commercial-product-readiness`) |
|---|---|---|---|
| **SEC-001** | P0 | `auth.py` `universal-login` allowed `admin`/`super_admin`/`waiter`/`guest` alias shortcuts and guest password bypasses even when `ENVIRONMENT=production`. | Gated all alias/guest/PIN shortcuts strictly behind `settings.ENVIRONMENT != "production"`; production requires valid DB `Employee` record + bcrypt/PIN match. |
| **SEC-002** | P0 | `waiter.py` `waiter_login` auto-reactivated deactivated employees (`is_active = False -> True`) and auto-provisioned standard PINs (`6666`, `9999`, etc.). | Removed auto-reactivation (now returns `403 Forbidden` for deactivated accounts); gated dev PIN auto-provisioning behind `ENVIRONMENT != "production"`. |
| **SEC-003** | P0 | `security.py` `require_outlet_access()` returned silently when `target_outlet_id` or `outlet_id` claim was missing. | Hardened `require_outlet_access()` to return `403` when a restricted staff token lacks `outlet_id` or targets a mismatched outlet. |
| **SEC-004** | P1 | `saas_platform.py` assigned shared default PIN `"9999"` to newly onboarded restaurant owners. | Replaced shared default with cryptographically random 4-digit PIN (`secrets.randbelow(9000) + 1000`). |
| **SEC-005** | P1 | Refresh token rotation, OTP rate limiting, and `otp_debug` gating. | Verified `/auth/refresh` JTI revocation, `/customers/send-otp` sliding-window rate limit, and `otp_debug` suppression in production. |
