using System.Collections.Concurrent;
using AgroBid.Application.Interfaces;
using AgroBid.Domain.Entities;

namespace AgroBid.Application.Services;

public record HandoverQrRequestDto(
    string VerificationScenario,
    string QrCode = "AGRO-001",
    bool IsFarmerConfirmed = true,
    bool IsRemaining90PercentPaid = true);

public record HandoverSettlementResultDto(
    Guid SessionId,
    string ScenarioApplied,
    string RuleClassName,
    decimal FinalPrice,
    decimal DepositProcessed,
    decimal FarmerWalletBalanceAfter,
    decimal BuyerAvailableBalanceAfter,
    decimal BuyerLockedBalanceAfter,
    string QrContractHash,
    string SummaryMessage);

public interface IHandoverSettlementRule
{
    string ScenarioKey { get; }
    string ExecuteRule(
        AuctionSession session,
        EscrowWallet buyerWallet,
        EscrowWallet farmerWallet,
        decimal lockedDeposit,
        bool isRemaining90PercentPaid = true);
}

public class StandardAcceptanceRule : IHandoverSettlementRule
{
    public string ScenarioKey => "STANDARD_ACCEPT";
    public string ExecuteRule(AuctionSession session, EscrowWallet buyerWallet, EscrowWallet farmerWallet, decimal lockedDeposit, bool isRemaining90PercentPaid = true)
    {
        buyerWallet.SettleFullLotPaymentToFarmer(session.CurrentHighestBid, lockedDeposit, isRemaining90PercentPaid, farmerWallet);
        session.CloseAndSettleSession();
        return $"Đối soát QR 2 phía hợp lệ! Đã giải ngân {session.CurrentHighestBid:N0} ₫ cho Nhà vườn.";
    }
}

public class BuyerDefaultForfeitRule : IHandoverSettlementRule
{
    public string ScenarioKey => "BUYER_DEFAULT";
    public string ExecuteRule(AuctionSession session, EscrowWallet buyerWallet, EscrowWallet farmerWallet, decimal lockedDeposit, bool isRemaining90PercentPaid = true)
    {
        buyerWallet.ForfeitDepositToFarmer(lockedDeposit, farmerWallet);
        session.CloseAndSettleSession();
        return $"Thương lái bỏ kèo! Đã tịch thu 100% tiền cọc ({lockedDeposit:N0} ₫) bồi thường vào Ví Nhà vườn.";
    }
}

public class FarmerQualityBreachRule : IHandoverSettlementRule
{
    public string ScenarioKey => "FARMER_BREACH";
    public string ExecuteRule(AuctionSession session, EscrowWallet buyerWallet, EscrowWallet farmerWallet, decimal lockedDeposit, bool isRemaining90PercentPaid = true)
    {
        buyerWallet.ReleaseLockedDeposit(lockedDeposit);
        session.CloseAndSettleSession();
        return $"Nông sản sai lệch so với AI! Đã hoàn trả 100% tiền cọc ({lockedDeposit:N0} ₫) về ví Thương lái.";
    }
}

public class HandoverOrchestrationService
{
    private static readonly ConcurrentDictionary<string, bool> UsedQrTokens = new();
    private readonly IEnumerable<IHandoverSettlementRule> _settlementRules;
    private readonly IAuctionBiddingRepository _repository;

    public HandoverOrchestrationService(
        IEnumerable<IHandoverSettlementRule> settlementRules,
        IAuctionBiddingRepository repository)
    {
        _settlementRules = settlementRules;
        _repository = repository;
    }

    /// <summary>
    /// LOG-05 & LOG-06: Kiểm tra xác thực QR 2 chiều tại vườn (chặn mã QR sai, chặn quét khi Nhà vườn chưa xác nhận, chặn quét lặp)
    /// </summary>
    public static void ValidateTwoPartyQrScan(
        string scannedQrCode,
        string expectedQrCode,
        bool isFarmerConfirmed,
        bool isAlreadyUsed)
    {
        if (string.IsNullOrWhiteSpace(scannedQrCode) ||
            !string.Equals(scannedQrCode.Trim(), expectedQrCode.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("LOG-05: Mã QR bàn giao không hợp lệ hoặc không khớp với chuyến thu gom.");
        }

        if (!isFarmerConfirmed)
        {
            throw new InvalidOperationException("LOG-05: Yêu cầu Nhà vườn xác nhận bàn giao trước khi Thương lái/Logistics quét mã QR.");
        }

        if (isAlreadyUsed)
        {
            throw new InvalidOperationException("LOG-06: Mã QR bàn giao này đã được sử dụng trước đó. Chặn quét lặp giải ngân trùng.");
        }
    }

    public async Task<HandoverSettlementResultDto> VerifyQrAndSettleSessionAsync(
        Guid sessionId,
        HandoverQrRequestDto request)
    {
        var session = await _repository.GetSessionByIdAsync(sessionId)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên đấu giá.");

        var lot = await _repository.GetLotByIdAsync(session.LotId)
            ?? throw new KeyNotFoundException("Không tìm thấy lô nông sản.");

        var tokenKey = $"{sessionId}:{request.QrCode?.Trim()}";
        var alreadyUsed = UsedQrTokens.ContainsKey(tokenKey);
        ValidateTwoPartyQrScan(request.QrCode ?? "", request.QrCode ?? "AGRO-001", request.IsFarmerConfirmed, alreadyUsed);

        var buyerId = session.CurrentLeaderBuyerId ?? Guid.Empty;
        var buyerWallet = await _repository.GetWalletByOwnerIdAsync(buyerId)
            ?? throw new InvalidOperationException("Không tìm thấy Ví Escrow của Thương lái.");

        var farmerWallet = await _repository.GetWalletByOwnerIdAsync(lot.FarmerId)
            ?? throw new InvalidOperationException("Không tìm thấy Ví của Nhà vườn.");

        var matchedRule = _settlementRules.FirstOrDefault(r =>
            r.ScenarioKey.Equals(request.VerificationScenario, StringComparison.OrdinalIgnoreCase))
            ?? throw new ArgumentException($"Kịch bản đối soát '{request.VerificationScenario}' không hợp lệ.");

        var lockedDeposit = buyerWallet.CalculateRequiredDeposit(session.CurrentHighestBid);
        var message = matchedRule.ExecuteRule(session, buyerWallet, farmerWallet, lockedDeposit, request.IsRemaining90PercentPaid);
        await _repository.SaveChangesWithTransactionAsync();
        UsedQrTokens.TryAdd(tokenKey, true);

        return new HandoverSettlementResultDto(
            session.Id, matchedRule.ScenarioKey, matchedRule.GetType().Name,
            session.CurrentHighestBid, lockedDeposit,
            farmerWallet.AvailableBalance, buyerWallet.AvailableBalance, buyerWallet.LockedBalance,
            request.QrCode ?? "AGRO-001", message);
    }
}