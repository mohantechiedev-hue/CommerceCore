namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Thrown when a category name is already used by another active category.
/// The controller translates this into an HTTP 409 Conflict response.
/// </summary>
public class DuplicateCategoryNameException : Exception
{
    public DuplicateCategoryNameException(string name)
        : base($"An active category named '{name}' already exists.")
    {
        Name = name;
    }

    public string Name { get; }
}
