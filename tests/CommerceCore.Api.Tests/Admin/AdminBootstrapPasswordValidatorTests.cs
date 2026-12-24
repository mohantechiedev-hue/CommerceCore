using CommerceCore.Api.Security;
using Xunit;

namespace CommerceCore.Api.Tests.Admin;

/// <summary>
/// Unit tests for the bootstrap admin password validator.
/// </summary>
public class AdminBootstrapPasswordValidatorTests
{
    [Fact]
    public void Validate_15Characters_Fails()
    {
        var password = "Abcdef1!Abcdef"; // 14 chars
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.False(result);
        Assert.Contains("16 characters", error);
    }

    [Fact]
    public void Validate_16CharactersWithAllClasses_Passes()
    {
        var password = "Abcdefg1!Abcdefg"; // 16 chars: upper, lower, digit, symbol
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.True(result);
        Assert.Empty(error);
    }

    [Fact]
    public void Validate_MissingUppercase_Fails()
    {
        var password = "abcdefgh1!abcdefgh"; // 18 chars, no uppercase
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.False(result);
        Assert.Contains("uppercase", error, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Validate_MissingLowercase_Fails()
    {
        var password = "ABCDEFGH1!ABCDEFGH"; // 18 chars, no lowercase
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.False(result);
        Assert.Contains("lowercase", error, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Validate_MissingDigit_Fails()
    {
        var password = "Abcdefgh!Abcdefgh"; // 18 chars, no digit
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.False(result);
        Assert.Contains("digit", error, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Validate_MissingSymbol_Fails()
    {
        var password = "Abcdefgh1Abcdefgh"; // 18 chars, no symbol
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.False(result);
        Assert.Contains("non-alphanumeric", error, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Validate_LeadingWhitespace_Fails()
    {
        var password = " Abcdefgh1!Abcdefg"; // leading space
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.False(result);
        Assert.Contains("whitespace", error, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Validate_TrailingWhitespace_Fails()
    {
        var password = "Abcdefgh1!Abcdefg "; // trailing space
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.False(result);
        Assert.Contains("whitespace", error, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Validate_129Characters_Fails()
    {
        var password = "A" + new string('b', 125) + "1!A"; // 129 chars
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.False(result);
        Assert.Contains("128", error);
    }

    [Fact]
    public void Validate_ErrorMessage_NeverContainsPassword()
    {
        var password = "SecretPass123!@";
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.False(result); // 15 chars, fails length
        Assert.DoesNotContain(password, error);
    }

    [Fact]
    public void Validate_ValidPassword_ErrorMessageEmpty()
    {
        var password = "ValidPass123!@#LongEnough";
        var result = AdminBootstrapPasswordValidator.TryValidate(password, out var error);

        Assert.True(result);
        Assert.Empty(error);
    }
}