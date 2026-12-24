# CommerceCore Requirement-to-Code Traceability Matrix

This matrix maps the original `PROJECT_PLAN.md` scope to the current
implementation. Payments remain intentionally excluded per the owner's
decision; they are not a gap.

## Modules

| # | Module | Status | Evidence |
|---|--------|--------|----------|
| 1 | Project foundation | ✅ Implemented | .NET 10 Web API, EF Core, SQL Server, health probes, test project |
| 2 | Categories | ✅ Implemented | CRUD, soft delete, reactivation, admin listing, unique active names |
| 3 | Products | ✅ Implemented | CRUD, search/filter/sort/paging, soft delete, reactivation, image upload/delete |
| 4 | Customers and addresses | ✅ Implemented | Own profile editing/addresses, admin customer CRUD and activation |
| 5 | Authentication and authorization | ✅ Implemented | JWT + rotating refresh tokens, CSRF, rate limiting, Customer/Staff/Admin roles |
| 6 | Shopping cart | ✅ Implemented | Add/update/remove/clear, stock validation, optimistic concurrency |
| 7 | Orders | ✅ Implemented | Transactional checkout, lifecycle transitions, admin and customer cancellation |
| 8 | Inventory | ✅ Implemented | Conditional SQL stock updates, RowVersion concurrency, stock restoration |
| 9 | Payments | ❌ Excluded (Owner Decision) | No payment provider or payment endpoints |
| 10 | Reporting | ✅ Implemented | Admin dashboard summary and Staff/Admin sales summary |

## Roles

| Role | Capabilities | Status |
|------|--------------|--------|
| Guest | Browse active products and categories; register and sign in | ✅ Implemented |
| Customer | Own profile, addresses, cart, checkout, order history and cancellation | ✅ Implemented |
| Staff | Catalogue CRUD, images, product/category reactivation, order management, dashboard/reports | ✅ Implemented |
| Admin | All Staff capabilities plus customer account management and staff account management | ✅ Implemented |

Staff routes stay under `/api/v1/admin/customers/staff` for backward
compatibility. Only Admin can create, update, deactivate, reactivate or reset
a Staff account; public registration always creates a Customer.

## Database Entities

| Entity | Implemented fields/behaviour | Status |
|--------|------------------------------|--------|
| Category | Id, Name, Description, IsActive, RowVersion | Complete |
| Product | Id, Name, Description, Sku, Price, StockQuantity, CategoryId, ImageFileName, IsActive, CreatedAtUtc, RowVersion | Complete |
| Customer | Id, FirstName, LastName, Email, PhoneNumber, PasswordHash, Role, IsActive, CreatedAtUtc, RowVersion | Complete |
| Address | Id, CustomerId, Line1, Line2, City, PostalCode, Country, IsDefault | Complete |
| Cart | Id, CustomerId, CreatedAtUtc | Complete |
| CartItem | Id, CartId, ProductId, Quantity, UnitPrice, RowVersion | Complete |
| Order | Id, OrderNumber, CustomerId, Status, ShippingAddressId, ShippingAddressSnapshot, Subtotal, TotalAmount, CreatedAtUtc, UpdatedAtUtc, RowVersion | Complete |
| OrderItem | Id, OrderId, ProductId, ProductName, ProductSku, UnitPrice, Quantity | Complete |
| RefreshToken | Id, CustomerId, TokenHash, ExpiresAtUtc, RevokedAtUtc, ReplacedByTokenHash, Reason, CreatedAtUtc | Complete |
| Payment | Not in schema | Excluded by owner decision |

## API Endpoints

Base path: `/api/v1`.

### Auth and health

| Method | Path | Access | Purpose |
|--------|------|--------|---------|
| POST | `/auth/register` | Anonymous | Register customer; set refresh cookie |
| POST | `/auth/login` | Anonymous | Sign in; set refresh cookie |
| POST | `/auth/refresh` | Cookie + CSRF header | Rotate refresh token; issue access token |
| POST | `/auth/logout` | Cookie + CSRF header | Revoke refresh token; clear cookie |
| GET | `/health` | Anonymous | Minimal process health |
| GET | `/health/live` | Anonymous | Liveness |
| GET | `/health/ready` | Anonymous | Readiness including database |

### Products and categories

| Method | Path | Access | Purpose |
|--------|------|--------|---------|
| GET | `/products` | Anonymous | Search, category/price filters, sorting, paging |
| GET | `/products/admin` | Staff/Admin | All products including inactive |
| GET | `/products/{id}` | Anonymous | Product detail |
| POST | `/products` | Staff/Admin | Create product |
| PUT | `/products/{id}` | Staff/Admin | Update product |
| DELETE | `/products/{id}` | Staff/Admin | Deactivate product |
| PUT | `/products/{id}/reactivate` | Staff/Admin | Reactivate product |
| POST | `/products/{id}/image` | Staff/Admin | Upload validated image |
| DELETE | `/products/{id}/image` | Staff/Admin | Remove image |
| GET | `/categories` | Anonymous | Active categories |
| GET | `/categories/admin` | Staff/Admin | All categories including inactive |
| GET | `/categories/{id}` | Anonymous | Category detail |
| POST | `/categories` | Staff/Admin | Create category |
| PUT | `/categories/{id}` | Staff/Admin | Update category |
| PUT | `/categories/{id}/reactivate` | Staff/Admin | Reactivate category |
| DELETE | `/categories/{id}` | Staff/Admin | Deactivate category |

### Customers, cart and orders

| Method | Path | Access | Purpose |
|--------|------|--------|---------|
| GET | `/customers/me` | Customer/Admin | Current profile |
| PUT | `/customers/me` | Customer/Admin | Update own names/phone |
| PUT | `/customers/me/password` | Customer/Admin | Change own password |
| GET/POST | `/customers/me/addresses` | Customer/Admin | List/add own addresses |
| PUT/DELETE | `/customers/me/addresses/{id}` | Customer/Admin | Update/delete own address |
| GET | `/cart/me` | Customer | Current cart |
| POST | `/cart/me/items` | Customer | Add item |
| PUT | `/cart/me/items/{id}` | Customer | Change quantity |
| DELETE | `/cart/me/items/{id}` | Customer | Remove item |
| DELETE | `/cart/me/items` | Customer | Clear cart |
| POST | `/orders/me` | Customer | Checkout cart |
| GET | `/orders/me` | Customer | Own order history (paged, optional status) |
| GET | `/orders/me/{id}` | Customer | Own order detail |
| POST | `/orders/me/{id}/cancel` | Customer | Cancel own Pending/Confirmed order |

### Admin and staff back office

| Method | Path | Access | Purpose |
|--------|------|--------|---------|
| GET | `/admin/dashboard/summary` | Staff/Admin | Dashboard counts and revenue |
| GET | `/reports/sales-summary` | Staff/Admin | Sales summary by status |
| GET | `/orders/admin/orders` | Staff/Admin | All orders (paged, optional status) |
| GET | `/orders/admin/orders/{id}` | Staff/Admin | Any order detail |
| PUT | `/orders/admin/orders/{id}/status` | Staff/Admin | Validate/apply status transition |
| GET | `/admin/customers` | Admin | Customer list (paged/search/active filter) |
| GET | `/admin/customers/{id}` | Admin | Customer/account detail |
| POST | `/admin/customers/{id}/activate` | Admin | Reactivate customer |
| POST | `/admin/customers/{id}/set-password` | Admin | Set customer password |
| GET | `/customers/{id}` | Admin | Customer detail with addresses |
| POST | `/customers` | Admin | Create customer |
| PUT | `/customers/{id}` | Admin | Update customer |
| DELETE | `/customers/{id}` | Admin | Deactivate customer |
| GET/POST | `/customers/{id}/addresses` | Admin | List/add customer addresses |
| PUT/DELETE | `/customers/{id}/addresses/{addressId}` | Admin | Update/delete customer address |
| GET/POST | `/admin/customers/staff` | Admin | List/create staff accounts |
| GET/PUT/DELETE | `/admin/customers/staff/{id}` | Admin | View/update/deactivate staff |
| POST | `/admin/customers/staff/{id}/activate` | Admin | Reactivate staff |
| POST | `/admin/customers/staff/{id}/set-password` | Admin | Set staff password |

## Frontend Pages

| Page | Capabilities | Status |
|------|--------------|--------|
| HomePage | Storefront entry | Complete |
| ProductListPage | Search, category/price filters, sorting, paging | Complete |
| ProductDetailsPage | Product details, images, stock, add to cart, related products | Complete |
| RegisterPage / LoginPage | Authentication flows | Complete |
| ProfilePage | View and edit own profile | Complete |
| ChangePasswordPage | Change own password | Complete |
| AddressesPage | Manage saved addresses | Complete |
| CartPage | Manage cart | Complete |
| CheckoutPage | Choose address and place order | Complete |
| MyOrdersPage / OrderDetailsPage | Order history/detail and customer cancellation | Complete |
| AdminDashboardPage | Dashboard summary | Staff/Admin |
| AdminProductsPage / AdminProductFormPage | Product CRUD, sorting, reactivation, images | Staff/Admin |
| AdminCategoriesPage | Category CRUD and reactivation | Staff/Admin |
| AdminOrdersPage / AdminOrderDetailsPage | Order list/detail and status transitions | Staff/Admin |
| AdminCustomersPage / AdminCustomerFormPage / AdminCustomerDetailsPage | Customer and staff account management (Admin tab/routes) | Admin |
| ReportsPage | Sales summary | Staff/Admin |

## Verification

See `COMMERCECORE_PROFESSIONAL_REFINEMENT_REPORT.txt` for the batch-by-batch
verification results and `README.md` for the current test inventory.
