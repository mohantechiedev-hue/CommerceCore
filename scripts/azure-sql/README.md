# Azure SQL Database — Phase 3 preparation scripts

**Status:** Prepared in Phase 3 (2026-12-23). Nothing here has been executed
against Azure SQL. These scripts are ready for approval-gated Phase 6 use.

## Files

| File | Purpose | Run as |
| --- | --- | --- |
| `01-create-users.sql` | Creates contained database users `cc_migrator` and `cc_app` (SQLCMD password variables) | Azure SQL admin / db_owner |
| `02-grant-least-privilege.sql` | Grants least-privilege fixed database roles; denies `cc_app` access to `__EFMigrationsHistory` | Azure SQL admin / db_owner |
| `03-verify-permissions.sql` | Read-only verification of users, roles, denies and effective permissions | Azure SQL admin / db_owner |
| `04-reseed-identities.sql` | Restores source identity current values after BACPAC import (snapshot 2026-12-23) | Azure SQL admin / migration user |
| `05-verify-migration.sql` | Read-only schema/data-preservation verification after import/migration | Azure SQL admin / read-only |
| `CommerceCore-migrations-idempotent.sql` | Generated idempotent EF Core script for all 10 migrations (empty schema path) | `cc_migrator` |
| `AZURE_SQL_COMPATIBILITY_TEST_PLAN.md` | Isolated Azure SQL test plan (approval required before creating cloud resources) | — |

## Access model prepared

Two **contained database users** (no server-level login required) are created
in the `CommerceCore` database:

- **`cc_migrator`** — `db_ddladmin`, `db_datareader`, `db_datawriter`.
  Used only to apply EF Core migrations/future schema changes; not the runtime
  application account. Not `db_owner`/security admin.
- **`cc_app`** — `db_datareader`, `db_datawriter` with an explicit
  `DENY SELECT, INSERT, UPDATE, DELETE ON dbo.__EFMigrationsHistory`.
  Runtime API user: DML only, no DDL.

If Phase 6 chooses Microsoft Entra ID (Phase 1 D3) instead of SQL contained
users, replace the `CREATE USER ... WITH PASSWORD` statements in
`01-create-users.sql` with Entra principal mapping (`CREATE USER [<principal>]
FROM EXTERNAL PROVIDER`) and keep the same grants in `02-grant-least-privilege.sql`.

## Secure connection configuration (placeholders only — no secrets)

Use this shape for the Azure SQL connection in Render's environment
(`ConnectionStrings__DefaultConnection`) or another secret store:

```text
Server=tcp:<server-name>.database.windows.net,1433;Database=CommerceCore;User ID=cc_app;Password=<from-secret-store>;Encrypt=True;TrustServerCertificate=False;Persist Security Info=False;Application Name=CommerceCore;Connect Timeout=30;
```

- `Encrypt=True` and `TrustServerCertificate=False`: always validate the Azure
  SQL TLS certificate. **Never** use `TrustServerCertificate=True` for Azure SQL.
- Keep the password only in the provider's secret/environment configuration or
  a password manager; never write it into scripts, reports or Git.
- The migration account uses the same connection-string shape with
  `User ID=cc_migrator`, stored separately and used only during migrations.
- Local Docker Compose keeps its local-only `TrustServerCertificate=True`
  connection; do not copy that setting to cloud environments.

### Network and least privilege

- Do not expose the database publicly. Configure Azure SQL firewall rules to
  allow only the verified Render egress address(es) and administrator access;
  avoid `0.0.0.0/0` / broad Azure-services allowances unless explicitly
  approved after checking Render's outbound addressing constraints.
- Keep `cc_app` out of `db_owner`, `db_ddladmin` and security roles.
- Rotate passwords on exposure and remove any temporary admin bootstrap vars
  after use.

## Cutover order (for Phase 6, after approval)

1. Confirm new Azure SQL database settings match the source:
   collation `SQL_Latin1_General_CP1_CI_AS`, `READ_COMMITTED_SNAPSHOT ON`,
   compatibility level at least 160. Verify with the query in
   `AZURE_SQL_COMPATIBILITY_TEST_PLAN.md` section 1.
2. Take/verify a fresh local backup and BACPAC at cutover time (do not rely on
   stale Phase 3 files if data changed).
3. Import the fresh BACPAC into the Azure SQL database using admin credentials
   (one-time import). This carries schema, data and `__EFMigrationsHistory`.
4. Run `04-reseed-identities.sql` after re-checking source identity values at
   cutover; the script never lowers an identity below existing `MAX(Id)`.
5. Create least-privilege users (`01-create-users.sql` with runtime SQLCMD
   variables), grant roles (`02-grant-least-privilege.sql`) and verify
   (`03-verify-permissions.sql`).
6. Run `05-verify-migration.sql` and compare totals/checksum/identities with the
   cutover source snapshot.
7. Configure Render with the Azure SQL connection string (TLS validated) and
   test the API against the Azure SQL database; do not open traffic until smoke
   tests pass.
8. Future schema changes: generate/apply a new EF Core migration as
   `cc_migrator` (or update/re-run the idempotent script with `sqlcmd -I -b`).

### Empty-database / migration-only path

For compatibility testing on an isolated empty Azure SQL database, connect as
`cc_migrator` after running `01`/`02` and apply
`CommerceCore-migrations-idempotent.sql` with `sqlcmd -I -b` (ANSI_NULLS and
QUOTED_IDENTIFIER are also set at the top of the script). This path creates an
empty schema; use the BACPAC import path for actual data migration.

## Running SQLCMD password variables safely

`01-create-users.sql` expects `-v MigrationPassword=... AppPassword=...`.
Passing values on a command line can expose them in process listings or shell
history on some systems. Prefer:

- Azure Portal / Azure Data Studio Query editor, or an interactive terminal with
  history disabled, entering passwords at the prompt; or
- a protected admin workstation where shell history is cleared and command-line
  visibility is acceptable and approved.

Never put real passwords into a file that could be committed. The scripts only
contain variable placeholders, not secrets.

## Verified local facts (Phase 3)

- Source collation: `SQL_Latin1_General_CP1_CI_AS`; RCSI: ON; compatibility 160.
- BACPAC import preserves rows, sums, schema, filtered indexes, FKs, rowversion
  columns, migration history and zero-orphan checks; identity `last_value`
  resets to max existing Id, repaired by `04-reseed-identities.sql`.
- Restore of the verified `.bak` reproduces source data and identity state
  exactly.
- No Azure SQL cloud database exists yet; approval is required before running
  the isolated Azure test plan.

## Outstanding risks

- **Azure SQL firewall vs Render egress:** confirm Render's stable outbound
  IP/range on the chosen plan before configuring firewall; never open SQL to
  `0.0.0.0/0`.
- **Free-tier limits/cost:** obtain approval and confirm Azure free-tier offer
  behavior before provisioning; no paid resource should be created without
  approval.
- **Auth model (D3):** scripts assume contained SQL users; adjust to Entra ID if
  that decision changes.
- **Identity baseline freshness:** 7001/10001 values are snapshot-specific; recheck
  source before cutover.
- **Connection cold start/transient errors:** verify EF retry behavior on real
  Azure SQL during Phase 6 testing.
