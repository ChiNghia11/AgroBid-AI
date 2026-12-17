using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading.RateLimiting;
using AgroBid.Application.Interfaces;
using AgroBid.Application.Services;
using AgroBid.Infrastructure.Persistence;
using AgroBid.Infrastructure.Services;
using AgroBid.Presentation.Bootstrap;
using AgroBid.Presentation.Controllers;
using AgroBid.Presentation.Security;
using AgroBid.Presentation.Workers;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

var connectionString = Environment.GetEnvironmentVariable("AGROBID_CONNECTION_STRING")
    ?? builder.Configuration.GetConnectionString("DefaultConnection");
if (string.IsNullOrWhiteSpace(connectionString) ||
    connectionString.StartsWith("CHANGE_ME", StringComparison.OrdinalIgnoreCase))
{
    throw new InvalidOperationException(
        "Chưa cấu hình ConnectionStrings:DefaultConnection (thiết lập qua biến môi trường AGROBID_CONNECTION_STRING, User Secrets hoặc appsettings.Development.json).");
}

builder.Services.AddDbContext<AgroBidDbContext>(options =>
    options.UseSqlServer(connectionString));

var aiBaseUrl = Environment.GetEnvironmentVariable("AGROBID_AI_BASE_URL")
    ?? builder.Configuration["AiService:BaseUrl"]
    ?? "http://localhost:8000";
builder.Services.AddHttpClient<IAiVisionGradingClient, FastApiVisionGradingClient>(client =>
{
    client.BaseAddress = new Uri(aiBaseUrl);
    client.Timeout = TimeSpan.FromSeconds(20);
});
builder.Services.AddHttpClient("AiPythonService", client =>
{
    client.BaseAddress = new Uri(aiBaseUrl);
    client.Timeout = TimeSpan.FromSeconds(20);
});

var osrmBaseUrl = Environment.GetEnvironmentVariable("AGROBID_OSRM_BASE_URL")
    ?? builder.Configuration["Osrm:BaseUrl"]
    ?? OsrmRoadRouteClient.DefaultBaseUrl;
builder.Services.AddHttpClient<IRoadRouteClient, OsrmRoadRouteClient>(client =>
{
    client.BaseAddress = new Uri(osrmBaseUrl.EndsWith('/') ? osrmBaseUrl : osrmBaseUrl + "/");
    client.Timeout = OsrmRoadRouteClient.HardTimeout;
    client.DefaultRequestHeaders.UserAgent.ParseAdd("AgroBidAI/1.0 (+https://agrobid.id.vn)");
});

// JWT Authentication & Role-Based Authorization (tương thích cả REST Bearer Header & SignalR ?access_token=...)
var jwtAuthService = new JwtAuthService(builder.Configuration);
builder.Services.AddSingleton(jwtAuthService);

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtAuthService.Issuer,
            ValidAudience = jwtAuthService.Audience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtAuthService.SecretKey)),
            RoleClaimType = ClaimTypes.Role,
            NameClaimType = ClaimTypes.Name,
            ClockSkew = TimeSpan.FromMinutes(1)
        };

        // Hỗ trợ SignalR WebSocket truyền token qua query string ?access_token=...
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                var path = context.HttpContext.Request.Path;
                if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs/bidding"))
                {
                    context.Token = accessToken;
                }
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddAuthorization();

builder.Services.AddMemoryCache();
builder.Services.AddScoped<IAgroBidDbContext>(sp => sp.GetRequiredService<AgroBidDbContext>());
builder.Services.AddScoped<ISystemConfigAppService, SystemConfigAppService>();

// Redis Redlock Distributed Lock (tự động fallback an toàn sang Local SemaphoreSlim khi chưa bật Redis)
builder.Services.AddSingleton<RedisDistributedLockManager>();
builder.Services.AddSingleton<IDistributedLockManager>(sp => sp.GetRequiredService<RedisDistributedLockManager>());

// RabbitMQ Transactional Outbox Pattern
builder.Services.AddScoped<IOutboxEventWriter, EfCoreOutboxEventWriter>();
builder.Services.AddSingleton<OutboxProcessorBackgroundService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<OutboxProcessorBackgroundService>());

// Worker tự động chốt phiên đấu giá khi quá EndTimeUtc (chống Race Condition qua chung khóa IDistributedLockManager)
builder.Services.AddHostedService<AuctionSessionExpirationWorker>();

// Payment Gateways (VNPay Sandbox HMAC-SHA512 & MoMo Sandbox HMAC-SHA256) và Kênh Chi hộ DIP
builder.Services.AddSingleton<PaymentGatewayService>();
builder.Services.AddSingleton<IPayoutDisbursementProvider, SandboxPayoutDisbursementProvider>();

builder.Services.AddScoped<IAuctionBiddingRepository, SqlServerAuctionRepository>();
builder.Services.AddScoped<IRealtimeAuctionNotifier, SignalRAuctionNotifier>();
builder.Services.AddScoped<LiveBiddingAppService>();
builder.Services.AddScoped<WalletPaymentAppService>();
builder.Services.AddScoped<AdminEmergencyAppService>();
builder.Services.AddScoped<AdminWithdrawalApprovalAppService>();

// Đăng ký 3 quy tắc Đối soát QR theo chuẩn SOLID (OCP & LSP)
builder.Services.AddScoped<IHandoverSettlementRule, StandardAcceptanceRule>();
builder.Services.AddScoped<IHandoverSettlementRule, BuyerDefaultForfeitRule>();
builder.Services.AddScoped<IHandoverSettlementRule, FarmerQualityBreachRule>();
builder.Services.AddScoped<HandoverOrchestrationService>();
builder.Services.AddScoped<ColdChainDispatchPlanner>();

builder.Services.AddControllers();
builder.Services.AddSignalR();
builder.Services.AddOpenApi();

// SEC-03: Rate Limiting chống spam ảnh AI, brute-force đăng nhập và bot flood đặt giá
static string ResolveClientIp(HttpContext ctx)
{
    var forwarded = ctx.Request.Headers["X-Forwarded-For"].FirstOrDefault();
    if (!string.IsNullOrWhiteSpace(forwarded))
        return forwarded.Split(',')[0].Trim();
    return ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";
}

static string ResolveUserOrIpPartition(HttpContext ctx)
{
    var uid = ctx.User.GetUserId();
    return uid != Guid.Empty ? $"user:{uid}" : $"ip:{ResolveClientIp(ctx)}";
}

var authPermitPerMin = builder.Configuration.GetValue("RateLimiting:AuthPermitPerMinute", 12);
var aiPermitPer10Min = builder.Configuration.GetValue("RateLimiting:AiInspectPermitPer10Minutes", 12);
var bidTokenLimit = builder.Configuration.GetValue("RateLimiting:BidTokenLimit", 6);
var bidTokensPerSec = builder.Configuration.GetValue("RateLimiting:BidTokensPerSecond", 2);

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        context.HttpContext.Response.ContentType = "application/json; charset=utf-8";
        var payload = JsonSerializer.Serialize(new
        {
            error = "Bạn thao tác quá nhanh vượt giới hạn an toàn. Vui lòng thử lại sau giây lát."
        });
        await context.HttpContext.Response.WriteAsync(payload, cancellationToken);
    };

    options.AddPolicy("auth-policy", ctx =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: $"auth:{ResolveClientIp(ctx)}",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = authPermitPerMin,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));

    options.AddPolicy("ai-inspect-policy", ctx =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: $"ai:{ResolveUserOrIpPartition(ctx)}",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = aiPermitPer10Min,
                Window = TimeSpan.FromMinutes(10),
                QueueLimit = 0
            }));

    options.AddPolicy("bid-policy", ctx =>
        RateLimitPartition.GetTokenBucketLimiter(
            partitionKey: $"bid:{ResolveUserOrIpPartition(ctx)}",
            factory: _ => new TokenBucketRateLimiterOptions
            {
                TokenLimit = bidTokenLimit,
                TokensPerPeriod = bidTokensPerSec,
                ReplenishmentPeriod = TimeSpan.FromSeconds(1),
                AutoReplenishment = true,
                QueueLimit = 0
            }));
});

// Siết chặt CORS theo danh sách Origin hợp lệ + hỗ trợ nạp thêm LAN/Tunnel qua biến môi trường AGROBID_CORS_ORIGINS
var configuredOrigins = builder.Configuration
    .GetSection("Cors:AllowedOrigins")
    .Get<string[]>()
    ?? new[] { "http://localhost:3000", "http://127.0.0.1:3000" };

var envOrigins = (Environment.GetEnvironmentVariable("AGROBID_CORS_ORIGINS") ?? "")
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

var allowedOrigins = configuredOrigins
    .Concat(envOrigins)
    .Distinct(StringComparer.OrdinalIgnoreCase)
    .ToArray();

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .WithExposedHeaders("X-Server-Time-Utc")
              .AllowCredentials());
});

var app = builder.Build();

// Khởi tạo bảng phụ và tài khoản Admin (băm PBKDF2) ĐÚNG 1 LẦN DUY NHẤT khi khởi động ứng dụng
await DatabaseBootstrapInitializer.InitializeAsync(app.Services, app.Configuration);

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// Thứ tự Middleware bắt buộc: ForwardedHeaders -> CORS -> StaticFiles -> Authentication -> Authorization -> Endpoints
var forwardedOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
};
forwardedOptions.KnownNetworks.Clear();
forwardedOptions.KnownProxies.Clear();
app.UseForwardedHeaders(forwardedOptions);

app.UseCors("AllowFrontend");

var cropImagesPath = Environment.GetEnvironmentVariable("AGROBID_CROP_IMAGES_PATH")
    ?? Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "..", "..", "..", "docs", "AnhNongSan"));
if (Directory.Exists(cropImagesPath))
{
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new PhysicalFileProvider(cropImagesPath),
        RequestPath = "/images"
    });
}

// Phục vụ ảnh khung nhận diện Bounding Box của AI qua cùng cổng Backend (:5278/outputs)
// giúp tránh lỗi CORS/IPv6 cross-port tới Python AI (:8000) trên trình duyệt
var aiOutputsPath = Environment.GetEnvironmentVariable("AGROBID_AI_OUTPUTS_PATH")
    ?? Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "..", "..", "AgroBid.AiService", "outputs"));
if (Directory.Exists(aiOutputsPath))
{
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new PhysicalFileProvider(aiOutputsPath),
        RequestPath = "/outputs"
    });
}

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapGet("/health", () => Results.Ok(new
{
    status = "healthy",
    environment = app.Environment.EnvironmentName,
    utc = DateTime.UtcNow
}));
app.MapControllers();
app.MapHub<BiddingHub>("/hubs/bidding");

app.Run();
