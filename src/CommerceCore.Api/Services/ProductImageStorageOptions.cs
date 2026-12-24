namespace CommerceCore.Api.Services;

public class ProductImageStorageOptions
{
    public const string SectionName = "ProductImages";
    public string StorageMode { get; set; } = "Local";
    public string PublicBaseUrl { get; set; } = "/uploads";
    public string R2Endpoint { get; set; } = string.Empty;
    public string R2BucketName { get; set; } = string.Empty;
    public string R2AccessKeyId { get; set; } = string.Empty;
    public string R2SecretAccessKey { get; set; } = string.Empty;
    public string R2Region { get; set; } = "auto";
    public string R2KeyPrefix { get; set; } = "products";

    public string RootPath { get; set; } = "uploads";
}
