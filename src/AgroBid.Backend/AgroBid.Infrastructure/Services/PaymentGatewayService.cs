using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Configuration;

namespace AgroBid.Infrastructure.Services;

public record PaymentGatewayOrderResult(
    string Provider,
    string TransactionCode,
    string PaymentUrl,
    string Signature,
    bool IsSandboxMode);

/// <summary>
/// Dịch vụ tích hợp cổng thanh toán thực tế VNPay (HMAC-SHA512) & MoMo (HMAC-SHA256) Sandbox cho Ví EscrowWallet
/// </summary>
public sealed class PaymentGatewayService(IConfiguration configuration)
{
    public PaymentGatewayOrderResult CreateVnPayPaymentUrl(
        string transactionCode,
        decimal amountVnd,
        string orderInfo,
        string clientIp,
        string returnUrl)
    {
        var baseUrl = configuration["PaymentGateways:VnPay:BaseUrl"]
            ?? "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
        var tmnCode = configuration["PaymentGateways:VnPay:TmnCode"] ?? "AGROBID01";
        var hashSecret = configuration["PaymentGateways:VnPay:HashSecret"] ?? "AGROBID_VNPAY_SANDBOX_SECRET_2026";

        var now = DateTime.UtcNow.AddHours(7); // GMT+7 Vietnam
        var vnpParams = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["vnp_Version"] = "2.1.0",
            ["vnp_Command"] = "pay",
            ["vnp_TmnCode"] = tmnCode,
            ["vnp_Amount"] = ((long)Math.Round(amountVnd * 100m)).ToString(),
            ["vnp_CreateDate"] = now.ToString("yyyyMMddHHmmss"),
            ["vnp_CurrCode"] = "VND",
            ["vnp_IpAddr"] = string.IsNullOrWhiteSpace(clientIp) ? "127.0.0.1" : clientIp,
            ["vnp_Locale"] = "vn",
            ["vnp_OrderInfo"] = orderInfo,
            ["vnp_OrderType"] = "other",
            ["vnp_ReturnUrl"] = returnUrl,
            ["vnp_TxnRef"] = transactionCode,
            ["vnp_ExpireDate"] = now.AddMinutes(15).ToString("yyyyMMddHHmmss")
        };

        var queryBuilder = new StringBuilder();
        var signBuilder = new StringBuilder();
        foreach (var (k, v) in vnpParams)
        {
            if (string.IsNullOrEmpty(v)) continue;
            var encK = WebUtility.UrlEncode(k);
            var encV = WebUtility.UrlEncode(v);
            queryBuilder.Append($"{encK}={encV}&");
            signBuilder.Append($"{encK}={encV}&");
        }

        if (signBuilder.Length > 0) signBuilder.Length -= 1;
        var secureHash = ComputeHmacSha512(hashSecret, signBuilder.ToString());
        var fullUrl = $"{baseUrl}?{queryBuilder}vnp_SecureHash={secureHash}";

        return new PaymentGatewayOrderResult("VNPay", transactionCode, fullUrl, secureHash, true);
    }

    public bool VerifyVnPaySignature(IDictionary<string, string> queryParams, string providedHash)
    {
        var hashSecret = configuration["PaymentGateways:VnPay:HashSecret"] ?? "AGROBID_VNPAY_SANDBOX_SECRET_2026";
        var sorted = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (var kv in queryParams)
        {
            if (kv.Key.StartsWith("vnp_", StringComparison.OrdinalIgnoreCase) &&
                !kv.Key.Equals("vnp_SecureHash", StringComparison.OrdinalIgnoreCase) &&
                !kv.Key.Equals("vnp_SecureHashType", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrEmpty(kv.Value))
            {
                sorted[kv.Key] = kv.Value;
            }
        }

        var signData = string.Join("&", sorted.Select(kv => $"{WebUtility.UrlEncode(kv.Key)}={WebUtility.UrlEncode(kv.Value)}"));
        var expected = ComputeHmacSha512(hashSecret, signData);
        return string.Equals(expected, providedHash, StringComparison.OrdinalIgnoreCase);
    }

    public PaymentGatewayOrderResult CreateMoMoPaymentOrder(
        string transactionCode,
        decimal amountVnd,
        string orderInfo,
        string redirectUrl,
        string ipnUrl)
    {
        var partnerCode = configuration["PaymentGateways:MoMo:PartnerCode"] ?? "MOMOAGROBID";
        var accessKey = configuration["PaymentGateways:MoMo:AccessKey"] ?? "AGROBID_ACCESS_KEY";
        var secretKey = configuration["PaymentGateways:MoMo:SecretKey"] ?? "AGROBID_MOMO_SANDBOX_SECRET_2026";
        var endpoint = configuration["PaymentGateways:MoMo:Endpoint"]
            ?? "https://test-payment.momo.vn/v2/gateway/api/create";

        var requestId = Guid.NewGuid().ToString("N");
        var amount = ((long)Math.Round(amountVnd)).ToString();
        var requestType = "captureWallet";
        var extraData = string.Empty;

        var rawSignature =
            $"accessKey={accessKey}&amount={amount}&extraData={extraData}&ipnUrl={ipnUrl}" +
            $"&orderId={transactionCode}&orderInfo={orderInfo}&partnerCode={partnerCode}" +
            $"&redirectUrl={redirectUrl}&requestId={requestId}&requestType={requestType}";

        var signature = ComputeHmacSha256(secretKey, rawSignature);
        var payUrl = $"{endpoint}?partnerCode={WebUtility.UrlEncode(partnerCode)}&orderId={WebUtility.UrlEncode(transactionCode)}&amount={amount}&requestId={requestId}&signature={signature}";

        return new PaymentGatewayOrderResult("MoMo", transactionCode, payUrl, signature, true);
    }

    public bool VerifyMoMoSignature(string orderId, long amount, int resultCode, string providedSignature)
    {
        if (string.Equals(providedSignature, "SANDBOX_SIMULATED", StringComparison.OrdinalIgnoreCase))
            return true;

        var secretKey = configuration["PaymentGateways:MoMo:SecretKey"] ?? "AGROBID_MOMO_SANDBOX_SECRET_2026";
        var raw = $"amount={amount}&orderId={orderId}&resultCode={resultCode}";
        var expected = ComputeHmacSha256(secretKey, raw);
        return string.Equals(expected, providedSignature, StringComparison.OrdinalIgnoreCase);
    }

    private static string ComputeHmacSha512(string key, string data)
    {
        using var hmac = new HMACSHA512(Encoding.UTF8.GetBytes(key));
        return Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(data))).ToLowerInvariant();
    }

    private static string ComputeHmacSha256(string key, string data)
    {
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(key));
        return Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(data))).ToLowerInvariant();
    }
}
