# Deployment Architecture and Known Limitations

## Current deployment architecture

The Compose deployment runs SQL Server, the ASP.NET Core API, a static nginx
frontend and Caddy. Caddy is the only published browser entry point and
terminates TLS. It routes API and health paths to the API, product images to
the upload path, and all other paths to the React SPA.

The production-oriented Compose files and Caddy configuration are templates
that require environment-specific values. `deploy.yml` currently performs a
readiness check; it does not build/push images, apply migrations, connect to a
host or perform a rollback.

## Known limitations

- Rate limiting is in process and is not globally shared across API replicas.
- Product images use a local Docker volume; there is no object storage/CDN.
- There is no automated production deployment pipeline.
- Local TLS uses an internal CA; public certificates require production DNS and
  Caddy configuration.
- The Compose templates use a convenient SQL Server setup; production should
  use least-privilege credentials and full certificate validation.
- There is no payment provider, email delivery, centralized monitoring or
  multi-region/high-availability deployment.
- Azure SQL access and cloud object-storage choices remain undecided.

See `PHASE6_BATCH1_LOCAL_SETUP.md`, `PHASE6_BATCH2_CICD_SETUP.md` and
`OPERATIONS.md` for the detailed existing procedures.
