using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Security;
using CommerceCore.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CommerceCore.Api.Controllers;

/// <summary>
/// CRUD endpoints for product categories.
/// <para>
/// Deletion is soft: DELETE deactivates the category instead of removing the
/// row. Reads only return active categories.
/// </para>
/// </summary>
[ApiController]
[Route("api/v1/categories")]
public class CategoriesController : ControllerBase
{
    private readonly ICategoryService _categoryService;

    public CategoriesController(ICategoryService categoryService)
    {
        _categoryService = categoryService;
    }

    /// <summary>Returns all active categories ordered by name.</summary>
    [HttpGet]
    [ProducesResponseType(typeof(IReadOnlyList<CategoryResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAll(CancellationToken cancellationToken)
    {
        var categories = await _categoryService.GetAllAsync(cancellationToken);
        return Ok(categories);
    }

    /// <summary>
    /// Returns every category, including inactive ones, for staff/admin
    /// management screens. The public list endpoint stays active-only.
    /// </summary>
    [HttpGet("admin")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(IReadOnlyList<CategoryResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GetAllForAdmin(CancellationToken cancellationToken)
    {
        var categories = await _categoryService.GetAllForAdminAsync(cancellationToken);
        return Ok(categories);
    }

    /// <summary>Returns a single active category, or 404 if it does not exist.</summary>
    [HttpGet("{id:int}")]
    [ProducesResponseType(typeof(CategoryResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetById(int id, CancellationToken cancellationToken)
    {
        var category = await _categoryService.GetByIdAsync(id, cancellationToken);

        if (category is null)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Category not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return Ok(category);
    }

    /// <summary>Creates a new category.</summary>
    [HttpPost]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(CategoryResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create(CreateCategoryRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var category = await _categoryService.CreateAsync(request, cancellationToken);

            return CreatedAtAction(
                nameof(GetById),
                new { id = category.Id },
                category);
        }
        catch (DuplicateCategoryNameException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Category name already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>Updates the name and description of an active category.</summary>
    [HttpPut("{id:int}")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(CategoryResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(int id, UpdateCategoryRequest request, CancellationToken cancellationToken)
    {
        try
        {
            var category = await _categoryService.UpdateAsync(id, request, cancellationToken);

            if (category is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Category not found.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            return Ok(category);
        }
        catch (DuplicateCategoryNameException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Category name already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>
    /// Reactivates a deactivated category. Fails with 409 if another active
    /// category already uses the same name.
    /// </summary>
    [HttpPut("{id:int}/reactivate")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(typeof(CategoryResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Reactivate(int id, CancellationToken cancellationToken)
    {
        try
        {
            var category = await _categoryService.ReactivateAsync(id, cancellationToken);

            if (category is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Category not found or already active.",
                    Status = StatusCodes.Status404NotFound
                });
            }

            return Ok(category);
        }
        catch (DuplicateCategoryNameException exception)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Category name already exists.",
                Detail = exception.Message,
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>
    /// Deactivates a category (soft delete). The row is kept and its name
    /// becomes available for reuse.
    /// </summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = AuthorizationPolicies.StaffOrAdmin)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Deactivate(int id, CancellationToken cancellationToken)
    {
        var deactivated = await _categoryService.DeactivateAsync(id, cancellationToken);

        if (!deactivated)
        {
            return NotFound(new ProblemDetails
            {
                Title = "Category not found.",
                Status = StatusCodes.Status404NotFound
            });
        }

        return NoContent();
    }
}
