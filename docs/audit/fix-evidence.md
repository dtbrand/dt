# Phase 1 Remediation Fix Evidence Ledger

**Review Branch:** `fix/v11-audit-remediation` (from `main` @ `4fbc72e7f6b2245205411620e396073cad810bdb`)  
**Audit Baseline:** `DT_BRAND_ULTIMATE_AI_ENTERPRISE_MASTER_V11_ALL_IN_ONE.md` (`DT-001`–`DT-072`)  
**Owner Decisions:** `docs/audit/owner-decisions.md` (`A1`–`A4`)

---

## Summary Status

- **P0 Findings (25 items):** `24 FIXED`, `1 PARTIAL` (`DT-001` — tracked secrets & deployment archive scrubbed on branch; live password/key rotation requires owner execution approval per `A4`).
- **P1 Findings (45 items):** `45 FIXED` across both runtimes (**PHP/MySQL** and **Cloudflare Worker/D1**), migrations/seeds, CI gates, and static Cloudflare asset exports.
- **P2 Findings (2 items):** `2 OPEN` (`DT-028` legacy header/footer naming, `DT-051` AI string templates in `admin/catalogue/assets/js/catalogue.js`) — deferred cleanly to **Phase 2 (`V5–V11`)** per `A3`.

---

## Verified Changes by Area

### 1. Security, Auth, Guards, CORS/CSRF, Exports (`DT-001`, `DT-002`, `DT-007`–`DT-009`, `DT-011`, `DT-025`, `DT-029`, `DT-030`, `DT-037`, `DT-045`, `DT-047`, `DT-067`, `DT-068`, `DT-069`, `DT-071`)

- **Credentials & Tracking (`DT-001`, `DT-025`):** Deleted `.installed` and `DT_Brand_Deployment_20260907_035202.zip` from Git working tree (listed in `.gitignore`). `.htaccess` denies `Shared/`, `cloudflare/`, `admin/(?:.*/)?components/`, `.installed`, `*.zip`, and `^install\.php$`; `install.php` returns HTTP `403` unconditionally.
- **RateLimiter & Auth (`DT-067`, `DT-011`, `DT-037`, `A2`):** `src/RateLimiter.php` resolves under `DTBrand\RateLimiter` and global `RateLimiter` for `api/auth/index.php`. Self-registered retail buyers activate immediately (`status = 'active'`); self-registered B2B buyers (`wholesale`, `retailer`, `reseller`) start in `status = 'pending'` without issuing an active session cookie until admin approval. Password reset tokens are stored as 64-char SHA-256 hashes, identity-bound, single-use, and fail closed when DB is offline.
- **CORS, CSRF, Admin Guards & Info Leaks (`DT-007`, `DT-008`, `DT-029`, `DT-030`, `DT-045`, `DT-047`, `DT-069`, `DT-071`):**
  - Wildcard `*.workers.dev` origin reflection rejected; official `https://dt.gkv906128.workers.dev` allowlisted.
  - `api/audit.php` and `api/admin_security.php` reject unauthenticated CSV exports with `401` before streaming.
  - `AdminSecurityManager`, `dt_api_require_customer`, `Auth::canAccessOrder`, `api/settings.php`, `api/customers.php`, `api/notifications.php`, `api/developer.php`, and `api/whatsapp.php` fail closed (`401`/`403`/`503`) outside mock mode and enforce CSRF on mutations (`405` on GET mutations where applicable).
  - `api/db_audit.php` blocks `GET ?clean=1` (`403`); `api/db_optimize.php` enforces `POST` + CSRF (`405` on GET); `SystemManager::optimizeTables` rejects malformed table identifiers.
  - Anonymous `api/health.php`, `/_worker/health`, and Worker `/api/health.php` withhold internal SKU counts and DB driver telemetry.
- **Uploads & Media Security (`DT-035`, `DT-036`, `DT-068`):** `api/brands.php` and Worker upload handlers reject disguised PHP/SVG payloads (`415`); `/assets/images/brands/.htaccess` blocks script execution; Worker `/media/*` serves non-raster MIME types with `content-disposition: attachment` and sandbox CSP; `api/download_product_media.php` enforces `realpath` `/assets/` containment, TLS peer verification, private/loopback IP blocking, draft gating (`404`), and Full Set trade gating (`403`).

### 2. Commerce, Cart/MCQ, Orders, Payments & Webhooks (`DT-003`–`DT-006`, `DT-010`, `DT-012`–`DT-015`, `DT-027`, `DT-031`–`DT-034`, `DT-043`, `DT-044`, `DT-048`, `DT-053`–`DT-055`, `DT-072`)

- **Full Set & MCQ Integrity (`DT-012`, `DT-013`, `A2`):** `src/CartManager.php` and `cloudflare/lib/api-handlers.js` (`validateAndPriceCartOrOrderItems` + `/api/cart.php` CRUD) ignore client `lot_type=full_set` overrides on single-piece products, reject non-existent variants without falling back to aggregate stock, and block Full Set / MCQ orders when any assortment variant is inactive or short on stock.
- **Role Pricing & Edge HTML Hygiene (`DT-014`, `DT-054`):** `ProductCatalog::maskRolePrices()` and `cloudflare/lib/utils.js` null out trade/retail/margin fields across unauthorized roles and sort after masking. `wholesale.php`, `retailer.php`, and `reseller.php` serve empty catalog arrays to unauthenticated guests. All 23 rebuilt templates under `cloudflare/pages/*.html` verified `0` leaked trade/cost prices (`DT054_SCANNED_COUNT=23`).
- **Checkout, Orders & Coupons (`DT-015`, `DT-031`–`DT-034`, `DT-055`):** `api/orders.php` routes public checkout through `CheckoutManager`; `OrderManager::createOrder` enforces atomic stock rollback (`success=false`, `id=0` on insufficiency), enforces coupon redemption limits (`usage_limit`), and fails closed offline; `assets/js/modals.js` no longer fabricates client `DT-ORD-*` confirmation or clears cart on network error.
- **Payments, UPI Status & Webhooks (`DT-003`–`DT-006`, `DT-010`, `DT-027`, `DT-048`, `DT-072`):** `api/payment/create_order.php`, `api/payment/verify.php`, `api/payments.php`, and Worker payment handlers derive payable amounts strictly from persisted DB orders owned by the caller, reject cross-order Razorpay signature replays, enforce transactional idempotent stock decrement in `PaymentManager::markOrderPaidAndAdjustStock()`, keep `api/payments/upi_status.php` strictly read-only on `GET`, gate `api/payment/test_webhook.php` with `403` in production, mask gateway secrets in config/responses, and fail closed (`503` / `WEBHOOK_SECRET_NOT_CONFIGURED`) when WhatsApp/Delhivery/BlueDart/TCI secrets are unset.

### 3. Zero-Fake Admin, Route Parity, Inventory & Catalogue UI (`DT-016`–`DT-020`, `DT-038`–`DT-042`, `DT-046`, `DT-049`, `DT-050`, `DT-052`, `DT-056`–`DT-066`, `DT-070`)

- **Managers & APIs (`DT-038`–`DT-042`, `DT-046`, `DT-049`, `DT-050`, `DT-070`):**
  - `src/ReportManager.php`, `src/IntegrationManager.php`, `src/ReviewManager.php`, `src/NotificationManager.php`, `src/DeveloperManager.php`, and `src/SystemManager.php` strip offline sample fixtures (`1485200`/`342`, `Priya Sharma`, `38`/`99.8`, `msg_dt_*`, fake `100` health / `200 OK` / random latency, `u602484543_demodt121`), work across both SQLite and MySQL, return honest `EMPTY`/`UNCONFIGURED`/`UNAVAILABLE` states, and exclude `key_hash` from API key listings.
  - `api/inventory_ledger.php`, `api/auth.php?action=me`, `api/orders.php` (`save_notes`, `update_address`, `return_update` with `404` on missing IDs), `api/coupons.php`, `api/shipping.php` (`track` auth/phone binding, zone-based rates, min `0.1` kg clamp), and `api/whatsapp.php` (`studio`, `save_template`, `leads_list`, `update_lead_status`, `broadcast` outbox persistence to `notification_logs`/`notifications_log`) provide dual-runtime contract parity.
- **Inventory & Catalogue Admin UI (`DT-043`, `DT-052`, `DT-056`–`DT-059`, `DT-063`–`DT-066`):**
  - `admin/inventory/stock-in.php`, `adjustment.php`, `stock-out.php`, and `low-stock.php` validate quantities, query `inventory_ledger`, send CSRF headers, verify `res.ok && data.success` before updating DOM/toasts, and fix `low-stock.php` `reorderAllCritical()` (`data-restock-*` selector + accurate inward restock labeling).
  - `admin/catalogue/banners/reorder.php`, `admin/catalogue/categories/reorder.php`, `admin/catalogue/subcategories/reorder.php`, `admin/catalogue/components/seo-panel.php`, `merchandising-panel.php`, `banner-manager.php`, and `admin/catalogue/assets/js/{categories,collections,navigation,catalogue}.js` verify HTTP `ok && res.success` + `X-CSRF-Token` before showing saved toasts.
  - `admin/orders/assets/js/{order-status,order-view}.js` and `order-address.php` remove hardcoded `VRL-99821`/`DTB-001620`/fake Surat fallbacks; `adminheader.php` awaits async CacheStorage cleanup; `admin/index.php` removes static `'All Systems Nominal'` / `'99.98% Deliverability'` copy and broken `/admin/reviews/view.php` / `Shared/Asset/` paths.

### 4. Database Parity, Migrations, Seeds & CI Gates (`DT-021`–`DT-024`, `DT-026`)

- `database/migrate.php` persists SHA-256 migration checksums, acquires MySQL advisory lock (`GET_LOCK`/`RELEASE_LOCK`), and halts immediately on SQL error or `CHECKSUM_MISMATCH`.
- Runtime DDL (`CREATE`/`ALTER`/`INSERT` on request) removed from `src/CartManager.php`, `src/ReviewManager.php`, `src/DeveloperManager.php`, `api/_b2b_helpers.php`, and `admin/cms/index.php`.
- `database/migrations/2026_09_18_000001_schema_parity_and_audit_cleanup.sql` and `cloudflare/schema.sql` align billing fields, `returns.qc_status`/`notes`, `cart_items.{variant_id,lot_type}`, `personal_links`, `support_tickets`, `review_audit_logs`, developer/webhook/queue tables, and clean unconfigured integration/carrier defaults.
- Sample demo orders/reviews moved out of production migrations into opt-in `database/seeds/demo_fixtures.sql`; `database/seeders/DatabaseSeeder.php` requires `ADMIN_SEED_EMAIL`/`ADMIN_SEED_PASSWORD` env vars instead of hardcoded credentials.
- `.github/workflows/ci.yml` removes `|| true` error masks, adds `pdo_sqlite`, Worker syntax verification (`lint:worker`), and the P0/P1 PHP suites. `composer.json`, `package.json`, `README.md`, and `ARCHITECTURE.md` reflect `dt-brands-shop` and dual-runtime rules.

---

## Observed Post-Edit Verification Results

### Static Lints, Formatting & Cloudflare Rebuild

| Check                      | Scope                                                                    | Result                                                                                      |
| -------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `php scripts/lint-all.php` | All 587 PHP files                                                        | **587 scanned, 0 syntax errors** (exit `0`)                                                 |
| `npm run format:check`     | Workspace JS/JSON/CSS/MD/YML/YAML                                        | **All matched files formatted** (exit `0`)                                                  |
| `npm run lint:js`          | ESLint (`assets/js`, `Shared`, `admin`)                                  | **0 errors, 0 warnings** (exit `0`)                                                         |
| `npm run lint:css`         | Stylelint (`assets/css`, `Shared`, `admin`)                              | **0 errors** (exit `0`)                                                                     |
| `npm run lint:worker`      | `node --check` on `worker.js`, `api-handlers.js`, `admin-edge-bridge.js` | **Passed** (exit `0`)                                                                       |
| Cloudflare rebuild scripts | `export-pages.php`, `export-admin.php`, `prepare-assets.mjs`             | **23 pages + 233 admin templates rebuilt** (`DT054` scan across 23 HTML files: **0 leaks**) |

### Targeted P0 / P1 / Security Suites (Post-Edit Observed Runs)

| Suite                                  | Command                                         | Result                                                                      |
| -------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------- |
| P0 Security & Auth Parity              | `php tests/test_unit_p0_security.php`           | **30 PASSED / 0 FAILED** (exit `0`)                                         |
| P0 Commerce, Orders & Payments         | `php tests/test_unit_p0_commerce_payment.php`   | **22 PASSED / 0 FAILED** (exit `0`)                                         |
| P0 Uploads, SSRF, Settings & Inventory | `php tests/test_unit_p0_uploads_ssrf_admin.php` | **35 PASSED, 0 FAILED** (exit `0`)                                          |
| P1 Commerce, Cart & Role Parity        | `php tests/test_unit_p1_commerce_parity.php`    | **21 PASSED, 0 FAILED** (exit `0`)                                          |
| P1 Routes, Orders, RMA & Parity        | `php tests/test_unit_p1_routes_and_orders.php`  | **25 PASSED, 0 FAILED** (exit `0`)                                          |
| P1 Zero-Fake Admin & Hygiene           | `php tests/test_unit_p1_zero_fake_admin.php`    | **20 PASSED, 0 FAILED** (exit `0`)                                          |
| P1 Migrations, Seeds, CI & Metadata    | `php tests/test_unit_p1_migrations_and_ci.php`  | **9 PASSED, 0 FAILED** (exit `0`)                                           |
| B2B IDOR & Authorization               | `php tests/test_b2b_api_security.php`           | **100% PASS** (exit `0`)                                                    |
| Admin RBAC Security                    | `php tests/test_unit_admin_security.php`        | **92 PASSED, 0 FAILED** (exit `0`)                                          |
| Referer Spoof Guard                    | `php tests/test_guard_security.php`             | **PASS (SECURE)** (exit `0`)                                                |
| WhatsApp Broadcast Outbox (Scratch)    | `php .../scratch/verify_wa_outbox.php`          | **PASS (`outbox_logged=1`, row written to `notification_logs`)** (exit `0`) |

### Legacy Regression Suites Run (Passing vs Pre-Remediation Mock Expectations)

- **Passed (exit `0`):**
  - `tests/test_unit_coupons_and_discounts.php`: **26 Passed, 0 Failed**
  - `tests/test_unit_payment_admin.php`: **All Section 28 Payment Admin tests passed**
  - `tests/test_unit_inventory_ledger.php`: **16 Passed, 0 Failed**
  - `tests/test_unit_customer_management.php`: **30 Passed, 0 Failed**
  - `tests/test_unit_database_money_price_history.php`: **48 Passed, 0 Failed**
  - `tests/test_unit_shipping_admin.php`: **49 PASSED, 0 FAILED**
  - `tests/test_unit_audit_admin.php`: **103 PASSED, 0 FAILED**
  - `tests/test_unit_content_marketing_admin.php`: **71 / 71 PASSED**
  - `tests/test_unit_components_library.php`: **42 Passed, 0 Failed**
- **Failed against pre-remediation mock/legacy expectations (not suppressed):**
  - `tests/test_unit_reviews_admin.php` (`EXIT=255`), `tests/test_unit_notifications_admin.php`, `tests/test_unit_integrations_admin.php`, `tests/test_unit_developer_admin.php` (`EXIT=255`), `tests/test_unit_reports_admin.php` (`84 PASSED, 59 FAILED`): these legacy suites assert fake offline fixture data (`Priya Sharma` reviews, fake queue/API-key/diagnostic records, fake revenue KPIs when DB is unavailable, or placeholder `DB_PASSWORD` `REDACTED` output without `.env`).
  - `tests/test_unit_cart_checkout_stock_safety.php` (`Passed: 26 | Failed: 2 | Total: 28`): Tests 23–24 failed offline because `OrderManager::createOrder` no longer simulates in-memory orders when DB is offline (`DT-033`/`DT-034`).
  - `tests/test_unit_api_security_headers_uploads.php` (`18 PASSED / 20 TOTAL`): `Sec58.1` failed because anonymous `api/health.php` no longer discloses subsystem internals (`DT-069`).
  - `tests/test_unit_security_auth_csrf_idor.php` (`15 PASSED / 16 TOTAL`): `Sec52.1` failed because `install.php` now returns `403` unconditionally instead of keeping conditional runtime installer variables.
  - `tests/test_unit_pricing.php` (`67 Passed, 2 Failed`): expects `full_set_retailer_sale_price = 50` and `full_set_wholesale_sale_price = 60` to subtract from base full-set price (`550 - 50 = 500`), whereas `ProductCatalog::resolvePrice` treats role sale fields as explicit final prices (`50`, `60`), consistent with `customer_sale_price`/`wholesale_sale_price`.
- **Not run locally (environment constraints per `docs/audit/owner-decisions.md`):**
  - `vendor/bin/phpunit` (`HAS_PHPUNIT=False`, `composer` absent) and live MySQL integration tests (`mysql` absent locally).
  - Local `wrangler dev` / `playwright test` against local branch (`WRANGLER_LOCAL=false`; `playwright.config.js` targets live `https://dt.gkv906128.workers.dev`, untouched by design per `A4`).

---

## Release & Phase 2 Gate Checklist

- **Awaiting Owner Decision / Execution:**
  1. Rotate previously tracked DB/FTP/admin/verify credentials (`DT-001`).
  2. Approve merging `fix/v11-audit-remediation` into `main`, deploying Worker/D1 + Hostinger PHP/MySQL, and running live migration `php database/migrate.php --run`.
  3. Approve transition to **Phase 2 (`V5–V11` + `P2` items `DT-028`, `DT-051`)**.
