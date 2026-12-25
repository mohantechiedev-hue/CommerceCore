using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Dtos.Customers.Addresses;
using CommerceCore.Api.Dtos.Admin;
using CommerceCore.Api.Exceptions;
using CommerceCore.Api.Models;
using CommerceCore.Api.Security;
using Microsoft.EntityFrameworkCore;

namespace CommerceCore.Api.Services;

/// <summary>
/// Customer business rules: active-only reads, unique email, soft deactivation,
/// and address management. Data access goes through <see cref="AppDbContext"/>.
/// </summary>
public class CustomerService : ICustomerService
{
    private readonly AppDbContext _db;

    public CustomerService(AppDbContext db)
    {
        _db = db;
    }

    // ========== Staff Management (Admin Only) ==========

    public Task<CustomerResponse> CreateStaffAsync(CreateCustomerRequest request, CancellationToken cancellationToken = default)
    {
        return CreateWithRoleAsync(request, Roles.Staff, cancellationToken);
    }

    public Task<CustomerResponse?> UpdateStaffAsync(int id, UpdateCustomerRequest request, CancellationToken cancellationToken = default)
    {
        return UpdateWithRoleAsync(id, request, Roles.Staff, cancellationToken);
    }

    public async Task<DeactivateCustomerResult> DeactivateStaffAsync(
        int id,
        int callerId,
        CancellationToken cancellationToken = default)
    {
        var customer = await _db.Customers
            .FirstOrDefaultAsync(c => c.Id == id && c.Role == Roles.Staff && c.IsActive, cancellationToken);

        if (customer is null)
        {
            return DeactivateCustomerResult.NotFound;
        }

        // Prevent self-deactivation
        if (customer.Id == callerId)
        {
            return DeactivateCustomerResult.Forbidden;
        }

        customer.IsActive = false;
        await _db.SaveChangesAsync(cancellationToken);
        return DeactivateCustomerResult.Deactivated;
    }

    public async Task<CustomerResponse?> ActivateStaffAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        return await ActivateByRoleAsync(id, Roles.Staff, cancellationToken);
    }

    public async Task<PagedResponse<AdminCustomerListItemResponse>> GetStaffPagedAsync(
        int page,
        int pageSize,
        string? search,
        bool? isActive,
        CancellationToken cancellationToken = default)
    {
        // Validate and clamp pagination parameters
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.Customers.AsNoTracking().Where(c => c.Role == Roles.Staff);

        // Search across Email, FirstName, LastName (case-insensitive)
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(c =>
                c.Email.ToLower().Contains(term) ||
                c.FirstName.ToLower().Contains(term) ||
                c.LastName.ToLower().Contains(term));
        }

        // Optional isActive filter
        if (isActive.HasValue)
        {
            query = query.Where(c => c.IsActive == isActive.Value);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderByDescending(c => c.CreatedAtUtc)
            .ThenByDescending(c => c.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(c => ToAdminListItemResponse(c))
            .ToListAsync(cancellationToken);

        return new PagedResponse<AdminCustomerListItemResponse>
        {
            Items = items,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }

    // ========== Customer Operations ==========

    public async Task<CustomerResponse?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        var customer = await _db.Customers
            .AsNoTracking()
            .Where(c => c.Id == id && c.IsActive)
            .Include(c => c.Addresses)
            .FirstOrDefaultAsync(cancellationToken);

        return customer is null ? null : ToResponse(customer);
    }

    public async Task<CustomerResponse?> GetIncludingInactiveAsync(int id, CancellationToken cancellationToken = default)
    {
        var customer = await _db.Customers
            .AsNoTracking()
            .Where(c => c.Id == id)
            .Include(c => c.Addresses)
            .FirstOrDefaultAsync(cancellationToken);

        return customer is null ? null : ToResponse(customer);
    }

    public Task<CustomerResponse> CreateAsync(CreateCustomerRequest request, CancellationToken cancellationToken = default)
    {
        return CreateWithRoleAsync(request, Roles.Customer, cancellationToken);
    }

    public Task<CustomerResponse?> UpdateAsync(int id, UpdateCustomerRequest request, CancellationToken cancellationToken = default)
    {
        return UpdateWithRoleAsync(id, request, requiredRole: null, cancellationToken);
    }

    private async Task<CustomerResponse> CreateWithRoleAsync(
        CreateCustomerRequest request,
        string role,
        CancellationToken cancellationToken)
    {
        var email = request.Email.Trim().ToLowerInvariant();

        if (await EmailExistsAsync(email, excludeId: null, cancellationToken))
        {
            throw new DuplicateCustomerEmailException(email);
        }

        var customer = new Customer
        {
            Email = email,
            FirstName = request.FirstName.Trim(),
            LastName = request.LastName.Trim(),
            Phone = NormalizePhone(request.Phone),
            Role = role,
            IsActive = true,
            CreatedAtUtc = DateTime.UtcNow
        };

        _db.Customers.Add(customer);

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "IX_Customers_Email_Active"))
        {
            // The filtered unique index is the final guard. Two concurrent
            // requests can both pass the check above; the database rejects
            // the second one and we report it as a conflict.
            throw new DuplicateCustomerEmailException(email);
        }

        return ToResponse(customer);
    }

    private async Task<CustomerResponse?> UpdateWithRoleAsync(
        int id,
        UpdateCustomerRequest request,
        string? requiredRole,
        CancellationToken cancellationToken)
    {
        var customer = await _db.Customers
            .FirstOrDefaultAsync(
                c => c.Id == id
                    && c.IsActive
                    && (requiredRole == null || c.Role == requiredRole),
                cancellationToken);

        if (customer is null)
        {
            return null;
        }

        // Update only provided fields
        if (request.Email is not null)
        {
            var email = request.Email.Trim().ToLowerInvariant();

            if (await EmailExistsAsync(email, excludeId: id, cancellationToken))
            {
                throw new DuplicateCustomerEmailException(email);
            }

            customer.Email = email;
        }

        if (request.FirstName is not null)
        {
            customer.FirstName = request.FirstName.Trim();
        }

        if (request.LastName is not null)
        {
            customer.LastName = request.LastName.Trim();
        }

        if (request.Phone is not null)
        {
            customer.Phone = NormalizePhone(request.Phone);
        }

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "IX_Customers_Email_Active"))
        {
            throw new DuplicateCustomerEmailException(customer.Email);
        }

        return ToResponse(customer);
    }

    public async Task<DeactivateCustomerResult> DeactivateAsync(
        int id,
        int callerId,
        CancellationToken cancellationToken = default)
    {
        var customer = await _db.Customers
            .FirstOrDefaultAsync(c => c.Id == id && c.IsActive, cancellationToken);

        if (customer is null)
        {
            return DeactivateCustomerResult.NotFound;
        }

        // Privileged accounts: never allow self-deactivation, and
        // never allow deactivating another Admin or Staff.
        if (customer.Id == callerId || customer.Role == Roles.Admin || customer.Role == Roles.Staff)
        {
            return DeactivateCustomerResult.Forbidden;
        }

        customer.IsActive = false;
        await _db.SaveChangesAsync(cancellationToken);
        return DeactivateCustomerResult.Deactivated;
    }

    public async Task<CustomerResponse?> ActivateAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        return await ActivateByRoleAsync(id, Roles.Customer, cancellationToken);
    }

    private async Task<CustomerResponse?> ActivateByRoleAsync(
        int id,
        string role,
        CancellationToken cancellationToken)
    {
        var customer = await _db.Customers
            .Include(c => c.Addresses)
            .FirstOrDefaultAsync(c => c.Id == id && c.Role == role, cancellationToken);

        if (customer is null)
        {
            return null;
        }

        // Already active: return the current state so a repeated request is
        // harmless (for example when the user double-clicks the button).
        if (customer.IsActive)
        {
            return ToResponse(customer);
        }

        // A deactivated account frees its email address for reuse. If another
        // active account has claimed it in the meantime, reactivation must fail
        // rather than violate the filtered unique index.
        if (await _db.Customers.AnyAsync(
                c => c.IsActive && c.Email == customer.Email && c.Id != customer.Id,
                cancellationToken))
        {
            throw new DuplicateCustomerEmailException(customer.Email);
        }

        customer.IsActive = true;

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (UniqueConstraintErrorHelper.IsUniqueConstraintViolation(exception, "IX_Customers_Email_Active"))
        {
            throw new DuplicateCustomerEmailException(customer.Email);
        }

        return ToResponse(customer);
    }

    // ========== Address Operations ==========

    public async Task<IReadOnlyList<AddressResponse>> GetAddressesAsync(int customerId, CancellationToken cancellationToken = default)
    {
        var customerExists = await _db.Customers
            .AsNoTracking()
            .AnyAsync(c => c.Id == customerId && c.IsActive, cancellationToken);

        if (!customerExists)
        {
            return []; // Customer not found or inactive — return empty list (caller handles 404)
        }

        var addresses = await _db.Addresses
            .AsNoTracking()
            .Where(a => a.CustomerId == customerId)
            .OrderByDescending(a => a.IsDefault) // Default first
            .ThenBy(a => a.Label)
            .ToListAsync(cancellationToken);

        return addresses.Select(ToAddressResponse).ToList();
    }

    public async Task<AddressResponse> AddAddressAsync(int customerId, CreateAddressRequest request, CancellationToken cancellationToken = default)
    {
        var customer = await _db.Customers
            .FirstOrDefaultAsync(c => c.Id == customerId && c.IsActive, cancellationToken);

        if (customer is null)
        {
            throw new ArgumentException("Customer not found or inactive.", nameof(customerId));
        }

        // Check if this is the first address for the customer
        var hasExistingAddresses = await _db.Addresses
            .AnyAsync(a => a.CustomerId == customerId, cancellationToken);

        var isDefault = request.IsDefault || !hasExistingAddresses;

        // If setting as default, unset any existing default and save first
        // to satisfy the filtered unique index (one default per customer).
        if (isDefault)
        {
            await UnsetDefaultAddressAsync(customerId, cancellationToken);
            await _db.SaveChangesAsync(cancellationToken);
        }

        var address = new Address
        {
            CustomerId = customerId,
            Label = request.Label.Trim(),
            Street = request.Street.Trim(),
            City = request.City.Trim(),
            State = request.State.Trim(),
            PostalCode = request.PostalCode.Trim(),
            Country = string.IsNullOrWhiteSpace(request.Country) ? "India" : request.Country.Trim(),
            IsDefault = isDefault,
            CreatedAtUtc = DateTime.UtcNow
        };

        _db.Addresses.Add(address);
        await _db.SaveChangesAsync(cancellationToken);

        return ToAddressResponse(address);
    }

    public async Task<AddressResponse?> UpdateAddressAsync(int customerId, int addressId, UpdateAddressRequest request, CancellationToken cancellationToken = default)
    {
        var address = await _db.Addresses
            .FirstOrDefaultAsync(a => a.Id == addressId && a.CustomerId == customerId, cancellationToken);

        if (address is null)
        {
            return null;
        }

        // Verify customer is active
        var customerActive = await _db.Customers
            .AnyAsync(c => c.Id == customerId && c.IsActive, cancellationToken);

        if (!customerActive)
        {
            return null; // Treat as not found
        }

        // Handle IsDefault change: if setting a new default, first unset the old one
        // We save immediately to satisfy the filtered unique index (one default per customer).
        if (request.IsDefault.HasValue && request.IsDefault.Value && !address.IsDefault)
        {
            await UnsetDefaultAddressAsync(customerId, cancellationToken);
            await _db.SaveChangesAsync(cancellationToken);
            address.IsDefault = true;
        }
        else if (request.IsDefault.HasValue && !request.IsDefault.Value && address.IsDefault)
        {
            // Unsetting the only default — allowed, but customer will have no default until another is set
            address.IsDefault = false;
        }

        // Update provided fields
        if (request.Label is not null)
        {
            address.Label = request.Label.Trim();
        }

        if (request.Street is not null)
        {
            address.Street = request.Street.Trim();
        }

        if (request.City is not null)
        {
            address.City = request.City.Trim();
        }

        if (request.State is not null)
        {
            address.State = request.State.Trim();
        }

        if (request.PostalCode is not null)
        {
            address.PostalCode = request.PostalCode.Trim();
        }

        if (request.Country is not null)
        {
            address.Country = string.IsNullOrWhiteSpace(request.Country) ? "India" : request.Country.Trim();
        }

        await _db.SaveChangesAsync(cancellationToken);

        return ToAddressResponse(address);
    }

    public async Task<bool> DeleteAddressAsync(int customerId, int addressId, CancellationToken cancellationToken = default)
    {
        var address = await _db.Addresses
            .FirstOrDefaultAsync(a => a.Id == addressId && a.CustomerId == customerId, cancellationToken);

        if (address is null)
        {
            return false;
        }

        var wasDefault = address.IsDefault;

        _db.Addresses.Remove(address);
        await _db.SaveChangesAsync(cancellationToken);

        // If we deleted the default address, promote another address to default (if any exist)
        if (wasDefault)
        {
            var anotherAddress = await _db.Addresses
                .FirstOrDefaultAsync(a => a.CustomerId == customerId, cancellationToken);

            if (anotherAddress is not null)
            {
                anotherAddress.IsDefault = true;
                await _db.SaveChangesAsync(cancellationToken);
            }
        }

        return true;
    }

    // ========== Private Helpers ==========

    private Task<bool> EmailExistsAsync(string email, int? excludeId, CancellationToken cancellationToken)
    {
        return excludeId is null
            ? _db.Customers.AnyAsync(c => c.IsActive && c.Email == email, cancellationToken)
            : _db.Customers.AnyAsync(c => c.IsActive && c.Email == email && c.Id != excludeId.Value, cancellationToken);
    }

    private async Task UnsetDefaultAddressAsync(int customerId, CancellationToken cancellationToken)
    {
        var currentDefault = await _db.Addresses
            .FirstOrDefaultAsync(a => a.CustomerId == customerId && a.IsDefault, cancellationToken);

        if (currentDefault is not null)
        {
            currentDefault.IsDefault = false;
        }
    }

    private static string? NormalizePhone(string? phone)
    {
        return string.IsNullOrWhiteSpace(phone) ? null : phone.Trim();
    }

    private static CustomerResponse ToResponse(Customer customer)
    {
        return new CustomerResponse
        {
            Id = customer.Id,
            Email = customer.Email,
            FirstName = customer.FirstName,
            LastName = customer.LastName,
            Phone = customer.Phone,
            Role = customer.Role,
            IsActive = customer.IsActive,
            CreatedAtUtc = customer.CreatedAtUtc,
            Addresses = customer.Addresses.Select(ToAddressResponse).ToList()
        };
    }

    private static AddressResponse ToAddressResponse(Address address)
    {
        return new AddressResponse
        {
            Id = address.Id,
            Label = address.Label,
            Street = address.Street,
            City = address.City,
            State = address.State,
            PostalCode = address.PostalCode,
            Country = address.Country,
            IsDefault = address.IsDefault
        };
    }

    // ========== Admin Operations ==========

    public async Task<PagedResponse<AdminCustomerListItemResponse>> GetPagedAsync(
        int page,
        int pageSize,
        string? search,
        bool? isActive,
        CancellationToken cancellationToken = default)
    {
        // Validate and clamp pagination parameters
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.Customers.AsNoTracking().Where(c => c.Role == Roles.Customer);

        // Search across Email, FirstName, LastName (case-insensitive)
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(c =>
                c.Email.ToLower().Contains(term) ||
                c.FirstName.ToLower().Contains(term) ||
                c.LastName.ToLower().Contains(term));
        }

        // Optional isActive filter
        if (isActive.HasValue)
        {
            query = query.Where(c => c.IsActive == isActive.Value);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderByDescending(c => c.CreatedAtUtc)
            .ThenByDescending(c => c.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(c => ToAdminListItemResponse(c))
            .ToListAsync(cancellationToken);

        return new PagedResponse<AdminCustomerListItemResponse>
        {
            Items = items,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }

    private static AdminCustomerListItemResponse ToAdminListItemResponse(Customer c)
    {
        return new AdminCustomerListItemResponse
        {
            Id = c.Id,
            Email = c.Email,
            FirstName = c.FirstName,
            LastName = c.LastName,
            Phone = c.Phone,
            Role = c.Role,
            IsActive = c.IsActive,
            CreatedAtUtc = c.CreatedAtUtc
        };
    }
}