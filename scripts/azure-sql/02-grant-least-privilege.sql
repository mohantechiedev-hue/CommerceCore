-- ============================================================================
-- CommerceCore - grant least-privilege permissions (Azure SQL)
-- ============================================================================
-- Purpose : Grant fixed database roles to cc_migrator and cc_app and stop the
--           runtime user from touching EF migration history.
-- Run as  : Azure SQL server admin / database owner AFTER 01-create-users.sql
--           and after the schema exists (BACPAC import or migrations).
-- Target  : CommerceCore database (NOT master)
--
-- Resulting permissions:
--   cc_migrator : db_ddladmin, db_datareader, db_datawriter
--                 (schema changes + data access for data migrations)
--                 NOT db_owner, NOT db_securityadmin, NOT db_accessadmin.
--   cc_app      : db_datareader, db_datawriter
--                 (DML only, no DDL)
--                 explicit DENY on dbo.__EFMigrationsHistory
--
-- The script is safe to re-run.
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF DATABASE_PRINCIPAL_ID(N'cc_migrator') IS NULL
BEGIN
    THROW 51011, 'Database user cc_migrator does not exist. Run 01-create-users.sql first.', 1;
END;

IF DATABASE_PRINCIPAL_ID(N'cc_app') IS NULL
BEGIN
    THROW 51012, 'Database user cc_app does not exist. Run 01-create-users.sql first.', 1;
END;

IF OBJECT_ID(N'[dbo].[__EFMigrationsHistory]', N'U') IS NULL
BEGIN
    THROW 51013, 'dbo.__EFMigrationsHistory does not exist. Import the schema/BACPAC or run migrations before granting permissions.', 1;
END;
GO

-- ---------------------------------------------------------------------------
-- Migration user: DDL + DML needed to apply EF Core migrations.
-- ---------------------------------------------------------------------------
IF IS_ROLEMEMBER(N'db_ddladmin', N'cc_migrator') = 0
    ALTER ROLE [db_ddladmin] ADD MEMBER [cc_migrator];

IF IS_ROLEMEMBER(N'db_datareader', N'cc_migrator') = 0
    ALTER ROLE [db_datareader] ADD MEMBER [cc_migrator];

IF IS_ROLEMEMBER(N'db_datawriter', N'cc_migrator') = 0
    ALTER ROLE [db_datawriter] ADD MEMBER [cc_migrator];
GO

-- ---------------------------------------------------------------------------
-- Application user: runtime DML only, no schema changes.
-- ---------------------------------------------------------------------------
IF IS_ROLEMEMBER(N'db_datareader', N'cc_app') = 0
    ALTER ROLE [db_datareader] ADD MEMBER [cc_app];

IF IS_ROLEMEMBER(N'db_datawriter', N'cc_app') = 0
    ALTER ROLE [db_datawriter] ADD MEMBER [cc_app];

-- The runtime API never reads or writes EF migration history. An explicit
-- DENY overrides the role grants for this object only.
DENY SELECT, INSERT, UPDATE, DELETE ON OBJECT::[dbo].[__EFMigrationsHistory] TO [cc_app];
GO

PRINT 'Least-privilege roles and migration-history deny applied. Run 03-verify-permissions.sql to verify.';
GO
