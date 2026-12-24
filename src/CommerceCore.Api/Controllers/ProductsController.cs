using CommerceCore.Api.Dtos.Products;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// CRUD endpoints for products.
/// <para>
/// Deletion is soft: DELETE deactivates the product instead of removing the
/// row. Reads only return active products.
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/products")]
public class ProductsController : ControllerBase
{
    private readonly IProductService _productService;
    private readonly IProductImageService _productImageService;

    public ProductsController(
        IProductService productService,
        IProductImageService productImageService)
    {
        _productService = productService;
        _productImageService = productImageService;
    }

    /// <summary>
    /// Returns a paged list of active products with optional search, filters, and sorting.
    /// </summary>
    /// <param name="search">Search term for name, description, or SKU (case-insensitive).</param>
    /// <param name="categoryId">Filter by category ID.</param>
    /// <param name="minPrice">Minimum price filter.</param>
    /// <param name="maxPrice">Maximum price filter.</param>
    /// <param name="sortBy">Sort field: "name", "price", or "createdAtUtc" (default: "name").</param>
    /// <param name="sortOrder">Sort order: "asc" or "desc" (default: "asc").</param>
    /// <param name="page">Page number (1-based, default 1).</param>
    /// <param name="pageSize">Items per page (default 20, max 100).</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    [HttpGet]
    [ProducesResponseType(typeof(PagedResponse<ProductResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? search,
        [FromQuery] int? categoryId,
        [FromQuery] decimal? minPrice,
        [FromQuery] decimal? maxPrice,
        [FromQuery] string? sortBy,
        [FromQuery] string? sortOrder,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var result = await _productService.GetAllAsync(
            search, categoryId, minPrice, maxPrice, sortBy, sortOrder, page, pageSize, cancellationToken);

        return Ok(result);
    }

    /// <summary>
    /// Paged list for staff/admin screens. Includes inactive products and lets
    /// the caller filter with <c>isActive</c> (true, false, or omitted for all).
    /// </summary>
    [HttpGet("admin")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(PagedResponse<ProductResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GetAllAdmin(
        [FromQuery] string? search,
        [FromQuery] int? categoryId,
        [FromQuery] decimal? minPrice,
        [FromQuery] decimal? maxPrice,
        [FromQuery] string? sortBy,
        [FromQuery] string? sortOrder,
        [FromQuery] bool? isActive,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var result = await _productService.GetAllAdminAsync(
            search, categoryId, minPrice, maxPrice, sortBy, sortOrder, isActive, page, pageSize, cancellationToken);

        return Ok(result);
    }

    /// <summary>
    /// Returns a single active product, or 404 if it does not exist or is inactive.
    /// </summary>
    [HttpGet("{id:int}")]
    [ProducesResponseType(typeof(ProductResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetById(int id, CancellationToken cancellationToken)
    {
        var product = await _productService.GetByIdAsync(id, cancellationToken);

        if (product is null)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Product not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(product);
    }

    /// <summary>
    /// Creates a new product.
    /// </summary>
    [HttpPost]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(ProductResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create(CreateProductRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var product = await _productService.CreateAsync(request, cancellationToken);

            return CreatedAtAction(
                nameof(GetById),
                new { id = product.Id },
                product);
        }
        catch (DuplicateProductSkuException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Product SKU already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
        catch (ArgumentException exception)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Invalid category.",
                Detail = exception.Message,
                Status = StatusCodes.Status400BadRequest
            });
        }
    }

    /// <summary>
    /// Updates an active product. Only provided fields are updated.
    /// </summary>
    [HttpPut("{id:int}")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(ProductResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(int id, UpdateProductRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var product = await _productService.UpdateAsync(id, request, cancellationToken);

            if (product is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Product not found.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            return Ok(product);
        }
        catch (DuplicateProductSkuException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Product SKU already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
        catch (ArgumentException exception)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Invalid category.",
                Detail = exception.Message,
                Status = StatusCodes.Status400BadRequest
            });
        }
    }

    /// <summary>
    /// Uploads or replaces the product image. The image is validated by file
    /// signature and size, stored under a generated name, and only then saved
    /// to the product. The previous file is deleted after the database commits.
    /// </summary>
    [HttpPost("{id:int}/image")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(ProductImageOptions.RequestSizeLimitBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = ProductImageOptions.RequestSizeLimitBytes)]
    [ProducesResponseType(typeof(ProductResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UploadImage(
        int id,
        IFormFile? file,
        CancellationToken cancellationToken)
    {
        if (file is null)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "No image file.",
                Detail = "Send the image in a multipart form field named 'file'.",
                Status = StatusCodes.Status400BadRequest
            });
        }

        try
        {
            var product = await _productImageService.SetImageAsync(id, file, cancellationToken);

            if (product is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Product not found.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            return Ok(product);
        }
        catch (InvalidProductImageException exception)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Invalid image.",
                Detail = exception.Message,
                Status = StatusCodes.Status400BadRequest
            });
        }
    }

    /// <summary>
    /// Removes the product image. The product itself and all of its other data
    /// stay unchanged.
    /// </summary>
    [HttpDelete("{id:int}/image")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(ProductResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteImage(int id, CancellationToken cancellationToken)
    {
        var product = await _productImageService.DeleteImageAsync(id, cancellationToken);

        if (product is null)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Product not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(product);
    }

    /// <summary>
    /// Deactivates a product (soft delete). The row is kept and its SKU
    /// becomes available for reuse.
    /// </summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Deactivate(int id, CancellationToken cancellationToken)
    {
        var deactivated = await _productService.DeactivateAsync(id, cancellationToken);

        if (!deactivated)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Product not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return NoContent();
    }

    /// <summary>
    /// Reactivates a previously deactivated product.
    /// Validates that the product's category is still active and SKU is not in use.
    /// </summary>
    [HttpPut("{id:int}/reactivate")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(ProductResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Reactivate(int id, CancellationToken cancellationToken)
    {
        try
        {
            var reactivated = await _productService.ReactivateAsync(id, cancellationToken);

            if (!reactivated)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Product not found or already active.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            var product = await _productService.GetByIdAsync(id, cancellationToken);
            return Ok(product);
        }
        catch (DuplicateProductSkuException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Product SKU already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
        catch (ArgumentException exception)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Cannot reactivate product.",
                Detail = exception.Message,
                Status = StatusCodes.Status400BadRequest
            });
        }
    }
}