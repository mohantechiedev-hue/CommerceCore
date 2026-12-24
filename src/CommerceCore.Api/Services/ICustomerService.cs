using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Dtos.Customers.Addresses;
using CommerceCore.Api.Dtos.Admin;
using CommerceCore.Api.Security;

namespace CommerceCore.Api.Services;

/// <summary>
/// Outcome of an administrative deactivation attempt.
/// </summary>
public enum DeactivateCustomerResult
{
    Deactivated,
    NotFound,
    Forbidden
}

/// <summary>
/// Customer business rules: active-only reads, unique email, soft deactivation,
/// and address management. Data access goes through <see cref="AppDbContext"/>.
/// </summary>
public interface ICustomerService
{
    // Customer operations
    Task<CustomerResponse?> GetByIdAsync(int id, CancellationToken cancellationToken = default);

    /// <summary>
    /// Returns an account by id regardless of its active/inactive status.
    /// Used only by admin management screens so inactive accounts can still be
    /// inspected and reactivated.
    /// </summary>
    Task<CustomerResponse?> GetIncludingInactiveAsync(int id, CancellationToken cancellationToken = default);

    Task<CustomerResponse> CreateAsync(CreateCustomerRequest request, CancellationToken cancellationToken = default);
    Task<CustomerResponse?> UpdateAsync(int id, UpdateCustomerRequest request, CancellationToken cancellationToken = default);

    /// <summary>
    /// Restores an inactive customer account. Returns null when no Customer-role
    /// account exists with that id. Throws <see cref="Exceptions.DuplicateCustomerEmailException"/>
    /// when another active account already uses the same email address.
    /// </summary>
    Task<CustomerResponse?> ActivateAsync(int id, CancellationToken cancellationToken = default);

    /// <summary>
    /// Soft-deletes a customer on behalf of an administrator.
    /// <para>
    /// Rejected when the target is the caller or another Admin/Staff: privileged
    /// accounts must never be deactivated through this endpoint.
    /// </para>
    /// </summary>
    Task<DeactivateCustomerResult> DeactivateAsync(
        int id,
        int callerId,
        CancellationToken cancellationToken = default);

    // Address operations
    Task<IReadOnlyList<AddressResponse>> GetAddressesAsync(int customerId, CancellationToken cancellationToken = default);
    Task<AddressResponse> AddAddressAsync(int customerId, CreateAddressRequest request, CancellationToken cancellationToken = default);
    Task<AddressResponse?> UpdateAddressAsync(int customerId, int addressId, UpdateAddressRequest request, CancellationToken cancellationToken = default);
    Task<bool> DeleteAddressAsync(int customerId, int addressId, CancellationToken cancellationToken = default);

    // Admin operations
    Task<PagedResponse<AdminCustomerListItemResponse>> GetPagedAsync(
        int page,
        int pageSize,
        string? search,
        bool? isActive,
        CancellationToken cancellationToken = default);

    // Staff management (Admin only)
    Task<CustomerResponse> CreateStaffAsync(CreateCustomerRequest request, CancellationToken cancellationToken = default);
    Task<CustomerResponse?> UpdateStaffAsync(int id, UpdateCustomerRequest request, CancellationToken cancellationToken = default);
    Task<DeactivateCustomerResult> DeactivateStaffAsync(int id, int callerId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Restores an inactive Staff account. Returns null when no Staff-role
    /// account exists with that id. Throws <see cref="Exceptions.DuplicateCustomerEmailException"/>
    /// when another active account already uses the same email address.
    /// </summary>
    Task<CustomerResponse?> ActivateStaffAsync(int id, CancellationToken cancellationToken = default);
    Task<PagedResponse<AdminCustomerListItemResponse>> GetStaffPagedAsync(
        int page,
        int pageSize,
        string? search,
        bool? isActive,
        CancellationToken cancellationToken = default);
}