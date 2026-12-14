using AgroBid.Infrastructure.Persistence;
using AgroBid.Presentation.Bootstrap;
using AgroBid.Presentation.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace AgroBid.Presentation.Controllers;

/// <summary>
/// Quản lý xác thực JWT, đăng ký tài khoản (chặn tự nâng quyền Admin) và danh sách thành viên.
/// Giữ nguyên prefix route api/v1/sessions để tương thích tuyệt đối với Frontend hiện tại.
/// </summary>
[ApiController]
[Route("api/v1/sessions")]
public class AuthController : ControllerBase
{
    private readonly AgroBidDbContext _dbContext;
    private readonly JwtAuthService _jwtAuth;
    private readonly IConfiguration _configuration;
    private readonly IWebHostEnvironment _environment;

    public AuthController(
        AgroBidDbContext dbContext,
        JwtAuthService jwtAuth,
        IConfiguration configuration,
        IWebHostEnvironment environment)
    {
        _dbContext = dbContext;
        _jwtAuth = jwtAuth;
        _configuration = configuration;
        _environment = environment;
    }

    [HttpPost("reset-clean-state")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> ResetCleanState()
    {
        // SEC-02: Vô hiệu hóa hoàn toàn API xóa trắng CSDL ngoài môi trường Development
        if (!_environment.IsDevelopment())
            return NotFound(new { Error = "Endpoint này đã bị tắt ngoài môi trường Development." });

        SessionSharedHelpers.ClearInMemoryCaches();
        await DatabaseBootstrapInitializer.ResetCleanStateAsync(_dbContext, _jwtAuth, _configuration);

        return Ok(new
        {
            Message = "Đã đặt lại dữ liệu hệ thống, giữ lại tài khoản Quản trị viên."
        });
    }

    [HttpPost("auth/register")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-policy")]
    public async Task<IActionResult> Register([FromBody] RegisterUserRequest req)
    {
        try
        {
            var allowedRoles = new[] { "Farmer", "Buyer", "Logistics" };
            if (!allowedRoles.Contains(req.Role))
                return BadRequest(new { Error = "Vai trò đăng ký không hợp lệ. Chỉ hỗ trợ Nhà vườn (Farmer), Thương lái (Buyer) hoặc Vận chuyển (Logistics)." });

            if (string.IsNullOrWhiteSpace(req.Password) || req.Password.Trim().Length < 6)
                return BadRequest(new { Error = "Mật khẩu phải có tối thiểu 6 ký tự." });

            var phone = req.PhoneNumber.Trim();
            var email = string.IsNullOrWhiteSpace(req.Email) ? $"{phone}@agrobid.vn" : req.Email.Trim();

            var existing = await _dbContext.Database
                .SqlQueryRaw<UserDto>(
                    "SELECT Id, FullName, PhoneNumber, Email, Role, ReputationScore FROM dbo.Users WHERE PhoneNumber = {0} OR Email = {1}",
                    phone, email)
                .FirstOrDefaultAsync();

            if (existing is not null)
                return BadRequest(new { Error = "Số điện thoại hoặc Email này đã được đăng ký trên hệ thống." });

            var newUserId = Guid.NewGuid();
            var passwordHash = _jwtAuth.HashPassword(req.Password.Trim());

            await _dbContext.Database.ExecuteSqlRawAsync(
                @"INSERT INTO dbo.Users (Id, FullName, PhoneNumber, Email, PasswordHash, Role, IsKycVerified, ReputationScore)
                  VALUES ({0}, {1}, {2}, {3}, {4}, {5}, 1, 100)",
                newUserId, req.FullName.Trim(), phone, email, passwordHash, req.Role);

            if (req.Role is "Farmer" or "Buyer")
            {
                var initialBalance = req.Role == "Buyer" ? 50_000_000m : 0m;
                await SessionSharedHelpers.EnsureWalletExistsInDbAsync(_dbContext, newUserId, initialBalance);
            }

            var accessToken = _jwtAuth.GenerateToken(newUserId, req.FullName.Trim(), phone, email, req.Role);

            return Ok(new
            {
                AccessToken = accessToken,
                Id = newUserId,
                FullName = req.FullName.Trim(),
                PhoneNumber = phone,
                Email = email,
                Role = req.Role,
                ReputationScore = 100
            });
        }
        catch (Exception ex)
        {
            return BadRequest(new { Error = "Lỗi đăng ký CSDL: " + ex.Message });
        }
    }

    [HttpPost("auth/login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-policy")]
    public async Task<IActionResult> Login([FromBody] LoginUserRequest req)
    {
        var phoneOrEmail = req.PhoneNumber.Trim();
        var pass = req.Password?.Trim() ?? "";

        var user = await _dbContext.Database
            .SqlQueryRaw<UserLoginCheckDto>(
                @"SELECT Id, FullName, PhoneNumber, Email, PasswordHash, Role, ReputationScore
                  FROM dbo.Users
                  WHERE PhoneNumber = {0} OR Email = {0}",
                phoneOrEmail)
            .FirstOrDefaultAsync();

        if (user is null)
            return Unauthorized(new { Error = "Tài khoản không tồn tại hoặc thông tin đăng nhập không chính xác." });

        if (!_jwtAuth.VerifyPassword(user.PasswordHash, pass, out var needsRehash))
            return Unauthorized(new { Error = "Mật khẩu không chính xác. Vui lòng kiểm tra lại." });

        // Nâng cấp tự động mật khẩu cũ chưa băm sang PBKDF2 hash một chiều ngay lần đăng nhập đầu tiên
        if (needsRehash)
        {
            var upgradedHash = _jwtAuth.HashPassword(pass);
            await _dbContext.Database.ExecuteSqlRawAsync(
                "UPDATE dbo.Users SET PasswordHash = {0}, UpdatedAtUtc = SYSUTCDATETIME() WHERE Id = {1}",
                upgradedHash, user.Id);
        }

        var accessToken = _jwtAuth.GenerateToken(user.Id, user.FullName, user.PhoneNumber, user.Email, user.Role);

        return Ok(new
        {
            AccessToken = accessToken,
            user.Id,
            user.FullName,
            user.PhoneNumber,
            user.Email,
            user.Role,
            user.ReputationScore
        });
    }

    [HttpGet("auth/me")]
    [Authorize]
    public async Task<IActionResult> GetCurrentUserProfile()
    {
        var userId = User.GetUserId();
        if (userId == Guid.Empty) return Unauthorized();

        var user = await _dbContext.Database
            .SqlQueryRaw<UserDto>(
                "SELECT Id, FullName, PhoneNumber, Email, Role, ReputationScore FROM dbo.Users WHERE Id = {0}",
                userId)
            .FirstOrDefaultAsync();

        if (user is null) return Unauthorized();
        return Ok(user);
    }

    [HttpGet("users")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> GetAllUsers()
    {
        var users = await _dbContext.Database
            .SqlQueryRaw<AdminUserRowDto>(
                "SELECT Id, FullName, PhoneNumber, Email, Role, IsKycVerified, ReputationScore, CreatedAtUtc FROM dbo.Users ORDER BY CreatedAtUtc DESC")
            .ToListAsync();
        return Ok(users);
    }
}
