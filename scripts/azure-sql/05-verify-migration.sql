-- ============================================================================
-- CommerceCore - verify schema/data after Azure SQL migration (read-only)
-- ============================================================================
-- Run against the migrated Azure SQL database with an admin/read-only login.
-- Prints structural and data-preservation checks. Compare the output with the
-- baseline snapshot recorded in COMMERCECORE_AZURE_SQL_MIGRATION_READINESS_REPORT.txt
-- and with the source database at cutover time.
-- ============================================================================

SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- Database settings that affect behavior.
SELECT
    'DATABASE' AS CheckType,
    name,
    collation_name,
    compatibility_level,
    is_read_committed_snapshot_on,
    snapshot_isolation_state_desc,
    recovery_model_desc
FROM sys.databases
WHERE name = DB_NAME();
GO

-- Table row counts.
SELECT 'TABLE_ROWS' AS CheckType, t.name AS TableName, SUM(p.rows) AS [Rows]
FROM sys.tables AS t
INNER JOIN sys.partitions AS p
    ON p.object_id = t.object_id AND p.index_id IN (0, 1)
GROUP BY t.name
ORDER BY t.name;
GO

-- EF migration history: expect all 10 migrations up to
-- 20261214120000_AddProductImage.
SELECT
    'MIGRATION_COUNT' AS CheckType,
    COUNT(*) AS AppliedMigrations,
    MIN(MigrationId) AS FirstMigration,
    MAX(MigrationId) AS LastMigration
FROM dbo.__EFMigrationsHistory;

SELECT 'MIGRATION' AS CheckType, MigrationId, ProductVersion
FROM dbo.__EFMigrationsHistory
ORDER BY MigrationId;
GO

-- Structural counts: expect 9 FKs, 31 indexes, 4 filtered indexes,
-- 2 rowversion columns.
SELECT
    'SCHEMA' AS CheckType,
    (SELECT COUNT(*) FROM sys.foreign_keys) AS ForeignKeys,
    (SELECT COUNT(*) FROM sys.indexes i
     WHERE i.name IS NOT NULL
       AND i.object_id IN (SELECT object_id FROM sys.tables)) AS TotalIndexes,
    (SELECT COUNT(*) FROM sys.indexes i
     WHERE i.name IS NOT NULL
       AND i.has_filter = 1
       AND i.object_id IN (SELECT object_id FROM sys.tables)) AS FilteredIndexes,
    (SELECT COUNT(*) FROM sys.columns WHERE system_type_id = 189) AS RowVersionColumns;
GO

-- Filtered unique indexes and their predicates must match the EF model.
SELECT
    'FILTERED_INDEX' AS CheckType,
    OBJECT_NAME(i.object_id) AS TableName,
    i.name AS IndexName,
    i.is_unique,
    i.filter_definition
FROM sys.indexes AS i
WHERE i.name IS NOT NULL
  AND i.has_filter = 1
  AND i.object_id IN (SELECT object_id FROM sys.tables)
ORDER BY TableName, IndexName;
GO

-- Identity state (after 04-reseed-identities.sql: last_value should be 7001
-- for the app tables and 10001 for RefreshTokens).
SELECT
    'IDENTITY' AS CheckType,
    t.name AS TableName,
    c.name AS ColumnName,
    CAST(c.seed_value AS bigint) AS SeedValue,
    CAST(c.increment_value AS bigint) AS IncrementValue,
    CAST(c.last_value AS bigint) AS LastValue
FROM sys.identity_columns AS c
INNER JOIN sys.tables AS t ON t.object_id = c.object_id
ORDER BY t.name;
GO

-- Business totals and inventory.
SELECT
    'DATA_TOTALS' AS CheckType,
    (SELECT COUNT(*) FROM Customers) AS Customers,
    (SELECT COUNT(*) FROM Products) AS Products,
    (SELECT COUNT(*) FROM Categories) AS Categories,
    (SELECT COUNT(*) FROM Orders) AS Orders,
    (SELECT COUNT(*) FROM OrderItems) AS OrderItems,
    (SELECT ISNULL(SUM(Subtotal), 0) FROM Orders) AS OrdersSubtotal,
    (SELECT ISNULL(SUM(Quantity), 0) FROM OrderItems) AS OrderItemQuantity,
    (SELECT ISNULL(SUM(StockQuantity), 0) FROM Products) AS TotalStock;
GO

SELECT
    'ORDER_STATUS' AS CheckType,
    Status,
    COUNT(*) AS OrderCount,
    SUM(Subtotal) AS Subtotal
FROM dbo.Orders
GROUP BY Status
ORDER BY Status;
GO

-- Referential-integrity checks: every value should be 0.
SELECT
    'ORPHANS' AS CheckType,
    (SELECT COUNT(*) FROM OrderItems oi LEFT JOIN Orders o ON o.Id = oi.OrderId WHERE o.Id IS NULL) AS OrphanOrderItems,
    (SELECT COUNT(*) FROM OrderItems oi LEFT JOIN Products p ON p.Id = oi.ProductId WHERE p.Id IS NULL) AS OrderItemsMissingProduct,
    (SELECT COUNT(*) FROM Products p LEFT JOIN Categories c ON c.Id = p.CategoryId WHERE c.Id IS NULL) AS ProductsMissingCategory,
    (SELECT COUNT(*) FROM Orders o LEFT JOIN Customers c ON c.Id = o.CustomerId WHERE c.Id IS NULL) AS OrdersMissingCustomer,
    (SELECT COUNT(*) FROM CartItems ci LEFT JOIN Carts c ON c.Id = ci.CartId WHERE c.Id IS NULL) AS CartItemsMissingCart,
    (SELECT COUNT(*) FROM CartItems ci LEFT JOIN Products p ON p.Id = ci.ProductId WHERE p.Id IS NULL) AS CartItemsMissingProduct,
    (SELECT COUNT(*) FROM Addresses a LEFT JOIN Customers c ON c.Id = a.CustomerId WHERE c.Id IS NULL) AS AddressesMissingCustomer,
    (SELECT COUNT(*) FROM RefreshTokens rt LEFT JOIN Customers c ON c.Id = rt.CustomerId WHERE c.Id IS NULL) AS RefreshTokensMissingCustomer;
GO

-- Inventory sanity: expect 0 negative rows and 0 active duplicate SKUs
-- (the filtered unique index should make the latter impossible).
SELECT
    'INVENTORY_SANITY' AS CheckType,
    (SELECT COUNT(*) FROM Products WHERE StockQuantity < 0) AS NegativeStockRows,
    (SELECT COUNT(*) FROM (
        SELECT Sku FROM Products WHERE IsActive = 1 GROUP BY Sku HAVING COUNT(*) > 1
     ) AS dup) AS DuplicateActiveSkus;
GO
