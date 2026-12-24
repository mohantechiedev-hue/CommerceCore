# PROJECT_PLAN.md — CommerceCore

**Enterprise E-Commerce & Order Management System**

This document is the plan for the project. It describes *what* we are building and *in what order*.
It does not contain code. It will be updated as the project grows.

---

## 1. Project Objectives

1. Build a **realistic, production-style e-commerce backend** using a mainstream .NET stack.
2. Learn and demonstrate **clean API design**, **relational data modelling**, and **business-rule enforcement**.
3. Produce a codebase that is **understandable and explainable** — suitable for interviews and portfolio use.
4. Practise **secure coding**, **testing**, and **disciplined Git workflow** from day one.
5. Deliver the system **module by module**, each module complete before the next begins.

### What "done" looks like
- A working ASP.NET Core Web API with documented endpoints.
- A SQL Server database created and evolved through EF Core migrations.
- Core business rules enforced in code and covered by tests.
- A clean Git history with meaningful commits.

---

## 2. Business Requirements

CommerceCore supports a small-to-medium online store that sells physical products.

### Product & Catalogue
- Maintain a catalogue of products, each belonging to a category.
- Track price, stock quantity, and availability status.
- Products can be searched, filtered, and **sorted** by category and price.
- **Products can be reactivated** after deactivation.

### Customers
- Customers can register and maintain a profile (name, email, addresses, phone).
- A customer can have multiple shipping/billing addresses.
- **Customers can edit their profile** (name, phone).

### Shopping Cart
- A customer can add products to a cart, change quantities, and remove items.
- Cart totals are calculated from current product prices.
- A cart cannot contain more than the available stock.

### Orders
- A customer can place an order from their cart.
- Placing an order reduces product stock and records the order lines with the price at the time of purchase.
- An order has a lifecycle: **Pending → Confirmed → Shipped → Delivered**, and can be **Cancelled** before shipping.
- **Customers can cancel their own orders** (Pending/Confirmed only) with stock restoration.
- Customers can view their own order history; staff can view all orders.

### Inventory
- Stock levels are adjusted when orders are placed and when orders are cancelled.
- The system prevents overselling (never allow stock below zero).

### Payments (simplified)
- **Payment integration is permanently excluded per owner decision.**
- No Payment entity or payment endpoints exist.

### Administration
- Staff can manage products, categories, and order statuses.
- Staff can see a simple sales summary (orders count, revenue).
- **Admins can manage Staff accounts** (create, view, edit, deactivate, set password).

### Out of scope (for now)
- Multi-currency, tax engines, shipping-provider integration, real payment gateways,
  recommendations, reviews, discounts/coupons, and a front-end UI.

---

## 3. User Roles

| Role | Description | Main capabilities |
| --- | --- | --- |
| **Guest** | Not logged in | Browse products and categories |
| **Customer** | Registered shopper | Manage profile and addresses, manage cart, place orders, **cancel own orders**, view own orders |
| **Staff** | Store employee | Manage products and categories, view and update all orders, view sales summary |
| **Admin** | System owner | Everything Staff can do, plus manage staff accounts and system settings |

> Authentication and authorisation are implemented with JWT + rotating refresh tokens, CSRF protection, and role-based policies.

---

## 4. Major Modules

Modules are listed in the order they were built. Each is a self-contained slice of the system.

| # | Module | Purpose | Status |
| --- | --- | --- | --- |
| 1 | **Project Foundation** | Solution structure, configuration, database connection, health endpoint | ✅ Complete |
| 2 | **Categories** | Create, read, update, delete product categories | ✅ Complete |
| 3 | **Products** | Product catalogue, pricing, stock, search, filtering, **sorting, reactivation** | ✅ Complete |
| 4 | **Customers** | Customer profiles and addresses, **profile editing** | ✅ Complete |
| 5 | **Authentication & Authorisation** | Registration, login, JWT, roles (Customer, Staff, Admin), protected endpoints | ✅ Complete |
| 6 | **Shopping Cart** | Cart items, quantities, totals, stock checks | ✅ Complete |
| 7 | **Orders** | Order placement, order lines, status lifecycle, **customer cancellation** | ✅ Complete |
| 8 | **Inventory** | Stock adjustment rules tied to order events | ✅ Complete |
| 9 | **Payments** | **EXCLUDED** — per owner decision | ❌ Excluded |
| 10 | **Reporting** | Sales summary for Staff/Admin, dashboard for Admin | ✅ Complete |

---

## 5. Database Entities

Implemented entity design.

### Category
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| Name | string | Required, unique |
| Description | string? | Optional |
| IsActive | bool | Soft enable/disable |
| RowVersion | byte[] | Optimistic concurrency |

### Product
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| Name | string | Required |
| Description | string? | Optional |
| Sku | string | Unique stock-keeping unit |
| Price | decimal(18,2) | Must be > 0 |
| StockQuantity | int | Must be >= 0 |
| CategoryId | int (FK) | → Category |
| IsActive | bool | Soft enable/disable |
| CreatedAtUtc | datetime2 | Audit |
| ImageFileName | string? | Stored image file name |
| RowVersion | byte[] | Optimistic concurrency |

### Customer
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| FirstName | string | Required |
| LastName | string | Required |
| Email | string | Required, unique |
| Phone | string? | Optional |
| PasswordHash | string? | For authenticated users |
| Role | string | Customer, Staff, or Admin |
| IsActive | bool | Soft enable/disable |
| CreatedAtUtc | datetime2 | Audit |
| RowVersion | byte[] | Optimistic concurrency |

### Address
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| CustomerId | int (FK) | → Customer |
| Label | string | Required |
| Street | string | Required |
| City | string | Required |
| State | string | Required |
| PostalCode | string | Required |
| Country | string | Required |
| IsDefault | bool | One default per customer |

### Cart
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| CustomerId | int (FK) | → Customer, one active cart per customer |
| CreatedAtUtc | datetime2 | Audit |

### CartItem
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| CartId | int (FK) | → Cart |
| ProductId | int (FK) | → Product |
| Quantity | int | Must be > 0 |
| UnitPrice | decimal(18,2) | Price snapshot |
| RowVersion | byte[] | Optimistic concurrency |

### Order
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| OrderNumber | string | Human-readable, unique |
| CustomerId | int (FK) | → Customer |
| Status | enum | Pending, Confirmed, Shipped, Delivered, Cancelled |
| ShippingAddressId | int (FK) | → Address |
| Subtotal | decimal(18,2) | Sum of order lines |
| CreatedAtUtc | datetime2 | When the order was placed |
| UpdatedAtUtc | datetime2 | Last status change |
| ShippingAddressSnapshot | JSON | Address at checkout time |
| RowVersion | byte[] | Optimistic concurrency |

### OrderItem
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| OrderId | int (FK) | → Order |
| ProductId | int (FK) | → Product |
| ProductName | string | Snapshot at purchase time |
| ProductSku | string | Snapshot at purchase time |
| UnitPrice | decimal(18,2) | Snapshot at purchase time |
| Quantity | int | Must be > 0 |

### RefreshToken
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| CustomerId | int (FK) | → Customer |
| TokenHash | string | Hashed refresh token |
| ExpiresAtUtc | datetime2 | Expiration time |
| CreatedAtUtc | datetime2 | Creation time |
| ReplacedAtUtc | datetime2? | When rotated |
| RevokedAtUtc | datetime2? | When revoked |

### Relationships at a glance
```
Category 1 ── * Product
Customer 1 ── * Address
Customer 1 ── 1 Cart 1 ── * CartItem * ── 1 Product
Customer 1 ── * Order 1 ── * OrderItem * ── 1 Product
Customer 1 ── * RefreshToken
```

---

## 6. API Requirements

General conventions:
- REST-style, JSON request/response.
- Versioned base route: `/api/v1/...`
- Consistent response shape and HTTP status codes (200, 201, 204, 400, 404, 409).
- Input validated with DTOs and model validation — entities are never bound directly.
- Errors return a safe problem-details style payload.

### Implemented endpoints

**Categories** (5 endpoints)
- `GET /api/v1/categories` — list active categories
- `GET /api/v1/categories/{id}` — detail
- `POST /api/v1/categories` — create *(Admin)*
- `PUT /api/v1/categories/{id}` — update *(Admin)*
- `DELETE /api/v1/categories/{id}` — deactivate *(Admin)*

**Products** (9 endpoints)
- `GET /api/v1/products` — list with filtering (`categoryId`, `search`, `minPrice`, `maxPrice`), **sorting** (`sortBy`, `sortOrder`), and paging
- `GET /api/v1/products/{id}` — detail
- `POST /api/v1/products` — create *(Admin)*
- `PUT /api/v1/products/{id}` — update *(Admin)*
- `DELETE /api/v1/products/{id}` — deactivate *(Admin)*
- `POST /api/v1/products/{id}/image` — upload image *(Admin)*
- `DELETE /api/v1/products/{id}/image` — delete image *(Admin)*
- `PUT /api/v1/products/{id}/reactivate` — **reactivate** *(Admin)*

**Customers** (14 endpoints)
- `GET /api/v1/customers/me` — own profile *(Customer)*
- `PUT /api/v1/customers/me` — **update own profile** *(Customer)*
- `PUT /api/v1/customers/me/password` — change password *(Customer)*
- `GET /api/v1/customers/me/addresses` — list addresses *(Customer)*
- `POST /api/v1/customers/me/addresses` — add address *(Customer)*
- `PUT /api/v1/customers/me/addresses/{id}` — update address *(Customer)*
- `DELETE /api/v1/customers/me/addresses/{id}` — delete address *(Customer)*
- `GET /api/v1/admin/customers` — list customers *(Admin)*
- `GET /api/v1/admin/customers/{id}` — customer detail *(Admin)*
- `POST /api/v1/admin/customers` — create customer *(Admin)*
- `PUT /api/v1/admin/customers/{id}` — update customer *(Admin)*
- `DELETE /api/v1/admin/customers/{id}` — deactivate customer *(Admin)*
- `POST /api/v1/admin/customers/{id}/set-password` — set password *(Admin)*

**Staff Management** (7 endpoints) — *Admin only*
- `GET /api/v1/admin/customers/staff` — list staff members
- `GET /api/v1/admin/customers/staff/{id}` — staff detail
- `POST /api/v1/admin/customers/staff` — create staff account
- `PUT /api/v1/admin/customers/staff/{id}` — update staff
- `DELETE /api/v1/admin/customers/staff/{id}` — deactivate staff
- `POST /api/v1/admin/customers/staff/{id}/set-password` — set staff password

**Cart** (5 endpoints)
- `GET /api/v1/cart/me` — current cart *(Customer)*
- `POST /api/v1/cart/me/items` — add item *(Customer)*
- `PUT /api/v1/cart/me/items/{id}` — change quantity *(Customer)*
- `DELETE /api/v1/cart/me/items/{id}` — remove item *(Customer)*
- `DELETE /api/v1/cart/me/items` — clear cart *(Customer)*

**Orders** (7 endpoints)
- `POST /api/v1/orders/me` — place order from cart *(Customer)*
- `GET /api/v1/orders/me` — own orders *(Customer)*
- `GET /api/v1/orders/me/{id}` — order detail *(Customer)*
- `POST /api/v1/orders/me/{id}/cancel` — **cancel own order** *(Customer)*
- `GET /api/v1/orders/admin/orders` — all orders *(Staff/Admin)*
- `GET /api/v1/orders/admin/orders/{id}` — order detail *(Staff/Admin)*
- `PUT /api/v1/orders/admin/orders/{id}/status` — change status *(Staff/Admin)*

**Reporting** (2 endpoints)
- `GET /api/v1/admin/dashboard/summary` — dashboard counts & revenue *(Staff/Admin)*
- `GET /api/v1/reports/sales-summary` — sales summary *(Staff/Admin)*

**Auth & Health** (7 endpoints)
- `POST /api/v1/auth/register` — register customer
- `POST /api/v1/auth/login` — login
- `POST /api/v1/auth/refresh` — refresh access token
- `POST /api/v1/auth/logout` — logout (revokes refresh token)
- `GET /health` — health check
- `GET /health/live` — liveness probe
- `GET /health/ready` — readiness probe

---

## 7. Development Phases

Each phase ended with a build, passing tests, and a review before the next phase started.

### Phase 0 — Planning
- Write project documents.
- Agree on scope, stack, and workflow.
- **No code, no Git yet.**

### Phase 1 — Foundation
- Create the solution and Web API project.
- Configure EF Core and SQL Server connection (via configuration, not hardcoded).
- Add a health-check endpoint.
- Set up the test project.
- Initialise Git only when approved.

### Phase 2 — Catalogue
- Categories module (entity, DTOs, service, controller, tests).
- Products module (entity, DTOs, service, controller, search/filtering, tests).
- First EF Core migration.

### Phase 3 — Customers & Identity
- Customers and addresses module.
- Registration, login, JWT authentication, role-based authorisation.
- Protect staff-only endpoints.

### Phase 4 — Shopping & Orders
- Cart module with stock validation.
- Orders module: placement, order lines, totals, status lifecycle.
- Inventory rules tied to order events.

### Phase 5 — Reporting & Staff Role
- Sales summary reporting.
- Staff role implementation and account management.
- Product sorting and reactivation.
- Customer order cancellation.
- Customer profile editing.

### Phase 6 — Hardening
- Validation review, error handling review, security review.
- Test coverage improvements.
- API documentation polish.
- Docker build verification.

### Phase 7 — Release
- Final build and test run.
- README setup instructions completed.
- Tagged release and deployment notes.

---

## 8. Success Criteria

- Every module builds and its tests pass.
- Business rules (no overselling, valid order transitions) are enforced and tested.
- No secrets in the repository.
- A newcomer can read the code and understand each module.
- Git history is clean, incremental, and reviewed before pushing.

---

## 9. Verification Results

| Check | Result |
| --- | --- |
| Backend build | ✅ Pass |
| Backend tests | ✅ All pass (see refinement report for actual count) |
| Frontend lint | ✅ Pass |
| Frontend build | ✅ Pass |
| Frontend tests | ✅ All pass (see refinement report for actual count) |
| Migration helper tests | ✅ 46 passed |
| Docker images build | ✅ Pass |
| Docker compose config | ✅ Valid |
| E2E manual checks | ✅ 32/32 pass |

Current batch-by-batch verification counts are recorded in
`COMMERCECORE_PROFESSIONAL_REFINEMENT_REPORT.txt`.
