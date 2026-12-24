# Fast-track deployment

This repository supports the same-origin Vercel + Render deployment shape:

- Vercel serves the Vite build and rewrites `/api/*` and `/health/*` to the
  Render API service. `vercel.json` uses the planned service hostname
  `commercecore-api.onrender.com`; change it if the approved Render service has
  a different hostname before deploying.
- The browser keeps using the relative `/api/v1` base URL, so refresh-token
  cookies remain same-origin from the browser's perspective. Do not set a
  cross-site API URL in `VITE_API_BASE_URL` for this deployment.
- Render uses `render.yaml`, the existing Dockerfile, `PORT` handling in
  `Program.cs`, and `/health/live` as its platform health check.
- Configure `ForwardedHeaders__KnownProxies__0` only with the trusted Render
  proxy address/range approved for the selected plan. Do not trust arbitrary
  forwarded headers.

## Render environment

Set these in Render's environment settings, never in Git:

- `ConnectionStrings__DefaultConnection`: Azure SQL connection string using
  `Encrypt=True;TrustServerCertificate=False`, preferably the least-privilege
  `cc_app` login for runtime.
- `Jwt__Key`: a strong secret signing key.
- `ProductImages__StorageMode=B2`.
- `ProductImages__B2Endpoint`, `B2BucketName`, `B2AccessKeyId`,
  `B2SecretAccessKey`, `B2Region`, `B2UrlExpiryMinutes`, and `B2KeyPrefix`.
- Optional admin bootstrap values only for initial provisioning; remove them
  after the first admin is created.

The B2 bucket remains private. The API generates short-lived signed GET URLs;
credentials and signed URLs are not logged.

## Azure SQL cutover

1. Create/approve Azure SQL and restrict its firewall to approved Render
   egress addresses and administrators; never use a broad-open rule.
2. Apply the scripts in `scripts/azure-sql/` using the documented least-
   privilege flow and runtime SQLCMD variables. Do not put passwords in files
   or shell history.
3. Use the connection-string shape in `scripts/azure-sql/README.md` and verify
   `/health/ready` after configuring Render.
4. Use `cc_migrator` only for approved EF migrations; use `cc_app` at runtime.

## Local validation

```powershell
vercel build --local
# Or validate JSON and rewrites in the Vercel dashboard/CLI before deployment.
# No cloud resource or production service is contacted by repository tests.
```

The Render and Vercel service names/hostnames, Azure SQL resource, firewall,
B2 bucket, credentials, DNS and provider settings remain manual deployment
steps.
