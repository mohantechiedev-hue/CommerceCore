-- ============================================================================
-- CommerceCore - verify least-privilege users and permissions (Azure SQL)
-- ============================================================================
-- Read-only verification script. Run as Azure SQL server admin / db_owner.
-- Prints principals, role memberships, explicit permissions and capability
-- checks for cc_app and cc_migrator. Contains no secrets.
-- ============================================================================

SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

SELECT
    dp.name AS PrincipalName,
    dp.type_desc AS PrincipalType,
    dp.authentication_type_desc AS AuthenticationType,
    dp.default_schema_name AS DefaultSchema,
    dp.create_date AS CreatedAtUtc
FROM sys.database_principals AS dp
WHERE dp.name IN (N'cc_migrator', N'cc_app')
ORDER BY dp.name;
GO

SELECT
    member_principal.name AS MemberName,
    role_principal.name AS RoleName
FROM sys.database_role_members AS drm
INNER JOIN sys.database_principals AS role_principal
    ON role_principal.principal_id = drm.role_principal_id
INNER JOIN sys.database_principals AS member_principal
    ON member_principal.principal_id = drm.member_principal_id
WHERE member_principal.name IN (N'cc_migrator', N'cc_app')
ORDER BY member_principal.name, role_principal.name;
GO

SELECT
    grantee.name AS PrincipalName,
    database_permission.class_desc AS ClassDesc,
    COALESCE(
        OBJECT_SCHEMA_NAME(database_permission.major_id) + N'.' + OBJECT_NAME(database_permission.major_id),
        DB_NAME()) AS SecurableName,
    database_permission.permission_name AS PermissionName,
    database_permission.state_desc AS PermissionState
FROM sys.database_permissions AS database_permission
INNER JOIN sys.database_principals AS grantee
    ON grantee.principal_id = database_permission.grantee_principal_id
WHERE grantee.name IN (N'cc_migrator', N'cc_app')
ORDER BY grantee.name, database_permission.class_desc, database_permission.permission_name;
GO

-- Expected for cc_app: Products SELECT/INSERT/UPDATE/DELETE = 1,
-- __EFMigrationsHistory SELECT/INSERT = 0 (explicit DENY), CREATE TABLE = 0.
EXECUTE AS USER = N'cc_app';
SELECT
    SUSER_NAME() AS ActingAs,
    HAS_PERMS_BY_NAME(N'dbo.Products', N'OBJECT', N'SELECT') AS CanSelectProducts,
    HAS_PERMS_BY_NAME(N'dbo.Products', N'OBJECT', N'INSERT') AS CanInsertProducts,
    HAS_PERMS_BY_NAME(N'dbo.Products', N'OBJECT', N'UPDATE') AS CanUpdateProducts,
    HAS_PERMS_BY_NAME(N'dbo.Products', N'OBJECT', N'DELETE') AS CanDeleteProducts,
    HAS_PERMS_BY_NAME(N'dbo.__EFMigrationsHistory', N'OBJECT', N'SELECT') AS CanSelectMigrations,
    HAS_PERMS_BY_NAME(N'dbo.__EFMigrationsHistory', N'OBJECT', N'INSERT') AS CanInsertMigrations,
    HAS_PERMS_BY_NAME(DB_NAME(), N'DATABASE', N'CREATE TABLE') AS CanCreateTable;
REVERT;
GO

-- Expected for cc_migrator: Products SELECT/ALTER/INSERT/UPDATE = 1,
-- CREATE TABLE = 1, __EFMigrationsHistory SELECT/INSERT = 1.
EXECUTE AS USER = N'cc_migrator';
SELECT
    SUSER_NAME() AS ActingAs,
    HAS_PERMS_BY_NAME(N'dbo.Products', N'OBJECT', N'SELECT') AS CanSelectProducts,
    HAS_PERMS_BY_NAME(N'dbo.Products', N'OBJECT', N'ALTER') AS CanAlterProducts,
    HAS_PERMS_BY_NAME(N'dbo.Products', N'OBJECT', N'INSERT') AS CanInsertProducts,
    HAS_PERMS_BY_NAME(N'dbo.Products', N'OBJECT', N'UPDATE') AS CanUpdateProducts,
    HAS_PERMS_BY_NAME(N'dbo.__EFMigrationsHistory', N'OBJECT', N'SELECT') AS CanSelectMigrations,
    HAS_PERMS_BY_NAME(N'dbo.__EFMigrationsHistory', N'OBJECT', N'INSERT') AS CanInsertMigrations,
    HAS_PERMS_BY_NAME(DB_NAME(), N'DATABASE', N'CREATE TABLE') AS CanCreateTable;
REVERT;
GO
