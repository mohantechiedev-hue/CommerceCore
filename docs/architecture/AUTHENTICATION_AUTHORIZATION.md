# Authentication and Authorization

## Authentication flow

1. Registration always creates a `Customer`; clients cannot choose a role.
2. Login verifies the password with ASP.NET Core `PasswordHasher<Customer>`.
3. The API returns a short-lived JWT access token.
4. A rotating refresh token is stored in a `Secure`, `HttpOnly`,
   `SameSite=Strict` cookie scoped to `/api/v1/auth`.
5. Only the SHA-256 hash of the refresh token is stored in SQL Server.
6. Refresh rotates the token. Reuse detection revokes the token family.
7. Refresh and logout require `X-CSRF-Protection: 1`.
8. The SPA keeps the access token in memory and restores the session through
   the refresh endpoint after a reload.

Passwords and raw refresh tokens are never returned in API responses.

## Roles and policies

- **Customer**: own profile, addresses, cart, checkout and orders.
- **Staff**: catalogue management, order management, dashboard and reports.
- **Admin**: Staff capabilities plus customer and staff account management.

The API is the authorization authority. SPA route guards improve usability but
are not a security boundary.

| Policy | Rule | Main use |
|---|---|---|
| `AdminOnly` | `Admin` | Customer and staff account management |
| `StaffOrAdmin` | `Staff` or `Admin` | Catalogue, admin orders, dashboard and reports |
| `CustomerOrAdmin` | `Customer` or `Admin` | Own profile and addresses |
| `CustomerOnly` | `Customer` | Cart, checkout and own orders |

Staff account routes remain under `/api/v1/admin/customers/staff` for API
compatibility, and only Admin may manage those accounts.

## Request protections

Authentication endpoints use a strict per-IP fixed-window rate limit. Other API
endpoints use the general per-IP limiter. Health probes, Swagger and product
images are excluded from the general limiter.

These limiter counters are in process. A scaled-out deployment needs a shared
rate-limit store. Trusted reverse-proxy configuration is required so client IP
partitioning uses the real client address.
