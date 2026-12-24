namespace CommerceCore.Api.Exceptions;

/// <summary>
/// Raised when an uploaded product image fails validation: empty, too large,
/// or not a real JPEG/PNG/WebP file.
/// </summary>
public class InvalidProductImageException : Exception
{
    public InvalidProductImageException(string message)
        : base(message)
    {
    }
}
