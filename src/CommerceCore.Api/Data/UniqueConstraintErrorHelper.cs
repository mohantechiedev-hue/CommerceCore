using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace CommerceCore.Api.Data;

/// <summary>
/// Recognises only known unique-constraint conflicts for the active database
/// provider. Unrelated database failures are never translated into duplicate
/// business errors.
/// </summary>
public static class UniqueConstraintErrorHelper
{
    private const int SqlServerDuplicateKeyRowErrorNumber = 2601;
    private const int SqlServerUniqueConstraintViolationErrorNumber = 2627;

    /// <summary>
    /// Returns true only when the exception is a unique violation from the
    /// expected provider and, when supplied, the expected constraint or index.
    /// </summary>
    /// <param name="exception">The save failure to inspect.</param>
    /// <param name="sqlServerConstraintOrIndexName">
    /// Expected SQL Server index or constraint name. Used for both providers
    /// when no separate PostgreSQL name is supplied.
    /// </param>
    /// <param name="postgreSqlConstraintOrIndexName">
    /// Optional PostgreSQL index name when it differs from SQL Server's name.
    /// </param>
    public static bool IsUniqueConstraintViolation(
        DbUpdateException exception,
        string? sqlServerConstraintOrIndexName = null,
        string? postgreSqlConstraintOrIndexName = null)
    {
        ArgumentNullException.ThrowIfNull(exception);

        return exception.InnerException switch
        {
            SqlException sqlException => IsSqlServerUniqueViolation(
                sqlException,
                sqlServerConstraintOrIndexName),
            PostgresException postgresException => IsPostgreSqlUniqueViolation(
                postgresException,
                postgreSqlConstraintOrIndexName ?? sqlServerConstraintOrIndexName),
            _ => false
        };
    }

    private static bool IsSqlServerUniqueViolation(
        SqlException exception,
        string? indexName)
    {
        // 2601 = duplicate key row in an object with a unique index.
        // 2627 = violation of a UNIQUE KEY or PRIMARY KEY constraint.
        if (exception.Number != SqlServerDuplicateKeyRowErrorNumber &&
            exception.Number != SqlServerUniqueConstraintViolationErrorNumber)
        {
            return false;
        }

        if (indexName is null)
        {
            return true;
        }

        // SQL Server quotes the object name in both messages:
        //   ... with unique index 'IX_Name'. ...
        //   Violation of UNIQUE KEY constraint 'UX_Name'. ...
        // Requiring the quoted exact name prevents a shorter expected name
        // from matching a different index that merely shares its prefix.
        return exception.Message.Contains(
            $"'{indexName}'",
            StringComparison.OrdinalIgnoreCase);
    }

    private static bool IsPostgreSqlUniqueViolation(
        PostgresException exception,
        string? constraintOrIndexName)
    {
        // 23505 = unique_violation. PostgreSQL reports the violated unique
        // index or constraint name through ConstraintName.
        if (!string.Equals(
                exception.SqlState,
                PostgresErrorCodes.UniqueViolation,
                StringComparison.Ordinal))
        {
            return false;
        }

        if (constraintOrIndexName is null)
        {
            return true;
        }

        return string.Equals(
            exception.ConstraintName,
            constraintOrIndexName,
            StringComparison.OrdinalIgnoreCase);
    }
}
