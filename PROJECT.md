# Eco Film — Project Guide (for future improvements)

This document explains **what the project is, how it is built, where everything lives, and how to change it safely**.
Read it before modifying the code. For day-to-day commands see `README.md`; for showing the site to a client see `HOSTING.md`.

---

## 1. What the project is

An online shop + back-office for **Eco Film**, a packaging manufacturer/distributor (Tunisia, currency **TND**).

- **B2C**: anyone can browse, add to cart and order (cash on delivery), with or without an account.
- **B2B**: professional accounts (validated by an admin) get wholesale prices, per-customer negotiated prices,
  volume tiers, and can request **custom packaging quotations** (with logo / reference files).
- **Back-office** (French UI): products, categories, prices, stock, orders, quotations, customers, import/export, settings.
- **Languages**: French (default), Arabic (right-to-left), English.

The visual style uses the logo colours: green `#3D8A4C`, charcoal `#22282F`, off-white `#ECEDE7`, copper `#B9874F`.

---

## 2. Architecture

```
Browser ──► Angular app (frontend/)  ──/api/v1──►  FastAPI (backend/)  ──►  PostgreSQL (prod) / SQLite (local dev)
                                     ──/media──►   uploaded product images
```

| Layer | Technology | Folder |
|---|---|---|
| Frontend | Angular 22 — standalone components, signals, zoneless, SCSS | `frontend/` |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Pydantic 2 | `backend/` |
| Database migrations | Alembic | `backend/migrations/` |
| Auth | JWT (Bearer token) + Argon2 password hashing | `backend/app/core/security.py` |
| Deployment | Docker Compose: `db` (Postgres) + `backend` + `frontend` (nginx) | `docker-compose.yml` |
| Tests | Pytest (API), Vitest (Angular unit), Playwright (end-to-end) | `backend/tests/`, `frontend/src/**/*.spec.ts`, `frontend/e2e/` |

The frontend never computes trusted values. **Prices, MOQ, stock, permissions and order totals are always decided by the backend.**
The browser only sends "product X, packaging unit Y, quantity Z".

---

## 3. Folder map

```
mahdi project/
├── README.md               Setup, commands, business rules, import guide (French)
├── PROJECT.md              This file
├── HOSTING.md              Free ways to show the site to a client
├── docker-compose.yml      db + backend + frontend
├── .env.example            All configuration variables (copy to .env)
├── branding/logo.png       Logo (fiscal number removed)
├── backend/
│   ├── Dockerfile, docker-entrypoint.sh   (migrate → seed → run)
│   ├── requirements.txt / requirements-dev.txt
│   ├── alembic.ini, migrations/           Database schema history
│   ├── .env                               Local settings & secrets (never commit)
│   ├── dev.db                             Local SQLite database
│   ├── uploads/                           public/ (product images) + private/ (quotation files)
│   ├── app/
│   │   ├── main.py                        FastAPI app, CORS, /media, /health, error handlers
│   │   ├── seed.py                        Reference data, admin account, optional DEMO products
│   │   ├── core/        config.py (settings from env) · database.py · security.py (JWT, Argon2)
│   │   │                errors.py (AppError → JSON) · rate_limit.py
│   │   ├── dependencies/auth.py           current user / staff / admin dependencies
│   │   ├── models/      SQLAlchemy tables (see §5)
│   │   ├── schemas/     Pydantic request/response models
│   │   ├── services/    Business logic (see §6) — the important part
│   │   ├── repositories/base.py           pagination / filtering helpers
│   │   └── api/v1/      HTTP routes (see §7)
│   └── tests/           Pytest suite (pricing, purchase, quotations, import, security)
└── frontend/
    ├── angular.json, proxy.conf.json      dev server proxies /api and /media to :8000
    ├── Dockerfile, nginx.conf             production image (static files + proxy to backend)
    ├── playwright.config.ts, e2e/         end-to-end tests (own backend on :8010, own DB)
    └── src/app/
        ├── app.config.ts, app.routes.ts   bootstrap + all routes
        ├── core/
        │   ├── services/   api.ts · auth.ts · cart.ts · shop.ts (public API) · admin-api.ts · toast.ts
        │   ├── guards/     authGuard, staffGuard, adminGuard (UX only — the API enforces permissions)
        │   ├── interceptors/api.interceptor.ts   adds token + cart token, handles 401
        │   ├── i18n/       i18n.ts (service + `t` pipe) · dictionaries.ts (FR / EN / AR texts)
        │   └── models/api.models.ts       TypeScript types mirroring the API
        ├── layout/         header, footer, shell
        ├── shared/         product-card, qty-stepper, tier-table, icon, ui (badges, empty states…), money pipe
        └── features/
            ├── home, catalog, products (detail), cart, checkout, orders (tracking)
            ├── quotations (request form + customer view), auth (login/register)
            ├── account (profile, orders, quotations, addresses, business profile)
            ├── pages (about, FAQ, contact, wholesale, terms, privacy, 404)
            └── admin/  dashboard, products-list, product-form, categories, orders, order-detail,
                        quotations, quotation-detail, customers, customer-detail, inventory, import,
                        messages, settings
```

---

## 4. URLs (storefront routes are in French)

| Page | Route | Page | Route |
|---|---|---|---|
| Home | `/` | Cart | `/panier` |
| Catalog / search | `/catalogue?q=…` | Checkout | `/commande` |
| Category | `/categorie/:slug` | Order confirmation | `/commande/confirmation/:ref` |
| Product | `/produit/:slug` | Order tracking | `/suivi-commande` |
| Quote request | `/devis` | Quote (customer view) | `/devis/:ref?token=…` |
| Login / register | `/connexion`, `/inscription` (`?type=pro`) | Account | `/compte/...` |
| Wholesale | `/vente-en-gros` | About / Contact / FAQ | `/a-propos`, `/contact`, `/faq` |
| Terms / Privacy | `/conditions-generales`, `/confidentialite` | Admin | `/admin/...` |

API documentation (all endpoints, try them live): **http://localhost:8000/docs**.

---

## 5. Data model (backend/app/models)

| File | Tables (main ones) |
|---|---|
| `user.py` | `users` (role: customer / staff / admin, active flag), `business_profiles` (company, tax id, status pending/approved/rejected, price group), `addresses` |
| `catalog.py` | `categories` (tree, active flag), `attributes` + values, `products` (SKU, specs, retail/wholesale/promo prices, MOQ, step, stock, status draft/active/inactive/archived, flags featured/new/best-seller, SEO), `product_images`, `product_variants`, `price_tiers`, `product_units` (packaging: "carton of 6" = 6 base units), `negotiated_prices` (per customer) |
| `commerce.py` | `carts` + items, `orders` + `order_items` (**snapshot** of name, SKU, price at purchase time), `order_status_history`, `shipping_methods`, `stock_movements` |
| `quotation.py` | `quotations` + items (offer lines), files, status history |
| `system.py` | `settings` (company info, tax, order options, testimonials), `audit_log`, `contact_messages`, `import_jobs` |
| `enums.py` | All statuses / reasons (stored as text + CHECK constraint) |

Conventions: money = `Numeric(12,3)` (TND has 3 decimals); timestamps are UTC; business records are **soft-deleted**
(archived / deactivated), never hard-deleted when they are referenced by orders.

---

## 6. Business logic (backend/app/services) — where to change behaviour

| Service | Responsibility |
|---|---|
| `pricing.py` | **Unit price** = the lowest of: retail or promo price · wholesale price (approved B2B only) · applicable volume tier · negotiated customer price. Also MOQ / order-step / stock checks, "add N more to reach the next tier" hints. |
| `cart.py` | Cart for guests (cart token header) and logged-in users; re-prices every line on each read. |
| `orders.py` | Place order (re-validates everything, snapshots lines, reserves stock), status workflow, cancel → stock released, shipped → stock consumed. |
| `inventory.py` | All stock changes go through **movements** (restock, manual, correction, loss, order, order_cancel, import). Never edit stock directly. |
| `quotations.py` | Quotation workflow + offer preparation + conversion to an order. |
| `importer.py` | CSV / XLSX / JSON import: parse → preview (per-row action, errors, warnings, field-by-field changes) → apply only with `confirm=true`. Export + templates. |
| `files.py` | Upload checks (size, extension, real image content), random file names, private storage for quotation files. |
| `settings_service.py` | Read/write shop settings (company info, tax rate, currency, order options). |
| `audit.py` | Records admin actions in `audit_log`. |

**Order status workflow**
`pending → confirmed → processing → ready_for_shipment → shipped → delivered` (cancel possible until shipped).

**Quotation workflow**
`submitted → under_review ⇄ info_required → prepared → sent → accepted → converted`
(also `rejected`, `expired`; an offer is only visible to the customer once **sent**).

---

## 7. API (backend/app/api/v1) — prefix `/api/v1`

| File | Endpoints |
|---|---|
| `auth.py` | register, login (rate-limited), me |
| `products.py` | public catalog (filters, facets, search), product detail, live `/price` quote; admin product CRUD, images, tiers, units, variants, attributes, archive/restore |
| `categories.py`, `attributes.py` | public tree + admin CRUD |
| `cart.py`, `shipping.py` | cart lines, shipping methods |
| `account.py` | profile, addresses, my orders (+ cancel), my quotations, business profile |
| `quotations.py` | submit (multipart), customer view by token, accept/reject; admin list/detail/status/offer/send/convert/files |
| `admin_orders.py` | list, detail, status, payment status, notes, CSV export |
| `admin_customers.py` | customers, business review, negotiated prices |
| `admin_misc.py` | dashboard KPIs, inventory, import/export, settings, contact messages, audit |

Every admin route checks the role **on the server** (`dependencies/auth.py`). Errors always return
`{"detail": "...", "code": "...", "extra": {...}}`.

---

## 8. Frontend conventions

- **Standalone components + signals**, no NgModules, no zone.js. Templates use `@if` / `@for`.
- **Texts**: never hard-code user-facing storefront text. Add a key to all three dictionaries in
  `core/i18n/dictionaries.ts` (FR, EN, AR — a unit test fails if keys differ) and use `{{ 'key' | t }}`
  or `{{ 'key' | t: { n: value } }}` for placeholders like `{n}`. The admin panel is French-only.
- **Money**: always `{{ value | money }}` (shop currency, 3 decimals, "د.ت" in Arabic).
- **RTL**: the `I18n` service sets `<html dir="rtl" lang="ar">`; use logical CSS (`margin-inline-start`, `inset-inline-end`).
- **API calls** go through `core/services/*` — components never build URLs themselves.
- TypeScript is strict (`noPropertyAccessFromIndexSignature`: use `obj['key']` for index signatures).

---

## 9. Configuration (`.env`)

| Variable | Meaning |
|---|---|
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | Docker database; `docker-compose.yml` builds `DATABASE_URL` from them |
| `DATABASE_URL` | only in `backend/.env` for local runs, e.g. `sqlite:///./dev.db` |
| `JWT_SECRET` | long random string (32+ chars) — change per environment |
| `CORS_ORIGINS` | allowed frontend origins |
| `FIRST_ADMIN_EMAIL` / `FIRST_ADMIN_PASSWORD` | admin created by the seed if no admin exists |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB` | file storage folder, max upload size (10 MB) |
| `SEED_DEMO_PRODUCTS` | `true` adds 8 `DEMO-*` products (keep `false` in production) |
| `RATE_LIMIT_AUTH_PER_MINUTE`, `RATE_LIMIT_PUBLIC_FORMS_PER_MINUTE` | optional, defaults 10 and 5 |
| `ACCESS_TOKEN_MINUTES`, `ENVIRONMENT`, `BACKEND_PORT`, `FRONTEND_PORT` | token lifetime, environment name, published ports |

Business settings (company info, phone, tax rate, shipping fees, testimonials) are edited in **Admin → Paramètres**, not in code.

---

## 10. How to make common changes

| I want to… | Do this |
|---|---|
| Add a field to products | 1) add the column in `models/catalog.py` 2) `alembic revision --autogenerate -m "add X"` then `alembic upgrade head` 3) add it to `schemas/catalog.py` 4) to `api.models.ts` 5) to `product-form.html` (+ storefront if public) 6) to `importer.py` `EXPORT_COLUMNS` if importable |
| Change how prices are computed | `services/pricing.py` only — then run `pytest tests/test_pricing_and_purchase.py` |
| Add a page | create a component in `features/...`, add a route in `app.routes.ts`, add texts to the 3 dictionaries |
| Add an admin screen | component in `features/admin/`, route in `admin.routes.ts`, link in `admin-layout.ts`, API in `admin-api.ts` |
| Add a new order status | `models/enums.py` + migration (CHECK constraint) + transitions in `services/orders.py` + labels in `admin-shared.ts` and dictionaries |
| Add online payment | new `payment_method` + provider integration in `services/orders.py`; never trust the browser's "paid" signal — use the provider's server webhook |
| Send e-mails (order confirmation…) | add an e-mail service called from `orders.py` / `quotations.py`; SMTP credentials only in `.env` |
| Change colours / fonts | `frontend/src/styles/_tokens.scss` (colour / spacing variables), global styles in `frontend/src/styles.scss` |

**Rules to keep**: schema changes only via Alembic · back up the database before risky migrations or bulk imports
(`pg_dump`) · keep soft deletion · keep order/quotation history · never put secrets in code · run all three test suites
before delivering.

---

## 11. Tests

```powershell
cd backend;  .\.venv\Scripts\python.exe -m pytest        # 19 API tests
cd frontend; npx ng test --watch=false                   # Angular unit tests
cd frontend; npm run e2e                                 # 19 Playwright browser tests (isolated DB, port 8010/4210)
```

---

## 12. Known limitations / ideas for improvement

- **Not yet run on PostgreSQL / Docker** on this PC (needs WSL: `wsl --install` in an admin terminal, then reboot).
- **Business data to fill in**: real products (replace `DEMO-*`), tax rate (0 % now), shipping fees (0 = "Gratuite"),
  contact info, testimonials, legal texts reviewed by a professional.
- Payment: cash on delivery only — online payment (e.g. local card gateway) not implemented.
- No e-mail / SMS notifications yet (order placed, quote sent, account approved).
- No password-reset flow yet.
- Order history notes generated by the backend are in English ("Order placed").
- Product image placeholder is tall on mobile; product images are stored on local disk
  (use a persistent volume or object storage such as S3 / Cloudflare R2 in production).
- SEO: the app is client-rendered; Angular SSR could be added for better Google indexing.
- Windows note: Smart App Control blocks Angular's native bundler; the WebAssembly fallback
  (`@rolldown/binding-wasm32-wasi` + `NAPI_RS_FORCE_WASI=1`) is used — see README.
