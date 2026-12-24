# Database Migration and Backup Runbook

## Migration strategy

EF Core migrations are the reviewed schema source of truth. The application
does not apply migrations automatically during startup. Apply migrations as an
explicit operational step using the scripts and deployment procedure for the
target environment.

Before applying a migration:

1. Confirm the target connection and environment.
2. Take and verify a database backup.
3. Review the generated migration and its SQL impact.
4. Ensure the application version is compatible with the target schema.
5. Apply the migration using the approved script.
6. Check `/health/ready` and perform a smoke test.

Do not use committed example environment files as production credentials.

## Backup and restore

`Backup-Database.ps1` creates a verified backup under the local `backups/`
directory and prints a SHA-256 hash. `Restore-Database.ps1` defaults to a
throwaway restore target. Restoring the live database requires an explicit
force option and operational confirmation.

Operational safeguards:

- Treat backups as sensitive because they contain customer data, password
  hashes and refresh-token hashes.
- Encrypt backups at rest and restrict access.
- Keep a copy on separate storage.
- Verify a restore periodically using a throwaway database.
- Never commit backups, connection strings or credentials.

The Azure SQL compatibility material under `scripts/azure-sql/` is operational
reference material, not an automatic deployment step.
