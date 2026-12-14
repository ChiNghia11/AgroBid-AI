using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;

namespace AgroBid.Presentation.Security;

public sealed class JwtAuthService
{
    private readonly IConfiguration _configuration;
    private readonly PasswordHasher<string> _passwordHasher = new();

    public JwtAuthService(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public string Issuer => _configuration["Jwt:Issuer"] ?? "AgroBid.Api";
    public string Audience => _configuration["Jwt:Audience"] ?? "AgroBid.Client";
    public string SecretKey
    {
        get
        {
            var raw = Environment.GetEnvironmentVariable("AGROBID_JWT_SECRET")
                ?? _configuration["Jwt:SecretKey"];

            if (string.IsNullOrWhiteSpace(raw) ||
                raw.StartsWith("CHANGE_ME", StringComparison.OrdinalIgnoreCase) ||
                raw.Length < 32)
            {
                throw new InvalidOperationException(
                    "Jwt:SecretKey chưa được cấu hình an toàn (>= 32 ký tự). " +
                    "Vui lòng thiết lập qua biến môi trường AGROBID_JWT_SECRET, User Secrets hoặc appsettings.Development.json.");
            }

            return raw;
        }
    }
    public int ExpiryHours =>
        int.TryParse(_configuration["Jwt:ExpiryHours"], out var h) && h > 0 ? h : 12;

    public string HashPassword(string plainPassword)
    {
        return _passwordHasher.HashPassword("agrobid-user", plainPassword);
    }

    public bool VerifyPassword(string storedHash, string plainPassword, out bool needsRehash)
    {
        needsRehash = false;
        if (string.IsNullOrEmpty(storedHash) || string.IsNullOrEmpty(plainPassword))
            return false;

        // Standard ASP.NET Core Identity PBKDF2 hash starts with "AQAAAA"
        if (storedHash.StartsWith("AQAAAA", StringComparison.Ordinal))
        {
            var result = _passwordHasher.VerifyHashedPassword("agrobid-user", storedHash, plainPassword);
            if (result == PasswordVerificationResult.SuccessRehashNeeded)
            {
                needsRehash = true;
                return true;
            }
            return result == PasswordVerificationResult.Success;
        }

        // Legacy plain-text compatibility (transparently rehashed on first valid login)
        if (string.Equals(storedHash, plainPassword, StringComparison.Ordinal))
        {
            needsRehash = true;
            return true;
        }

        return false;
    }

    public string GenerateToken(
        Guid userId,
        string fullName,
        string phoneNumber,
        string email,
        string role)
    {
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(SecretKey));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, userId.ToString()),
            new(ClaimTypes.NameIdentifier, userId.ToString()),
            new(ClaimTypes.Name, fullName),
            new(ClaimTypes.Role, role),
            new(ClaimTypes.Email, email),
            new("phone", phoneNumber),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N"))
        };

        var token = new JwtSecurityToken(
            issuer: Issuer,
            audience: Audience,
            claims: claims,
            expires: DateTime.UtcNow.AddHours(ExpiryHours),
            signingCredentials: creds);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}

public static class ClaimsPrincipalExtensions
{
    public static Guid GetUserId(this ClaimsPrincipal principal)
    {
        var raw = principal.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? principal.FindFirstValue(JwtRegisteredClaimNames.Sub);
        return Guid.TryParse(raw, out var id) ? id : Guid.Empty;
    }

    public static string GetUserRole(this ClaimsPrincipal principal) =>
        principal.FindFirstValue(ClaimTypes.Role) ?? string.Empty;

    public static string GetFullName(this ClaimsPrincipal principal) =>
        principal.FindFirstValue(ClaimTypes.Name) ?? "Quản trị viên";
}
