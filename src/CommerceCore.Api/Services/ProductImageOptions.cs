namespace CommerceCore.Api.Services;

/// <summary>
/// Where product images are stored and which public path serves them.
///
/// Only the root folder is configurable. The public path and the "products"
/// subfolder are fixed so the API and the static-file middleware always agree
/// on the URL shape.
/// </summary>
public class ProductImageOptions
{
    public const string SectionName = "ProductImages";

    /// <summary>Public request path mapped to the storage root.</summary>
    public const string PublicRequestPath = "/uploads";

    /// <summary>Subfolder that holds product images.</summary>
    public const string FolderName = "products";

    /// <summary>Hard server-side limit for one image: 5 MB.</summary>
    public const long MaxFileSizeBytes = 5 * 1024 * 1024;

    /// <summary>
    /// Whole-request limit. Slightly above the file limit so the multipart
    /// envelope fits, while oversized bodies are still rejected early.
    /// </summary>
    public const long RequestSizeLimitBytes = MaxFileSizeBytes + 1024 * 1024;

    /// <summary>
    /// Storage root. Relative values are resolved against the content root,
    /// which makes the local default "uploads" sit next to the built app.
    /// Docker supplies an absolute path on the persistent volume.
    /// </summary>
    public string RootPath { get; set; } = "uploads";
}

/// <summary>
/// Resolves the configured storage root the same way in Program.cs and in the
/// image service, so the static provider and the writer never disagree.
/// </summary>
public static class ProductImagePaths
{
    public static string ResolveRoot(string contentRootPath, ProductImageOptions options)
    {
        var root = Path.IsPathRooted(options.RootPath)
            ? options.RootPath
            : Path.Combine(contentRootPath, options.RootPath);

        return Path.GetFullPath(root);
    }
}
