using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Dtos.Customers.Addresses;

namespace CommerceCore.Api.Services;

/// <summary>
/// Customer business rules: active-only reads, unique email, soft deactivation,
/// and address management. Data access goes through <see cref="AppDbContext"/>.
/// </summary>
public interface ICustomerService
{
    // Customer operations
    Task<CustomerResponse?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<CustomerResponse> CreateAsync(CreateCustomerRequest request, CancellationToken cancellationToken = default);
    Task<CustomerResponse?> UpdateAsync(int id, UpdateCustomerRequest request, CancellationToken cancellationToken = default);
    Task<bool> DeactivateAsync(int id, CancellationToken cancellationToken = default);

    // Address operations
    Task<IReadOnlyList<AddressResponse>> GetAddressesAsync(int customerId, CancellationToken cancellationToken = default);
    Task<AddressResponse> AddAddressAsync(int customerId, CreateAddressRequest request, CancellationToken cancellationToken = default);
    Task<AddressResponse?> UpdateAddressAsync(int customerId, int addressId, UpdateAddressRequest request, CancellationToken cancellationToken = default);
    Task<bool> DeleteAddressAsync(int customerId, int addressId, CancellationToken cancellationToken = default);
}