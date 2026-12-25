# CommerceCore Operations Runbook

Scope: local Docker stack + the production database deployment procedure. The
project is not deployed to a production host yet; this runbook defines the
procedure and the safety gates so the deployment step can be added without
changing the database rules.

Stack: Caddy -> React SPA + ASP.NET Core API -> SQL Server 2022 (Docker) by
default, with optional PostgreSQL/Neon support when `Database:Provider` is
`PostgreSql`. The schema is owned by EF Core migrations:
`src/CommerceCore.Api/Data/Migrations/` for SQL Server (default context
`AppDbContext`) and `src/CommerceCore.Api/Data/Migrations/PostgreSql/` for
PostgreSQL (context `PostgreSqlAppDbContext`).

## 1. Local stack

```powershell
Copy-Item .env.example .env     # once; fill in MSSQL_SA_PASSWORD and JWT_SIGNING_KEY
docker compose --profile core up -d sqlserver
./scripts/Apply-DockerMigrations.ps1
docker compose --profile core up -d
docker compose --profile core ps
```

Health endpoints (direct backend port is loopback-only):

```powershell
curl.exe --noproxy "*" http://localhost:5195/health/live    # process is up
curl.exe --noproxy "*" http://localhost:5195/health/ready   # database reachable
```

`/health/live` never touches the database. `/health/ready` returns 503 when the
database is unavailable, without leaking connection details.

Local network exposure is deliberately narrow: the backend and SQL Server host
ports are bound to `127.0.0.1` only (the backend for optional debugging and SQL
Server for host-side migrations). Only Caddy listens on `0.0.0.0` (ports 80/443).
The production stack publishes no SQL Server or API port at all.

Data Protection keys are persisted at `/app/keys` on the
`commercecore_data-protection-keys` named volume (configured through
`DataProtection__KeysPath`), so protected payloads survive container recreation
and image rebuilds. Delete or rotate that volume only deliberately: removing the
keys invalidates anything protected with them. The production stack uses its
own `data-protection-keys` volume on the same path.

## 2. Migrations

Rules:

- The API never migrates on startup. Migrations are an explicit step.
- Never run `EnsureCreated`, `EnsureDeleted`, or `database drop` against a real
  database. `EnsureDeleted` exists only in the guarded test factory.
- Generate SQL Server migrations only after the model change is complete:

  ```powershell
  dotnet tool restore
  dotnet ef migrations add <Name> --context AppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api
  ```

- Apply to the local Docker SQL Server database (reads `.env`, checks container
  health, applies `dotnet ef database update --context AppDbContext`, then
  verifies that the recorded migration count matches the migration files on
  disk):

  ```powershell
  ./scripts/Apply-DockerMigrations.ps1
  ```

- Pending-migration / model-drift checks (no database connection needed; SQL
  Server is the default and PostgreSQL requires explicit provider selection):

  ```powershell
  dotnet ef migrations has-pending-model-changes --context AppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api

  $env:Database__Provider = "PostgreSql"
  dotnet ef migrations has-pending-model-changes --context PostgreSqlAppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api
  ```

  A non-zero result means the model changed without a migration. CI runs both
  checks.

- **PostgreSQL migration safety:** keep SQL Server and PostgreSQL migrations
  separate. Never apply SQL Server migrations or scripts to PostgreSQL, and
  never apply the PostgreSQL migration set to SQL Server. PostgreSQL uses
  `__EFMigrationsHistory_PostgreSql`; SQL Server keeps `__EFMigrationsHistory`.
  The PostgreSQL design-time factory requires `Database:Provider=PostgreSql`
  explicitly, and the SQL Server factory refuses to run when PostgreSQL is
  selected, so a command cannot silently target the wrong provider.

  ```powershell
  # Generate a PostgreSQL migration after a model change.
  $env:Database__Provider = "PostgreSql"
  dotnet ef migrations add <Name> --context PostgreSqlAppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api

  # Generate, review and apply a PostgreSQL script as an explicit step.
  dotnet ef migrations script --context PostgreSqlAppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api -o artifacts/migrations-postgresql.sql
  dotnet ef database update --context PostgreSqlAppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api
  ```

  For Neon, use the provider-supplied TLS connection string from environment
  configuration or the hosting provider's secret store, prefer a
  least-privilege runtime role, and use the direct (non-pooler) endpoint for
  schema migrations when both endpoints are offered. Review the generated
  script before applying it to a real Neon database. Never test against Neon or
  another real database; tests create and drop databases.

- Every migration must be backward-compatible with the previous application
  version (expand/contract): add nullable columns or defaults first, deploy,
  then remove old columns in a later release. This keeps application rollback
  possible without a database rollback.

## 3. Backup and restore

Create and verify a backup (BACKUP ... WITH CHECKSUM, COMPRESSION, then RESTORE
VERIFYONLY; the `.bak` is copied to the git-ignored `backups/` directory):

```powershell
./scripts/Backup-Database.ps1
```

Restore drill into a throwaway database (default target
`CommerceCore_RestoreTest`; refuses to overwrite an existing database and
refuses `CommerceCore` without `-Force`):

```powershell
./scripts/Restore-Database.ps1 -BackupFile ./backups/CommerceCore_<timestamp>.bak
```

The restore runs with `WITH MOVE`, then `DBCC CHECKDB` and prints the migration
history count. Drop the throwaway database manually after the drill.

Those scripts target the local Compose project. For the production stack,
run `sqlcmd` / `RESTORE` inside the SQL Server container instead (the password
stays in the container environment); README.md shows the exact commands.
Production recovery of the live database is a planned operation, never a
drill. Only after: stopping the backend, confirming no writes are in flight,
and having a fresh, verified backup of the current state. Restore with
`WITH REPLACE, RECOVERY`, run `DBCC CHECKDB`, then restart the backend and check
`/health/ready`.

Backup rules:

- A backup is sensitive: it contains customer data, PBKDF2 password hashes and
  refresh-token hashes. Restrict file permissions, encrypt at rest, never
  commit it (`*.bak` and `backups/` are git-ignored).
- Keep at least one copy outside the Docker volume. A backup on the same
  volume is lost with the volume.
- Suggested retention: 7 daily + 4 weekly; deletion is deliberate, never
  automatic.
- The local database runs in FULL recovery. Without log backups the log grows
  indefinitely. For local development, consider SIMPLE recovery; for
  production, keep FULL and schedule log backups (e.g. hourly) so the RPO is
  defined. This decision belongs to the deployment host, not to the API.

## 4. Connection resilience

The selected provider (`AppDbContext` for SQL Server or
`PostgreSqlAppDbContext` for PostgreSQL) is registered with
`EnableRetryOnFailure(3, 5s)` and `CommandTimeout(30)`. Brief database restarts
or network blips are retried transparently. Only transient errors are retried.

Checkout serializes the same customer's checkout in the database as well as
with the in-process semaphore: SQL Server uses a transaction-scoped
`sp_getapplock` resource per customer, and PostgreSQL uses
`pg_advisory_xact_lock`. Stock deduction is a conditional `UPDATE` so stock can
never go negative (SQL Server keeps its `UPDLOCK, ROWLOCK` read; PostgreSQL uses
`UPDATE ... RETURNING` and a `SELECT ... FOR UPDATE` diagnostic read). Cart
items are processed in ascending product-id order during checkout and
cancellation to keep lock order stable. Unique-conflict translation recognises
SQL Server `2601`/`2627` and PostgreSQL `23505` only for the expected
index/constraint name; unrelated database errors are not converted into
duplicate business errors.

Order checkout and order status changes use explicit transactions, so they are
wrapped in `CreateExecutionStrategy().ExecuteAsync(...)`. Any new code that
opens a manual transaction must do the same, otherwise EF Core throws at
runtime. Never place non-database side effects (email, webhooks) inside those
blocks: a transient retry may replay the block.

## 5. Production database deployment procedure

The repository now contains a production-oriented stack
(`docker-compose.prod.yml` + `Caddyfile.prod` + `.env.production.example`).
It has **not** been executed against a real host, and `deploy.yml` still only
checks readiness. Create `.env.production` from `.env.production.example` first:
`APP_DOMAIN` and `ACME_EMAIL` are required (Compose refuses to start without
them) and `MSSQL_SA_PASSWORD`/`JWT_SIGNING_KEY` must be fresh random values.
When a host is available, the sequence is:

1. Build and tag the backend image with the commit SHA; run the full backend
   test suite (CI uses real SQL Server 2022 and PostgreSQL 17 service
   containers, with separate provider-parameterized test runs).
2. Take a pre-deployment backup and verify it; record the SHA-256 hash.
3. Apply the reviewed migration script as a separate step, before the new
   backend starts:

   ```powershell
   dotnet ef migrations script --idempotent --context AppDbContext --project src/CommerceCore.Api --startup-project src/CommerceCore.Api -o artifacts/migrations.sql
   ```

   Copy the script to the server and apply it once inside the SQL Server
   container with `sqlcmd -b` (stop on error):

   ```bash
   docker cp artifacts/migrations.sql commercecore-prod-sqlserver:/tmp/migrations.sql
   docker compose -f docker-compose.prod.yml --env-file .env.production exec -T sqlserver \
     bash -c '/opt/mssql-tools18/bin/sqlcmd -S tcp:127.0.0.1,1433 -U sa \
     -P "$MSSQL_SA_PASSWORD" -C -b -i /tmp/migrations.sql'
   ```

   Run only one deploy job at a time (or take an `sp_getapplock`) so two
   migrations cannot race.
4. Verify `__EFMigrationsHistory` matches the expected migration set.
5. Start the new stack:
   `docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build`,
   then wait for `/health/live` and `/health/ready`.
6. Smoke test `/api/v1/products` and the health endpoints through Caddy.
7. Keep the previous image tag and the pre-deployment backup for rollback.

Never automatically apply migrations on application startup, and never run
`Down` migrations automatically in production.

Rollback:

- Application: redeploy the previous image tag. The schema stays
  backward-compatible because of the expand/contract rule.
- Database: restore the pre-deployment backup (planned recovery) or fix
  forward with a new migration. Do not improvise a restore over live data.

## 6. Tests

```powershell
dotnet test CommerceCore.sln
```

- SQL Server default on Windows: LocalDB, one throwaway database per test
  fixture, real migrations applied, database dropped on dispose.
- Any SQL Server (CI, Docker): set
  `COMMERCECORE_TEST_SQLSERVER=127.0.0.1,1433`,
  `COMMERCECORE_TEST_SQL_USER=sa`, `COMMERCECORE_TEST_SQL_PASSWORD=<password>`.
- Disposable PostgreSQL server:

  ```powershell
  $env:COMMERCECORE_TEST_PROVIDER = "PostgreSql"
  $env:COMMERCECORE_TEST_POSTGRES = "Host=127.0.0.1;Port=5432;Database=postgres;Username=commercecore;Password=<disposable-password>"
  dotnet test CommerceCore.sln
  ```

  Alternatively set `COMMERCECORE_TEST_POSTGRES_HOST`, `_PORT`, `_USER`,
  `_PASSWORD` and `_DATABASE` separately. The database name in the configured
  server is replaced with a unique throwaway database per fixture. **Never
  point these variables at Neon or a shared/real database.**
- CI: the `backend` job runs against SQL Server 2022; the
  `backend-postgresql` job runs the same provider-parameterized suite against
  PostgreSQL 17. Both check their own context's pending model changes and
  enforce dependency vulnerability audits (NuGet plus `npm audit`); the
  PostgreSQL service password comes from the
  `COMMERCECORE_CI_POSTGRES_PASSWORD` repository secret (the SQL Server job
  keeps using `COMMERCECORE_CI_SQL_PASSWORD`). The frontend job runs lint, unit
  tests and the production build; the Playwright job builds the Docker stack on
  a disposable CI runner, waits for `/health/ready` and runs the full browser
  suite; the PowerShell helper tests run on Windows. The `success-gate` job
  requires all of them to pass.

## 7. Secrets

- `.env`, user secrets and `appsettings.*.local.json` are never committed.
- Scripts read the SA password from `.env` (host scripts) or from the
  container's `MSSQL_SA_PASSWORD` (backup/restore) and never print it.
- The application currently connects as `sa` in Docker Compose. That is a
  local-development shortcut. Production requires a least-privilege login (a
  separate DDL login for migrations and a DML-only login for the API) and
  certificate validation (`Encrypt=True`, no `TrustServerCertificate`).
- PostgreSQL/Neon connection strings and passwords belong in environment
  configuration or the hosting provider's secret settings, never in
  `appsettings*.json`, source, logs or docs. Keep TLS enabled and do not reuse
  local/test credentials for Neon. Never commit `.env` files.

## 8. Product images

Product images are stored on the local filesystem, not in the database. The
database keeps only the generated file name, and the API serves the files under
`/uploads/products/{guid}.{ext}`.

- Local development: files go to `src/CommerceCore.Api/uploads/` (git-ignored)
  and the Vite dev server proxies `/uploads` to the API.
- Docker: `ProductImages__RootPath=/app/uploads`, backed by the
  `commercecore_product-images` named volume. Images therefore survive
  container restarts, `docker compose up --build`, and container recreation.
  Caddy routes `/uploads/*` to the backend. Rebuilds never delete the volume.

Limits and behaviour:

- JPEG, PNG and WebP only, verified by file signature rather than the
  `Content-Type`. Maximum 5 MB. SVG is rejected on purpose (script risk).
- File names are generated GUIDs; the uploaded file name is never stored.
- Replacing an image writes a new file, updates the database, then deletes the
  old file. Removing an image clears the column and deletes the file.
- Deactivating a product keeps its image; nothing cleans the volume
  automatically, so orphaned files are possible after a crash mid-replace.
- Database backups do **not** include images. To preserve them, copy the volume
  as well (this is a copy, not a tested restore drill):

  ```powershell
  docker run --rm -v commercecore_product-images:/data -v "${PWD}:/backup" alpine tar czf /backup/product-images.tar.gz -C /data .
  ```

- If uploads fail with a permission error, verify that the named volume was
  created after the backend image change: the image creates `/app/uploads` and
  assigns it to the non-root runtime user. Existing volumes keep their original
  ownership.

## 9. Error handling and response headers

- Known business errors are returned by controllers as `ProblemDetails`. Any
  unhandled exception is caught by `ExceptionHandlingMiddleware`, logged once
  with the request's correlation ID and returned as a generic
  `application/problem+json` 500 containing only a `correlationId`; exception
  messages and stack traces never reach the client. Every response carries
  `X-Correlation-ID`.
- API responses include `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy` and, outside Development, a strict
  CSP plus HSTS. The static SPA responses serve matching headers and a CSP from
  nginx (`frontend/security-headers.conf`). Swagger UI is only mapped in the
  Development environment.
