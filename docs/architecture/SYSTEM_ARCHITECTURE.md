# CommerceCore System Architecture

## Overview

CommerceCore is a modular monolith: one ASP.NET Core Web API, one React SPA,
and one SQL Server database. The modules share a deployment unit but keep
business rules in focused services.

```text
Browser
  |
  v
Caddy (TLS and routing)
  |-- /api/*     -> ASP.NET Core API
  |-- /health/*  -> ASP.NET Core health probes
  |-- /uploads/* -> product-image storage
  |-- /*         -> nginx serving the React SPA

ASP.NET Core API -> EF Core -> SQL Server
```

Caddy is the public entry point in the Docker deployment. SQL Server and the
API are private to the Docker network. The API reads secrets from configuration
or environment variables; secrets are not committed.

## Backend boundaries

- **Controllers** translate HTTP requests into service calls and return DTOs.
- **DTOs** define API contracts. EF entities are not bound directly from HTTP
  requests and are not returned as API responses.
- **Services** contain business rules, ownership checks, transactions and
  persistence queries.
- **EF Core/AppDbContext** provides the database session, entity mappings,
  indexes and migrations.
- **Security** contains JWT, refresh-token, authorization-policy, client-IP
  and rate-limit components.
- **Middleware/Health** handles correlation IDs, request logging, security
  headers, client-IP resolution and liveness/readiness probes.

There is intentionally no generic repository. EF Core `DbSet` already provides
the data-access abstraction needed by this application.

## Frontend boundaries

- `src/api/` contains typed endpoint modules, the Axios client, error
  normalization and token/refresh coordination.
- `src/auth/` contains session state, startup restoration and route guards.
- `src/pages/` contains public, authentication, customer and back-office
  screens.
- `src/components/` contains layouts and reusable UI primitives.
- `src/routes/` defines route paths and the route tree.
- `src/utils/` contains formatting and domain display helpers.

Back-office pages are lazy-loaded so storefront visitors do not download all
administration screens in the initial JavaScript bundle.

## Data and deployment boundaries

SQL Server is the system of record. Product images use a local mounted volume
in the current Compose deployment. Schema changes are represented by reviewed
EF Core migrations and are not applied automatically on application startup.

The architecture is designed for a single API instance. Rate limiting is kept
in process; a multi-instance deployment requires a distributed limiter and a
shared image-storage strategy.
