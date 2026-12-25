# CommerceCore

**Enterprise-style E-Commerce & Order Management System**

CommerceCore is a full-stack learning project that behaves like a small real
store: a product catalogue, customer accounts, a cart, checkout, order history
and an admin back office. It is a **modular monolith** — one ASP.NET Core API,
one React SPA and one SQL Server database by default (with optional PostgreSQL /
Neon support) - chosen because it is easy to run,
easy to explain in an interview and still exercises the parts that matter in
real systems.

> **Status:** complete and verified for the local Docker demo. A
> production-oriented Compose stack, HTTPS setup and deployment runbook are
> included, but this repository has **not** been deployed to a real host from
> this workspace. See [Known limitations](#known-limitations).

---

## Table of contents

- [Features](#features)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Folder structure](#folder-structure)
- [Database design](#database-design)
- [API overview](#api-overview)
- [Authentication and authorization](#authentication-and-authorization)
- [Local Docker setup](#local-docker-setup)
- [Configuration and environment variables](#configuration-and-environment-variables)
- [Running the demo](#running-the-demo)
- [Tests and verification](#tests-and-verification)
- [Backup and restore](#backup-and-restore)
- [Production deployment](#production-deployment)
- [Sample workflow](#sample-workflow)
- [Technical decisions](#technical-decisions)
- [Known limitations](#known-limitations)
- [Further documents](#further-documents)

---

## Features

### Storefront (customer)

- Browse active products with search (name, description, SKU), category filter, **sorting** (name, price, newest) and pagination.
- Product detail page with image, price, stock state and add-to-cart.
- Register, sign in, silent session restore after a page reload, sign out.
- Cart with quantity changes, item removal, clear-cart and live subtotal.
- Checkout that creates an order from the cart inside a database transaction,
  deducts stock atomically and saves a shipping-address snapshot.
- Saved delivery addresses: create, edit, delete, set default.
- Order history and order detail with status.
- **Customer-initiated order cancellation** (Pending/Confirmed only) with stock restoration.
- **Profile editing** (first name, last name, phone) and password change.

### Admin back office

- Dashboard summary (products, categories, customers, orders by status, **total revenue**).
- Product CRUD, category CRUD, product image upload/replace/delete.
- **Product sorting** and **reactivation** of deactivated products.
- Order list with status filter, order detail and controlled status
  transitions (`Pending → Confirmed → Shipped → Delivered`, or cancel).
- Customer list with search and active filter, customer detail, create/edit,
  set password and deactivate.
- **Staff account management** and role-based back-office access: Staff
  manage the catalogue and orders; Admin additionally manages staff and
  customer accounts.
- Back-office routes are guarded in both the API and the SPA.

### Platform

- JWT access tokens (15 minutes) and rotating refresh tokens (14 days).
- HttpOnly refresh cookie, CSRF protection header, in-memory access token.
- Rate limiting, security headers, correlation IDs and request logging.
- Health probes that do not leak database details.
- Docker Compose local stack and a separate production-oriented stack.
- Continuous integration for backend, frontend, migrations, Docker builds,
  browser E2E and dependency audits.

---

## Technology stack

| Layer | Technology |
| --- | --- |
| Language | C# 13 / .NET 10 |
| Web API | ASP.NET Core Web API (controllers) |
| Data access | Entity Framework Core 10 |
| Database | SQL Server 2022 (default) or PostgreSQL via Npgsql (Neon-compatible) |
| Authentication | ASP.NET Core JWT Bearer + custom refresh-token service |
| Password hashing | ASP.NET Core `PasswordHasher<T>` (PBKDF2) |
| Frontend | React 19 + TypeScript + Vite |
| Routing | React Router 7 |
| HTTP client | Axios |
| Styling | Hand-written CSS with design tokens |
| Frontend tests | Vitest + Testing Library + jsdom |
| Backend tests | xUnit + `WebApplicationFactory` + real SQL Server or PostgreSQL (provider-parameterized) |
| Reverse proxy / TLS | Caddy 2 |
| Containers | Docker + Docker Compose v2 |
| CI | GitHub Actions |

No payment provider, message broker, Redis, Kubernetes or microservice
infrastructure is used. Those would add cost and complexity without teaching
the core order flow.

---

## Architecture

```
                        HTTPS (443)
 Browser  ──────────────────────────────────────────────┐
   │                                                     │
   ▼                                                     │
┌──────────────────────────────────────────────────────┐ │
│ Caddy                                                │ │
│  /api/*      ──► backend:5195                        │ │
│  /health/*   ──► backend:5195                        │ │
│  /uploads/*  ──► backend:5195 (product images)       │ │
│  /*          ──► frontend:80 (nginx, React SPA)      │ │
└──────────────────────────────────────────────────────┘ │
                 │                    │                  │
                 ▼                    ▼                  │
        ┌─────────────────┐   ┌─────────────────┐        │
        │ ASP.NET Core 10 │   │ nginx + React   │        │
        │ controllers     │   │ static bundle   │        │
        │ services        │   └─────────────────┘        │
        │ EF Core         │                              │
        └────────┬────────┘                              │
                 │ private Docker network               │
                 ▼                                      │
        ┌─────────────────┐                             │
        │ SQL Server 2022 │                             │
        │ named volume    │                             │
        └─────────────────┘                             │
                                                        │
        product images: named volume mounted at /app/uploads
```

Request flow in words:

1. Caddy terminates HTTPS and routes by path. It is the only published entry
   point; SQL Server and the API have no public port.
2. The API authenticates the access token, applies the authorization policy,
   validates the request DTO and calls a scoped service.
3. The service uses EF Core. Multi-step operations (checkout, status changes)
   run in an explicit transaction with the execution strategy.
4. The SPA holds the access token only in memory. The refresh token lives in a
   `Secure`, `HttpOnly`, `SameSite=Strict` cookie scoped to `/api/v1/auth`.

The backend is deliberately layered but not over-abstracted:

```
Controller  →  Service interface  →  Service implementation  →  AppDbContext
    │                  │
    └── DTOs           └── domain rules (stock, transitions, ownership)
```

There is no generic repository. EF Core's `DbSet` already is the data-access
abstraction; wrapping it again would add code without adding value.

---

## Folder structure

```
CommerceCore/
├── src/CommerceCore.Api/
│   ├── Controllers/          HTTP endpoints (auth, catalogue, cart, orders, admin)
│   ├── Services/             business logic and EF Core queries
│   ├── Data/
│   │   ├── AppDbContext.cs   SQL Server default context
│   │   ├── PostgreSqlAppDbContext.cs  PostgreSQL context
│   │   ├── Configurations/   provider-aware table mappings and indexes
│   │   └── Migrations/       SQL Server migrations + PostgreSql/ migration set
│   ├── Dtos/                 request/response contracts (entities are never bound)
│   ├── Models/               EF Core entities
│   ├── Security/             options, policies, password validation
│   ├── Middleware/           correlation ID, security headers, request logging
│   ├── Health/               liveness/readiness response writer
│   ├── Exceptions/           domain-specific exceptions
│   ├── Program.cs            composition root and middleware pipeline
│   ├── Dockerfile            multi-stage build, non-root runtime
│   └── appsettings*.json     non-secret defaults
├── tests/CommerceCore.Api.Tests/
│   ├── Auth/ Cart/ Categories/ Customers/ Orders/ Products/ Admin/
│   ├── Observability/ RateLimiting/ Health/
│   └── Infrastructure/       API factory, real migrations, test helpers
├── frontend/
│   ├── src/
│   │   ├── api/              Axios client, tokens, refresh, typed endpoints
│   │   ├── auth/             AuthProvider, route guards, startup restore
│   │   ├── components/       layout and reusable UI components
│   │   ├── pages/            public, auth, customer and admin screens
│   │   ├── routes/           route table and typed path helpers
│   │   ├── styles/           tokens, reset, layout and form CSS
│   │   └── utils/            formatting, status/error helpers
│   ├── Dockerfile            multi-stage Node build + nginx
│   ├── nginx.conf            static SPA serving and SPA fallback
│   └── vite.config.ts        dev server proxy for /api and /uploads
├── scripts/
│   ├── Apply-DockerMigrations.ps1
│   ├── Backup-Database.ps1
│   ├── Restore-Database.ps1
│   └── tests/                dependency-free PowerShell tests
├── .github/workflows/        CI and deployment readiness check
├── docker-compose.yml        local demo stack
├── docker-compose.prod.yml   production-oriented stack
├── Caddyfile                 local HTTPS (internal CA)
├── Caddyfile.prod            public HTTPS (Let's Encrypt)
├── .env.example              local environment template
├── .env.production.example   production environment template
├── OPERATIONS.md             operational runbook
├── AGENTS.md                 working agreement
├── PROJECT_PLAN.md           original plan and requirements
└── GIT_WORKFLOW.md           version-control rules
```

---

## Database design

SQL Server remains the default provider. The same entity model is mapped for
PostgreSQL when `Database:Provider=PostgreSql` is configured; each provider has
its own migration set and must be changed **only** through its EF Core
migrations. See [Database provider selection and PostgreSQL](#database-provider-selection-and-postgresql)
below.

| Table | Purpose | Important constraints |
| --- | --- | --- |
| `Categories` | Product categories | Unique active name; soft delete via `IsActive` |
| `Products` | Catalogue and stock | Unique active SKU; FK to category (restrict); soft delete via `IsActive` |
| `Customers` | Customers and admins | Unique active email (filtered index); role default `Customer`; PBKDF2 hash; soft deactivate |
| `Addresses` | Saved delivery addresses | FK to customer (cascade); one default per customer (filtered unique index) |
| `Carts` | One cart per customer | Unique `CustomerId`; cascade from customer |
| `CartItems` | Cart lines | Unique `(CartId, ProductId)`; `RowVersion` for concurrency |
| `Orders` | Placed orders | FK to customer; status index; `RowVersion`; shipping-address snapshot columns |
| `OrderItems` | Order lines | Product name/SKU/unit-price snapshots; restrict product delete |
| `RefreshTokens` | Refresh-token history | Unique SHA-256 token hash; family id for rotation; cascade from customer |
| `__EFMigrationsHistory` / `__EFMigrationsHistory_PostgreSql` | Applied migrations | Separate history per provider; managed by EF Core |

Relationships:

```
Customer 1 ── * Address
Customer 1 ── 1 Cart 1 ── * CartItem * ── 1 Product
Customer 1 ── * Order 1 ── * OrderItem * ── 1 Product
Customer 1 ── * RefreshToken
Category 1 ── * Product
```

Design notes:

- **Snapshots protect history.** An order keeps the product name, SKU and unit
  price from checkout, and copies the shipping address. Renaming a product or
  deleting an address cannot rewrite an old order.
- **Soft delete preserves references.** Categories and products are
  deactivated, not physically deleted. SKU and category-name uniqueness apply
  only to active rows, so a name can be reused later.
- **Optimistic concurrency prevents lost updates.** SQL Server uses
  `rowversion`; PostgreSQL maps Npgsql's `xmin` system column as the shadow
  concurrency token. Cart-item quantities and order status changes reject a
  stale update instead of silently overwriting another request.
- **Provider-specific indexes and defaults.** Filtered indexes use each
  provider's syntax; PostgreSQL adds a case-insensitive partial unique index on
  active category names (`lower("Name")`) to match SQL Server's default
  collation. Product timestamps default to `SYSUTCDATETIME()` on SQL Server and
  `now()` on PostgreSQL.
- **Money is `decimal`.** Prices and totals never use floating point.

---

## API overview

Base URL: `/api/v1`. All responses are JSON. The API uses `ProblemDetails`
for errors and never returns EF entities directly.

### Public and authentication

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/register` | Anonymous | Register a customer; sets refresh cookie |
| POST | `/auth/login` | Anonymous | Sign in; sets refresh cookie |
| POST | `/auth/refresh` | Cookie + `X-CSRF-Protection: 1` | Rotate refresh token, issue access token |
| POST | `/auth/logout` | Cookie + `X-CSRF-Protection: 1` | Revoke token and clear cookie |
| GET | `/health` | Anonymous | Minimal process health |
| GET | `/health/live` | Anonymous | Liveness (no database) |
| GET | `/health/ready` | Anonymous | Readiness (database reachable) |

### Catalogue

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/products` | Anonymous | Paged active products; `search`, `categoryId`, `minPrice`, `maxPrice`, **`sortBy`, `sortOrder`**, `page`, `pageSize` |
| GET | `/products/admin` | Staff/Admin | Paged products including inactive ones (`isActive` filter) |
| GET | `/products/{id}` | Anonymous | Product detail |
| POST | `/products` | Staff/Admin | Create product |
| PUT | `/products/{id}` | Staff/Admin | Update product |
| DELETE | `/products/{id}` | Staff/Admin | Deactivate product |
| PUT | `/products/{id}/reactivate` | Staff/Admin | Reactivate a deactivated product |
| POST | `/products/{id}/image` | Staff/Admin | Upload JPEG/PNG/WebP (max 5 MB) |
| DELETE | `/products/{id}/image` | Staff/Admin | Remove image |
| GET | `/categories` | Anonymous | Active categories |
| GET | `/categories/admin` | Staff/Admin | All categories, including inactive |
| GET | `/categories/{id}` | Anonymous | Category detail |
| POST | `/categories` | Staff/Admin | Create category |
| PUT | `/categories/{id}` | Staff/Admin | Update category |
| PUT | `/categories/{id}/reactivate` | Staff/Admin | Reactivate a deactivated category |
| DELETE | `/categories/{id}` | Staff/Admin | Deactivate category |

### Customer account, cart and orders

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/customers/me` | Customer or Admin | Current account |
| PUT | `/customers/me` | Customer or Admin | Update own names/phone |
| PUT | `/customers/me/password` | Customer or Admin | Change own password |
| GET | `/customers/me/addresses` | Customer or Admin | List own addresses |
| POST | `/customers/me/addresses` | Customer or Admin | Add address |
| PUT | `/customers/me/addresses/{id}` | Customer or Admin | Update address |
| DELETE | `/customers/me/addresses/{id}` | Customer or Admin | Delete address |
| GET | `/cart/me` | Customer only | Current cart |
| POST | `/cart/me/items` | Customer only | Add item |
| PUT | `/cart/me/items/{id}` | Customer only | Change quantity |
| DELETE | `/cart/me/items/{id}` | Customer only | Remove item |
| DELETE | `/cart/me/items` | Customer only | Clear cart |
| POST | `/orders/me` | Customer only | Checkout the cart |
| GET | `/orders/me` | Customer only | Own order history (paged, optional status) |
| GET | `/orders/me/{id}` | Customer only | Own order detail |
| **POST** | **`/orders/me/{id}/cancel`** | **Customer only** | **Cancel own order (Pending/Confirmed only)** |

### Back office (Staff/Admin, with Admin-only account management)

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/admin/dashboard/summary` | Staff/Admin | Counts for the dashboard (incl. revenue) |
| GET | `/reports/sales-summary` | Staff/Admin | Sales summary (orders, revenue, by status) |
| GET | `/orders/admin/orders` | Staff/Admin | All orders (paged, optional status) |
| GET | `/orders/admin/orders/{id}` | Staff/Admin | Any order |
| PUT | `/orders/admin/orders/{id}/status` | Staff/Admin | Validate and apply a status transition |
| GET | `/admin/customers` | Admin | Customer list (paged, search, active filter) |
| GET | `/admin/customers/{id}` | Admin | Customer detail |
| POST | `/admin/customers/{id}/activate` | Admin | Reactivate a deactivated customer |
| POST | `/admin/customers/{id}/set-password` | Admin | Set a customer's password |
| GET | `/customers/{id}` | Admin | Customer detail with addresses |
| POST | `/customers` | Admin | Create customer |
| PUT | `/customers/{id}` | Admin | Update customer |
| DELETE | `/customers/{id}` | Admin | Deactivate customer |
| GET/POST | `/customers/{id}/addresses` | Admin | List/add addresses for a customer |
| PUT/DELETE | `/customers/{id}/addresses/{addressId}` | Admin | Update/delete that customer's address |

### Staff management (Admin only)

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/admin/customers/staff` | Admin | Staff list (paged, search, active filter) |
| GET | `/admin/customers/staff/{id}` | Admin | Staff detail |
| POST | `/admin/customers/staff` | Admin | Create staff account |
| PUT | `/admin/customers/staff/{id}` | Admin | Update staff |
| DELETE | `/admin/customers/staff/{id}` | Admin | Deactivate staff |
| POST | `/admin/customers/staff/{id}/activate` | Admin | Reactivate a deactivated staff account |
| POST | `/admin/customers/staff/{id}/set-password` | Admin | Set staff password |

Swagger is available only in the Development environment at `/swagger`.
Production responses never expose it.

---

## Authentication and authorization

### Roles and policies

- `Customer` — storefront actions, own cart and own orders.
- `Staff` — catalogue management (products, categories, images), order
  management and reports.
- `Admin` — all Staff capabilities plus customer and staff account management.
- Public registration **always** creates a `Customer`; the request has no role
  field, so a client cannot ask to become staff or an admin. Only an Admin can
  create or change Staff accounts.
- The first admin is created from environment configuration. Bootstrap is
  enabled only when **both** `ADMIN_BOOTSTRAP_EMAIL` and
  `ADMIN_BOOTSTRAP_PASSWORD` are set, and it runs only when no active admin
  exists. Remove both values afterwards.

Policies:

| Policy | Rule | Used by |
| --- | --- | --- |
| `AdminOnly` | role = `Admin` | Customer and staff account management |
| `StaffOrAdmin` | role in (`Staff`, `Admin`) | Catalogue management, admin orders, dashboard/reports |
| `CustomerOrAdmin` | role in (`Customer`, `Admin`) | Own profile and addresses |
| `CustomerOnly` | role = `Customer` | Cart, checkout and own orders |

The frontend mirrors these with `RequireAuth`, `RequireStaffOrAdmin` and
`RequireAdmin`, but the API is the authority: hiding a button is not security.

### Token model

- **Access token:** JWT, HS256, 15-minute lifetime, held in a JavaScript
  variable (`tokenStore`). It is never written to `localStorage` or
  `sessionStorage`, so an XSS payload cannot read a stored token after reload.
- **Refresh token:** 256-bit random value. Only its SHA-256 hash is stored in
  `RefreshTokens`. It lives in a `Secure`, `HttpOnly`, `SameSite=Strict` cookie
  scoped to `/api/v1/auth`, so JavaScript cannot read it.
- **Rotation and reuse detection:** every refresh rotates the token. If an
  already-rotated token is presented again, the whole token family is revoked;
  this turns a stolen token into a detectable event.
- **CSRF:** refresh and logout require `X-CSRF-Protection: 1`. A cross-site
  form cannot set a custom header, and `SameSite=Strict` already blocks the
  cookie on cross-site requests. Both layers are intentional.
- **Startup restore:** `StartupGate` calls refresh once before routes render,
  so a page reload restores the session without persisting the access token.
- **Passwords:** ASP.NET Core `PasswordHasher<Customer>` (PBKDF2, per-password
  salt). Passwords are never logged or returned.
- **Rate limits:** auth endpoints 5 requests/minute per IP; other endpoints
  100 requests/minute per IP. Health, Swagger and product images are excluded.

The API derives a stable `kid` from the signing key so token validation and
issuance always agree, including when the configured key is longer than the
SHA-256 block size.

---

## Local Docker setup

### Prerequisites

- Windows 10/11, macOS or Linux with Docker Desktop / Docker Engine + Compose v2
- .NET 10 SDK (needed to run the migration helper and backend tests)
- PowerShell 5.1+ (Windows) or PowerShell 7 (other platforms)
- `dotnet-ef` 10.0.15:

  ```powershell
  dotnet tool install --global dotnet-ef --version 10.0.15
  ```

- Node.js 22 only if you want to run the frontend outside Docker.

### First start

```powershell
# 1. Create the local environment file and fill in the two required secrets.
Copy-Item .env.example .env

# 2. Start SQL Server only and wait for its health check.
docker compose --profile core up -d sqlserver

# 3. Apply the existing EF Core migrations explicitly.
#    The API never migrates on startup.
./scripts/Apply-DockerMigrations.ps1

# 4. Start the rest of the stack.
docker compose --profile core up -d

# 5. Check status and health.
docker compose --profile core ps
curl.exe --noproxy "*" http://localhost:5195/health/live
curl.exe --noproxy "*" http://localhost:5195/health/ready
```

Open **https://localhost**. Caddy uses its own local certificate authority, so
the browser warns once. Either trust Caddy's root certificate or accept the
warning for local development. If port 443 is already in use, set
`HTTPS_PORT=8443` in `.env` and open `https://localhost:8443`.

The first request may take a few seconds while SQL Server finishes starting.
If the backend reports that the database does not exist, re-run
`./scripts/Apply-DockerMigrations.ps1`; the API deliberately does not create
the schema itself.

### Run the API and SPA without Docker

```powershell
# Backend: store secrets in .NET user secrets, never in appsettings.json.
cd src/CommerceCore.Api
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=(localdb)\MSSQLLocalDB;Database=CommerceCore;Trusted_Connection=True;TrustServerCertificate=True"
dotnet user-secrets set "Jwt:Key" "<at-least-32-random-characters>"
dotnet ef database update --context AppDbContext
dotnet run
```

```powershell
# Frontend: Vite proxies /api and /uploads to http://localhost:5195.
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173.

### Database provider selection and PostgreSQL

SQL Server is the default whenever `Database:Provider` is not set, so existing
SQL Server setups and `ConnectionStrings:DefaultConnection` values keep
working. Supported values are `SqlServer` and `PostgreSql`; any other value
fails startup without echoing the configured value.

The SQL Server migration set lives in
`src/CommerceCore.Api/Data/Migrations/` and uses
`__EFMigrationsHistory`. The independent PostgreSQL set lives in
`src/CommerceCore.Api/Data/Migrations/PostgreSql/` and uses
`__EFMigrationsHistory_PostgreSql`. Never apply SQL Server migrations or SQL
Server scripts to PostgreSQL (or the reverse). The API never runs migrations
on startup.

**SQL Server:**

```powershell
# Connection string comes from user secrets or ConnectionStrings__DefaultConnection.
dotnet ef migrations has-pending-model-changes --context AppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api
dotnet ef database update --context AppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api
```

**PostgreSQL (local disposable server or Neon):**

```powershell
# Never commit these values. Use user secrets, environment variables or the
# hosting provider's secret settings.
$env:Database__Provider = "PostgreSql"
$env:ConnectionStrings__DefaultConnection = "Host=<host>;Database=<database>;Username=<user>;Password=<password>;SSL Mode=Require;Trust Server Certificate=false"

dotnet ef migrations has-pending-model-changes --context PostgreSqlAppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api
dotnet ef database update --context PostgreSqlAppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api
```

For a real Neon database, generate and review a script before applying it:

```powershell
dotnet ef migrations script --context PostgreSqlAppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api -o artifacts/migrations-postgresql.sql
```

Use the provider-supplied Neon connection string with TLS enabled, keep
credentials out of source and logs, and prefer a least-privilege application
role for runtime. When Neon gives pooler and direct endpoints, use the direct
endpoint for schema migrations. The PostgreSQL design-time factory requires
`Database:Provider=PostgreSql` explicitly, and the SQL Server factory refuses to
run while PostgreSQL is selected, so a migration command cannot silently target
the wrong provider. No real Neon or cloud database is contacted by repository
tests or CI.

---

## Configuration and environment variables

### Local Docker (`.env`)

| Variable | Required | Meaning |
| --- | --- | --- |
| `MSSQL_SA_PASSWORD` | Yes | SQL Server SA password; at least 8 chars with upper/lower/digit/symbol |
| `JWT_SIGNING_KEY` | Yes | HMAC signing key; at least 32 bytes, 64+ random chars recommended |
| `ADMIN_BOOTSTRAP_EMAIL` | No | First admin email; set together with the password |
| `ADMIN_BOOTSTRAP_PASSWORD` | No | First admin password; 16–128 chars with upper/lower/digit/symbol |
| `SQLSERVER_HOST_PORT` | No | Host port for SQL Server (default 1433) |
| `BACKEND_HOST_PORT` | No | Loopback-only API port (default 5195) |
| `HTTP_PORT` | No | Caddy HTTP port (default 80) |
| `HTTPS_PORT` | No | Caddy HTTPS port (default 443) |

### Backend configuration keys

Environment variables use `__` for nesting (for example
`ConnectionStrings__DefaultConnection`).

| Key | Default | Notes |
| --- | --- | --- |
| `ConnectionStrings:DefaultConnection` | none | Required; API refuses to start without it; SQL Server by default or PostgreSQL connection string when selected |
| `Database:Provider` | `SqlServer` | `SqlServer` or `PostgreSql`; unsupported values fail startup; PostgreSQL migration commands require it explicitly |
| `Jwt:Key` | none | Required; at least 32 bytes |
| `Jwt:Issuer` | `CommerceCore` | Must match validation |
| `Jwt:Audience` | `CommerceCoreClients` | Must match validation |
| `Jwt:AccessTokenMinutes` | `15` | Short-lived access token |
| `RefreshTokens:LifetimeDays` | `14` | Refresh-token lifetime |
| `RefreshTokens:CookieName` | `cc_refresh` | Cookie name |
| `RefreshTokens:CookiePath` | `/api/v1/auth` | Cookie scope |
| `RefreshTokens:SameSite` | `Strict` | Cookie SameSite mode |
| `RefreshTokens:Secure` | `true` | Must stay true behind HTTPS |
| `RateLimiting:AuthPermitLimit` | `5` | Auth requests per window |
| `RateLimiting:AuthWindowSeconds` | `60` | Auth window |
| `RateLimiting:GeneralPermitLimit` | `100` | General requests per window |
| `RateLimiting:GeneralWindowSeconds` | `60` | General window |
| `ProductImages:RootPath` | `uploads` | Relative to the content root, or absolute; local storage is the default |
| `ProductImages:StorageMode` | `Local` | `Local`, `R2`, or `B2`; B2 uses private S3-compatible storage and signed GET URLs |
| `ProductImages:B2Endpoint` | — | Backblaze B2 S3 endpoint; supplied through environment configuration when B2 is enabled |
| `ProductImages:B2BucketName` | — | Private B2 bucket name |
| `ProductImages:B2AccessKeyId` / `B2SecretAccessKey` | — | B2 credentials; never commit or log them |
| `ProductImages:B2Region` | `us-west-004` | Backblaze B2 S3 region |
| `ProductImages:B2UrlExpiryMinutes` | `15` | Signed image URL lifetime, limited to 1–60 minutes |
| `ProductImages:B2KeyPrefix` | `products` | Required product object prefix |
| `ForwardedHeaders:KnownProxies:0` | none | Only the trusted proxy may set `X-Forwarded-*` |
| `AdminBootstrap:Email` | empty | Optional first admin |
| `AdminBootstrap:Password` | empty | Optional first admin |

### Production (`.env.production`)

`docker-compose.prod.yml` reads:

| Variable | Required | Meaning |
| --- | --- | --- |
| `APP_DOMAIN` | Yes | Public DNS name Caddy obtains a certificate for |
| `ACME_EMAIL` | Yes | Let's Encrypt/ZeroSSL expiry-notice contact |
| `MSSQL_SA_PASSWORD` | Yes | SQL Server SA password |
| `JWT_SIGNING_KEY` | Yes | Signing key |
| `MSSQL_PID` | No | `Express` by default; set a licensed edition for real workloads |
| `MSSQL_MEMORY_LIMIT_MB` | No | SQL Server memory cap (default 2048) |
| `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` | No | First admin, both or neither |
| `HTTP_PORT` / `HTTPS_PORT` | No | Defaults 80/443 |

Never commit `.env` or `.env.production`. Both are git-ignored. Do not put
secrets in `appsettings.json`, Dockerfiles, source code, screenshots or logs.

---

## Running the demo

1. Start the stack as described above and open https://localhost.
2. If you set bootstrap values, sign in with that admin account. Otherwise
   create a customer through **Register**; admin screens require an admin
   account.
3. As an admin, create a category and a product (with optional image), then
   sign out.
4. As a customer, browse the catalogue, add the product to the cart, add a
   delivery address and place the order.
5. Sign in as the admin and move the order through
   `Pending → Confirmed → Shipped → Delivered`. Cancelling a `Pending` or
   `Confirmed` order restores its stock.
6. The customer sees the new status in **My orders**.

Useful checks:

```powershell
docker compose --profile core ps
docker compose --profile core logs --tail 50 backend
docker compose --profile core logs --tail 50 caddy
curl.exe --noproxy "*" https://localhost/health/ready -k
```

After changing `.env`, recreate the container so it receives the new values:

```powershell
docker compose --profile core up -d --force-recreate backend
```

---

## Tests and verification

### Commands

```powershell
# Backend: builds the solution and runs the full test suite.
dotnet build CommerceCore.sln
dotnet test CommerceCore.sln

# Frontend: install, lint, unit tests and production build.
cd frontend
npm ci
npm run lint
npm run test:run
npm run build
cd ..

# Migration/backup helper tests (no database required).
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\tests\Apply-DockerMigrations.Tests.ps1

# Compose configuration validation.
docker compose --profile core config --quiet
docker compose -f docker-compose.prod.yml --env-file .env.production.example config --quiet
```

Backend tests use SQL Server LocalDB by default on Windows. To point them at
any SQL Server (the reliable choice for CI or a busy machine):

```powershell
$env:COMMERCECORE_TEST_SQLSERVER = "127.0.0.1,1433"
$env:COMMERCECORE_TEST_SQL_USER = "sa"
$env:COMMERCECORE_TEST_SQL_PASSWORD = "<password>"
dotnet test CommerceCore.sln
```

To run the same provider-parameterized integration suite against a
**disposable** PostgreSQL server, set the provider and either a connection
string or separate credentials:

```powershell
$env:COMMERCECORE_TEST_PROVIDER = "PostgreSql"
$env:COMMERCECORE_TEST_POSTGRES = "Host=127.0.0.1;Port=5432;Database=postgres;Username=commercecore;Password=<disposable-password>"
dotnet test CommerceCore.sln

# Alternatively, keep the password out of the connection string:
# $env:COMMERCECORE_TEST_POSTGRES_HOST = "127.0.0.1"
# $env:COMMERCECORE_TEST_POSTGRES_PORT = "5432"
# $env:COMMERCECORE_TEST_POSTGRES_USER = "commercecore"
# $env:COMMERCECORE_TEST_POSTGRES_PASSWORD = "<disposable-password>"
# $env:COMMERCECORE_TEST_POSTGRES_DATABASE = "postgres"
```

Each test fixture creates a uniquely named database, applies that provider's
real migrations, and drops it on dispose. **Never point PostgreSQL test
variables at Neon or any shared/real database**; the suite creates and drops
databases. `xunit.runner.json` caps the suite at two parallel collections so a
small database container is not asked to create several databases at once;
this changes scheduling only, never which assertions run.

Provider selection, model compatibility and query-translation checks require no
database and run in both modes. CI runs the full suite in separate SQL Server
2022 and PostgreSQL 17 jobs, including each context's
`migrations has-pending-model-changes --context ...` check. The PostgreSQL CI
job requires a `COMMERCECORE_CI_POSTGRES_PASSWORD` repository secret for its
ephemeral service container (alongside the existing
`COMMERCECORE_CI_SQL_PASSWORD`).

### What is covered

- Auth: register/login/refresh/logout, cookie flags, CSRF, rotation and reuse
  detection, no debug headers.
- Catalogue, cart, checkout, order status transitions, stock restoration,
  authorization and concurrency, run against the selected real provider
  (SQL Server or PostgreSQL), including provider-specific unique constraints,
  refresh tokens, category case-insensitive uniqueness, admin order-number
  search and health endpoints.
- Provider selection, design-time wrong-provider safeguards, model mapping
  (`rowversion` versus `xmin`, filtered indexes and defaults), and PostgreSQL
  query translation (no database required).
- Addresses, customer management and password rules.
- Product image signature validation and file lifecycle.
- Rate limiting, security headers, correlation IDs and health endpoints.
- Frontend pages, API modules, auth store/refresh coordination, route guards,
  error normalization, formatting and browser end-to-end flows (Playwright,
  including checkout, role guards and session persistence).

### Verified in this workspace

| Check | Result |
| --- | --- |
| Backend build | Passed |
| Backend tests | 341 passed, 0 failed, 0 skipped |
| Frontend tests | 561 passed |
| Frontend lint | Passed |
| Frontend production build | Passed |
| Migration helper tests | 46 passed |
| `docker compose --profile core config` | Valid |
| `docker-compose.prod.yml` config | Valid |
| Backend Docker image build | Passed |
| Frontend Docker image build | Passed |
| Local stack runtime | SQL Server, API, SPA and Caddy healthy |

The backend count is the latest verified result: `dotnet test CommerceCore.sln
--no-build --nologo --verbosity minimal` completed with 341 passed, 0 failed,
0 skipped (341 total). Frontend and infrastructure counts reflect their
respective documented verification runs; they were not rerun as part of this
GitHub preparation batch.

---

## Backup and restore

A backup contains customer data, password hashes and refresh-token hashes.
Treat it as sensitive: encrypt at rest, restrict permissions, keep at least one
copy on different storage, and never commit it. `*.bak` and `backups/` are
git-ignored.

### Local stack (PowerShell scripts)

```powershell
# Create a verified backup in ./backups and print its SHA-256 hash.
./scripts/Backup-Database.ps1

# Restore into a throwaway database for a drill (safe default).
./scripts/Restore-Database.ps1 -BackupFile ./backups/CommerceCore_<timestamp>.bak

# Planned recovery of the live database. Only after stopping the backend,
# confirming no writes are in flight, and taking a fresh backup.
./scripts/Restore-Database.ps1 -BackupFile <verified.bak> -TargetDatabase CommerceCore -Force
```

The backup script runs `BACKUP ... WITH CHECKSUM, COMPRESSION`, verifies with
`RESTORE VERIFYONLY`, copies the file out of the container and prints only the
path, size and hash. The restore script refuses to overwrite an existing
database, runs `DBCC CHECKDB`, and prints the migration-history count.

### Production stack

The PowerShell scripts target the local Compose project. For the production
stack, run SQL inside the container so the password never appears on the host:

```bash
# Backup (run on the server; choose a filename with a UTC timestamp).
docker compose -f docker-compose.prod.yml --env-file .env.production exec -T sqlserver \
  bash -c 'mkdir -p /var/opt/mssql/backup && /opt/mssql-tools18/bin/sqlcmd \
  -S tcp:127.0.0.1,1433 -U sa -P "$MSSQL_SA_PASSWORD" -C -b \
  -Q "BACKUP DATABASE [CommerceCore] TO DISK = N'\''/var/opt/mssql/backup/CommerceCore_manual.bak'\'' WITH CHECKSUM, COMPRESSION, INIT; RESTORE VERIFYONLY FROM DISK = N'\''/var/opt/mssql/backup/CommerceCore_manual.bak'\'' WITH CHECKSUM;"'

# Copy it out (rename with a timestamp on the host).
docker cp commercecore-prod-sqlserver:/var/opt/mssql/backup/CommerceCore_manual.bak \
  ./backups/CommerceCore_$(date -u +%Y%m%dT%H%M%SZ).bak
```

Restore only during planned recovery:

1. Stop the backend so no writes can occur.
2. Take and verify a fresh backup of the current state.
3. Copy the chosen `.bak` into the SQL Server container.
4. Run `RESTORE DATABASE [CommerceCore] ... WITH REPLACE, RECOVERY` and
   `DBCC CHECKDB`.
5. Start the backend and confirm `/health/ready`.
6. Record what was restored and why.

Do not drop the database to "fix" a failed restore. Restore over it, or fix
forward with a migration.

---

## Production deployment

This section is a runbook. It has **not** been executed against a real host
from this workspace, so treat it as a starting point that must be rehearsed.

### What you need

- A Linux VPS or cloud VM with at least 2 vCPU, 4 GB RAM and 40 GB disk
- Docker Engine + Compose v2
- A DNS `A`/`AAAA` record for `APP_DOMAIN` pointing at the server
- Inbound TCP 80 and 443 open; SSH restricted to trusted addresses
- A licensed SQL Server edition for real production data (Express is free but
  limited to 10 GB per database), or a managed SQL Server/Azure SQL instance
- A backup target off the server (object storage, another host)

### First deployment

```bash
# 1. Get the code on the server.
git clone <repository-url> commercecore
cd commercecore
git checkout <reviewed-commit-or-tag>

# 2. Create the production environment file.
cp .env.production.example .env.production
chmod 600 .env.production
# Edit APP_DOMAIN, ACME_EMAIL, MSSQL_SA_PASSWORD, JWT_SIGNING_KEY, MSSQL_PID.
# Generate secrets, for example:
#   openssl rand -base64 48

# 3. Start SQL Server only and wait until it is healthy.
docker compose -f docker-compose.prod.yml --env-file .env.production up -d sqlserver

# 4. Apply the database schema as an explicit, reviewed step.
#    Generate an idempotent SQL Server script from a trusted workstation with the .NET SDK:
#      dotnet ef migrations script --idempotent --context AppDbContext \
#        --project src/CommerceCore.Api --startup-project src/CommerceCore.Api \
#        -o artifacts/migrations.sql
#    Copy artifacts/migrations.sql to the server, then:
docker cp artifacts/migrations.sql commercecore-prod-sqlserver:/tmp/migrations.sql
docker compose -f docker-compose.prod.yml --env-file .env.production exec -T sqlserver \
  bash -c '/opt/mssql-tools18/bin/sqlcmd -S tcp:127.0.0.1,1433 -U sa \
  -P "$MSSQL_SA_PASSWORD" -C -b -i /tmp/migrations.sql'

# 5. Start the application stack.
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build

# 6. Verify.
docker compose -f docker-compose.prod.yml --env-file .env.production ps
curl -fsS https://<APP_DOMAIN>/health/ready
```

Caddy obtains and renews a public certificate automatically once DNS resolves
and ports 80/443 are reachable. No Certbot cron job is required. The
production Caddyfile adds HSTS and other response headers.

### Environment and secrets

- Only 80/443 are published by the production stack. SQL Server and the API
  stay on the private Docker network.
- `.env.production` is read by Compose and must be `chmod 600`.
- After creating the first admin, remove `ADMIN_BOOTSTRAP_*` and recreate the
  backend so the credentials are no longer in its environment.
- The Compose template connects as `sa` for simplicity. For a real deployment,
  create a least-privilege login for the API (DML only) and a separate
  migration login (DDL), update the connection string, and enable certificate
  validation instead of `TrustServerCertificate=True`.

### Updates and rollback

```bash
# Update
git fetch --all
git checkout <new-reviewed-commit>
# Back up first. Apply expanded, backward-compatible migrations before the
# new application version starts, then:
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
curl -fsS https://<APP_DOMAIN>/health/ready
```

Rollback:

- **Application:** check out the previous commit and rebuild/restart. The
  expand/contract migration rule keeps the old code compatible with the new
  schema.
- **Database:** restore the pre-deployment backup as a planned recovery, or
  fix forward with a new migration. Never run `Down` migrations automatically
  in production.
- Keep the previous image tag/commit and the verified backup until the new
  version has been stable long enough.

### Operations checklist

- [ ] SQL Server healthy, `/health/ready` returns 200.
- [ ] HTTPS certificate valid; HTTP redirects to HTTPS.
- [ ] Register/login/logout and refresh survive a page reload.
- [ ] Admin can create a product; customer can check out.
- [ ] Backups run on a schedule and a restore drill has succeeded.
- [ ] Logs are shipped or at least rotated; disk space is monitored.
- [ ] Only 80/443 are publicly reachable; SSH is restricted.
- [ ] Bootstrap credentials removed after the first admin exists.

See [OPERATIONS.md](OPERATIONS.md) for migration, connection-resilience,
backup and secret-handling details.

---

## Sample workflow

End-to-end happy path:

1. `POST /api/v1/auth/register` with name, email and a 12+ character password.
   The response contains a 15-minute access token and sets the refresh cookie.
2. `GET /api/v1/products?search=keyboard` returns active products.
3. `POST /api/v1/cart/me/items` with `{ "productId": 1, "quantity": 2 }`.
4. `GET /api/v1/customers/me/addresses`; add one with
   `POST /api/v1/customers/me/addresses` if the list is empty.
5. `POST /api/v1/orders/me` with `{ "shippingAddressId": 1 }`. The server
   validates stock, deducts it atomically, snapshots prices and address, creates
   the order and clears the cart in one transaction.
6. `GET /api/v1/orders/me` shows the order as `Pending`.
7. An admin signs in, calls
   `PUT /api/v1/orders/admin/orders/{id}/status` with
   `{ "status": "Confirmed" }`, then `Shipped`, then `Delivered`.
8. The customer sees each new status. Cancelling from `Pending` or `Confirmed`
   restores stock; terminal states cannot be changed again.

Invalid transitions return `400` with a clear problem title. Insufficient
stock returns `409`. Another customer's order returns `404`, not `403`, so the
API does not confirm that the order exists.

---

## Technical decisions

| Decision | Why |
| --- | --- |
| Modular monolith, not microservices | One deployable unit is cheaper, simpler to debug and appropriate for this size. Each module still has clear boundaries. |
| Controllers + service layer, no generic repository | Keeps HTTP concerns separate from business rules while letting EF Core do its job. |
| DTOs for every request/response | Prevents over-posting, hides password hashes/navigation properties, and keeps the API contract stable. |
| Explicit migrations, never on startup | A deploy cannot silently reshape the database; migrations are reviewed and applied as a deliberate step. |
| Transactional checkout with conditional stock update | Prevents overselling and partial orders under concurrent requests. |
| Row-version concurrency on cart/order writes | Rejects stale updates instead of silently losing another user's change. |
| Snapshot product/address data on orders | Order history must not change when the catalogue or address book changes. |
| Short access token + rotating refresh token | Limits the blast radius of a leaked access token and makes refresh-token reuse detectable. |
| Access token in memory, refresh token in HttpOnly cookie | Reduces token theft via XSS and avoids localStorage persistence. |
| CSRF header on refresh/logout | Custom headers cannot be sent by a cross-site HTML form; defence in depth with `SameSite=Strict`. |
| PBKDF2 via `PasswordHasher<T>` | Framework-maintained, salted and upgradeable; no custom crypto. |
| Admin bootstrap from environment, only when no admin exists | Solves the first-admin problem without a default password or seed script. |
| Soft delete for catalogue | Keeps order history and foreign keys valid while hiding retired items. |
| Magic-byte image validation + generated names | A renamed `.exe` cannot pass as an image; client paths never reach the filesystem. |
| Caddy as the only entry point | One place for TLS, routing and compression; the API and database stay private. |
| Health split into live/ready | Liveness must not fail because SQL Server is briefly unavailable; readiness must. |
| Real SQL Server and PostgreSQL in tests | In-memory providers hide SQL-specific behaviour (filtered indexes, concurrency tokens, locking, transactions). SQL Server stays the default; PostgreSQL is an explicit, independently migrated provider. |

---

## Known limitations

These are deliberate boundaries, not hidden bugs:

- **No payment processing.** Orders are recorded and managed; there is no card
  gateway, refund or invoice flow.
- **No email.** There is no verification email, password-reset email or order
  notification.
- **Changing a password does not revoke other refresh tokens.** The current
  session keeps working, and any other signed-in device stays valid until its
  refresh token expires. A full "sign out everywhere" flow is not included.
- **Single display currency.** Prices are stored as `decimal` with no currency
  column; the SPA formats them as INR.
- **No reviews, wishlists or discount codes.**
- **Expired refresh tokens are not purged automatically.** They remain in the
  table for audit; a scheduled cleanup job is not included.
- **Rate limiting is in-process.** A multi-instance deployment needs a
  distributed limiter (for example Redis) to enforce a global limit.
- **Product images use a local volume.** There is no object storage or CDN;
  the production stack keeps them on the `product-images` volume.
- **No automated production deployment.** `deploy.yml` is a readiness check
  only. The deployment section is a runbook, not an executed pipeline.
- **Local TLS is not public.** The local Caddyfile uses an internal CA; only
  the production Caddyfile requests public certificates.
- **`sa` in the Compose templates.** Convenient for a demo; production should
  use least-privilege logins and full certificate validation.
- **No centralized monitoring.** Logs are structured and rotated, but there is
  no metrics/tracing backend.
- **PostgreSQL is an additional provider, not the default deployment.**
  SQL Server remains the default local Docker stack. PostgreSQL/Neon migrations
  and deployment are explicit operator steps; the API still never migrates on
  startup. PostgreSQL has its own migration set and is verified only against a
  disposable PostgreSQL server, never Neon.

---

## Further documents

| Document | Purpose |
| --- | --- |
| [OPERATIONS.md](OPERATIONS.md) | Migrations, backup/restore, resilience, deployment and secrets |
| [AGENTS.md](AGENTS.md) | Working agreement for contributors and AI agents |
| [PROJECT_PLAN.md](PROJECT_PLAN.md) | Original objectives, modules and API plan |
| [GIT_WORKFLOW.md](GIT_WORKFLOW.md) | Branching, commit and push rules |
| [COMMERCECORE_PROFESSIONAL_ENGINEERING_REVIEW.txt](COMMERCECORE_PROFESSIONAL_ENGINEERING_REVIEW.txt) | Prioritized engineering audit and baseline |
| [COMMERCECORE_PROFESSIONAL_REFINEMENT_REPORT.txt](COMMERCECORE_PROFESSIONAL_REFINEMENT_REPORT.txt) | Batch-by-batch refinement changes and verification |
| [COMMERCECORE_FINAL_COMPLETION_REPORT.txt](COMMERCECORE_FINAL_COMPLETION_REPORT.txt) | Final audit and verification record |
