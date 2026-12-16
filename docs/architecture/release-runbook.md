# Release & Rollback Runbook (`fix/v11-audit-remediation` -> `main`)

**Status:** Owner confirmed `DT-001` credential rotation and authorized local `main` merge; `wrangler.jsonc` `ORIGIN_URL` kept untouched until custom origin domain is finalized, and GitHub push / live deploy remain held pending explicit cutover command per [owner-decisions.md](../audit/owner-decisions.md) (`A4`).

---

## 1. Pre-Merge & Secret Rotation Checklist (`DT-001`)

Before merging `fix/v11-audit-remediation` into `main` or deploying to Hostinger / Cloudflare:

1. **Rotate previously tracked credentials:**
   - MySQL database user password on Hostinger hPanel.
   - Hostinger FTP password and SSH keys (keep outside Git; inject via `.env` or secret manager only).
   - Default/seed admin credentials for `users` (`admin@...`) and any previously committed verify/webhook tokens.
   - Generate fresh production `SESSION_SECRET` / `CSRF_SECRET` values in Cloudflare Worker secrets (`npx wrangler secret put ...`).
2. **Confirm commercial rules & provider keys with owner (`Section 14` / `U18`):**
   - Confirm GST exclusivity/HSN slabs, shipping zone rates, COD pincode eligibility limits, and return/refund inspection rules.
   - Provision approved sandbox/live keys (Razorpay, Cashfree, Meta WhatsApp Cloud API + App Secret, Delhivery/BlueDart/TCI, SMTP/SMS, AI provider keys).
3. **Verify backup before live DB cutover:**
   - Export pre-release MySQL dump (`mysqldump`) and D1 backup (`npx wrangler d1 export dt-brands-db --remote --output=pre_release_backup.sql`).

---

## 2. Database Migration & Parity Commands

### Hostinger MySQL Origin

```bash
# Preview pending migrations without mutating schema
php database/migrate.php --status

# Acquire advisory lock, apply validated migrations, and persist SHA-256 checksums
php database/migrate.php --run
```

### Cloudflare Worker & D1

```bash
# 1. Regenerate static templates & asset bundle
php cloudflare/export-pages.php
php cloudflare/export-admin.php
node cloudflare/prepare-assets.mjs

# 2. Apply idempotent D1 parity schema
npx wrangler d1 execute dt-brands-db --remote --file=cloudflare/schema.sql

# 3. Deploy Worker & Assets cleanly
npx wrangler deploy
```

---

## 3. Post-Deploy Verification & Rollback Triggers

1. Verify `GET /api/health.php` returns HTTP `200` cleanly without disclosing internal SKU counts or DB credentials when unauthenticated.
2. Verify guest `GET /api/products.php` omits non-null `wholesale_price` / `reseller_price` / `full_set_*` prices (`DT-014` / `DT-054`).
3. Verify unauthenticated `GET /api/support.php` and `GET /api/ai.php?action=overview` return HTTP `401`.
4. Verify signed-in admin flows (`/admin/customers/support.php`, `/admin/cms/customizer.php`, `/admin/system/auto-audit.php`, `/admin/marketing/audit.php`).
5. **Rollback Trigger:** If any P0 auth/payment/webhook regression or `5xx` spike appears:
   - Revert Cloudflare Worker (`npx wrangler rollback`) and restore pre-release git commit on `main`.
   - Restore MySQL / D1 from the pre-cutover snapshot taken in Step 1.3.
