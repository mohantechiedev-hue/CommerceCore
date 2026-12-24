using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Data;

/// <summary>
/// Inspects SQL Server errors so services map only known constraint conflicts
/// to business exceptions and do not hide unrelated database failures.
/// </summary>
public static class SqlServerErrorHelper
{
    private const int DuplicateKeyRowErrorNumber = 2601;
    private const int UniqueConstraintViolationErrorNumber = 2627;

    public static bool IsUniqueConstraintViolation(DbUpdateException exception, string? indexName = null)
    {
        ArgumentNullException.ThrowIfNull(exception);

        if (exception.InnerException is not SqlException sqlException)
        {
            return false;
        }

        // 2601 = duplicate key row in an object with a unique index.
        // 2627 = violation of a UNIQUE KEY or PRIMARY KEY constraint.
        if (sqlException.Number != DuplicateKeyRowErrorNumber &&
            sqlException.Number != UniqueConstraintViolationErrorNumber)
        {
            return false;
        }

        return indexName is null ||
            sqlException.Message.Contains(indexName, StringComparison.OrdinalIgnoreCase);
    }
}
