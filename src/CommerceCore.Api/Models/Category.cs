namespace CommerceCore.Api.Models;

/// <summary>
/// A product category. This is the database shape: EF Core maps this class
/// to the [Categories] table. It is never returned directly from the API.
/// </summary>
public class Category
{
    public int Id { get; set; }

    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    /// <summary>
    /// Soft-delete flag. Categories are never physically deleted; they are
    /// deactivated so historical data and relationships stay intact.
    /// </summary>
    public bool IsActive { get; set; } = true;
}
