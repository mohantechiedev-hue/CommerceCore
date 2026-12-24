# CI/CD Setup Guide

This document describes the GitHub Actions workflows for CommerceCore.
It covers continuous integration (CI) and the deployment readiness workflow.

---

## 1. Workflow Files

| File | Purpose | Triggers |
|------|---------|----------|
| `.github/workflows/ci.yml` | Continuous integration: build, test, lint, Docker image validation | Pull requests and pushes to `main` |
| `.github/workflows/deploy.yml` | Deployment foundation: manual trigger, environment protection, secret validation | `workflow_dispatch` (manual only) |

---

## 2. CI Workflow (`.github/workflows/ci.yml`)

### Jobs

| Job | Runner | What it does |
|-----|--------|--------------|
| `backend` | `ubuntu-latest` | Restores, builds, runs model-drift check and tests the .NET 10 solution against a SQL Server 2022 service container |
| `frontend` | `ubuntu-latest` | Installs Node 22 deps, runs lint, Vitest unit tests and production build |
| `migration-tests` | `windows-latest` | Runs the PowerShell migration helper test suite |
| `docker-config` | `ubuntu-latest` | Validates `docker-compose.yml` syntax and interpolation with CI-only placeholder values |
| `docker-backend` | `ubuntu-latest` | Builds the backend Docker image (no push) |
| `docker-frontend` | `ubuntu-latest` | Builds the frontend Docker image (no push) |
| `e2e` | `ubuntu-latest` | Starts the Compose stack with CI-only values and runs the Playwright browser suite |
| `security` | `ubuntu-latest` | Audits NuGet and npm dependencies for known vulnerabilities |
| `success-gate` | `ubuntu-latest` | Aggregates results; fails if any required job failed or was skipped |

### Caching

- **NuGet**: `~/.nuget/packages` keyed by `**/*.csproj` hashes
- **npm**: Uses `actions/setup-node` built-in cache keyed by `frontend/package-lock.json`

### Timeouts

Each job has a `timeout-minutes` limit (5–20 min) to prevent stuck runs.

### Permissions

`contents: read` only — least privilege for CI.

---

## 3. Deployment Readiness Workflow (`.github/workflows/deploy.yml`)

### Design

- **Manual only**: `workflow_dispatch` with one required input:
  - `environment` — `staging` or `production`
- **Environment protection**: Uses GitHub Environments so you can require:
  - Required reviewers/approvals
  - Wait timers
  - Deployment branch restrictions
- **Readiness check only**: validates required repository files, Docker
  Compose syntax and Dockerfile presence, then prints the infrastructure
  requirements for a real deployment.
- **No deployment automation**: it does not build or push images, connect to
  servers, apply migrations or deploy anything. The workflow uses CI-only
  placeholder environment values for Compose validation.
- **No deployment secrets required**: because no deployment is performed, no
  registry, SSH or production credential secrets are configured by this
  workflow.

### Required GitHub Secrets

None for the current readiness workflow. A future real deployment workflow
would need registry, target-host and application secrets supplied through
GitHub Secrets or a dedicated secret manager; none are hardcoded in workflows.

> **Never** hardcode real secrets in workflow files. The placeholder values in
> `.github/workflows/ci.yml` and `deploy.yml` are disposable CI-only values used
> to validate Compose configuration.

---

## 4. Enabling GitHub Actions

1. Push the `.github/workflows/` directory to the repository.
2. In GitHub, go to **Settings → Actions → General**:
   - Ensure "Allow all actions and reusable workflows" is selected (or allowlist the actions used: `actions/checkout`, `actions/setup-dotnet`, `actions/setup-node`, `actions/cache`).
   - Set "Workflow permissions" to "Read repository contents permission" (least privilege).
3. Optionally create **Environments** for deployment readiness protection:
   - **Settings → Environments → New environment** → name `staging`
   - Add required reviewers, wait timer, or deployment branch rules as desired.
   - Repeat for `production`.
4. No secrets are required to run CI or the readiness check. Real deployment
   credentials would be added only when an actual deployment workflow exists.

---

## 5. Branch Protection (Recommended)

In **Settings → Branches → Branch protection rules**, add a rule for `main`:

- ✅ Require a pull request before merging
- ✅ Require status checks to pass before merging → select:
  - `All Checks Passed` (the `success-gate` job)
  - `backend`
  - `frontend`
  - `migration-tests`
  - `docker-config`
  - `docker-backend`
  - `docker-frontend`
  - `e2e`
  - `security`
- ✅ Require conversation resolution before merging
- ✅ Do not allow bypassing the above settings

---

## 6. Running Checks Locally

Before pushing, run the same checks the CI runs:

### Backend

```powershell
dotnet restore CommerceCore.sln
dotnet build CommerceCore.sln -c Release
dotnet test CommerceCore.sln -c Release --no-build --verbosity minimal
```

### Frontend

```powershell
cd frontend
npm ci
npm run lint
npm run test:run
npm run build
cd ..
```

### Migration Helper Tests

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ./scripts/tests/Apply-DockerMigrations.Tests.ps1
```

### Docker Compose Validation

```powershell
docker compose --profile core config --quiet
```

The CI `docker-config` job validates this local Compose file with CI-only
placeholder values. The production Compose file can be validated separately
with its example environment file:

```powershell
docker compose -f docker-compose.prod.yml --env-file .env.production.example config --quiet
```

### Browser E2E (Playwright)

Start the local stack as described in `PHASE6_BATCH1_LOCAL_SETUP.md`, then run:

```powershell
cd frontend
npx playwright install chromium
npm run test:e2e
```

CI runs the same suite in the `e2e` job against a disposable Compose stack
with raised rate limits for repetitive browser flows.

### Security Audits

```powershell
dotnet restore CommerceCore.sln
dotnet list CommerceCore.sln package --vulnerable --include-transitive
cd frontend
npm audit --audit-level=high
```

### Docker Image Builds

```powershell
docker build -t commercecore-backend:local ./src/CommerceCore.Api
docker build -t commercecore-frontend:local ./frontend
```

---

## 7. Inspecting Failed Jobs

1. Open the **Actions** tab in GitHub.
2. Click the failed workflow run.
3. Expand the failed job (red ✗) and the failed step.
4. Common failure categories:

| Failure | Likely Cause |
|---------|--------------|
| `dotnet restore` / `build` | Missing package, version mismatch, syntax error |
| `dotnet test` | Test logic failure, missing test dependency |
| `npm ci` | `package-lock.json` out of sync with `package.json` |
| `npm run lint` | ESLint rule violation |
| `npm run test:run` | Vitest test failure |
| `npm run build` | TypeScript error or Vite build error |
| Migration tests | PowerShell parser error, logic regression in `Apply-DockerMigrations.ps1` |
| `docker compose config` | YAML syntax error, missing `${VAR:?}` substitution |
| `docker build` | Dockerfile syntax, missing file in context, base image pull failure |

---

## 8. What Is NOT Yet Configured for Real Deployment

The `deploy.yml` workflow is a **readiness check only**. The following must be
completed before real deployments work:

| Item | Status | Notes |
|------|--------|-------|
| Actual deployment target (VM, Kubernetes, App Service, etc.) | ❌ Not configured | Add infrastructure tooling and deployment steps |
| Container registry build/push | ❌ Not implemented | CI builds images locally only and never pushes |
| TLS certificates for production | ⚠️ Runbook only | Production Caddyfile supports ACME once `APP_DOMAIN` and DNS are ready; not provisioned by CI |
| Database migration automation | ⚠️ Documented only | The workflow does not run migrations; run `scripts/Apply-DockerMigrations.ps1` on the host or apply a reviewed script |
| Health check / rollback logic | ❌ Not implemented | Add post-deploy verification and rollback on failure |
| Blue/green or rolling deployment | ❌ Not implemented | No deployment steps exist yet |
| Secret rotation / management | ❌ Manual | Consider a secret manager or GitHub Environments with a rotation policy |
| Monitoring / alerting | ❌ Not configured | Add Prometheus/Grafana/Datadog/etc. in a later phase |
| Multi-region / HA | ❌ Not configured | Current single-host Compose approach |

---

## 9. Security Notes

- Workflows use `permissions: contents: read` — no write access to the repo.
- No secrets are printed; `docker compose config --quiet` validates without exposing values.
- The placeholder environment values in the workflow files are disposable CI-only values, never production credentials.
- Docker images are built but **not pushed** in CI. There is no automated deployment; `deploy.yml` performs readiness checks only.
- The `success-gate` job ensures no required check is skipped; `security` runs NuGet and npm vulnerability audits.

---

## 10. Troubleshooting

### "Node version not found" in CI
The workflow uses `node-version: '22'` which resolves to the latest Node 22.x. If a specific patch version is needed, pin it (e.g., `'22.14.0'`).

### ".NET 10 SDK not found"
The workflow uses `dotnet-version: '10.0.x'`. GitHub-hosted runners update regularly; if unavailable, use `actions/setup-dotnet` with a specific version or install from `dotnet.microsoft.com`.

### Docker build fails with "no space left on device"
GitHub-hosted runners have ~15 GB free. If images are large, consider:
- Multi-stage builds (already used)
- `docker builder prune` in a pre-step
- Self-hosted runner with more disk

### PowerShell tests fail on `windows-latest`
Ensure the script uses `#requires -Version 5.1` and avoids PowerShell Core-only features. The current tests are compatible with Windows PowerShell 5.1.

---

## 11. Next Steps

- Add automated database migration step in deployment (with approval gate)
- Implement actual image publishing and deployment with rollback
- Add infrastructure-as-code (Terraform/Bicep) for provisioning
- Configure monitoring, logging, and alerting
- Add additional dependency scanning (Dependabot, Trivy, Snyk)
- Add SBOM generation (Syft)

---

*Updated to reflect the current CI and readiness workflows.*