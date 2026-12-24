# Local Docker Setup

This document describes how to run the CommerceCore stack locally with Docker
Compose. It covers the existing application in containers, including the
backend, frontend, SQL Server, Caddy, rate limiting, security headers and
health endpoints. CI/CD and deployment are covered separately.

## Architecture

```
Browser
  |
  v
Caddy (HTTPS, :443)
  |-- /api/*     -> backend:5195   (ASP.NET Core Web API, HTTP inside the network)
  |-- /health/*  -> backend:5195   (liveness/readiness probes)
  |-- /uploads/* -> backend:5195   (product images on the uploads volume)
  |-- /*         -> frontend:80    (nginx serving the built React SPA)
                     |
backend ----------> sqlserver:1433 (SQL Server 2022 container)
```

* Caddy is the single browser entry point and terminates TLS.
* nginx serves static files only. It never proxies API traffic.
* The backend reads the connection string and JWT key from environment
  variables supplied by Docker Compose. No secrets are stored in images or in
  committed files.
* The API uses in-process rate limiting, a rotating refresh-token cookie and
  CSRF protection; see `README.md` for the full security model.

## Prerequisites

* Windows 10/11 with WSL 2 enabled, or macOS/Linux.
* Docker Desktop (or Docker Engine + Compose v2) with a running Linux container
  engine.
* At least 4 GB of memory available to Docker. SQL Server alone uses about
  2 GB; the whole core stack is roughly 2.5-3 GB.
* .NET 10 SDK on the host, only for applying EF Core migrations.
* The `dotnet-ef` global tool:

  ```powershell
  dotnet tool install --global dotnet-ef
  # already installed?
  dotnet tool update --global dotnet-ef
  ```

## Required environment variables

Copy the example file and replace the values:

```powershell
Copy-Item .env.example .env
```

| Variable | Required | Notes |
| --- | --- | --- |
| `MSSQL_SA_PASSWORD` | Yes | SQL Server SA password. 8+ chars, upper/lower/digit/symbol. Avoid `; " ' $ \`. |
| `JWT_SIGNING_KEY` | Yes | At least 32 bytes (64+ random characters recommended). |
| `ADMIN_BOOTSTRAP_EMAIL` | No | Set together with the password to create the first admin. |
| `ADMIN_BOOTSTRAP_PASSWORD` | No | 16-128 chars, upper/lower/digit/symbol. |
| `SQLSERVER_HOST_PORT` | No | Host port for SQL Server, default `1433`. |
| `BACKEND_HOST_PORT` | No | Host port for direct API access, default `5195`. |
| `HTTP_PORT` / `HTTPS_PORT` | No | Host ports for Caddy, defaults `80` / `443`. |

`.env` is git-ignored. Never commit it.

> The `Jwt__Key` and `ConnectionStrings__DefaultConnection` environment
> variables are built from these values by `docker-compose.yml`. They are passed
> to the container at run time and are not part of the image.

## Start the stack

The database schema is created by the existing EF Core migrations, which are
applied **from the host** (not automatically by the API). Start SQL Server
first, migrate, then start the rest.

1. Start SQL Server only and wait for it to become healthy:

   ```powershell
   docker compose --profile core up -d sqlserver
   docker compose --profile core ps
   ```

   Wait until `commercecore-sqlserver` shows `(healthy)`.

2. Apply the existing migrations from the host. The recommended way is the
   helper script, which reads the password from `.env` (it never prints it),
   targets the container explicitly, and verifies the result:

   ```powershell
   # from the repository root
   ./scripts/Apply-DockerMigrations.ps1
   ```

   If the execution policy blocks local scripts, run:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\Apply-DockerMigrations.ps1
   ```

   > **Why this matters.** `dotnet ef` uses the startup project's default
   > configuration. On this machine that points at **LocalDB**. If you run
   > `dotnet ef database update` without overriding the connection string,
   > the migrations are applied to LocalDB and the Docker database named
   > `CommerceCore` stays missing. The API then returns HTTP 500 on
   > database-backed endpoints with SQL Server error `4060` / `18456`
   > state `38` ("Cannot open database"). The script exists to avoid that.

   If you prefer not to run the script, do the same steps by hand (replace
   the placeholders, or export the same variable in bash):

   ```powershell
   $env:ConnectionStrings__DefaultConnection = "Server=localhost,1433;Database=CommerceCore;User Id=sa;Password=YOUR_SA_PASSWORD;Encrypt=True;TrustServerCertificate=True;"
   dotnet ef database update --project src/CommerceCore.Api --startup-project src/CommerceCore.Api
   ```

   If `dotnet ef` reports that the JWT key is missing, set a throwaway key for
   the migration process only:

   ```powershell
   $env:Jwt__Key = "design-time-only-0123456789-0123456789"
   ```

3. Start the rest of the stack:

   ```powershell
   docker compose --profile core up -d
   ```

4. Check status and wait for `backend`, `frontend`, `caddy` and `sqlserver` to
   be healthy:

   ```powershell
   docker compose --profile core ps
   ```

## Verify connectivity

* Backend liveness, through Caddy (HTTPS):

  ```powershell
  curl.exe -k https://localhost/api/v1/health
  ```

  Expected: HTTP 200 with JSON containing `"status":"Healthy"`. The response is
  deliberately minimal and does not disclose the hosting environment.

* Infrastructure probes, through Caddy (HTTPS):

  ```powershell
  curl.exe -k https://localhost/health/live
  curl.exe -k https://localhost/health/ready
  ```

  `/health/live` confirms the process is responding without touching the
  database. `/health/ready` returns 503 when SQL Server is unavailable.

* API routing through Caddy (a database-backed endpoint):

  ```powershell
  curl.exe -k https://localhost/api/v1/products
  curl.exe -k https://localhost/api/v1/categories
  ```

  Expected: HTTP 200 with paginated product / category JSON. A 500 here usually
  means the migrations have not been applied.

* Backend directly (bypasses Caddy, useful for debugging):

  ```powershell
  curl.exe http://localhost:5195/api/v1/health
  ```

* Frontend over HTTPS:

  Open <https://localhost/> in a browser. You should see the storefront.

  Caddy uses its own internal CA. To avoid a browser warning, export and trust
  that CA once:

  ```powershell
  docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt .\caddy-local-root.crt
  Import-Certificate -FilePath .\caddy-local-root.crt -CertStoreLocation Cert:\CurrentUser\Root
  ```

  `*.crt` files are git-ignored. Alternatively keep using `curl -k` and accept
  the browser warning for local verification.

* Database connectivity, directly inside the SQL Server container:

  ```powershell
  docker compose exec sqlserver /opt/mssql-tools18/bin/sqlcmd -S tcp:127.0.0.1,1433 -U sa -P "YOUR_SA_PASSWORD" -C -Q "SELECT name FROM sys.databases"
  ```

  Expected: a list that includes `CommerceCore`.

## Inspect logs

```powershell
# All services
docker compose --profile core logs -f

# One service
docker compose --profile core logs -f backend
docker compose --profile core logs -f caddy
docker compose --profile core logs -f sqlserver
docker compose --profile core logs -f frontend
```

The API logs a harmless warning from `UseHttpsRedirection` when it is called
directly over HTTP (the container health check does this) because no HTTPS port
is configured inside the container. TLS is terminated by Caddy.

## Stop the stack

```powershell
# Stop and remove containers, keep the database and Caddy CA volumes
docker compose --profile core down

# Stop and remove containers AND the database/Caddy volumes (fresh start)
docker compose --profile core down -v
```

## Rebuild after code changes

```powershell
docker compose --profile core build
docker compose --profile core up -d
```

## Configuration loading note

ASP.NET Core loads `appsettings.json` and then
`appsettings.{ASPNETCORE_ENVIRONMENT}.json`. The backend container sets
`ASPNETCORE_ENVIRONMENT=Docker`, so `src/CommerceCore.Api/appsettings.Docker.json`
is loaded. It is **not** loaded by default: if the environment name is changed,
that file is ignored. Secrets are never placed in this file; they are supplied
through environment variables.

## Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| `MSSQL_SA_PASSWORD must be set` | `.env` is missing or the variable is empty. |
| SQL Server container keeps restarting | Password does not meet complexity rules, or the host is short on memory. Check `docker compose logs sqlserver`. |
| Port 80/443 already in use | Set `HTTP_PORT` / `HTTPS_PORT` in `.env` and use `https://localhost:<port>`. |
| Port 1433 already in use | Set `SQLSERVER_HOST_PORT` and use that port in the migration connection string. |
| API returns 500 on `/api/v1/products` or `/api/v1/categories` with `Cannot open database "CommerceCore"` / `18456, State: 38` | The container database was never migrated. This usually means `dotnet ef` silently migrated **LocalDB** because `ConnectionStrings__DefaultConnection` was not overridden. Run `pwsh ./scripts/Apply-DockerMigrations.ps1`. |
| Browser shows a certificate warning | Trust Caddy's internal CA (see above) or use `curl -k`. |
| `docker compose` cannot connect to the daemon | Start Docker Desktop and wait for the engine to be ready. |
| `docker` returns 500 on `/_ping` and `wsl` reports no distributions | Hardware virtualization is disabled or WSL2 is not available. Enable Intel VT-x / AMD-V in BIOS/UEFI, reboot, then run `wsl --update` and restart Docker Desktop. |
