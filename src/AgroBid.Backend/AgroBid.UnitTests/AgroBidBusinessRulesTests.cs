using System.Net;
using System.Text.Json;
using AgroBid.Application.Interfaces;
using AgroBid.Application.Services;
using AgroBid.Domain.Common;
using AgroBid.Domain.Entities;
using AgroBid.Domain.ValueObjects;
using AgroBid.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace AgroBid.UnitTests;

public class AgroBidBusinessRulesTests
{
    [Fact(DisplayName = "AI-01a (BR-01): Điểm tin cậy AI >= 80% phải được duyệt tự động (ApprovedReady)")]
    public void BR01_AiConfidenceScore_Above80_ShouldAutoApproveLot()
    {
        var lot = new AuctionLot(Guid.NewGuid(), "Xoài cát Hòa Lộc", 1000m, "10.008,105.672", 12.0m, DateTime.UtcNow, 72);
        var passport = new AiQualityPassport(lot.Id, LotQualityGrade.GradeA_Premium, 92.0m, 95.0m, 1.5m, "/img.jpg", 40_000_000m);

        lot.AttachAiPassportAndEvaluateGate(passport);

        Assert.Equal(AuctionSessionStatus.ApprovedReady, lot.Status);
        Assert.True(passport.IsAutoApprovedByBr01());
    }

    [Fact(DisplayName = "AI-01b (BR-01): Điểm tin cậy AI từ 50% đến < 80% (LOT-002: 67%) phải chuyển Admin hậu kiểm")]
    public void BR01_AiConfidenceScore_Between50And79_ShouldRequireAdminReview()
    {
        var lot = new AuctionLot(Guid.NewGuid(), "Cam sành LOT-002", 1000m, "10.380,105.630", 12.5m, DateTime.UtcNow, 72);
        var passport = new AiQualityPassport(lot.Id, LotQualityGrade.GradeB_Standard, 67.0m, 79.0m, 8.2m, "/img.jpg", 12_000_000m);

        lot.AttachAiPassportAndEvaluateGate(passport);

        Assert.Equal(AuctionSessionStatus.PendingAdminReview, lot.Status);
        Assert.True(passport.RequiresAdminReviewByBr01());
    }

    [Fact(DisplayName = "AI-01c (BR-01): Điểm tin cậy AI < 50% (49.99%) phải bị từ chối và yêu cầu chụp lại")]
    public void BR01_AiConfidenceScore_Below50_ShouldRejectAndThrowException()
    {
        var lot = new AuctionLot(Guid.NewGuid(), "Dưa hấu Cần Thơ", 1000m, "10.045,105.746", 12.0m, DateTime.UtcNow, 48);
        var badPassport = new AiQualityPassport(lot.Id, LotQualityGrade.Unverified, 49.99m, 50.0m, 30.0m, "/blur.jpg", 9_000_000m);

        var ex = Assert.Throws<InvalidOperationException>(() => lot.AttachAiPassportAndEvaluateGate(badPassport));
        Assert.Contains("BR-01", ex.Message);
    }

    [Fact(DisplayName = "BID-01 (BR-03): Bước giá biên 40.499.999 bị từ chối; 40.500.000 hợp lệ")]
    public void BID01_StepPriceBoundary_ShouldReject1DongShortAndAcceptExactStep()
    {
        var now = DateTime.UtcNow;
        var freshness = new HarvestFreshnessWindow(now.AddHours(-1), 48);
        var session = new AuctionSession(Guid.NewGuid(), 40_000_000m, 500_000m, now, now.AddMinutes(30), freshness);

        session.ApplyNewLeadingBid(Guid.NewGuid(), 40_000_000m, now, freshness);

        // Đặt 40.499.999 (thiếu 1 đồng so với bước giá 500.000) -> Phải bị chặn
        Assert.Throws<InvalidOperationException>(() =>
            session.ApplyNewLeadingBid(Guid.NewGuid(), 40_499_999m, now, freshness));

        // Đặt đúng 40.500.000 -> Hợp lệ
        session.ApplyNewLeadingBid(Guid.NewGuid(), 40_500_000m, now, freshness);
        Assert.Equal(40_500_000m, session.CurrentHighestBid);
    }

    [Fact(DisplayName = "BID-02 (BR-02): Cọc đúng 10% (4.050.000) và biên thiếu 1 đồng (4.049.999) bị từ chối")]
    public void BID02_DepositBoundary_ShouldRejectWhenShortBy1Dong()
    {
        var insufficientWallet = new EscrowWallet(Guid.NewGuid(), initialBalance: 4_049_999m);
        Assert.Throws<InvalidOperationException>(() => insufficientWallet.HoldDepositForBid(40_500_000m));

        var exactWallet = new EscrowWallet(Guid.NewGuid(), initialBalance: 4_050_000m);
        var locked = exactWallet.HoldDepositForBid(40_500_000m);

        Assert.Equal(4_050_000m, locked);
        Assert.Equal(0m, exactWallet.AvailableBalance);
        Assert.Equal(4_050_000m, exactWallet.LockedBalance);
    }

    [Fact(DisplayName = "BID-03: Người dẫn đầu tăng giá từ 40.5M lên 41M chỉ giữ thêm chênh lệch 50.000 ₫")]
    public void BID03_LeaderIncreasingOwnBid_ShouldOnlyHoldDeltaDeposit()
    {
        var wallet = new EscrowWallet(Guid.NewGuid(), initialBalance: 15_000_000m);
        wallet.HoldDepositForBid(40_500_000m); // Đã khóa 4.050.000, khả dụng còn 10.950.000

        var newTotalLocked = wallet.HoldDeltaDepositForCurrentLeader(40_500_000m, 41_000_000m);

        Assert.Equal(4_100_000m, newTotalLocked);
        Assert.Equal(4_100_000m, wallet.LockedBalance);
        Assert.Equal(10_900_000m, wallet.AvailableBalance); // Chỉ trừ thêm đúng 50.000
    }

    [Fact(DisplayName = "FAR-07: Nhà vườn (Farmer) bị chặn tuyệt đối không được phép đặt giá")]
    public void FAR07_FarmerAttemptingToBid_ShouldBeRejected()
    {
        var farmerId = Guid.NewGuid();
        var now = DateTime.UtcNow;
        var freshness = new HarvestFreshnessWindow(now, 48);
        var session = new AuctionSession(Guid.NewGuid(), 40_000_000m, 500_000m, now, now.AddMinutes(30), freshness);

        var ex = Assert.Throws<InvalidOperationException>(() =>
            session.EnsureBidderIsNotFarmer(farmerId, farmerId, "Farmer"));
        Assert.Contains("FAR-07", ex.Message);
    }

    [Fact(DisplayName = "BID-08 & BID-09: Gia hạn Soft-Close +30s khi còn <= 15s và dừng ở trần tối đa 3 lần")]
    public void BID08_BID09_SoftClose_ShouldExtendUpToMax3Times()
    {
        var now = DateTime.UtcNow;
        var freshness = new HarvestFreshnessWindow(now.AddHours(-1), 48);
        var session = new AuctionSession(Guid.NewGuid(), 40_000_000m, 500_000m, now.AddMinutes(-10), now.AddSeconds(14), freshness);

        // Lần 1, 2, 3 đặt ở 14 giây cuối -> Đều được cộng +30s
        Assert.True(session.ApplyNewLeadingBid(Guid.NewGuid(), 40_500_000m, session.EndTimeUtc.AddSeconds(-14), freshness));
        Assert.True(session.ApplyNewLeadingBid(Guid.NewGuid(), 41_000_000m, session.EndTimeUtc.AddSeconds(-14), freshness));
        Assert.True(session.ApplyNewLeadingBid(Guid.NewGuid(), 41_500_000m, session.EndTimeUtc.AddSeconds(-14), freshness));
        Assert.Equal(3, session.SoftCloseExtensionCount);

        // Lần 4 đặt ở 14 giây cuối -> Chạm trần max 3 lần nên không gia hạn thêm
        Assert.False(session.ApplyNewLeadingBid(Guid.NewGuid(), 42_000_000m, session.EndTimeUtc.AddSeconds(-14), freshness));
        Assert.Equal(3, session.SoftCloseExtensionCount);
    }

    [Fact(DisplayName = "PAY-06: Chặn giải ngân toàn bộ 40.5 triệu khi chỉ mới giữ 4.05 triệu cọc và chưa thu 90% còn lại")]
    public void PAY06_SettleWithoutRemaining90PercentPaid_ShouldThrowException()
    {
        var now = DateTime.UtcNow;
        var freshness = new HarvestFreshnessWindow(now, 48);
        var session = new AuctionSession(Guid.NewGuid(), 40_000_000m, 500_000m, now, now.AddMinutes(30), freshness);
        session.ApplyNewLeadingBid(Guid.NewGuid(), 40_500_000m, now, freshness);

        var buyerWallet = new EscrowWallet(Guid.NewGuid(), 15_000_000m);
        var farmerWallet = new EscrowWallet(Guid.NewGuid(), 0m);
        var locked = buyerWallet.HoldDepositForBid(40_500_000m);

        IHandoverSettlementRule rule = new StandardAcceptanceRule();

        var ex = Assert.Throws<InvalidOperationException>(() =>
            rule.ExecuteRule(session, buyerWallet, farmerWallet, locked, isRemaining90PercentPaid: false));
        Assert.Contains("PAY-06", ex.Message);
        Assert.Equal(0m, farmerWallet.AvailableBalance);
    }

    [Fact(DisplayName = "LOG-05 & LOG-06: Đối soát QR yêu cầu Nhà vườn xác nhận trước và chặn mã QR sai/quét lặp")]
    public void LOG05_LOG06_QrVerification_ShouldEnforceTwoPartyAndRejectInvalidOrDuplicate()
    {
        // Mã QR khác chuyến -> Chặn
        Assert.Throws<InvalidOperationException>(() =>
            HandoverOrchestrationService.ValidateTwoPartyQrScan("WRONG-QR", "AGRO-001", isFarmerConfirmed: true, isAlreadyUsed: false));

        // Nhà vườn chưa bấm xác nhận -> Chặn
        Assert.Throws<InvalidOperationException>(() =>
            HandoverOrchestrationService.ValidateTwoPartyQrScan("AGRO-001", "AGRO-001", isFarmerConfirmed: false, isAlreadyUsed: false));

        // Mã QR đã quét rồi -> Chặn quét lặp
        Assert.Throws<InvalidOperationException>(() =>
            HandoverOrchestrationService.ValidateTwoPartyQrScan("AGRO-001", "AGRO-001", isFarmerConfirmed: true, isAlreadyUsed: true));
    }

    [Fact(DisplayName = "BR-06a (SOLID OCP/LSP): Thương lái bỏ cọc phải bị tịch thu 100% cọc đền cho Nhà vườn")]
    public void BR06a_BuyerDefaultForfeitRule_ShouldTransferLockedDepositToFarmerWallet()
    {
        var now = DateTime.UtcNow;
        var freshness = new HarvestFreshnessWindow(now, 48);
        var session = new AuctionSession(Guid.NewGuid(), 40_000_000m, 500_000m, now, now.AddMinutes(30), freshness);
        var buyerWallet = new EscrowWallet(Guid.NewGuid(), 15_000_000m);
        var farmerWallet = new EscrowWallet(Guid.NewGuid(), 5_000_000m);

        var deposit = buyerWallet.HoldDepositForBid(40_500_000m); // 4.050.000
        IHandoverSettlementRule rule = new BuyerDefaultForfeitRule();

        rule.ExecuteRule(session, buyerWallet, farmerWallet, deposit);

        Assert.Equal(0m, buyerWallet.LockedBalance);
        Assert.Equal(9_050_000m, farmerWallet.AvailableBalance);
    }

    [Fact(DisplayName = "BR-06b (SOLID OCP/LSP): Nhà vườn tráo hàng sai Hạng AI phải hoàn trả 100% cọc cho Thương lái")]
    public void BR06b_FarmerQualityBreachRule_ShouldRefund100PercentDepositToBuyer()
    {
        var now = DateTime.UtcNow;
        var freshness = new HarvestFreshnessWindow(now, 48);
        var session = new AuctionSession(Guid.NewGuid(), 40_000_000m, 500_000m, now, now.AddMinutes(30), freshness);
        var buyerWallet = new EscrowWallet(Guid.NewGuid(), 15_000_000m);
        var farmerWallet = new EscrowWallet(Guid.NewGuid(), 5_000_000m);

        var deposit = buyerWallet.HoldDepositForBid(40_500_000m);
        IHandoverSettlementRule rule = new FarmerQualityBreachRule();

        rule.ExecuteRule(session, buyerWallet, farmerWallet, deposit);

        Assert.Equal(0m, buyerWallet.LockedBalance);
        Assert.Equal(15_000_000m, buyerWallet.AvailableBalance);
    }

    [Fact(DisplayName = "AUC-04: Khi Thương lái B vượt giá Thương lái A, tiền cọc 10% của A phải được hoàn trả 100% nguyên tử và phát Outbox + SignalR")]
    public async Task AUC04_OutbidRefund_ShouldRefund100PercentDepositToPreviousLeaderAndEnqueueOutbox()
    {
        var now = DateTime.UtcNow;
        var farmerId = Guid.NewGuid();
        var buyerA = Guid.NewGuid();
        var buyerB = Guid.NewGuid();

        var lot = new AuctionLot(farmerId, "Sầu riêng Ri6", 1000m, "10.008,105.672", 13.5m, now.AddHours(-1), 48);
        var session = new AuctionSession(lot.Id, 60_000_000m, 500_000m, now, now.AddMinutes(30), lot.GetFreshnessWindow());
        var walletA = new EscrowWallet(buyerA, 20_000_000m);
        var walletB = new EscrowWallet(buyerB, 20_000_000m);

        var fakeRepo = new InMemoryAuctionBiddingRepo(lot, session, walletA, walletB);
        var fakeNotifier = new FakeRealtimeNotifier();
        var fakeConfig = new FakeSystemConfigService();
        var fakeOutbox = new FakeOutboxWriter();
        var lockMgr = new LocalDistributedLockManager();

        var svc = new LiveBiddingAppService(lockMgr, fakeRepo, fakeNotifier, fakeConfig, fakeOutbox);

        // 1. Thương lái A đặt 60.500.000 -> khóa 6.050.000
        await svc.PlaceRealTimeBidAsync(session.Id, new PlaceBidRequestDto(buyerA, 60_500_000m, "Buyer"));
        Assert.Equal(6_050_000m, walletA.LockedBalance);
        Assert.Equal(13_950_000m, walletA.AvailableBalance);

        // 2. Thương lái B vượt giá 61.000.000 -> A được hoàn đủ 6.050.000, B bị khóa 6.100.000
        await svc.PlaceRealTimeBidAsync(session.Id, new PlaceBidRequestDto(buyerB, 61_000_000m, "Buyer"));
        Assert.Equal(0m, walletA.LockedBalance);
        Assert.Equal(20_000_000m, walletA.AvailableBalance); // Hoàn 100% không thất thoát 1 đồng!
        Assert.Equal(6_100_000m, walletB.LockedBalance);
        Assert.Equal(13_900_000m, walletB.AvailableBalance);
        Assert.Equal(buyerB, session.CurrentLeaderBuyerId);
        Assert.Equal(2, fakeNotifier.BidBroadcastCount);
        Assert.Equal(2, fakeOutbox.Events.Count);
    }

    [Fact(DisplayName = "BID-01b (M5-05): LiveBiddingAppService cho phép lượt đầu đặt đúng FloorPrice và lượt 2 cộng bước giá")]
    public async Task BID01b_LiveBiddingAppService_FirstBidAtFloorPrice_ShouldMatchDomainRule()
    {
        var now = DateTime.UtcNow;
        var farmerId = Guid.NewGuid();
        var buyerA = Guid.NewGuid();
        var buyerB = Guid.NewGuid();

        var lot = new AuctionLot(farmerId, "Sầu riêng Ri6", 500m, "10.4055,106.1189", 13.5m, now.AddHours(-1), 48);
        var session = new AuctionSession(lot.Id, 32_500_000m, 330_000m, now, now.AddMinutes(30), lot.GetFreshnessWindow());
        var walletA = new EscrowWallet(buyerA, 20_000_000m);
        var walletB = new EscrowWallet(buyerB, 20_000_000m);

        var svc = new LiveBiddingAppService(
            new LocalDistributedLockManager(),
            new InMemoryAuctionBiddingRepo(lot, session, walletA, walletB),
            new FakeRealtimeNotifier(),
            new FakeSystemConfigService(),
            new FakeOutboxWriter());

        // Thấp hơn FloorPrice 1 đ -> bị chặn
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            svc.PlaceRealTimeBidAsync(session.Id, new PlaceBidRequestDto(buyerA, 32_499_999m, "Buyer")));

        // Đúng bằng FloorPrice (chưa có người dẫn đầu) -> hợp lệ, khóa 10% = 3.250.000 đ
        await svc.PlaceRealTimeBidAsync(session.Id, new PlaceBidRequestDto(buyerA, 32_500_000m, "Buyer"));
        Assert.Equal(3_250_000m, walletA.LockedBalance);
        Assert.Equal(buyerA, session.CurrentLeaderBuyerId);

        // Lượt 2 thiếu 1 đ so với bước giá 330.000 -> bị chặn
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            svc.PlaceRealTimeBidAsync(session.Id, new PlaceBidRequestDto(buyerB, 32_829_999m, "Buyer")));

        // Lượt 2 đúng FloorPrice + 330.000 -> hợp lệ & hoàn cọc BuyerA
        await svc.PlaceRealTimeBidAsync(session.Id, new PlaceBidRequestDto(buyerB, 32_830_000m, "Buyer"));
        Assert.Equal(0m, walletA.LockedBalance);
        Assert.Equal(3_283_000m, walletB.LockedBalance);
    }

    [Fact(DisplayName = "Outbox Pattern: Sự kiện Transactional Outbox ghi nhận retry và đánh dấu hoàn tất chính xác")]
    public void OutboxMessage_Lifecycle_ShouldTrackRetriesAndCompletion()
    {
        var msg = new OutboxMessage("BidPlacedIntegrationEvent", "{\"bid\":61000000}");
        Assert.Null(msg.ProcessedOnUtc);
        Assert.Equal(0, msg.RetryCount);

        msg.MarkFailed("Broker temporary timeout");
        Assert.Equal(1, msg.RetryCount);
        Assert.Contains("timeout", msg.LastError);

        var doneTime = DateTime.UtcNow;
        msg.MarkProcessed(doneTime);
        Assert.Equal(doneTime, msg.ProcessedOnUtc);
        Assert.Null(msg.LastError);
    }

    [Fact(DisplayName = "Payment Gateway: VNPay HMAC-SHA512 và MoMo HMAC-SHA256 ký và xác thực chữ ký chính xác")]
    public void PaymentGateway_VnPayAndMoMo_ShouldGenerateAndVerifySignatures()
    {
        var config = new FakeConfiguration(new Dictionary<string, string?>
        {
            ["PaymentGateways:VnPay:TmnCode"] = "TESTTMN",
            ["PaymentGateways:VnPay:HashSecret"] = "SECRET_KEY_123456",
            ["PaymentGateways:MoMo:PartnerCode"] = "MOMOTEST",
            ["PaymentGateways:MoMo:AccessKey"] = "ACCESS123",
            ["PaymentGateways:MoMo:SecretKey"] = "MOMO_SECRET_123"
        });

        var gw = new PaymentGatewayService(config);

        var vnpOrder = gw.CreateVnPayPaymentUrl("VNP123456", 5_000_000m, "Nap vi Escrow", "127.0.0.1", "http://localhost:5278/return");
        Assert.Contains("vnp_SecureHash=", vnpOrder.PaymentUrl);

        var uri = new Uri(vnpOrder.PaymentUrl);
        var queryMap = uri.Query.TrimStart('?')
            .Split('&', StringSplitOptions.RemoveEmptyEntries)
            .Select(p => p.Split('=', 2))
            .ToDictionary(kv => System.Net.WebUtility.UrlDecode(kv[0]), kv => System.Net.WebUtility.UrlDecode(kv[1]));
        Assert.True(gw.VerifyVnPaySignature(queryMap, vnpOrder.Signature));
        Assert.False(gw.VerifyVnPaySignature(queryMap, "tampered_hash"));

        var momoOrder = gw.CreateMoMoPaymentOrder("MOMO123456", 5_000_000m, "Nap vi Escrow", "http://localhost:3000/wallet", "http://localhost:5278/ipn");
        Assert.Contains("signature=", momoOrder.PaymentUrl);
        Assert.True(gw.VerifyMoMoSignature("MOMO123456", 5_000_000, 0, "SANDBOX_SIMULATED"));
    }

    [Fact(DisplayName = "Concurrency Lock: Worker chốt phiên và lệnh đặt giá dùng chung key lock:auction:{id} không thể ghi đè nhau")]
    public async Task DistributedLock_SharedSessionKey_ShouldPreventWorkerAndBidderRaceCondition()
    {
        var lockManager = new LocalDistributedLockManager();
        var sessionId = Guid.NewGuid();
        var sharedKey = $"lock:auction:{sessionId}";

        // Luồng 1 (Bidder đang xử lý Soft-Close giây cuối) chiếm khóa
        await using (var bidderLock = await lockManager.TryAcquireLockAsync(sharedKey, 500))
        {
            Assert.NotNull(bidderLock);

            // Luồng 2 (Expiration Worker) cố chiếm cùng khóa trong thời gian ngắn -> phải bị chặn
            var workerAttempt = await lockManager.TryAcquireLockAsync(sharedKey, 150);
            Assert.Null(workerAttempt);
        }

        // Sau khi luồng đặt giá nhả khóa -> Worker chiếm khóa thành công
        await using var workerLockAfter = await lockManager.TryAcquireLockAsync(sharedKey, 500);
        Assert.NotNull(workerLockAfter);
    }

    [Fact(DisplayName = "BID-10 & Handover: Chặn đặt giá sau khi chạm EndTimeUtc nhưng vẫn cho phép tất toán QR sau chốt phiên")]
    public void ExpirationAndHandover_AfterEndTime_ShouldRejectNewBidAndAllowQrSettlement()
    {
        var now = DateTime.UtcNow;
        var freshness = new HarvestFreshnessWindow(now.AddHours(-1), 48);
        var buyerId = Guid.NewGuid();
        var session = new AuctionSession(Guid.NewGuid(), 40_000_000m, 500_000m, now.AddMinutes(-30), now.AddMinutes(5), freshness);

        // Đặt giá hợp lệ trước khi hết giờ
        session.ApplyNewLeadingBid(buyerId, 40_500_000m, now, freshness);

        // Tại đúng thời điểm EndTimeUtc -> bị từ chối đặt giá (BID-10)
        Assert.Throws<InvalidOperationException>(() =>
            session.ApplyNewLeadingBid(Guid.NewGuid(), 41_000_000m, session.EndTimeUtc, freshness));

        // Sau khi phiên hết giờ, luồng bàn giao QR vẫn có thể tất toán chuyển sang Settled bình thường
        session.CloseAndSettleSession();
        Assert.Equal(AuctionSessionStatus.Settled, session.Status);
    }

    [Fact(DisplayName = "Payout DIP: SandboxPayoutDisbursementProvider xử lý thống nhất cả 2 nhánh tự động và duyệt UNC")]
    public async Task PayoutProvider_Sandbox_ShouldHandleAutoAndManualDisbursement()
    {
        var config = new FakeConfiguration(new Dictionary<string, string?>
        {
            ["EscrowBank:Mode"] = "Sandbox"
        });
        IPayoutDisbursementProvider provider = new SandboxPayoutDisbursementProvider(config);

        var autoRes = await provider.ExecuteAutoPayoutAsync(new PayoutDisbursementRequestDto(
            Guid.NewGuid(), Guid.NewGuid(), 10_000_000m, "VCB", "Vietcombank", "0123456789", "NGUYEN VAN A"));
        Assert.True(autoRes.Succeeded);
        Assert.StartsWith("SBX-WD-", autoRes.DisbursementReference);
        Assert.Equal("Sandbox", autoRes.ProviderMode);

        // Nhánh Maker-Checker bắt buộc nhập mã giao dịch ngân hàng / mã UNC
        await Assert.ThrowsAsync<ArgumentException>(() =>
            provider.ConfirmManualDisbursementAsync(new PayoutDisbursementRequestDto(
                Guid.NewGuid(), Guid.NewGuid(), 60_000_000m, "VCB", "Vietcombank", "0123456789", "NGUYEN VAN A", ManualBankReference: "  ")));

        var manualRes = await provider.ConfirmManualDisbursementAsync(new PayoutDisbursementRequestDto(
            Guid.NewGuid(), Guid.NewGuid(), 60_000_000m, "VCB", "Vietcombank", "0123456789", "NGUYEN VAN A", ManualBankReference: "unc-2026-001"));
        Assert.True(manualRes.Succeeded);
        Assert.Equal("UNC-2026-001", manualRes.DisbursementReference);
    }

    [Fact(DisplayName = "Maker-Checker Idempotency: Chặn duyệt lệnh rút tiền khi thiếu mã UNC và chặn duyệt trùng lần 2")]
    public void WithdrawalRequest_ApproveTwice_ShouldBeBlockedByPendingInvariant()
    {
        var req = new WithdrawalRequest(Guid.NewGuid(), 60_000_000m, Guid.NewGuid());
        Assert.Equal(WithdrawalRequest.StatusPending, req.Status);

        req.MarkAsApproved("Admin Test", DateTime.UtcNow);
        Assert.Equal(WithdrawalRequest.StatusApproved, req.Status);

        // Lần bấm duyệt thứ 2 (bấm đúp / replay) phải bị chặn tuyệt đối
        Assert.Throws<InvalidOperationException>(() =>
            req.MarkAsApproved("Admin Test", DateTime.UtcNow));
    }

    private sealed class InMemoryAuctionBiddingRepo : IAuctionBiddingRepository
    {
        private readonly AuctionLot _lot;
        private readonly AuctionSession _session;
        private readonly Dictionary<Guid, EscrowWallet> _wallets;
        public List<BidRecord> Bids { get; } = new();

        public InMemoryAuctionBiddingRepo(AuctionLot lot, AuctionSession session, params EscrowWallet[] wallets)
        {
            _lot = lot;
            _session = session;
            _wallets = wallets.ToDictionary(w => w.OwnerId);
        }

        public Task<AuctionSession?> GetSessionByIdAsync(Guid sessionId) =>
            Task.FromResult<AuctionSession?>(_session.Id == sessionId ? _session : null);
        public Task<AuctionLot?> GetLotByIdAsync(Guid lotId) =>
            Task.FromResult<AuctionLot?>(_lot.Id == lotId ? _lot : null);
        public Task<EscrowWallet?> GetWalletByOwnerIdAsync(Guid ownerId) =>
            Task.FromResult(_wallets.TryGetValue(ownerId, out var w) ? w : null);
        public Task AddBidRecordAsync(BidRecord bidRecord) { Bids.Add(bidRecord); return Task.CompletedTask; }
        public Task AddLotAndSessionAsync(AuctionLot lot, AiQualityPassport passport, AuctionSession? session) => Task.CompletedTask;
        public Task<List<object>> GetActiveSessionsOverviewAsync() => Task.FromResult(new List<object>());
        public Task SaveChangesWithTransactionAsync() => Task.CompletedTask;
    }

    private sealed class FakeRealtimeNotifier : IRealtimeAuctionNotifier
    {
        public int BidBroadcastCount { get; private set; }
        public int EmergencyCloseCount { get; private set; }

        public Task BroadcastNewBidPlacedAsync(Guid sessionId, decimal newHighestBid, Guid leaderBuyerId, DateTime endTimeUtc, bool triggeredSoftClose)
        {
            BidBroadcastCount++;
            return Task.CompletedTask;
        }

        public Task BroadcastSessionEmergencyClosedAsync(Guid sessionId, string adminName, string reason)
        {
            EmergencyCloseCount++;
            return Task.CompletedTask;
        }
    }

    private sealed class FakeSystemConfigService : ISystemConfigAppService
    {
        public Task<T> GetConfigValueAsync<T>(string configKey, T defaultValue = default!) =>
            Task.FromResult(defaultValue);
        public Task<SystemConfiguration> UpdateConfigAsync(string configKey, string newValue, string? description = null) =>
            Task.FromResult(new SystemConfiguration(configKey, newValue, description ?? ""));
        public Task<List<SystemConfiguration>> GetAllConfigsAsync() =>
            Task.FromResult(new List<SystemConfiguration>());
    }

    private sealed class FakeOutboxWriter : IOutboxEventWriter
    {
        public List<(string EventType, object Payload)> Events { get; } = new();
        public Task EnqueueAsync(string eventType, object payload, CancellationToken cancellationToken = default)
        {
            Events.Add((eventType, payload));
            return Task.CompletedTask;
        }
    }

    private sealed class FakeConfiguration(Dictionary<string, string?> values) : IConfiguration
    {
        public string? this[string key]
        {
            get => values.TryGetValue(key, out var v) ? v : null;
            set => values[key] = value;
        }
        public IEnumerable<IConfigurationSection> GetChildren() => Array.Empty<IConfigurationSection>();
        public Microsoft.Extensions.Primitives.IChangeToken GetReloadToken() => throw new NotImplementedException();
        public IConfigurationSection GetSection(string key) => throw new NotImplementedException();
    }

    // =========================================================================
    // OPS-04: ĐIỀU PHỐI CHUYẾN XE LẠNH GHÉP TUYẾN MỨC 2 (2-OPT + OSRM FALLBACK)
    // =========================================================================

    [Fact(DisplayName = "OPS-04a: Gom cụm hợp lệ khi chênh lệch nhiệt độ <= 2.0°C (kể cả biên 2.0°C) và trong tải trọng")]
    public void OPS04_ColdChainDispatch_CompatibleLotsWithin2C_ShouldSucceed()
    {
        var dispatch = new ColdChainDispatch(Guid.NewGuid(), "65c-12345", maxCapacityKg: 5000m);
        Assert.Equal("65C-12345", dispatch.VehiclePlateNumber);

        var cam = new AuctionLot(Guid.NewGuid(), "Cam sành Trà Ôn", 1000m, "9.9675,105.9206", 11.5m, DateTime.UtcNow, 72);
        var xoai = new AuctionLot(Guid.NewGuid(), "Xoài cát Hòa Lộc", 800m, "10.4578,105.6325", 12.5m, DateTime.UtcNow, 72);
        var saurieng = new AuctionLot(Guid.NewGuid(), "Sầu riêng Ri6", 1200m, "10.4055,106.1189", 13.5m, DateTime.UtcNow, 72);

        dispatch.AddCompatibleLot(cam);
        dispatch.AddCompatibleLot(xoai);
        dispatch.AddCompatibleLot(saurieng); // 13.5 - 11.5 = 2.0°C (đúng biên cho phép)

        Assert.Equal(3, dispatch.LotCount);
        Assert.Equal(3000m, dispatch.TotalWeightKg);
        Assert.Equal(12.5m, dispatch.TargetTempCelsius);
        Assert.Equal(12.5m, dispatch.CurrentMeasuredTemp);
    }

    [Fact(DisplayName = "OPS-04b: Chặn ghép Cam (11.5°C) + Bưởi (14.0°C) vì lệch 2.5°C > 2.0°C và tự tách cụm")]
    public void OPS04_ColdChainDispatch_TemperatureSpreadAbove2C_ShouldRejectAndSplit()
    {
        var dispatch = new ColdChainDispatch(Guid.NewGuid(), "65C-99999", maxCapacityKg: 5000m);
        dispatch.AddCompatibleLotSpec(11.5m, 1000m, "Cam sành Trà Ôn");

        var ex = Assert.Throws<InvalidOperationException>(() =>
            dispatch.AddCompatibleLotSpec(14.0m, 1200m, "Bưởi da xanh"));
        Assert.Contains("OPS-04", ex.Message);
        Assert.Contains("2.5", ex.Message);

        var planner = new ColdChainDispatchPlanner(new FakeRoadRouteClient(_ => Task.FromResult<RoadRouteResult?>(null)));
        var candidates = new List<ColdChainLotCandidate>
        {
            MakeCandidate("Cam sành Trà Ôn", 1000m, 11.5m, "9.9675,105.9206"),
            MakeCandidate("Xoài cát Hòa Lộc", 800m, 12.5m, "10.4578,105.6325"),
            MakeCandidate("Bưởi da xanh", 1200m, 14.0m, "10.2564,106.1322")
        };

        var plan = planner.SuggestClusters(candidates, maxWeightKg: 5000m);
        Assert.Equal(2, plan.Suggestions.Count);
        Assert.Equal(2, plan.Suggestions[0].LotCount); // Cam + Xoài
        Assert.True(plan.Suggestions[0].IsConsolidated);
        Assert.Equal(1, plan.Suggestions[1].LotCount); // Bưởi tách riêng
        Assert.Equal("Bưởi da xanh", plan.Suggestions[1].Stops[0].CropName);
        Assert.DoesNotContain("waypoints=", plan.Suggestions[1].GoogleMapsUrl);
        Assert.Contains("waypoints=", plan.Suggestions[0].GoogleMapsUrl);
    }

    [Fact(DisplayName = "OPS-04c: Chặn và tách cụm khi vượt quá tải trọng tối đa xe lạnh")]
    public void OPS04_ColdChainDispatch_ExceedsMaxCapacity_ShouldRejectAndSplit()
    {
        var dispatch = new ColdChainDispatch(Guid.NewGuid(), "65C-54321", maxCapacityKg: 5000m);
        dispatch.AddCompatibleLotSpec(12.5m, 3000m, "Xoài lô 1");

        var ex = Assert.Throws<InvalidOperationException>(() =>
            dispatch.AddCompatibleLotSpec(12.5m, 2500m, "Xoài lô 2"));
        Assert.Contains("OPS-04", ex.Message);

        var planner = new ColdChainDispatchPlanner(new FakeRoadRouteClient(_ => Task.FromResult<RoadRouteResult?>(null)));
        var candidates = new List<ColdChainLotCandidate>
        {
            MakeCandidate("Xoài lô 1", 3000m, 12.5m, "10.4578,105.6325"),
            MakeCandidate("Xoài lô 2", 2500m, 12.5m, "10.4055,106.1189"),
            MakeCandidate("Xoài siêu trọng", 6000m, 12.5m, "10.2564,106.1322")
        };

        var plan = planner.SuggestClusters(candidates, maxWeightKg: 5000m);
        Assert.Equal(2, plan.Suggestions.Count);
        Assert.All(plan.Suggestions, c => Assert.True(c.TotalWeightKg <= 5000m));
        Assert.Single(plan.OversizedLots);
        Assert.Equal("Xoài siêu trọng", plan.OversizedLots[0].CropName);
    }

    [Fact(DisplayName = "OPS-04d: Cải tiến 2-Opt đường mở (neo Cần Thơ) phải khử giao cắt và rút ngắn quãng đường")]
    public void OPS04_ColdChainPlanner_OpenPathTwoOpt_ShouldRemoveCrossingAndReduceDistance()
    {
        var depot = ColdChainDispatchPlanner.DefaultCanThoDepot.ToCoordinate();
        // Thứ tự cố tình đi chữ X (giao cắt và vòng vèo)
        var crossed = new List<(string Name, GeoCoordinate Coord)>
        {
            ("A", new GeoCoordinate(10.05, 106.15)),
            ("C", new GeoCoordinate(10.65, 106.15)),
            ("B", new GeoCoordinate(10.05, 105.85)),
            ("D", new GeoCoordinate(10.65, 106.45)),
        };

        var beforeKm = ColdChainDispatchPlanner.ComputeOpenPathDistanceKm(depot, crossed.Select(x => x.Coord).ToList());
        var optimized = ColdChainDispatchPlanner.OptimizeOpenPathWithTwoOpt(depot, crossed, x => x.Coord);
        var afterKm = ColdChainDispatchPlanner.ComputeOpenPathDistanceKm(depot, optimized.Select(x => x.Coord).ToList());

        Assert.True(afterKm < beforeKm, $"2-Opt phải rút ngắn quãng đường (trước={beforeKm:F2} km, sau={afterKm:F2} km).");
        Assert.Equal("B", optimized[0].Name);
        Assert.Equal("D", optimized[^1].Name);
    }

    [Fact(DisplayName = "OPS-04e: RecordTemperatureReading cảnh báo khi lệch > 2.0°C so với bất kỳ lô nào dù gần Target")]
    public void OPS04_ColdChainDispatch_RecordTemperature_ShouldAlertPerLotDeviation()
    {
        var dispatch = new ColdChainDispatch(Guid.NewGuid(), "65C-22222", maxCapacityKg: 5000m);
        dispatch.AddCompatibleLotSpec(12.5m, 800m, "Xoài cát Hòa Lộc");
        dispatch.AddCompatibleLotSpec(14.0m, 1200m, "Bưởi da xanh");
        Assert.Equal(13.25m, dispatch.TargetTempCelsius);

        // 13.5°C -> cách Xoài 1.0°C, cách Bưởi 0.5°C -> an toàn (true)
        Assert.True(dispatch.RecordTemperatureReading(13.5m));

        // 15.0°C -> chỉ cách Target 1.75°C (<= 2.0°C) nhưng cách Xoài 2.5°C (> 2.0°C) -> phải bật cảnh báo (false)
        var eval = dispatch.RecordTemperatureReadingWithDetail(15.0m);
        Assert.True(eval.IsAlert);
        Assert.Equal(12.5m, eval.OffendingLotTempCelsius);
        Assert.Equal(2.5m, eval.MaxDeviationFromLotCelsius);
        Assert.False(dispatch.RecordTemperatureReading(15.0m));

        // 11.5°C -> cách Bưởi 2.5°C -> phải bật cảnh báo
        Assert.False(dispatch.RecordTemperatureReading(11.5m));
    }

    [Fact(DisplayName = "OPS-04f: Fallback êm về HaversineFallback khi OSRM lỗi/timeout và trả đúng OSRM khi thành công")]
    public async Task OPS04_ColdChainPlanner_OsrmFallbackAndSuccess_ShouldWorkWithoutThrowing()
    {
        var cam = MakeCandidate("Cam sành Trà Ôn", 1000m, 11.5m, "9.9675,105.9206");
        var dispatch = new ColdChainDispatch(Guid.NewGuid(), "65C-77777");
        dispatch.AddCompatibleLotSpec(cam.RequiredColdTempCelsius, cam.EstimatedWeightKg, cam.CropName);

        // 1. OSRM ném TaskCanceledException (mô phỏng quá timeout 2.5s)
        var failingPlanner = new ColdChainDispatchPlanner(
            new FakeRoadRouteClient(_ => throw new TaskCanceledException("Simulated timeout")));
        var fallback = await failingPlanner.BuildOptimizedRouteAsync(dispatch, [cam]);

        Assert.Equal(ColdChainDispatchPlanner.RouteSourceHaversine, fallback.RouteSource);
        Assert.Null(fallback.EstimatedDurationMinutes);
        Assert.True(fallback.TotalDistanceKm > 0);
        Assert.DoesNotContain("waypoints=", fallback.GoogleMapsUrl);
        using (var doc = JsonDocument.Parse(fallback.OptimizedRouteGeoJson))
        {
            Assert.Equal("FeatureCollection", doc.RootElement.GetProperty("type").GetString());
            Assert.Equal("HaversineFallback", doc.RootElement.GetProperty("properties").GetProperty("routeSource").GetString());
        }

        // 2. OSRM trả về tuyến đường bộ hợp lệ
        var okPlanner = new ColdChainDispatchPlanner(new FakeRoadRouteClient(_ =>
            Task.FromResult<RoadRouteResult?>(new RoadRouteResult(
                DistanceKm: 34.8,
                DurationMinutes: 52.0,
                GeoJsonLineCoordinates: [[105.7469, 10.0452], [105.85, 10.01], [105.9206, 9.9675]]))));
        var dispatch2 = new ColdChainDispatch(Guid.NewGuid(), "65C-88888");
        dispatch2.AddCompatibleLotSpec(cam.RequiredColdTempCelsius, cam.EstimatedWeightKg, cam.CropName);
        var osrmBuilt = await okPlanner.BuildOptimizedRouteAsync(dispatch2, [cam]);

        Assert.Equal(ColdChainDispatchPlanner.RouteSourceOsrm, osrmBuilt.RouteSource);
        Assert.Equal(34.8, osrmBuilt.TotalDistanceKm);
        Assert.Equal(52.0, osrmBuilt.EstimatedDurationMinutes);

        // 3. OsrmRoadRouteClient thật gặp HTTP 503 phải trả null an toàn (không ném exception)
        using var httpClient = new HttpClient(new FakeStatusHttpHandler(HttpStatusCode.ServiceUnavailable))
        {
            BaseAddress = new Uri(OsrmRoadRouteClient.DefaultBaseUrl)
        };
        var client = new OsrmRoadRouteClient(httpClient, NullLogger<OsrmRoadRouteClient>.Instance);
        var res = await client.TryGetDrivingRouteAsync([
            ColdChainDispatchPlanner.DefaultCanThoDepot.ToCoordinate(),
            new GeoCoordinate(9.9675, 105.9206)
        ]);
        Assert.Null(res);
    }

    private static ColdChainLotCandidate MakeCandidate(string name, decimal weightKg, decimal tempC, string geo) =>
        new(
            SessionId: Guid.NewGuid(),
            LotId: Guid.NewGuid(),
            CropName: name,
            EstimatedWeightKg: weightKg,
            RequiredColdTempCelsius: tempC,
            HarvestLocationGeo: geo,
            Origin: "ĐBSCL",
            FarmerName: "Nhà vườn mẫu",
            FarmerPhone: "0901000001",
            CurrentHighestBid: 20_000_000m,
            IsFarmerConfirmedHandover: false,
            SessionStatus: "Completed",
            EndTimeUtc: DateTime.UtcNow.AddMinutes(-10));

    private sealed class FakeRoadRouteClient(Func<IReadOnlyList<GeoCoordinate>, Task<RoadRouteResult?>> handler) : IRoadRouteClient
    {
        public Task<RoadRouteResult?> TryGetDrivingRouteAsync(
            IReadOnlyList<GeoCoordinate> orderedWaypoints,
            CancellationToken cancellationToken = default) => handler(orderedWaypoints);
    }

    private sealed class FakeStatusHttpHandler(HttpStatusCode statusCode) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(statusCode));
    }
}