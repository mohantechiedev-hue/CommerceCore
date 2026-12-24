-- ============================================================================
-- CommerceCore - create least-privilege contained database users (Azure SQL)
-- ============================================================================
-- Purpose : Create two database-scoped SQL users for Azure SQL Database:
--             cc_migrator - runs EF Core schema migrations / DDL only when needed
--             cc_app      - runtime application user (DML only)
-- Run as  : Azure SQL server admin / Microsoft Entra admin / database owner
-- Target  : CommerceCore database (NOT master)
--
-- SQLCMD variables (supplied at run time; NEVER commit real passwords):
--   $(MigrationPassword) - strong password for cc_migrator
--   $(AppPassword)       - strong password for cc_app
--
-- Example (run interactively; clear shell history afterwards):
--   sqlcmd -S tcp:<server>.database.windows.net -d CommerceCore -G -I -b ^
--          -v MigrationPassword="<strong-password>" AppPassword="<strong-password>"
--
-- Password guidance:
--   * At least 24 random characters with upper case, lower case, a digit and
--     a symbol (Azure SQL password policy applies).
--   * Avoid single quote ('), double quote ("), backslash (\) and semicolon (;)
--     so the value needs no SQL escaping.
--   * Store each password in Render/a secret manager, never in this repo.
--
-- Idempotency: existing users are left untouched (passwords are not rotated).
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

DECLARE @placeholder nvarchar(10) = NCHAR(36) + NCHAR(40); -- "$("

IF N'$(MigrationPassword)' = N''
   OR N'$(MigrationPassword)' LIKE N'%' + @placeholder + N'%'
BEGIN
    THROW 51001, 'MigrationPassword SQLCMD variable is missing. Supply it with -v MigrationPassword=...', 1;
END;

IF N'$(AppPassword)' = N''
   OR N'$(AppPassword)' LIKE N'%' + @placeholder + N'%'
BEGIN
    THROW 51002, 'AppPassword SQLCMD variable is missing. Supply it with -v AppPassword=...', 1;
END;
GO

IF DATABASE_PRINCIPAL_ID(N'cc_migrator') IS NULL
BEGIN
    CREATE USER [cc_migrator]
        WITH PASSWORD = N'$(MigrationPassword)', DEFAULT_SCHEMA = [dbo];
    PRINT 'Created contained database user cc_migrator.';
END
ELSE
BEGIN
    PRINT 'Database user cc_migrator already exists; password unchanged.';
END;
GO

IF DATABASE_PRINCIPAL_ID(N'cc_app') IS NULL
BEGIN
    CREATE USER [cc_app]
        WITH PASSWORD = N'$(AppPassword)', DEFAULT_SCHEMA = [dbo];
    PRINT 'Created contained database user cc_app.';
END
ELSE
BEGIN
    PRINT 'Database user cc_app already exists; password unchanged.';
END;
GO
