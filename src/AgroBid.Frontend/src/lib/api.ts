import { API_BASE } from "./format";

export type UserRole = "Farmer" | "Buyer" | "Logistics" | "Admin";

export interface UserProfile {
  id: string;
  fullName: string;
  phoneNumber: string;
  email: string;
  role: UserRole | string;
  reputationScore: number;
}

export interface AuthResponse extends UserProfile {
  accessToken: string;
}

export interface AdminUserRow extends UserProfile {
  isKycVerified: boolean;
  createdAtUtc: string;
}

export interface WalletBalance {
  ownerId: string;
  availableBalance: number;
  lockedBalance: number;
}

export interface PendingReviewLot {
  lotId: string;
  cropName: string;
  estimatedWeightKg: number;
  requiredColdTempCelsius: number;
  assignedGrade: string;
  confidenceScore: number;
  uniformityRatio: number;
  defectRate: number;
  boundingBoxImageUrl?: string;
  suggestedFloorPrice: number;
  createdAtUtc: string;
  uploadedImages?: string[];
  customOrigin?: string | null;
}

export interface ActiveSession {
  sessionId: string;
  lotId: string;
  cropName: string;
  estimatedWeightKg: number;
  requiredColdTempCelsius?: number;
  floorPrice: number;
  minStepPrice: number;
  currentHighestBid: number;
  leaderBuyerId: string | null;
  aiGrade: string;
  aiConfidenceScore: number;
  uniformityRatio?: number;
  defectRate?: number;
  boundingBoxImageUrl?: string;
  endTimeUtc: string;
  softCloseExtensionCount: number;
  status: string;
  bidCount: number;
  uploadedImages?: string[];
  customOrigin?: string | null;
}

export interface BidHistoryItem {
  id: string;
  sessionId: string;
  buyerId: string;
  buyerName: string;
  bidAmount: number;
  lockedDepositAmount: number;
  triggeredSoftClose: boolean;
  placedAtUtc: string;
}

export interface SessionDetail extends ActiveSession {
  farmerId?: string;
  harvestLocationGeo?: string;
  safeExpirationUtc?: string;
  leaderBuyerName?: string | null;
  suggestedFloorPrice?: number;
  startTimeUtc?: string;
  serverTimeUtc?: string;
  bidHistory: BidHistoryItem[];
}

export interface PlaceBidResponse {
  sessionId: string;
  newHighestBid: number;
  leaderBuyerId: string;
  lockedDeposit: number;
  endTimeUtc: string;
  triggeredSoftClose: boolean;
  message: string;
}

export interface AdminDashboardStats {
  activeSessions: number;
  awaitingHandoverSessions?: number;
  settledSessions: number;
  cancelledSessions: number;
  pendingReviewLots: number;
  pendingWithdrawals: number;
  totalUsers: number;
  supportThreads: number;
  generatedAtUtc: string;
}

export interface AdminSessionRow {
  sessionId: string;
  lotId: string;
  cropName: string;
  estimatedWeightKg: number;
  floorPrice: number;
  currentHighestBid: number;
  currentLeaderBuyerId: string | null;
  leaderBuyerName: string | null;
  status: string;
  endTimeUtc: string;
  softCloseExtensionCount: number;
}

export interface SystemConfigItem {
  configKey: string;
  configValue: string;
  description: string;
  lastUpdatedUtc: string;
}

export interface WithdrawalRequestItem {
  id: string;
  walletId: string;
  ownerId?: string;
  ownerFullName?: string;
  ownerPhone?: string;
  amount: number;
  linkedBankAccountId: string;
  bankCode?: string;
  bankName?: string;
  accountNumber?: string;
  accountHolderName?: string;
  status: string;
  requestedAtUtc: string;
  processedByAdmin?: string | null;
  processedAtUtc?: string | null;
  adminNote?: string | null;
  disbursementReference?: string | null;
  payoutTransferContent?: string | null;
  payoutVietQrUrl?: string | null;
  payoutMode?: string | null;
}

export interface CropReferencePrice {
  id: number;
  cropCode: string;
  cropName: string;
  growingRegion: string;
  qualitySpec: string;
  minPricePerKg: number;
  maxPricePerKg: number;
  requiredColdTempCelsius: number;
  harvestSeasonInfo: string;
  cooperativeSource: string;
  imageUrl: string;
  updatedByAdmin: string;
  updatedAtUtc: string;
}

export interface SupportThreadSummary {
  threadId: string;
  customerName: string;
  customerPhone: string;
  lastMessage: string;
  lastUpdatedAtUtc: string;
  totalMessages: number;
}

export interface SupportMessageItem {
  id: string;
  threadId: string;
  customerName: string;
  customerPhone: string;
  senderRole: string;
  messageText: string;
  createdAtUtc: string;
}

export interface SingleImageAiReport {
  index: number;
  fileName: string;
  resolution: string;
  isNonAgricultural: boolean;
  isDamagedFruit: boolean;
  detectedCropKey: string;
  detectedCropName: string;
  qualityStatusLabel: string;
  confidenceScore: number;
  uniformityRatio: number;
  defectRate: number;
  healthyScore: number;
  minorBlemishScore: number;
  severeDamageScore: number;
  probabilities: Record<string, number>;
  extractedSigns: string[];
  boundingBoxImageUrl?: string | null;
  annotatedImageDataUrl?: string | null;
  detectedFruitCount?: number;
  sharpnessScore?: number;
}

export interface BatchInspectResponse {
  engineUsed: string;
  totalImages: number;
  damagedCount: number;
  dominantCropKey: string;
  detectedCropFullName: string;
  suggestedOrigin: string;
  suggestedColdTemp: number;
  unitPriceFloor: number;
  confidenceScore: number;
  uniformityRatio: number;
  defectRate: number;
  assignedGrade: string;
  routingStatus: string;
  routingBadge: string;
  explanation: string;
  imageReports: SingleImageAiReport[];
  primaryBoundingBoxImageUrl?: string | null;
  primaryAnnotatedImageDataUrl?: string | null;
  inspectionTicketId?: string | null;
  inspectionTicketExpiresAtUtc?: string | null;
}

export interface FarmerLotItem {
  lotId: string;
  cropName: string;
  estimatedWeightKg: number;
  requiredColdTempCelsius: number;
  lotStatus: string;
  assignedGrade: string;
  confidenceScore: number;
  uniformityRatio: number;
  defectRate: number;
  suggestedFloorPrice: number;
  boundingBoxImageUrl: string;
  createdAtUtc: string;
  sessionId: string | null;
  currentHighestBid: number | null;
  sessionStatus: string | null;
  endTimeUtc: string | null;
  leaderBuyerId: string | null;
  handoverQrCode: string | null;
  isFarmerConfirmedHandover: boolean;
  handoverQrExpiresAtUtc?: string | null;
  handoverSettledAtUtc: string | null;
  uploadedImages: string[];
  customOrigin: string | null;
}

export interface BuyerBidSummaryItem {
  sessionId: string;
  lotId: string;
  cropName: string;
  estimatedWeightKg: number;
  floorPrice: number;
  currentHighestBid: number;
  myHighestBid: number;
  myBidCount: number;
  isLeading: boolean;
  status: string;
  endTimeUtc: string;
  lastBidAtUtc: string;
}

export interface LogisticsDispatchItem {
  sessionId: string;
  lotId: string;
  cropName: string;
  estimatedWeightKg: number;
  harvestLocationGeo: string;
  requiredColdTempCelsius: number;
  currentHighestBid: number;
  sessionStatus: string;
  endTimeUtc: string;
  farmerName: string;
  farmerPhone: string;
  buyerName: string;
  buyerPhone: string;
  isFarmerConfirmedHandover: boolean;
  confirmedAtUtc: string | null;
  settledAtUtc: string | null;
  settlementScenario: string | null;
  dispatchId: string | null;
  dispatchStatus: string | null;
  vehiclePlateNumber: string | null;
  isAssignedToMe: boolean;
  isAssignedToOther: boolean;
  origin: string;
}

export interface ColdChainDepotInfo {
  name: string;
  lat: number;
  lng: number;
}

export interface PlannedRouteStop {
  stopOrder: number;
  sessionId: string;
  lotId: string;
  cropName: string;
  origin: string;
  farmerName: string;
  farmerPhone: string;
  estimatedWeightKg: number;
  requiredColdTempCelsius: number;
  lat: number;
  lng: number;
  legDistanceKm: number;
  isFarmerConfirmedHandover: boolean;
}

export interface ColdChainClusterSuggestion {
  clusterIndex: number;
  isConsolidated: boolean;
  lotCount: number;
  totalWeightKg: number;
  minRequiredTempCelsius: number;
  maxRequiredTempCelsius: number;
  targetTempCelsius: number;
  tempSpreadCelsius: number;
  estimatedHaversineKm: number;
  routeSource: string;
  googleMapsUrl: string;
  stops: PlannedRouteStop[];
}

export interface ColdChainSuggestionPlan {
  depot: ColdChainDepotInfo;
  maxWeightKg: number;
  maxTemperatureSpreadCelsius: number;
  routeSource: string;
  totalEligibleLots: number;
  suggestions: ColdChainClusterSuggestion[];
  oversizedLots: Array<{
    lotId: string;
    sessionId: string;
    cropName: string;
    estimatedWeightKg: number;
    requiredColdTempCelsius: number;
    origin: string;
  }>;
}

export interface ColdChainTemperatureLogEntry {
  tempCelsius: number;
  recordedAtUtc: string;
  isAlert: boolean;
  note: string | null;
}

export interface ColdChainTripStop extends PlannedRouteStop {
  currentHighestBid: number;
  sessionStatus: string;
  settledAtUtc: string | null;
  settlementScenario: string | null;
  isSettled: boolean;
}

export interface ColdChainTripItem {
  id: string;
  logisticsProviderId: string;
  vehiclePlateNumber: string;
  targetTempCelsius: number;
  currentMeasuredTemp: number;
  dispatchStatus: "Scheduled" | "InTransit" | "Completed" | string;
  createdAtUtc: string;
  routeSource: "OSRM" | "HaversineFallback" | string;
  fallbackReason: string | null;
  depot: ColdChainDepotInfo;
  totalDistanceKm: number;
  haversineDistanceKm: number;
  estimatedDurationMinutes: number | null;
  maxCapacityKg: number;
  totalWeightKg: number;
  minRequiredTempCelsius: number;
  maxRequiredTempCelsius: number;
  tempSpreadCelsius: number;
  googleMapsUrl: string;
  tempAlert: boolean;
  tempAlertMessage: string | null;
  lastTempRecordedAtUtc: string | null;
  tempLogs: ColdChainTemperatureLogEntry[];
  totalLotCount: number;
  settledLotCount: number;
  readyQrLotCount: number;
  canCancel: boolean;
  canStartTransit: boolean;
  stops: ColdChainTripStop[];
  optimizedRouteGeoJson: string | null;
}

export interface SystemStatusReport {
  database: string;
  distributedLock: string;
  redisConnected: boolean;
  rabbitMqConnected: boolean;
  outboxMode: string;
  outboxPending: number;
  outboxProcessed: number;
  aiServiceHealthy: boolean;
  aiServiceHealthRaw: string;
  checkedAtUtc: string;
}

const TOKEN_STORAGE_KEY = "agrobid_access_token";

export function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredAccessToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
  else localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { message: text };
  }

  if (!res.ok) {
    const errObj = parsed as {
      error?: string;
      Error?: string;
      message?: string;
      detail?: string;
    } | null;
    if (res.status === 401) {
      throw new ApiError(
        401,
        errObj?.error || "Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập."
      );
    }
    if (res.status === 403) {
      throw new ApiError(
        403,
        errObj?.error || "Tài khoản của bạn không có quyền thực hiện thao tác này."
      );
    }
    throw new ApiError(
      res.status,
      errObj?.error ||
        errObj?.Error ||
        errObj?.message ||
        errObj?.detail ||
        `Lỗi hệ thống (HTTP ${res.status})`
    );
  }
  return parsed as T;
}

export const agrobidApi = {
  // Authentication
  login: (phoneNumber: string, password: string) =>
    apiFetch<AuthResponse>("/api/v1/sessions/auth/login", {
      method: "POST",
      body: JSON.stringify({ phoneNumber, password }),
    }),
  register: (payload: {
    fullName: string;
    phoneNumber: string;
    email: string;
    password: string;
    role: "Farmer" | "Buyer" | "Logistics";
  }) =>
    apiFetch<AuthResponse>("/api/v1/sessions/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getMe: () => apiFetch<UserProfile>("/api/v1/sessions/auth/me"),
  getWallet: (userId: string) =>
    apiFetch<WalletBalance>(`/api/v1/sessions/wallet/${userId}`),

  // Public Marketplace & Live Sessions
  getActiveSessions: () => apiFetch<ActiveSession[]>("/api/v1/sessions/active"),
  getSessionDetail: (sessionId: string) =>
    apiFetch<SessionDetail>(`/api/v1/sessions/${sessionId}`),

  // Buyer APIs
  placeBid: (sessionId: string, payload: { bidAmount: number; buyerId?: string; role?: string }) =>
    apiFetch<PlaceBidResponse>(`/api/v1/sessions/${sessionId}/bids`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getMyBids: () => apiFetch<BuyerBidSummaryItem[]>("/api/v1/sessions/my-bids"),

  // Farmer APIs
  inspectBatch: (payload: {
    images: Array<{
      fileName: string;
      resolution: string;
      base64DataUrl: string;
      rgbGrid64Base64: string;
    }>;
  }) =>
    apiFetch<BatchInspectResponse>("/api/v1/sessions/inspect-batch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createLotWithAi: (payload: {
    inspectionTicketId: string;
    estimatedWeightKg: number;
    requiredColdTempCelsius: number;
    auctionDurationMinutes?: number;
    imageFileName?: string;
    uploadedImages?: string[];
    customOrigin?: string;
  }) =>
    apiFetch<{
      lotId: string;
      sessionId: string | null;
      lotStatus: string;
      cropName?: string;
      inspectionTicketId?: string;
    }>(
      "/api/v1/sessions/create-with-ai",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  getMyLots: () => apiFetch<FarmerLotItem[]>("/api/v1/sessions/my-lots"),
  farmerConfirmHandover: (sessionId: string) =>
    apiFetch<{
      sessionId: string;
      lotId: string;
      qrCode: string;
      isFarmerConfirmed: boolean;
      confirmedAtUtc: string;
      expiresAtUtc?: string;
      message: string;
    }>(`/api/v1/sessions/${sessionId}/farmer-confirm-handover`, {
      method: "POST",
    }),

  // Logistics APIs
  getLogisticsDispatch: () =>
    apiFetch<LogisticsDispatchItem[]>("/api/v1/sessions/logistics-dispatch"),
  getColdChainSuggestions: (maxWeightKg = 5000) =>
    apiFetch<ColdChainSuggestionPlan>(
      `/api/v1/sessions/logistics-dispatch/suggestions?maxWeightKg=${encodeURIComponent(String(maxWeightKg))}`
    ),
  getColdChainTrips: () =>
    apiFetch<ColdChainTripItem[]>("/api/v1/sessions/logistics-dispatch/trips"),
  createColdChainTrip: (payload: {
    lotIds: string[];
    vehiclePlateNumber: string;
    maxWeightKg?: number;
    initialTempCelsius?: number | null;
  }) =>
    apiFetch<ColdChainTripItem>("/api/v1/sessions/logistics-dispatch/trips", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateColdChainTripStatus: (tripId: string, status: "InTransit") =>
    apiFetch<ColdChainTripItem>(
      `/api/v1/sessions/logistics-dispatch/trips/${tripId}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }
    ),
  recordColdChainTemperature: (
    tripId: string,
    payload: { temperatureCelsius: number; note?: string }
  ) =>
    apiFetch<{
      evaluation: {
        recordedTempCelsius: number;
        targetTempCelsius: number;
        isAlert: boolean;
        maxDeviationFromLotCelsius: number;
        offendingLotTempCelsius: number | null;
        warningMessage: string | null;
      };
      trip: ColdChainTripItem;
    }>(`/api/v1/sessions/logistics-dispatch/trips/${tripId}/temperature`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteColdChainTrip: (tripId: string) =>
    apiFetch<{ tripId: string; releasedLotCount: number; message: string }>(
      `/api/v1/sessions/logistics-dispatch/trips/${tripId}`,
      { method: "DELETE" }
    ),
  settleQrHandover: (
    sessionId: string,
    payload: {
      verificationScenario: "STANDARD_ACCEPT" | "BUYER_DEFAULT" | "FARMER_BREACH";
      qrCode: string;
      isRemaining90PercentPaid: boolean;
    }
  ) =>
    apiFetch<{
      sessionId: string;
      scenarioApplied: string;
      finalPrice: number;
      depositProcessed: number;
      summaryMessage: string;
      dispatchId?: string | null;
      dispatchStatus?: string | null;
    }>(`/api/v1/sessions/${sessionId}/settle-qr`, {
      method: "POST",
      body: JSON.stringify({ ...payload, isFarmerConfirmed: true }),
    }),

  // Admin APIs
  getAdminDashboardStats: () =>
    apiFetch<AdminDashboardStats>("/api/v1/admin/dashboard-stats"),
  getAdminSessions: () =>
    apiFetch<AdminSessionRow[]>("/api/v1/admin/sessions"),
  getAdminUsers: () => apiFetch<AdminUserRow[]>("/api/v1/sessions/users"),
  getPendingReviewLots: () =>
    apiFetch<PendingReviewLot[]>("/api/v1/sessions/pending-review"),
  approvePendingLot: (lotId: string) =>
    apiFetch<{ lotId: string; sessionId: string; message: string }>(
      `/api/v1/sessions/approve-review/${lotId}`,
      { method: "POST" }
    ),
  rejectPendingLot: (lotId: string) =>
    apiFetch<{ message: string }>(`/api/v1/sessions/reject-review/${lotId}`, {
      method: "POST",
    }),
  getConfigs: () => apiFetch<SystemConfigItem[]>("/api/v1/admin/configs"),
  updateConfig: (configKey: string, configValue: string, description?: string) =>
    apiFetch<{ message: string }>(`/api/v1/admin/configs/${configKey}`, {
      method: "PUT",
      body: JSON.stringify({ configValue, description }),
    }),
  getPendingWithdrawals: () =>
    apiFetch<WithdrawalRequestItem[]>("/api/v1/admin/withdrawals/pending"),
  approveWithdrawal: (id: string, disbursementReference: string) =>
    apiFetch<{
      withdrawalId: string;
      status: string;
      disbursementReference: string;
      providerMode: string;
      message: string;
    }>(`/api/v1/admin/withdrawals/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ disbursementReference }),
    }),
  rejectWithdrawal: (id: string, reason: string) =>
    apiFetch<{ message: string }>(`/api/v1/admin/withdrawals/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  forceCancelSession: (sessionId: string, reason: string) =>
    apiFetch<{ message: string }>(
      `/api/v1/admin/sessions/${sessionId}/force-cancel`,
      {
        method: "POST",
        body: JSON.stringify({ reason }),
      }
    ),
  getSystemStatus: () =>
    apiFetch<SystemStatusReport>("/api/v1/admin/system-status"),

  // Market Reference Prices & Support Chat
  getReferencePrices: () =>
    apiFetch<CropReferencePrice[]>("/api/v1/market-support/reference-prices"),
  updateReferencePrice: (
    id: number,
    payload: {
      adminPhone: string;
      qualitySpec: string;
      minPricePerKg: number;
      maxPricePerKg: number;
      requiredColdTempCelsius: number;
      harvestSeasonInfo: string;
      cooperativeSource: string;
      imageUrl?: string;
    }
  ) =>
    apiFetch<{ message: string }>(`/api/v1/market-support/reference-prices/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  askChatbotAuto: (questionText: string, selectedPresetKey?: string) =>
    apiFetch<{ replyHtml: string; timestamp: string }>(
      "/api/v1/market-support/chat/auto-ask",
      {
        method: "POST",
        body: JSON.stringify({ questionText, selectedPresetKey }),
      }
    ),
  sendDirectSupport: (
    payload: {
      threadId: string;
      customerName: string;
      customerPhone: string;
      senderRole: "Customer" | "Admin";
      messageText: string;
      threadToken?: string | null;
    },
    threadToken?: string | null
  ) =>
    apiFetch<SupportMessageItem & { threadToken?: string | null }>(
      "/api/v1/market-support/chat/send",
      {
        method: "POST",
        headers:
          threadToken || payload.threadToken
            ? { "X-Support-Thread-Token": (threadToken || payload.threadToken)! }
            : undefined,
        body: JSON.stringify(payload),
      }
    ),
  getSupportMessages: (threadId: string, threadToken?: string | null) =>
    apiFetch<SupportMessageItem[]>(
      `/api/v1/market-support/chat/messages/${encodeURIComponent(threadId)}`,
      {
        headers: threadToken
          ? { "X-Support-Thread-Token": threadToken }
          : undefined,
      }
    ),
  getSupportThreads: () =>
    apiFetch<SupportThreadSummary[]>("/api/v1/market-support/chat/threads"),

  // Wallet & Payment Gateways (Buyer & Farmer)
  getWalletOverview: (userId: string) =>
    apiFetch<{
      ownerId: string;
      availableBalance: number;
      lockedBalance: number;
      escrowReceivingBank: {
        bankId: string;
        bankBin?: string;
        bankName: string;
        accountNo: string;
        accountName: string;
        mode?: string;
      };
      linkedBankAccounts: Array<{
        id: string;
        bankCode: string;
        bankName: string;
        accountNumber: string;
        accountHolderName: string;
        isDefault: boolean;
      }>;
      transactions: Array<{
        id: string;
        transactionCode: string;
        txType: string;
        amount: number;
        bankName: string;
        accountNumber: string;
        accountHolderName: string;
        transferContent: string;
        status: string;
        createdAtUtc: string;
      }>;
    }>(`/api/v1/wallet-payment/${userId}/overview`),
  addBankAccount: (
    userId: string,
    payload: {
      bankCode: string;
      bankName: string;
      accountNumber: string;
      accountHolderName: string;
      isDefault?: boolean;
    }
  ) =>
    apiFetch<{ id: string; message: string }>(
      `/api/v1/wallet-payment/${userId}/bank-accounts`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  deleteBankAccount: (userId: string, accountId: string) =>
    apiFetch<{ message: string }>(
      `/api/v1/wallet-payment/${userId}/bank-accounts/${accountId}`,
      { method: "DELETE" }
    ),
  createVietQrDeposit: (userId: string, amount: number) =>
    apiFetch<{
      transactionId: string;
      transactionCode: string;
      amount: number;
      transferContent: string;
      receivingBankCode?: string;
      receivingBankName: string;
      receivingAccountNo: string;
      receivingAccountName: string;
      mode?: string;
      vietQrImageUrl: string;
    }>(`/api/v1/wallet-payment/${userId}/deposit/create-qr`, {
      method: "POST",
      body: JSON.stringify({ amount }),
    }),
  createVnPayDeposit: (userId: string, amount: number) =>
    apiFetch<{
      transactionId: string;
      transactionCode: string;
      provider: string;
      amount: number;
      paymentUrl: string;
      secureHashPreview: string;
    }>(`/api/v1/wallet-payment/${userId}/deposit/vnpay`, {
      method: "POST",
      body: JSON.stringify({ amount }),
    }),
  createMoMoDeposit: (userId: string, amount: number) =>
    apiFetch<{
      transactionId: string;
      transactionCode: string;
      provider: string;
      amount: number;
      paymentUrl: string;
      signaturePreview: string;
    }>(`/api/v1/wallet-payment/${userId}/deposit/momo`, {
      method: "POST",
      body: JSON.stringify({ amount }),
    }),
  confirmDeposit: (txId: string) =>
    apiFetch<{ message: string; availableBalance: number; lockedBalance: number }>(
      `/api/v1/wallet-payment/deposit/${txId}/confirm`,
      { method: "POST" }
    ),
  withdrawToBank: (
    userId: string,
    payload: { amount: number; linkedBankAccountId: string; note?: string }
  ) =>
    apiFetch<{
      status: string;
      message: string;
      availableBalance: number;
      lockedBalance: number;
    }>(`/api/v1/wallet-payment/${userId}/withdraw`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
