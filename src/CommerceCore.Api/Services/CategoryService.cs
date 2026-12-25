using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Categories;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Services;

/// <summary>
/// Category business rules: active-only reads, unique names, and soft
/// deactivation. Data access goes through <see cref="AppDbContext"/>.
/// </summary>
public class CategoryService : ICategoryService
{
    private readonly AppDbContext _db;

    public CategoryService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<IReadOnlyList<CategoryResponse>> GetAllAsync(CancellationToken cancellationToken = default)
    {
        var query = _db.Categories
            .AsNoTracking()
            .Where(c => c.IsActive);

        var categories = await OrderByName(query).ToListAsync(cancellationToken);

        return categories.Select(ToResponse).ToList();
    }

    public async Task<IReadOnlyList<CategoryResponse>> GetAllForAdminAsync(CancellationToken cancellationToken = default)
    {
        var query = _db.Categories.AsNoTracking();
        var categories = await OrderByName(query).ToListAsync(cancellationToken);

        return categories.Select(ToResponse).ToList();
    }

    public async Task<CategoryResponse?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        var category = await _db.Categories
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == id && c.IsActive, cancellationToken);

        return category is null ? null : ToResponse(category);
    }

    public async Task<CategoryResponse> CreateAsync(CreateCategoryRequest request, CancellationToken cancellationToken = default)
    {
        var name = request.Name.Trim();

        if (await NameExistsAsync(name, excludeId: null, cancellationToken))
        {
            throw new DuplicateCategoryNameException(name);
        }

        var category = new Category
        {
            Name = name,
            Description = NormalizeDescription(request.Description),
            IsActive = true
        };

        _db.Categories.Add(category);

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "IX_Categories_Name", "IX_Categories_Name_Active"))
        {
            // The filtered unique index is the final guard. Two concurrent
            // requests can both pass the check above; the database rejects
            // the second one and we report it as a conflict.
            throw new DuplicateCategoryNameException(name);
        }

        return ToResponse(category);
    }

    public async Task<CategoryResponse?> UpdateAsync(int id, UpdateCategoryRequest request, CancellationToken cancellationToken = default)
    {
        var category = await _db.Categories
            .FirstOrDefaultAsync(c => c.Id == id && c.IsActive, cancellationToken);

        if (category is null)
        {
            return null;
        }

        var name = request.Name.Trim();

        if (await NameExistsAsync(name, excludeId: id, cancellationToken))
        {
            throw new DuplicateCategoryNameException(name);
        }

        category.Name = name;
        category.Description = NormalizeDescription(request.Description);

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "IX_Categories_Name", "IX_Categories_Name_Active"))
        {
            throw new DuplicateCategoryNameException(name);
        }

        return ToResponse(category);
    }

    public async Task<bool> DeactivateAsync(int id, CancellationToken cancellationToken = default)
    {
        var category = await _db.Categories
            .FirstOrDefaultAsync(c => c.Id == id && c.IsActive, cancellationToken);

        if (category is null)
        {
            return false;
        }

        category.IsActive = false;
        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<CategoryResponse?> ReactivateAsync(int id, CancellationToken cancellationToken = default)
    {
        var category = await _db.Categories
            .FirstOrDefaultAsync(c => c.Id == id && !c.IsActive, cancellationToken);

        if (category is null)
        {
            return null;
        }

        if (await NameExistsAsync(category.Name, excludeId: id, cancellationToken))
        {
            throw new DuplicateCategoryNameException(category.Name);
        }

        category.IsActive = true;

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "IX_Categories_Name", "IX_Categories_Name_Active"))
        {
            // The filtered unique index rejects a race with another activation.
            throw new DuplicateCategoryNameException(category.Name);
        }

        return ToResponse(category);
    }

    private Task<bool> NameExistsAsync(string name, int? excludeId, CancellationToken cancellationToken)
    {
        var query = _db.Categories.Where(c => c.IsActive);

        if (_db.Database.IsNpgsql())
        {
            // SQL Server's default collation is case-insensitive. PostgreSQL's
            // is not, so compare lower("Name") to match the partial unique
            // index created for PostgreSQL.
            var normalizedName = name.ToLowerInvariant();
            query = query.Where(c => c.Name.ToLower() == normalizedName);
        }
        else
        {
            query = query.Where(c => c.Name == name);
        }

        if (excludeId.HasValue)
        {
            query = query.Where(c => c.Id != excludeId.Value);
        }

        return query.AnyAsync(cancellationToken);
    }

    private IQueryable<Category> OrderByName(IQueryable<Category> query)
    {
        if (_db.Database.IsNpgsql())
        {
            // Match SQL Server's case-insensitive ordering behaviour.
            return query
                .OrderBy(c => c.Name.ToLower())
                .ThenBy(c => c.Name);
        }

        return query.OrderBy(c => c.Name);
    }

    private static string? NormalizeDescription(string? description)
    {
        return string.IsNullOrWhiteSpace(description) ? null : description.Trim();
    }

    private static CategoryResponse ToResponse(Category category)
    {
        return new CategoryResponse
        {
            Id = category.Id,
            Name = category.Name,
            Description = category.Description,
            IsActive = category.IsActive
        };
    }
}
