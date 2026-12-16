# DT Brand's & Jai Hanuman Tex — Owner Decisions & Environment Baseline

**Recorded:** 2026-12-16 (IST)  
**Review Branch:** `fix/v11-audit-remediation` (from `main` @ `4fbc72e7f6b2245205411620e396073cad810bdb`)

## Confirmed Owner Decisions (U18 / Section 14)

1. **Primary Production Runtime Authority:** Keep both runtimes aligned to one canonical contract (**Cloudflare Worker/D1 + Hostinger PHP/MySQL parity**), avoiding divergent schemas, endpoints, or business rules.
2. **B2B Onboarding & Full Set / MCQ Out-of-Stock Rule:** Require **admin/KYC approval** (`status = 'pending'`) for self-registered B2B roles (`wholesale`, `retailer`, `reseller`) instead of instant active privilege, and **block incomplete Full Set / MCQ** orders whenever any required assortment variant is inactive or out of stock.
3. **Execution Sequence:** Phased delivery starting with **Phase 1** (`P0` security/integrity + `P1` zero-fake admin/commerce/DB parity + tests & ledger), followed by **Phase 2** (`V5–V11`: WhatsApp CRM, Customizer, User/Admin AI Help, Daily AI Health & Repair).
4. **Branching, Secrets & Release Gates:** Develop and test on review branch `fix/v11-audit-remediation`; scrub hardcoded credentials and tracked deployment ZIP/install state from version control (use environment / Wrangler secrets); ask explicit owner approval before merging to `main`, running live Hostinger FTP deploy, rotating live credentials, or running live migrations/financial/messaging tests.

## Remaining Decisions Needed Before Production Release

- Confirm secret rotation timing for previously tracked DB/FTP/admin/verify credentials (`DT-001`).
- Confirm tax/GST exclusivity, shipping rate slabs, COD pincode eligibility limits, and return/refund inspection rules (`Section 6` / `Section 14`) before enabling live settlement changes.
- Confirm active third-party sandbox/production provider keys (Razorpay, Cashfree, Meta WhatsApp Cloud API, Delhivery/BlueDart/TCI, SMTP/SMS, AI provider keys & budget) via secret stores when activating Phase 2 connectors.

## Observed Local Toolchain Constraints

- **Available locally:** `PHP 8.5.10` (`pdo_mysql`, `pdo_sqlite`, `sqlite3`, `openssl`, `curl`, `mbstring`, `bcmath`), `Node v26.14.0`, `Wrangler 4.173.1`, Playwright, ESLint, Stylelint, Prettier.
- **Unavailable locally:** `composer`, `mysql` client/server, `phpunit` (`vendor/bin/phpunit` absent). PHP verification runs via standalone `php -l` and isolated `pdo_sqlite` / HTTP / CLI integration suites until a Composer/MySQL CI or staging container runs MySQL-specific suites.
