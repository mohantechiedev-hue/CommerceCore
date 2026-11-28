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
- Products can be searched and filtered by category and price.

### Customers
- Customers can register and maintain a profile (name, email, addresses).
- A customer can have multiple shipping/billing addresses.

### Shopping Cart
- A customer can add products to a cart, change quantities, and remove items.
- Cart totals are calculated from current product prices.
- A cart cannot contain more than the available stock.

### Orders
- A customer can place an order from their cart.
- Placing an order reduces product stock and records the order lines with the price at the time of purchase.
- An order has a lifecycle: **Pending → Confirmed → Shipped → Delivered**, and can be **Cancelled** before shipping.
- Customers can view their own order history; staff can view all orders.

### Inventory
- Stock levels are adjusted when orders are placed and when orders are cancelled.
- The system prevents overselling (never allow stock below zero).

### Payments (simplified)
- Record a payment against an order with a status (Pending, Paid, Failed, Refunded).
- No real payment gateway integration in this phase — payment is simulated.

### Administration
- Staff can manage products, categories, and order statuses.
- Staff can see a simple sales summary (orders count, revenue).

### Out of scope (for now)
- Multi-currency, tax engines, shipping-provider integration, real payment gateways,
  recommendations, reviews, discounts/coupons, and a front-end UI.

---

## 3. User Roles

| Role | Description | Main capabilities |
| --- | --- | --- |
| **Guest** | Not logged in | Browse products and categories |
| **Customer** | Registered shopper | Manage profile and addresses, manage cart, place orders, view own orders |
| **Staff** | Store employee | Manage products and categories, view and update all orders, view sales summary |
| **Admin** | System owner | Everything Staff can do, plus manage staff accounts and system settings |

> Authentication and authorisation are **planned but not built yet**. They will be introduced as their own module.

---

## 4. Major Modules

Modules are listed in the order they will likely be built. Each is a self-contained slice of the system.

| # | Module | Purpose |
| --- | --- | --- |
| 1 | **Project Foundation** | Solution structure, configuration, database connection, health endpoint |
| 2 | **Categories** | Create, read, update, delete product categories |
| 3 | **Products** | Product catalogue, pricing, stock, search and filtering |
| 4 | **Customers** | Customer profiles and addresses |
| 5 | **Authentication & Authorisation** | Registration, login, roles, protected endpoints |
| 6 | **Shopping Cart** | Cart items, quantities, totals, stock checks |
| 7 | **Orders** | Order placement, order lines, status lifecycle |
| 8 | **Inventory** | Stock adjustment rules tied to order events |
| 9 | **Payments** | Simulated payment records and statuses |
| 10 | **Reporting** | Basic sales summary for staff |

---

## 5. Database Entities

Initial entity design. Fields may be refined when each module is implemented.

### Category
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| Name | string | Required, unique |
| Description | string? | Optional |
| IsActive | bool | Soft enable/disable |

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

### Customer
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| FirstName | string | Required |
| LastName | string | Required |
| Email | string | Required, unique |
| PhoneNumber | string? | Optional |
| PasswordHash | string? | Added with the authentication module |
| CreatedAtUtc | datetime2 | Audit |

### Address
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| CustomerId | int (FK) | → Customer |
| Line1 | string | Required |
| Line2 | string? | Optional |
| City | string | Required |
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

### Order
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| OrderNumber | string | Human-readable, unique |
| CustomerId | int (FK) | → Customer |
| Status | enum | Pending, Confirmed, Shipped, Delivered, Cancelled |
| ShippingAddressId | int (FK) | → Address |
| TotalAmount | decimal(18,2) | Sum of order lines |
| PlacedAtUtc | datetime2 | When the order was placed |

### OrderItem
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| OrderId | int (FK) | → Order |
| ProductId | int (FK) | → Product |
| ProductName | string | Snapshot at purchase time |
| UnitPrice | decimal(18,2) | Snapshot at purchase time |
| Quantity | int | Must be > 0 |

### Payment
| Field | Type | Notes |
| --- | --- | --- |
| Id | int (PK) | Identity |
| OrderId | int (FK) | → Order, one payment per order (simplified) |
| Amount | decimal(18,2) | Must match order total |
| Status | enum | Pending, Paid, Failed, Refunded |
| Method | string | e.g. "Simulated" |
| PaidAtUtc | datetime2? | Set when paid |

### Relationships at a glance
```
Category 1 ── * Product
Customer 1 ── * Address
Customer 1 ── 1 Cart 1 ── * CartItem * ── 1 Product
Customer 1 ── * Order 1 ── * OrderItem * ── 1 Product
Order    1 ── 1 Payment
```

---

## 6. API Requirements

General conventions:
- REST-style, JSON request/response.
- Versioned base route: `/api/v1/...`
- Consistent response shape and HTTP status codes (200, 201, 204, 400, 404, 409).
- Input validated with DTOs and model validation — entities are never bound directly.
- Errors return a safe problem-details style payload.

### Planned endpoints (high level)

**Categories**
- `GET /api/v1/categories` — list
- `GET /api/v1/categories/{id}` — detail
- `POST /api/v1/categories` — create *(Staff)*
- `PUT /api/v1/categories/{id}` — update *(Staff)*
- `DELETE /api/v1/categories/{id}` — deactivate *(Staff)*

**Products**
- `GET /api/v1/products` — list with filtering (`categoryId`, `search`, `minPrice`, `maxPrice`) and paging
- `GET /api/v1/products/{id}` — detail
- `POST /api/v1/products` — create *(Staff)*
- `PUT /api/v1/products/{id}` — update *(Staff)*
- `DELETE /api/v1/products/{id}` — deactivate *(Staff)*

**Customers**
- `GET /api/v1/customers/me` — own profile *(Customer)*
- `PUT /api/v1/customers/me` — update own profile *(Customer)*
- `GET /api/v1/customers/me/addresses` — list addresses *(Customer)*
- `POST /api/v1/customers/me/addresses` — add address *(Customer)*

**Cart**
- `GET /api/v1/cart` — current cart *(Customer)*
- `POST /api/v1/cart/items` — add item *(Customer)*
- `PUT /api/v1/cart/items/{id}` — change quantity *(Customer)*
- `DELETE /api/v1/cart/items/{id}` — remove item *(Customer)*

**Orders**
- `POST /api/v1/orders` — place order from cart *(Customer)*
- `GET /api/v1/orders` — own orders *(Customer)* / all orders *(Staff)*
- `GET /api/v1/orders/{id}` — order detail
- `PUT /api/v1/orders/{id}/status` — change status *(Staff)*
- `POST /api/v1/orders/{id}/cancel` — cancel *(Customer/Staff)*

**Payments**
- `POST /api/v1/orders/{id}/payment` — create simulated payment *(Customer)*
- `GET /api/v1/orders/{id}/payment` — payment status

**Reporting**
- `GET /api/v1/reports/sales-summary` — orders count and revenue *(Staff)*

> Endpoint details will be finalised when each module is implemented. Roles in *(italics)* require the authentication module.

---

## 7. Development Phases

Each phase ends with a build, passing tests, and a review before the next phase starts.

### Phase 0 — Planning (current)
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

### Phase 5 — Payments & Reporting
- Simulated payments.
- Sales summary reporting.

### Phase 6 — Hardening
- Validation review, error handling review, security review.
- Test coverage improvements.
- API documentation polish.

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
