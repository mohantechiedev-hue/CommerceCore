# CommerceCore — Isolated Azure SQL Compatibility Test Plan

**Status:** Prepared in Phase 3 (2026-12-23). **Not executed against Azure SQL.**
No Azure SQL server/database was created or modified in Phase 3. Creating any
Azure SQL resource (even under the free offer) requires explicit user approval
before execution, as required by the Phase 3 instructions.

**Goal:** verify that CommerceCore's schema, concurrency controls, checkout
transaction logic and EF Core retry behavior work identically on Azure SQL
Database before migrating production data in Phase 6.

**Target environment for the future test:** a dedicated, disposable Azure SQL
Database (suggested name `CommerceCore_AzureCompatTest`) in a non-production
resource group/server, on the approved free tier, using its own credentials.
Never point these tests at the production database or any database containing
real customer data.

---

## 0. Preconditions and approval gate

1. **Stop and obtain explicit approval** before creating any Azure SQL server,
   database or other cloud resource/cost. Confirm the free-tier offer limits and
   billing behavior in the chosen subscription.
2. Confirm the Azure SQL access model decision (Phase 1 D3: SQL logins /
   contained users vs Microsoft Entra ID). The scripts in this folder prepare
   contained SQL users (`cc_migrator`, `cc_app`); if Entra ID is chosen, replace
   the `CREATE USER ... WITH PASSWORD` lines with Entra principal mappings and
   keep the same role grants.
3. Prepare local test artifacts only:
   - Verified local backup `backups/CommerceCore_20261223T013704Z.bak`
   - Verified BACPAC `backups/CommerceCore_20261223T013704Z.bacpac`
   - `scripts/azure-sql/CommerceCore-migrations-idempotent.sql`
4. Use synthetic test data only inside the compatibility test database. Do not
   import real customer/order data for destructive concurrency tests.
5. Record every test result (query output, HTTP status/body, timestamps) in the
   Phase 6 test log; never record passwords/connection strings.

---

## 1. Target database creation and settings check

When approved, create `CommerceCore_AzureCompatTest` with:

- **Collation:** `SQL_Latin1_General_CP1_CI_AS` (matches the verified source
  database; critical for case-insensitive unique email/SKU behavior).
- **Read Committed Snapshot:** enabled (`READ_COMMITTED_SNAPSHOT ON`), matching
  the verified source (`is_read_committed_snapshot_on = 1`).
- **Compatibility level:** 160 (verified source) or Azure SQL default if it is
  at least 160; note any difference.
- **TLS:** connect with `Encrypt=True;TrustServerCertificate=False;` (never
  `TrustServerCertificate=True` for Azure SQL).
- **Network:** restrict firewall to approved admin/Render egress sources only;
  never allow unrestricted public access.

Verification SQL (expect source-matching settings):

```sql
SELECT name, collation_name, compatibility_level,
       is_read_committed_snapshot_on, snapshot_isolation_state_desc
FROM sys.databases
WHERE name = DB_NAME();
```

**Exit criterion:** collation and RCSI settings match; connectivity succeeds
with certificate validation enabled.

---

## 2. Migrations (all 10) on an empty Azure SQL database

**Why:** verifies the 10 EF Core migrations apply from scratch through the
least-privilege migration user, including SQL Server-specific DDL.

Steps:

1. Run `01-create-users.sql` and `02-grant-least-privilege.sql` on the empty
   test database as the Azure SQL admin.
2. Connect as `cc_migrator` (verify with `03-verify-permissions.sql`).
3. Apply `scripts/azure-sql/CommerceCore-migrations-idempotent.sql` using
   `sqlcmd -I -b` (or an equivalent tool that sets ANSI_NULLS and
   QUOTED_IDENTIFIER ON).
4. Run `05-verify-migration.sql` against the test database.

**Assertions:**

- All 10 migration rows exist in `dbo.__EFMigrationsHistory`, latest
  `20261214120000_AddProductImage`.
- 9 foreign keys, 31 indexes, 4 filtered indexes, 2 rowversion columns exist.
- Re-running the idempotent script succeeds with no schema changes (idempotency).
- `cc_app` cannot execute DDL or modify `__EFMigrationsHistory`
  (`03-verify-permissions.sql` returns expected 0 values).

**Migrations covered:** `InitialCreate`, `AddProducts`, `AddCustomers`,
`AddCustomerAuth`, `AddShoppingCart`, `AddCartItemRowVersion`,
`AddOrderManagement`, `AddRefreshTokens`, `AddOrderShippingAddress`,
`AddProductImage`.

**Phase 3 result (local SQL Server 2022 surrogate, not Azure SQL):** generated
script inspected line-by-line; local execution against a throwaway database
recorded in the Phase 3 report.

---

## 3. Filtered unique indexes

**Objects:**

| Index | Table | Predicate |
| --- | --- | --- |
| `IX_Categories_Name` | `Categories` | `[IsActive] = 1` |
| `IX_Products_Sku` | `Products` | `[IsActive] = 1` |
| `IX_Customers_Email_Active` | `Customers` | `[IsActive] = 1` |
| `IX_Addresses_CustomerId_IsDefault_Active` | `Addresses` | `[IsDefault] = 1` |

**Test cases (run as `cc_app` or admin on synthetic data):**

1. **Metadata:** all four indexes have `is_unique = 1`, `has_filter = 1`, and
   expected filter definitions (see `05-verify-migration.sql`).
2. **Products:** insert active product SKU `TST-1` -> succeeds; insert another
   active `TST-1` -> unique violation (2601/2627); soft-deactivate first, insert
   active `TST-1` -> succeeds; duplicate inactive SKU allowed.
3. **Categories:** active duplicate name rejected; inactive duplicate allowed;
   reactivating one while another active exists rejected.
4. **Customers:** active duplicate email (same case variants, due to CI
   collation, e.g. `Test@Example.com` vs `test@example.com`) rejected; inactive
   duplicate allowed; reactivation rejected while active duplicate exists.
5. **Addresses:** second default address for same customer rejected; one default
   plus non-default allowed; two non-default addresses allowed.
6. **SET options:** ensure sessions that create/use filtered indexes have
   `ANSI_NULLS ON` and `QUOTED_IDENTIFIER ON`; document that `sqlcmd` needs `-I`
   if running migration SQL manually.
7. **API behavior:** create/reactivate duplicate category/product/admin
   customer via API returns the same conflict status as local tests.

**Expected:** identical outcomes to the existing LocalDB integration tests
(`CategoriesEndpointsTests`, product/customer activation tests).

---

## 4. RowVersion optimistic concurrency

**Columns:** `Orders.RowVersion`, `CartItems.RowVersion` (`rowversion` /
8-byte auto-generated).

**Test cases:**

1. **Metadata:** exactly 2 `rowversion` columns exist; they are not nullable.
2. **Value change:** update an existing order/cart item via `cc_app`; verify
   `RowVersion` changes after update; two rows have distinct rowversion values.
3. **Order concurrency:** load the same order in two DbContexts; update status
   in both; second `SaveChangesAsync` must throw `DbUpdateConcurrencyException`.
   At API level:
   - `ConcurrentStatusUpdate_ValidTransitionsApplied`
   - `ConcurrentStatusUpdate_InvalidTransitionRejected`
   Verify retry/conflict behavior matches local test expectations.
4. **Cart concurrency:** two parallel `UpdateItemAsync` calls -> both terminate
   cleanly (last-write-wins retry loop, no stale overwrite or unhandled 500);
   concurrent add of same product results in one cart item with summed quantity;
   concurrent creation yields one cart.
5. **BACPAC note:** rowversion values are regenerated by BACPAC import (they are
   internal tokens, not business data); verify values exist and change after
   update. No external contract depends on the raw rowversion bytes.

**Expected:** EF Core includes original `RowVersion` in the `WHERE` clause; no
lost updates; conflicts handled by existing retry loops.

---

## 5. UPDLOCK and ROWLOCK stock queries

**Code under test:** `OrderService.ReadAndDeductStockAsync`
(`UPDATE Products SET StockQuantity = StockQuantity - @quantity WHERE Id =
@productId AND StockQuantity >= @quantity` followed by
`SELECT ... FROM Products WITH (UPDLOCK, ROWLOCK) WHERE Id = ...`), all inside
one explicit transaction wrapped in the EF execution strategy.

**Test cases (on synthetic products only):**

1. **Query works:** create product stock 10; call checkout quantity 3;
   `Products.StockQuantity` becomes 7 and no error occurs; table hints accepted
   on Azure SQL.
2. **Conditional update:** stock 2, checkout quantity 3 -> fails with
   insufficient stock; stock remains 2; no order/order items created; cart not
   cleared.
3. **Stock -1 guard:** stock 1, two different customers checkout concurrently
   (separate carts each quantity 1) -> exactly one succeeds, stock becomes 0,
   never negative.
4. **Same customer concurrency:** two concurrent checkouts from same cart ->
   only one order created; other receives duplicate-checkout/cart-empty
   business response; stock deducted once.
5. **Multi-product consistency:** cart with two products (one sufficient, one
   insufficient/inactive) -> whole transaction rolls back; first product stock
   unchanged; no order created.
6. **Lock behavior:** inspect `sys.dm_tran_locks`/extended events if possible;
   ensure RCSI (ON) does not allow oversell and UPDLOCK/ROWLOCK hints are
   accepted under Azure SQL's default settings.
7. **Deadlock resistance:** two customers checkout two products in opposite
   cart order; product IDs processed ascending by `OrderService`; verify no
   deadlock/stock corruption.

**Expected:** identical to local `OrderConcurrencyTests` and
`OrderEndpointsTests`; atomic stock deduction under all races.

---

## 6. Transactional checkout and stock deduction end-to-end

**Test cases through the real API (with `cc_app` connection):**

1. **Happy path:** create customer, address, cart with items; POST checkout ->
   201/200 as expected; `Orders`, `OrderItems` created with correct totals,
   price/SKU/name snapshots, shipping address snapshot; `Products.StockQuantity`
   reduced by ordered quantities; cart items removed.
2. **Failure rollback:** force a failure after first stock deduction (second
   product inactive or stock insufficient); transaction rolls back; no order, no
   partial stock deduction, cart intact.
3. **Invalid address:** explicit address owned by another customer / missing
   address -> rejected before stock deduction; stock unchanged.
4. **Order cancellation/status transitions:** cancel pending/confirmed order ->
   stock restored once; invalid transition rejected; repeated cancellation
   rejected/stock not double-restored; RowVersion concurrency behavior verified.
5. **Totals/inventory checks:** compare `OrdersSubtotal`, `OrderItems` quantity
   and `Products.StockQuantity` before/after each test; verify order shipping
   snapshot remains even if address later changes.

**Expected:** all-or-nothing checkout; matching totals; no negative inventory;
same HTTP semantics and error payloads as local tests.

---

## 7. Transient failure retry behavior

**Configuration under test:** `Program.cs` uses
`UseSqlServer(...).EnableRetryOnFailure(maxRetryCount: 3,
maxRetryDelay: 5s)`, `CommandTimeout(30)`. `OrderService` wraps user
transactions in `CreateExecutionStrategy().ExecuteAsync(...)` and clears the
change tracker at the start of each attempt.

**Test cases:**

1. **Configuration check:** verify retrying execution strategy is registered;
   inspect `SqlServerRetryingExecutionStrategy` settings (max retries 3, max
   delay 5 s).
2. **Transient error simulation (recommended new test in Phase 6):** add a
   test-only `DbCommandInterceptor` that fails the first N attempts with a
   recognized transient `SqlException` (for example error 40613/40501/40197) /
   `SqlException` flagged transient, then succeeds. Verify:
   - Read/save outside explicit transactions retries and returns success;
   - `CreateOrderAsync` transaction is retried from scratch; only one order is
     committed; stock deducted once; idempotent after retry;
   - Change tracker is cleared between attempts;
   - Non-transient errors (e.g., unique constraint 2627, insufficient stock,
     invalid transition) are **not** retried.
3. **Real Azure SQL transient check:** if feasible without risk, monitor
   transient errors from driver/EF logs during tests; do not force server
   failover on shared/free resources.
4. **Failure exhausted:** after 4 total attempts, surface safe generic error;
   no partial transaction state remains.

**Expected:** transient failures recover; business/concurrency errors are
unchanged and never retried blindly.

---

## 8. Data-preservation validation with BACPAC

Steps (after approval and on the isolated test DB or final import dry run):

1. Import `backups/CommerceCore_20261223T013704Z.bacpac` into the test database
   using SqlPackage/DacFx with admin credentials (one-time import).
2. Run `04-reseed-identities.sql` to restore identity state
   (7001 for app tables, 10001 for `RefreshTokens`).
3. Run `05-verify-migration.sql`; compare with the source baseline in the Phase 3
   report:
   - Row counts per table, active counts, `Orders` subtotal, `OrderItems`
     quantity, `Products` stock sum, sum of Ids;
   - 10 migrations + checksum; 9 FKs; 31 indexes; 4 filtered; 2 rowversion;
   - 0 orphans; 0 negative stock; identity last values;
   - **DDL/data diff** between source and imported test DB (optional SqlPackage
     `/Action:Script` or data compare) for extra assurance.
4. Create least-privilege users (`01`/`02`), verify with `03`, then run a
   read/write smoke test as `cc_app`: login, catalog read, cart add/update,
   checkout on synthetic data only, verify deny on migration history.
5. Drop the isolated test database after capturing evidence (test DB only; never
   production or local source).

**Phase 3 local surrogate result:** BACPAC import into a throwaway local database
matched all counts, sums, schema counts, migration checksum and orphan checks;
identity `last_value` was lower (max existing Id) and is addressed by reseed
script. Restore of the `.bak` matched source fully including identities.

---

## 9. Exit criteria and reporting

The Azure SQL compatibility test is complete when:

- [ ] All migration/schema assertions pass on Azure SQL.
- [ ] Filtered index, rowversion, UPDLOCK/ROWLOCK, checkout and retry tests pass.
- [ ] BACPAC import + identity reseed + data-preservation checks match baseline.
- [ ] Least-privilege users verified; `cc_app` denied history DDL/DML.
- [ ] Connection uses `Encrypt=True;TrustServerCertificate=False;` and restrictive
      firewall rules.
- [ ] Test database/credentials cleaned up; evidence saved; no secrets logged.

Any failure blocks Phase 6 data migration until fixed and re-tested.
