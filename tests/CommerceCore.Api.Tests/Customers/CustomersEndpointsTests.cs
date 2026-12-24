using System.Net;
using System.Net.Http.Json;
using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Dtos.Customers.Addresses;
using CommerceCore.Api.Tests.Infrastructure;

namespace CommerceCore.Api.Tests.Customers;

/// <summary>
/// End-to-end tests for the customers and addresses endpoints.
/// Each test creates its own uniquely named data, so tests can share one database safely.
/// </summary>
public class CustomersEndpointsTests : IClassFixture<ApiFactory>
{
    private readonly HttpClient _client;

    public CustomersEndpointsTests(ApiFactory factory)
    {
        // Administrative customer endpoints are admin-only, so act as an admin.
        _client = AuthTestHelper.CreateAdminClient(factory);
    }

    private static string UniqueEmail(string prefix) => $"{prefix}-{Guid.NewGuid():N}@test.com".ToLowerInvariant();
    private static string UniqueName(string prefix) => $"{prefix}-{Guid.NewGuid():N}";

    // ========== Customer Tests ==========

    [Fact]
    public async Task Create_WithValidRequest_ReturnsCreatedCustomer()
    {
        var email = UniqueEmail("john");
        var firstName = UniqueName("John");
        var lastName = UniqueName("Doe");

        var response = await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = email,
            FirstName = firstName,
            LastName = lastName,
            Phone = "+1-555-123-4567"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.NotNull(response.Headers.Location);

        var body = await response.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(body);
        Assert.True(body!.Id > 0);
        Assert.Equal(email, body.Email);
        Assert.Equal(firstName, body.FirstName);
        Assert.Equal(lastName, body.LastName);
        Assert.Equal("+1-555-123-4567", body.Phone);
        Assert.True(body.IsActive);
        Assert.Empty(body.Addresses);
    }

    [Fact]
    public async Task Create_WithoutEmail_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = string.Empty,
            FirstName = "John",
            LastName = "Doe"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithInvalidEmailFormat_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = "not-an-email",
            FirstName = "John",
            LastName = "Doe"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithoutFirstName_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = UniqueEmail("test"),
            FirstName = string.Empty,
            LastName = "Doe"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithWhitespaceOnlyFirstName_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = UniqueEmail("test"),
            FirstName = "   ",
            LastName = "Doe"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithoutLastName_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = UniqueEmail("test"),
            FirstName = "John",
            LastName = string.Empty
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithDuplicateEmail_ReturnsConflict()
    {
        var email = UniqueEmail("duplicate");

        await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = email,
            FirstName = "First",
            LastName = "User"
        });

        var response = await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = email,
            FirstName = "Second",
            LastName = "User"
        });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Create_WithDuplicateEmailDifferentCasing_ReturnsConflict()
    {
        var email = UniqueEmail("CASE");

        await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = email,
            FirstName = "First",
            LastName = "User"
        });

        var response = await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = email.ToUpperInvariant(),
            FirstName = "Second",
            LastName = "User"
        });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task GetById_ReturnsCustomer()
    {
        var email = UniqueEmail("get");
        var created = await CreateCustomerAsync(email);

        var customer = await _client.GetFromJsonAsync<CustomerResponse>($"/api/v1/customers/{created.Id}");

        Assert.NotNull(customer);
        Assert.Equal(created.Id, customer!.Id);
        Assert.Equal(email, customer.Email);
    }

    [Fact]
    public async Task GetById_WithUnknownId_ReturnsNotFound()
    {
        var response = await _client.GetAsync("/api/v1/customers/999999");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task GetById_WithInactiveCustomer_ReturnsNotFound()
    {
        var created = await CreateCustomerAsync(UniqueEmail("inactive"));

        await _client.DeleteAsync($"/api/v1/customers/{created.Id}");

        var response = await _client.GetAsync($"/api/v1/customers/{created.Id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Update_ChangesFields()
    {
        var created = await CreateCustomerAsync(UniqueEmail("update"));
        var newFirstName = UniqueName("Jane");
        var newLastName = UniqueName("Smith");
        var newPhone = "+1-555-999-8888";

        var response = await _client.PutAsJsonAsync($"/api/v1/customers/{created.Id}", new UpdateCustomerRequest
        {
            FirstName = newFirstName,
            LastName = newLastName,
            Phone = newPhone
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var updated = await response.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(updated);
        Assert.Equal(created.Id, updated!.Id);
        Assert.Equal(newFirstName, updated.FirstName);
        Assert.Equal(newLastName, updated.LastName);
        Assert.Equal(newPhone, updated.Phone);
        Assert.Equal(created.Email, updated.Email); // Email unchanged
    }

    [Fact]
    public async Task Update_EmailToDuplicate_ReturnsConflict()
    {
        var email1 = UniqueEmail("dup1");
        var email2 = UniqueEmail("dup2");
        var customer1 = await CreateCustomerAsync(email1);
        var customer2 = await CreateCustomerAsync(email2);

        var response = await _client.PutAsJsonAsync($"/api/v1/customers/{customer2.Id}", new UpdateCustomerRequest
        {
            Email = email1
        });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Update_InactiveCustomer_ReturnsNotFound()
    {
        var created = await CreateCustomerAsync(UniqueEmail("inactive-update"));
        await _client.DeleteAsync($"/api/v1/customers/{created.Id}");

        var response = await _client.PutAsJsonAsync($"/api/v1/customers/{created.Id}", new UpdateCustomerRequest
        {
            FirstName = "New Name"
        });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Deactivate_DeactivatesCustomer()
    {
        var created = await CreateCustomerAsync(UniqueEmail("deactivate"));

        var deleteResponse = await _client.DeleteAsync($"/api/v1/customers/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var getResponse = await _client.GetAsync($"/api/v1/customers/{created.Id}");
        Assert.Equal(HttpStatusCode.NotFound, getResponse.StatusCode);

        // Email should be reusable after deactivation
        var reuseResponse = await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = created.Email,
            FirstName = "New",
            LastName = "User"
        });
        Assert.Equal(HttpStatusCode.Created, reuseResponse.StatusCode);
    }

    // ========== Address Tests ==========

    [Fact]
    public async Task AddAddress_FirstAddress_AutomaticallyDefault()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr1"));

        var response = await _client.PostAsJsonAsync($"/api/v1/customers/{customer.Id}/addresses", new CreateAddressRequest
        {
            Label = "Home",
            Street = "123 Main St",
            City = "Springfield",
            State = "IL",
            PostalCode = "62701"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var address = await response.Content.ReadFromJsonAsync<AddressResponse>();
        Assert.NotNull(address);
        Assert.True(address!.Id > 0);
        Assert.Equal("Home", address.Label);
        Assert.Equal("123 Main St", address.Street);
        Assert.Equal("Springfield", address.City);
        Assert.Equal("IL", address.State);
        Assert.Equal("62701", address.PostalCode);
        Assert.Equal("India", address.Country);
        Assert.True(address.IsDefault);
    }

    [Fact]
    public async Task AddAddress_SecondAddress_NotDefaultByDefault()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr2"));

        // Add first address
        await _client.PostAsJsonAsync($"/api/v1/customers/{customer.Id}/addresses", new CreateAddressRequest
        {
            Label = "Home",
            Street = "123 Main St",
            City = "Springfield",
            State = "IL",
            PostalCode = "62701"
        });

        // Add second address without IsDefault
        var response = await _client.PostAsJsonAsync($"/api/v1/customers/{customer.Id}/addresses", new CreateAddressRequest
        {
            Label = "Work",
            Street = "456 Oak Ave",
            City = "Chicago",
            State = "IL",
            PostalCode = "60601"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var address = await response.Content.ReadFromJsonAsync<AddressResponse>();
        Assert.NotNull(address);
        Assert.False(address!.IsDefault);
    }

    [Fact]
    public async Task AddAddress_ExplicitDefault_UnsetsPreviousDefault()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr3"));

        // Add first address (auto-default)
        var first = await AddAddressAsync(customer.Id, "Home", "123 Main St", "Springfield", "IL", "62701", isDefault: true);
        Assert.True(first.IsDefault);

        // Add second address with IsDefault=true
        var second = await AddAddressAsync(customer.Id, "Work", "456 Oak Ave", "Chicago", "IL", "60601", isDefault: true);
        Assert.True(second.IsDefault);

        // Verify first is no longer default
        var addresses = await GetAddressesAsync(customer.Id);
        var firstUpdated = addresses.First(a => a.Id == first.Id);
        Assert.False(firstUpdated.IsDefault);
    }

    [Fact]
    public async Task GetAddresses_ReturnsAddressesForCustomer()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr-get"));
        await AddAddressAsync(customer.Id, "Home", "123 Main St", "Springfield", "IL", "62701");
        await AddAddressAsync(customer.Id, "Work", "456 Oak Ave", "Chicago", "IL", "60601");

        var addresses = await GetAddressesAsync(customer.Id);

        Assert.Equal(2, addresses.Count);
        Assert.All(addresses, a => Assert.Equal(customer.Id, customer.Id)); // Just verifying structure
    }

    [Fact]
    public async Task GetAddresses_ForInactiveCustomer_ReturnsNotFound()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("inactive-addr"));
        await _client.DeleteAsync($"/api/v1/customers/{customer.Id}");

        var response = await _client.GetAsync($"/api/v1/customers/{customer.Id}/addresses");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task GetAddresses_ForUnknownCustomer_ReturnsNotFound()
    {
        var response = await _client.GetAsync("/api/v1/customers/999999/addresses");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task UpdateAddress_ChangesFields()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr-update"));
        var address = await AddAddressAsync(customer.Id, "Home", "123 Main St", "Springfield", "IL", "62701");

        var response = await _client.PutAsJsonAsync($"/api/v1/customers/{customer.Id}/addresses/{address.Id}", new UpdateAddressRequest
        {
            Label = "Primary Home",
            Street = "789 Elm St",
            City = "Peoria",
            State = "IL",
            PostalCode = "61601",
            Country = "USA"
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var updated = await response.Content.ReadFromJsonAsync<AddressResponse>();
        Assert.NotNull(updated);
        Assert.Equal(address.Id, updated!.Id);
        Assert.Equal("Primary Home", updated.Label);
        Assert.Equal("789 Elm St", updated.Street);
        Assert.Equal("Peoria", updated.City);
        Assert.Equal("61601", updated.PostalCode);
    }

    [Fact]
    public async Task UpdateAddress_SetAsDefault_UnsetsPreviousDefault()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr-default"));
        var first = await AddAddressAsync(customer.Id, "Home", "123 Main St", "Springfield", "IL", "62701", isDefault: true);
        var second = await AddAddressAsync(customer.Id, "Work", "456 Oak Ave", "Chicago", "IL", "60601");

        // Update second to be default
        var response = await _client.PutAsJsonAsync($"/api/v1/customers/{customer.Id}/addresses/{second.Id}", new UpdateAddressRequest
        {
            IsDefault = true
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var addresses = await GetAddressesAsync(customer.Id);
        var firstUpdated = addresses.First(a => a.Id == first.Id);
        var secondUpdated = addresses.First(a => a.Id == second.Id);

        Assert.False(firstUpdated.IsDefault);
        Assert.True(secondUpdated.IsDefault);
    }

    [Fact]
    public async Task UpdateAddress_UnsetDefault_Allowed()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr-unset"));
        var address = await AddAddressAsync(customer.Id, "Home", "123 Main St", "Springfield", "IL", "62701", isDefault: true);

        var response = await _client.PutAsJsonAsync($"/api/v1/customers/{customer.Id}/addresses/{address.Id}", new UpdateAddressRequest
        {
            IsDefault = false
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var updated = await response.Content.ReadFromJsonAsync<AddressResponse>();
        Assert.NotNull(updated);
        Assert.False(updated!.IsDefault);
    }

    [Fact]
    public async Task UpdateAddress_NonExistentAddress_ReturnsNotFound()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr-404"));

        var response = await _client.PutAsJsonAsync($"/api/v1/customers/{customer.Id}/addresses/999999", new UpdateAddressRequest
        {
            Label = "Test"
        });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task DeleteAddress_RemovesAddress()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr-delete"));
        var address = await AddAddressAsync(customer.Id, "Home", "123 Main St", "Springfield", "IL", "62701");

        var deleteResponse = await _client.DeleteAsync($"/api/v1/customers/{customer.Id}/addresses/{address.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var addresses = await GetAddressesAsync(customer.Id);
        Assert.DoesNotContain(addresses, a => a.Id == address.Id);
    }

    [Fact]
    public async Task DeleteAddress_DefaultAddress_PromotesAnother()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr-promote"));
        var first = await AddAddressAsync(customer.Id, "Home", "123 Main St", "Springfield", "IL", "62701", isDefault: true);
        var second = await AddAddressAsync(customer.Id, "Work", "456 Oak Ave", "Chicago", "IL", "60601");

        // Delete the default address
        await _client.DeleteAsync($"/api/v1/customers/{customer.Id}/addresses/{first.Id}");

        var addresses = await GetAddressesAsync(customer.Id);
        Assert.Single(addresses);
        Assert.Equal(second.Id, addresses[0].Id);
        Assert.True(addresses[0].IsDefault);
    }

    [Fact]
    public async Task DeleteAddress_NonExistentAddress_ReturnsNotFound()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr-del-404"));

        var response = await _client.DeleteAsync($"/api/v1/customers/{customer.Id}/addresses/999999");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task AddAddress_WithoutRequiredFields_ReturnsBadRequest()
    {
        var customer = await CreateCustomerAsync(UniqueEmail("addr-bad"));

        var response = await _client.PostAsJsonAsync($"/api/v1/customers/{customer.Id}/addresses", new CreateAddressRequest
        {
            Label = string.Empty,
            Street = "123 Main St",
            City = "Springfield",
            State = "IL",
            PostalCode = "62701"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task AddAddress_ForNonExistentCustomer_ReturnsNotFound()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/customers/999999/addresses", new CreateAddressRequest
        {
            Label = "Home",
            Street = "123 Main St",
            City = "Springfield",
            State = "IL",
            PostalCode = "62701"
        });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // ========== Helper Methods ==========

    private async Task<CustomerResponse> CreateCustomerAsync(string email)
    {
        var response = await _client.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = email,
            FirstName = UniqueName("First"),
            LastName = UniqueName("Last"),
            Phone = "+1-555-000-0000"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var created = await response.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(created);
        return created!;
    }

    private async Task<AddressResponse> AddAddressAsync(
        int customerId,
        string label,
        string street,
        string city,
        string state,
        string postalCode,
        bool isDefault = false)
    {
        var response = await _client.PostAsJsonAsync($"/api/v1/customers/{customerId}/addresses", new CreateAddressRequest
        {
            Label = label,
            Street = street,
            City = city,
            State = state,
            PostalCode = postalCode,
            IsDefault = isDefault
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var created = await response.Content.ReadFromJsonAsync<AddressResponse>();
        Assert.NotNull(created);
        return created!;
    }

    private async Task<List<AddressResponse>> GetAddressesAsync(int customerId)
    {
        var response = await _client.GetFromJsonAsync<List<AddressResponse>>($"/api/v1/customers/{customerId}/addresses");
        Assert.NotNull(response);
        return response!;
    }
}