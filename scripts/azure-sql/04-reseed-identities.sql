-- ============================================================================
-- CommerceCore - reseed identities after BACPAC import (Azure SQL)
-- ============================================================================
-- Why: BACPAC import restores all rows with their original Id values, but
--      sys.identity_columns.last_value is reset to the highest existing Id
--      (verified in Phase 3). New inserts therefore continue at max+1 with no
--      collisions, but the exact source identity state is lower.
--
-- This script restores the identity state observed on the verified source
-- snapshot (backup CommerceCore_20261223T013704Z, 2026-12-23 01:37 UTC):
--   Addresses, CartItems, Carts, Categories, Customers, OrderItems, Orders,
--   Products -> 7001;  RefreshTokens -> 10001.
--
-- Before cutover, re-run this query on the local source and update the
-- baseline numbers below if the source identity values have changed:
--   SELECT OBJECT_NAME(object_id) AS TableName, name,
--          CAST(last_value AS bigint) AS LastValue
--   FROM sys.identity_columns ORDER BY TableName;
--
-- Safety: each reseed value is raised to MAX(Id) if the target table already
-- contains higher Ids, so the script can never move an identity backwards.
-- Run immediately after BACPAC import and before opening application traffic.
-- ============================================================================

SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

DECLARE @target bigint;

SELECT @target = CASE WHEN MAX(Id) > 7001 THEN MAX(Id) ELSE 7001 END FROM dbo.Addresses;
DBCC CHECKIDENT (N'[dbo].[Addresses]', RESEED, @target) WITH NO_INFOMSGS;
PRINT 'Addresses reseeded to ' + CAST(@target AS varchar(20));

SELECT @target = CASE WHEN MAX(Id) > 7001 THEN MAX(Id) ELSE 7001 END FROM dbo.CartItems;
DBCC CHECKIDENT (N'[dbo].[CartItems]', RESEED, @target) WITH NO_INFOMSGS;
PRINT 'CartItems reseeded to ' + CAST(@target AS varchar(20));

SELECT @target = CASE WHEN MAX(Id) > 7001 THEN MAX(Id) ELSE 7001 END FROM dbo.Carts;
DBCC CHECKIDENT (N'[dbo].[Carts]', RESEED, @target) WITH NO_INFOMSGS;
PRINT 'Carts reseeded to ' + CAST(@target AS varchar(20));

SELECT @target = CASE WHEN MAX(Id) > 7001 THEN MAX(Id) ELSE 7001 END FROM dbo.Categories;
DBCC CHECKIDENT (N'[dbo].[Categories]', RESEED, @target) WITH NO_INFOMSGS;
PRINT 'Categories reseeded to ' + CAST(@target AS varchar(20));

SELECT @target = CASE WHEN MAX(Id) > 7001 THEN MAX(Id) ELSE 7001 END FROM dbo.Customers;
DBCC CHECKIDENT (N'[dbo].[Customers]', RESEED, @target) WITH NO_INFOMSGS;
PRINT 'Customers reseeded to ' + CAST(@target AS varchar(20));

SELECT @target = CASE WHEN MAX(Id) > 7001 THEN MAX(Id) ELSE 7001 END FROM dbo.OrderItems;
DBCC CHECKIDENT (N'[dbo].[OrderItems]', RESEED, @target) WITH NO_INFOMSGS;
PRINT 'OrderItems reseeded to ' + CAST(@target AS varchar(20));

SELECT @target = CASE WHEN MAX(Id) > 7001 THEN MAX(Id) ELSE 7001 END FROM dbo.Orders;
DBCC CHECKIDENT (N'[dbo].[Orders]', RESEED, @target) WITH NO_INFOMSGS;
PRINT 'Orders reseeded to ' + CAST(@target AS varchar(20));

SELECT @target = CASE WHEN MAX(Id) > 7001 THEN MAX(Id) ELSE 7001 END FROM dbo.Products;
DBCC CHECKIDENT (N'[dbo].[Products]', RESEED, @target) WITH NO_INFOMSGS;
PRINT 'Products reseeded to ' + CAST(@target AS varchar(20));

SELECT @target = CASE WHEN MAX(Id) > 10001 THEN MAX(Id) ELSE 10001 END FROM dbo.RefreshTokens;
DBCC CHECKIDENT (N'[dbo].[RefreshTokens]', RESEED, @target) WITH NO_INFOMSGS;
PRINT 'RefreshTokens reseeded to ' + CAST(@target AS varchar(20));
GO
