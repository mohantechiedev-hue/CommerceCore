using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Services;

/// <summary>
/// Product business rules: active-only reads, unique SKU, price/stock validation,
/// category association, soft deactivation, and reactivation. Data access goes through <see cref="AppDbContext"/>.
/// </summary>
public class ProductService : IProductService
{
    private readonly AppDbContext _db;
    private readonly ProductImageStorageOptions _imageStorageOptions;
    private readonly IProductImageStorage _imageStorage;

    public ProductService(
        AppDbContext db,
        Microsoft.Extensions.Options.IOptions<ProductImageStorageOptions> imageStorageOptions,
        IProductImageStorage imageStorage)
    {
        _db = db;
        _imageStorageOptions = imageStorageOptions.Value;
        _imageStorage = imageStorage;
    }

    public Task<PagedResponse<ProductResponse>> GetAllAsync(
        string? search,
        int? categoryId,
        decimal? minPrice,
        decimal? maxPrice,
        string? sortBy,
        string? sortOrder,
        int page,
        int pageSize,
        CancellationToken cancellationToken)
    {
        // The public catalogue only ever sees active products.
        return GetPagedAsync(
            onlyActive: true,
            isActive: null,
            search, categoryId, minPrice, maxPrice, sortBy, sortOrder, page, pageSize, cancellationToken);
    }

    public Task<PagedResponse<ProductResponse>> GetAllAdminAsync(
        string? search,
        int? categoryId,
        decimal? minPrice,
        decimal? maxPrice,
        string? sortBy,
        string? sortOrder,
        bool? isActive,
        int page,
        int pageSize,
        CancellationToken cancellationToken)
    {
        return GetPagedAsync(
            onlyActive: false,
            isActive,
            search, categoryId, minPrice, maxPrice, sortBy, sortOrder, page, pageSize, cancellationToken);
    }

    private async Task<PagedResponse<ProductResponse>> GetPagedAsync(
        bool onlyActive,
        bool? isActive,
        string? search,
        int? categoryId,
        decimal? minPrice,
        decimal? maxPrice,
        string? sortBy,
        string? sortOrder,
        int page,
        int pageSize,
        CancellationToken cancellationToken)
    {
        // Validate and clamp pagination parameters
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        // Build the base query without Include first, then add Include at the end
        var query = _db.Products
            .AsNoTracking();

        if (onlyActive)
        {
            query = query.Where(p => p.IsActive);
        }
        else if (isActive.HasValue)
        {
            query = query.Where(p => p.IsActive == isActive.Value);
        }

        // Search across Name, Description, and SKU (case-insensitive)
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(p =>
                p.Name.ToLower().Contains(term) ||
                (p.Description != null && p.Description.ToLower().Contains(term)) ||
                p.Sku.ToLower().Contains(term));
        }

        // Filter by category
        if (categoryId.HasValue)
        {
            query = query.Where(p => p.CategoryId == categoryId.Value);
        }

        // Filter by price range
        if (minPrice.HasValue)
        {
            query = query.Where(p => p.Price >= minPrice.Value);
        }

        if (maxPrice.HasValue)
        {
            query = query.Where(p => p.Price <= maxPrice.Value);
        }

        // Apply sorting
        query = ApplySorting(query, sortBy, sortOrder);

        var totalCount = await query.CountAsync(cancellationToken);

        var products = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Include(p => p.Category)
            .ToListAsync(cancellationToken);

        var items = products.Select(ToResponse).ToList();

        return new PagedResponse<ProductResponse>
        {
            Items = items,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }

    private static IQueryable<Product> ApplySorting(IQueryable<Product> query, string? sortBy, string? sortOrder)
    {
        var isDescending = string.Equals(sortOrder, "desc", StringComparison.OrdinalIgnoreCase);

        // Validate sortBy against allowed fields to prevent injection
        var sortField = sortBy?.ToLowerInvariant() switch
        {
            "name" => nameof(Product.Name),
            "price" => nameof(Product.Price),
            "createdatutc" or "created" or "newest" => nameof(Product.CreatedAtUtc),
            _ => nameof(Product.Name) // Default: name ascending
        };

        // Use dynamic ordering via EF Core's OrderBy/OrderByDescending
        // Since we're using a switch on known field names, this is safe.
        // The Id tiebreaker makes ordering deterministic when the selected
        // field has duplicate values, so rows cannot move between pages.
        var ordered = sortField switch
        {
            nameof(Product.Price) => isDescending ? query.OrderByDescending(p => p.Price) : query.OrderBy(p => p.Price),
            nameof(Product.CreatedAtUtc) => isDescending ? query.OrderByDescending(p => p.CreatedAtUtc) : query.OrderBy(p => p.CreatedAtUtc),
            _ => isDescending ? query.OrderByDescending(p => p.Name) : query.OrderBy(p => p.Name)
        };

        return ordered.ThenBy(p => p.Id);
    }

    public async Task<ProductResponse?> GetByIdAsync(int id, CancellationToken cancellationToken)
    {
        var product = await _db.Products
            .AsNoTracking()
            .Include(p => p.Category)
            .FirstOrDefaultAsync(p => p.Id == id && p.IsActive, cancellationToken);

        return product is null ? null : ToResponse(product);
    }

    public async Task<ProductResponse> CreateAsync(CreateProductRequest request, CancellationToken cancellationToken)
    {
        var sku = request.Sku.Trim().ToUpperInvariant();

        // Check for duplicate SKU among active products
        if (await SkuExistsAsync(sku, excludeId: null, cancellationToken))
        {
            throw new DuplicateProductSkuException(sku);
        }

        // Validate category exists and is active
        var category = await _db.Categories
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == request.CategoryId && c.IsActive, cancellationToken);

        if (category is null)
        {
            throw new ArgumentException($"Category {request.CategoryId} does not exist or is inactive.", nameof(request.CategoryId));
        }

        var product = new Product
        {
            Name = request.Name.Trim(),
            Description = NormalizeDescription(request.Description),
            Sku = sku,
            Price = request.Price,
            StockQuantity = request.StockQuantity,
            CategoryId = request.CategoryId,
            IsActive = true,
            CreatedAtUtc = DateTime.UtcNow
        };

        _db.Products.Add(product);

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "IX_Products_Sku"))
        {
            // The filtered unique index is the final guard. Two concurrent
            // requests can both pass the check above; the database rejects
            // the second one and we report it as a conflict.
            throw new DuplicateProductSkuException(sku);
        }

        // Reload with category for the response
        var created = await _db.Products
            .AsNoTracking()
            .Include(p => p.Category)
            .FirstAsync(p => p.Id == product.Id, cancellationToken);

        return ToResponse(created);
    }

    public async Task<ProductResponse?> UpdateAsync(int id, UpdateProductRequest request, CancellationToken cancellationToken)
    {
        var product = await _db.Products
            .Include(p => p.Category)
            .FirstOrDefaultAsync(p => p.Id == id && p.IsActive, cancellationToken);

        if (product is null)
        {
            return null;
        }

        // Validate category if provided
        if (request.CategoryId.HasValue)
        {
            var category = await _db.Categories
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == request.CategoryId.Value && c.IsActive, cancellationToken);

            if (category is null)
            {
                throw new ArgumentException($"Category {request.CategoryId} does not exist or is inactive.", nameof(request.CategoryId));
            }
        }

        // Apply updates (only non-null values)
        if (!string.IsNullOrWhiteSpace(request.Name))
        {
            product.Name = request.Name.Trim();
        }

        if (request.Description != null)
        {
            product.Description = NormalizeDescription(request.Description);
        }

        if (!string.IsNullOrWhiteSpace(request.Sku))
        {
            var sku = request.Sku.Trim().ToUpperInvariant();
            if (await SkuExistsAsync(sku, excludeId: id, cancellationToken))
            {
                throw new DuplicateProductSkuException(sku);
            }
            product.Sku = sku;
        }

        if (request.Price.HasValue)
        {
            product.Price = request.Price.Value;
        }

        if (request.StockQuantity.HasValue)
        {
            product.StockQuantity = request.StockQuantity.Value;
        }

        if (request.CategoryId.HasValue)
        {
            product.CategoryId = request.CategoryId.Value;
        }

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "IX_Products_Sku"))
        {
            throw new DuplicateProductSkuException(product.Sku);
        }

        // Reload for the response
        var updated = await _db.Products
            .AsNoTracking()
            .Include(p => p.Category)
            .FirstAsync(p => p.Id == product.Id, cancellationToken);

        return ToResponse(updated);
    }

    public async Task<bool> DeactivateAsync(int id, CancellationToken cancellationToken)
    {
        var product = await _db.Products
            .FirstOrDefaultAsync(p => p.Id == id && p.IsActive, cancellationToken);

        if (product is null)
        {
            return false;
        }

        product.IsActive = false;
        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<bool> ReactivateAsync(int id, CancellationToken cancellationToken)
    {
        var product = await _db.Products
            .FirstOrDefaultAsync(p => p.Id == id && !p.IsActive, cancellationToken);

        if (product is null)
        {
            return false;
        }

        // Validate that the category still exists and is active
        var category = await _db.Categories
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == product.CategoryId && c.IsActive, cancellationToken);

        if (category is null)
        {
            throw new ArgumentException($"Category {product.CategoryId} does not exist or is inactive. Cannot reactivate product.", nameof(id));
        }

        // Check for SKU conflict with other active products
        if (await SkuExistsAsync(product.Sku, excludeId: id, cancellationToken))
        {
            throw new DuplicateProductSkuException(product.Sku);
        }

        product.IsActive = true;
        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    private Task<bool> SkuExistsAsync(string sku, int? excludeId, CancellationToken cancellationToken)
    {
        return excludeId is null
            ? _db.Products.AnyAsync(p => p.IsActive && p.Sku == sku, cancellationToken)
            : _db.Products.AnyAsync(p => p.IsActive && p.Sku == sku && p.Id != excludeId.Value, cancellationToken);
    }

    private static string? NormalizeDescription(string? description)
    {
        return string.IsNullOrWhiteSpace(description) ? null : description.Trim();
    }

    private ProductResponse ToResponse(Product product)
    {
        return new ProductResponse
        {
            Id = product.Id,
            Name = product.Name,
            Description = product.Description,
            Sku = product.Sku,
            Price = product.Price,
            StockQuantity = product.StockQuantity,
            CategoryId = product.CategoryId,
            CategoryName = product.Category?.Name ?? string.Empty,
            ImageUrl = product.ImageFileName is null ? null : _imageStorage.GetPublicUrl(product.ImageFileName),
            IsActive = product.IsActive,
            CreatedAtUtc = product.CreatedAtUtc
        };
    }
}