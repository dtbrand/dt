# DT Brand's & Jai Hanuman Tex — Dual-Runtime B2B & Wholesale E-Commerce

A unified PHP 8.2 / MySQL and Cloudflare Workers / D1 commerce platform powering
the retail storefront, wholesale / reseller / retailer B2B portals, admin console,
WhatsApp CRM, and Razorpay / Cashfree / shipping webhook handlers out of one repository.

---

## Architecture at a Glance

| Concern         | Where it lives                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Storefront      | `/index.php`, `/shop.php`, `/product.php`, `/wholesale.php`, `/reseller.php`, `/retailer.php`                                              |
| Account & cart  | `/account.php`, `/cart.php`, `/wishlist.php`, `/checkout.php`                                                                              |
| Admin console   | `/admin/` (session + CSRF guarded via `/admin/includes/adminguard.php`)                                                                    |
| PHP REST API    | `/api/*.php` (admin writes & sensitive reads guarded by `/api/_guard.php`)                                                                 |
| Domain engines  | `/src/` (`ProductCatalog`, `OrderManager`, `CustomerManager`, `Auth`, `PricingCalculator`, `DiscountEngine`, `Database`, `PaymentManager`) |
| Cloudflare Edge | `/cloudflare/` (`worker.js`, `lib/api-handlers.js`, `admin-edge-bridge.js`, `schema.sql`, `export-*.php`)                                  |
| Configuration   | `/config/*.php` + `/.env` (never commit secrets or `.env`)                                                                                 |
| Schema & Seeds  | `/database/migrations/*.sql`, `/database/migrate.php`, `/database/seeders/DatabaseSeeder.php`, `/database/seeds/demo_fixtures.sql`         |
| Webhooks        | `/api/webhooks/{razorpay,cashfree,delhivery,bluedart,tci,whatsapp}.php`                                                                    |
| Static assets   | `/assets/{css,js,images}`                                                                                                                  |
| Health checks   | `/api/db_health.php`, `/api/health.php`, `/health.php`                                                                                     |

---

## Channels & Access Rules

- **Retail** — public storefront (`/shop.php`, `/product.php`), prices from `products.retail_price`. Retail registration activates immediately (`status = 'active'`).
- **Wholesale** — `/wholesale.php`, prices from `products.wholesale_price`, requires an admin-approved `customers` account (`type = 'wholesale'`, `status = 'active'`). Self-registered B2B accounts start `status = 'pending'`.
- **Reseller** — `/reseller.php`, prices from `products.reseller_price`, requires an approved `customers` row (`type = 'reseller'`, `status = 'active'`).
- **Retailer** — `/retailer.php`, MOQ and full-set lot validation, requires an approved `customers` row (`type = 'retailer'`, `status = 'active'`).
- **WhatsApp** — official concierge contact on `+91 70463 63528` (`917046363528`), handled through `/api/whatsapp.php`.

Pricing tier, coupon discounts, GST, and shipping charges are **always resolved server-side** from the authenticated session and database records; client-submitted prices or channels are ignored.

---

## Deployment & Migrations

### Hostinger PHP / MySQL

1. Provision PHP 8.2+ and MySQL 8.0+ with `.env` populated from `.env.example` (set `DB_HOST`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, payment secrets, and `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` if seeding an initial operator).
2. Run migrations strictly in sequential order with advisory lock and SHA-256 checksum verification:

```bash
php database/migrate.php --run
```

3. Production migrations only create schema, permissions, feature flags, and baseline lookup settings. Sample reviews/orders/returns are separated in `/database/seeds/demo_fixtures.sql` and should **never** be loaded into production.

### Cloudflare Workers & D1

- Schema lives in `/cloudflare/schema.sql`; admin/page exports and asset manifests are rebuilt cleanly via `/cloudflare/export-admin.php`, `/cloudflare/export-pages.php`, and `/cloudflare/prepare-assets.mjs`.

---

## Local Development & Verification

```bash
git clone https://github.com/dtbrand/dt.git
cd dt
cp .env.example .env
composer install
npm install
php scripts/lint-all.php
php tests/test_unit_p0_security.php
php tests/test_unit_p1_zero_fake_admin.php
```

---

## Security & Truthfulness Guarantees

- Admin views and API mutations enforce authenticated admin sessions and CSRF tokens (`dt_api_require_admin()` + `dt_api_require_csrf()`).
- When a database connection or external gateway is unavailable or unconfigured, endpoints fail closed (`HTTP 503` / `422`) or return honest empty states (`[]` / `0`) rather than synthetic orders, reviews, metrics, or latencies.
- `.htaccess` denies public HTTP access to `vendor/`, `config/`, `database/`, `src/`, `tests/`, `scripts/`, `docs/`, `.env*`, and executable scripts inside `assets/images/uploads/`.

---

## License

Proprietary — DT Brand's & Jai Hanuman Tex. All rights reserved.
