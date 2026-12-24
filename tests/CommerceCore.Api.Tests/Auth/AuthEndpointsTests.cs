using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using CommerceCore.Api.Data;
using CommerceCore.Api.Dtos.Auth;
using CommerceCore.Api.Dtos.Customers;
using CommerceCore.Api.Dtos.Customers.Addresses;
using CommerceCore.Api.Security;
using CommerceCore.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;

namespace CommerceCore.Api.Tests.Auth;

/// <summary>
/// End-to-end tests for registration, login, token validation, and the
/// customer-owned "me" endpoints.
/// </summary>
public class AuthEndpointsTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    private readonly HttpClient _client;

    public AuthEndpointsTests(ApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    // ========== Registration ==========

    [Fact]
    public async Task Register_ValidRequest_ReturnsCreatedWithTokenAndCustomerRole()
    {
        var email = AuthTestHelper.UniqueEmail("new");
        var password = "A-very-long-password-123";

        var response = await _client.PostAsJsonAsync("/api/v1/auth/register", new RegisterRequest
        {
            Email = email,
            Password = password,
            FirstName = "New",
            LastName = "Customer"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var body = await response.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.NotNull(body);
        Assert.False(string.IsNullOrWhiteSpace(body!.AccessToken));
        Assert.Equal("Bearer", body.TokenType);
        Assert.Equal(900, body.ExpiresInSeconds);
        Assert.Equal(email, body.Customer.Email);
        Assert.Equal(Roles.Customer, body.Customer.Role);

        // The token must carry the same role. Decode without validating to inspect it.
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(body.AccessToken);
        Assert.Equal(body.Customer.Id.ToString(), jwt.Claims.Single(c => c.Type == JwtRegisteredClaimNames.Sub).Value);
        Assert.Equal(Roles.Customer, jwt.Claims.Single(c => c.Type == "role").Value);
    }

    [Fact]
    public async Task Register_DuplicateEmail_ReturnsConflict()
    {
        var email = AuthTestHelper.UniqueEmail("duplicate");
        await AuthTestHelper.RegisterAsync(_client, email, AuthTestHelper.CustomerPassword);

        var response = await _client.PostAsJsonAsync("/api/v1/auth/register", new RegisterRequest
        {
            Email = email.ToUpperInvariant(), // uniqueness must ignore casing
            Password = AuthTestHelper.CustomerPassword,
            FirstName = "Second",
            LastName = "User"
        });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Register_PasswordTooShort_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/auth/register", new RegisterRequest
        {
            Email = AuthTestHelper.UniqueEmail("short"),
            Password = "elevenchars", // 11 characters
            FirstName = "Short",
            LastName = "Password"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Register_InvalidEmail_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/auth/register", new RegisterRequest
        {
            Email = "not-an-email",
            Password = AuthTestHelper.CustomerPassword,
            FirstName = "Bad",
            LastName = "Email"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Register_ClientSuppliedAdminRole_IsIgnored()
    {
        var email = AuthTestHelper.UniqueEmail("sneaky");

        // The request body includes a role, but RegisterRequest has no such
        // property and the service hard-codes Customer.
        var response = await _client.PostAsJsonAsync("/api/v1/auth/register", new
        {
            Email = email,
            Password = AuthTestHelper.CustomerPassword,
            FirstName = "Sneaky",
            LastName = "User",
            Role = Roles.Admin
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var body = await response.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.Equal(Roles.Customer, body!.Customer.Role);

        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(body.AccessToken);
        Assert.Equal(Roles.Customer, jwt.Claims.Single(c => c.Type == "role").Value);
    }

    // ========== Login ==========

    [Fact]
    public async Task Login_ValidCredentials_ReturnsToken()
    {
        var email = AuthTestHelper.UniqueEmail("login");
        await AuthTestHelper.RegisterAsync(_client, email, AuthTestHelper.CustomerPassword);

        var result = await AuthTestHelper.LoginAsync(_client, email, AuthTestHelper.CustomerPassword);

        Assert.NotNull(result);
        Assert.False(string.IsNullOrWhiteSpace(result!.AccessToken));
    }

    [Fact]
    public async Task Login_DoesNotLeakDebugHeaders()
    {
        var email = AuthTestHelper.UniqueEmail("nodebug");
        await AuthTestHelper.RegisterAsync(_client, email, AuthTestHelper.CustomerPassword);

        var response = await _client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = AuthTestHelper.CustomerPassword
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.DoesNotContain(
            response.Headers.Select(header => header.Key),
            header => header.StartsWith("X-Debug", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Login_WrongPassword_ReturnsUnauthorized()
    {
        var email = AuthTestHelper.UniqueEmail("wrong");
        await AuthTestHelper.RegisterAsync(_client, email, AuthTestHelper.CustomerPassword);

        var response = await _client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = "DefinitelyWrongPassword1"
        });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Login_NonExistentEmail_ReturnsUnauthorized()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = AuthTestHelper.UniqueEmail("missing"),
            Password = AuthTestHelper.CustomerPassword
        });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Login_InactiveCustomer_ReturnsUnauthorized()
    {
        var email = AuthTestHelper.UniqueEmail("inactive");
        await AuthTestHelper.RegisterAsync(_client, email, AuthTestHelper.CustomerPassword);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var customer = await db.Customers.SingleAsync(c => c.Email == email);
            customer.IsActive = false;
            await db.SaveChangesAsync();
        }

        var response = await _client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = AuthTestHelper.CustomerPassword
        });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // ========== Token validation ==========

    [Fact]
    public async Task Me_WithoutToken_ReturnsUnauthorized()
    {
        var response = await _client.GetAsync("/api/v1/customers/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Me_WithValidToken_ReturnsOwnProfile()
    {
        var email = AuthTestHelper.UniqueEmail("me");
        var auth = await AuthTestHelper.RegisterAsync(_client, email, AuthTestHelper.CustomerPassword);
        var client = _factory.CreateClientWithToken(auth.AccessToken);

        var response = await client.GetAsync("/api/v1/customers/me");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<CustomerResponse>();
        Assert.NotNull(body);
        Assert.Equal(auth.Customer.Id, body!.Id);
        Assert.Equal(email, body.Email);
    }

    [Fact]
    public async Task Me_WithExpiredToken_ReturnsUnauthorized()
    {
        var expiredToken = CreateExpiredToken(customerId: 1);
        var client = _factory.CreateClientWithToken(expiredToken);

        var response = await client.GetAsync("/api/v1/customers/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task AuthResponses_DoNotExposePasswordHash()
    {
        var email = AuthTestHelper.UniqueEmail("nohash");
        var registerResponse = await _client.PostAsJsonAsync("/api/v1/auth/register", new RegisterRequest
        {
            Email = email,
            Password = AuthTestHelper.CustomerPassword,
            FirstName = "No",
            LastName = "Hash"
        });

        var registerBody = await registerResponse.Content.ReadAsStringAsync();
        Assert.DoesNotContain("passwordHash", registerBody, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("password\":", registerBody, StringComparison.OrdinalIgnoreCase);

        var auth = await registerResponse.Content.ReadFromJsonAsync<AuthResponse>();
        var client = _factory.CreateClientWithToken(auth!.AccessToken);

        var meResponse = await client.GetAsync("/api/v1/customers/me");
        var meBody = await meResponse.Content.ReadAsStringAsync();
        Assert.DoesNotContain("passwordHash", meBody, StringComparison.OrdinalIgnoreCase);
    }

    // ========== Password management ==========

    [Fact]
    public async Task ChangePassword_WrongCurrentPassword_ReturnsBadRequest()
    {
        var email = AuthTestHelper.UniqueEmail("changewrong");
        var auth = await AuthTestHelper.RegisterAsync(_client, email, AuthTestHelper.CustomerPassword);
        var client = _factory.CreateClientWithToken(auth.AccessToken);

        var response = await client.PutAsJsonAsync("/api/v1/customers/me/password", new ChangePasswordRequest
        {
            CurrentPassword = "ThisIsNotThePassword1",
            NewPassword = "A-brand-new-password-123"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task ChangePassword_ValidCurrent_NewPasswordWorksAndOldFails()
    {
        var email = AuthTestHelper.UniqueEmail("changeok");
        var auth = await AuthTestHelper.RegisterAsync(_client, email, AuthTestHelper.CustomerPassword);
        var client = _factory.CreateClientWithToken(auth.AccessToken);

        var newPassword = "A-brand-new-password-123";
        var changeResponse = await client.PutAsJsonAsync("/api/v1/customers/me/password", new ChangePasswordRequest
        {
            CurrentPassword = AuthTestHelper.CustomerPassword,
            NewPassword = newPassword
        });

        Assert.Equal(HttpStatusCode.OK, changeResponse.StatusCode);

        Assert.Null(await AuthTestHelper.LoginAsync(_client, email, AuthTestHelper.CustomerPassword));
        Assert.NotNull(await AuthTestHelper.LoginAsync(_client, email, newPassword));
    }

    [Fact]
    public async Task Admin_SetPassword_AllowsPreAuthCustomerToLogin()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var email = AuthTestHelper.UniqueEmail("preauth");

        // An administrator creates a customer record without a password.
        var createResponse = await adminClient.PostAsJsonAsync("/api/v1/customers", new CreateCustomerRequest
        {
            Email = email,
            FirstName = "Pre",
            LastName = "Auth"
        });
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var customer = await createResponse.Content.ReadFromJsonAsync<CustomerResponse>();

        // That customer cannot log in yet.
        Assert.Null(await AuthTestHelper.LoginAsync(_client, email, "AnyPassword12345"));

        // An administrator sets a password.
        var setResponse = await adminClient.PostAsJsonAsync(
            $"/api/v1/admin/customers/{customer!.Id}/set-password",
            new SetPasswordRequest { NewPassword = "AdminSetPassword123" });
        Assert.Equal(HttpStatusCode.OK, setResponse.StatusCode);

        // Now the customer can log in.
        Assert.NotNull(await AuthTestHelper.LoginAsync(_client, email, "AdminSetPassword123"));
    }

    [Fact]
    public async Task Admin_SetPassword_AsCustomer_ReturnsForbidden()
    {
        var email = AuthTestHelper.UniqueEmail("notadmin");
        var auth = await AuthTestHelper.RegisterAsync(_client, email, AuthTestHelper.CustomerPassword);
        var client = _factory.CreateClientWithToken(auth.AccessToken);

        var response = await client.PostAsJsonAsync(
            $"/api/v1/admin/customers/{auth.Customer.Id}/set-password",
            new SetPasswordRequest { NewPassword = "AdminSetPassword123" });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Admin_SetPassword_UnknownCustomer_ReturnsNotFound()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);

        var response = await adminClient.PostAsJsonAsync(
            "/api/v1/admin/customers/999999/set-password",
            new SetPasswordRequest { NewPassword = "AdminSetPassword123" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Admin_SetPassword_CannotTargetStaffThroughCustomerEndpoint()
    {
        var adminClient = AuthTestHelper.CreateAdminClient(_factory);
        var email = AuthTestHelper.UniqueEmail("staff-reset");

        var createResponse = await adminClient.PostAsJsonAsync(
            "/api/v1/admin/customers/staff",
            new CreateCustomerRequest
            {
                Email = email,
                FirstName = "Staff",
                LastName = "Member"
            });
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var staff = await createResponse.Content.ReadFromJsonAsync<CustomerResponse>();

        // The customer password endpoint must not affect Staff accounts.
        var customerEndpointResponse = await adminClient.PostAsJsonAsync(
            $"/api/v1/admin/customers/{staff!.Id}/set-password",
            new SetPasswordRequest { NewPassword = "AdminSetPassword123" });
        Assert.Equal(HttpStatusCode.NotFound, customerEndpointResponse.StatusCode);

        // The dedicated staff endpoint remains the supported path.
        var staffEndpointResponse = await adminClient.PostAsJsonAsync(
            $"/api/v1/admin/customers/staff/{staff.Id}/set-password",
            new SetPasswordRequest { NewPassword = "AdminSetPassword123" });
        Assert.Equal(HttpStatusCode.OK, staffEndpointResponse.StatusCode);

        Assert.NotNull(await AuthTestHelper.LoginAsync(_client, email, "AdminSetPassword123"));
    }

    // ========== Customer isolation ==========

    [Fact]
    public async Task Customer_CannotReadAnotherCustomerById()
    {
        var customerA = await AuthTestHelper.RegisterAsync(
            _client, AuthTestHelper.UniqueEmail("a"), AuthTestHelper.CustomerPassword);
        var customerB = await AuthTestHelper.RegisterAsync(
            _client, AuthTestHelper.UniqueEmail("b"), AuthTestHelper.CustomerPassword);

        var clientB = _factory.CreateClientWithToken(customerB.AccessToken);

        // B tries to read A's record through the administrative route.
        var response = await clientB.GetAsync($"/api/v1/customers/{customerA.Customer.Id}");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Customer_CannotModifyAnotherCustomersAddressViaMe()
    {
        var customerA = await AuthTestHelper.RegisterAsync(
            _client, AuthTestHelper.UniqueEmail("owner"), AuthTestHelper.CustomerPassword);
        var customerB = await AuthTestHelper.RegisterAsync(
            _client, AuthTestHelper.UniqueEmail("attacker"), AuthTestHelper.CustomerPassword);

        var clientA = _factory.CreateClientWithToken(customerA.AccessToken);
        var addResponse = await clientA.PostAsJsonAsync("/api/v1/customers/me/addresses", new CreateAddressRequest
        {
            Label = "Home",
            Street = "1 Owner Street",
            City = "OwnerCity",
            State = "OS",
            PostalCode = "11111"
        });
        Assert.Equal(HttpStatusCode.Created, addResponse.StatusCode);
        var address = await addResponse.Content.ReadFromJsonAsync<AddressResponse>();

        var clientB = _factory.CreateClientWithToken(customerB.AccessToken);

        // B knows A's address id but /me only ever acts on B's own customer id.
        var updateResponse = await clientB.PutAsJsonAsync(
            $"/api/v1/customers/me/addresses/{address!.Id}",
            new UpdateAddressRequest { City = "Hijacked" });
        Assert.Equal(HttpStatusCode.NotFound, updateResponse.StatusCode);

        var deleteResponse = await clientB.DeleteAsync($"/api/v1/customers/me/addresses/{address.Id}");
        Assert.Equal(HttpStatusCode.NotFound, deleteResponse.StatusCode);
    }

    [Fact]
    public async Task Me_AddressEndpoints_UseTokenIdentity()
    {
        var auth = await AuthTestHelper.RegisterAsync(
            _client, AuthTestHelper.UniqueEmail("addresses"), AuthTestHelper.CustomerPassword);
        var client = _factory.CreateClientWithToken(auth.AccessToken);

        var addResponse = await client.PostAsJsonAsync("/api/v1/customers/me/addresses", new CreateAddressRequest
        {
            Label = "Home",
            Street = "10 Main Street",
            City = "Testville",
            State = "TS",
            PostalCode = "12345"
        });
        Assert.Equal(HttpStatusCode.Created, addResponse.StatusCode);

        var list = await client.GetFromJsonAsync<List<AddressResponse>>("/api/v1/customers/me/addresses");
        Assert.NotNull(list);
        Assert.Single(list!);
        Assert.True(list[0].IsDefault); // first address becomes default
    }

    // ========== Helpers ==========

    private static string CreateExpiredToken(int customerId)
    {
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(ApiFactory.TestJwtKey));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: "CommerceCore",
            audience: "CommerceCoreClients",
            claims: new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, customerId.ToString()),
                new Claim(JwtRegisteredClaimNames.Email, "expired@test.com"),
                new Claim("role", Roles.Customer)
            },
            notBefore: DateTime.UtcNow.AddMinutes(-30),
            expires: DateTime.UtcNow.AddMinutes(-15),
            signingCredentials: credentials);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
