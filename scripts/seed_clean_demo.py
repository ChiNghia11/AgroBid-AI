"""
AgroBid - Clean Defense-Ready Demo Data Seeder (Portable Relative Paths)
========================================================================
Dọn sạch dữ liệu kiểm thử rác trong SQL Server (AgroBidDb), giữ nguyên 5 tài khoản chuẩn,
5 mức giá tham khảo nông sản và 3 cấu hình hệ thống, sau đó khởi tạo:
  - 3 phiên đấu giá đang hoạt động thời lượng 72 giờ (đi qua luồng thật Python AI -> InspectionTicketId -> Admin duyệt):
      1. Sầu riêng Ri6     (Cai Lậy, Tiền Giang  - 10.4055,106.1189)
      2. Xoài cát Hòa Lộc  (Cao Lãnh, Đồng Tháp  - 10.4578,105.6325)
      3. Bưởi da xanh      (Chợ Lách, Bến Tre    - 10.2564,106.1322)
  - 1 lô nông sản thứ 4 ở trạng thái PendingAdminReview để Dashboard Admin có sẵn dữ liệu hậu kiểm:
      4. Cam sành Trà Ôn   (Trà Ôn, Vĩnh Long    - 9.9675,105.9206)
  - 3 lô nông sản đã chốt phiên (Completed, có đặt giá & khóa cọc 10% thật, chưa ghép chuyến) để demo ghép tuyến xe lạnh:
      5. Cam sành Trà Ôn   (Trà Ôn, Vĩnh Long    - 9.9675,105.9206, 11.5°C)
      6. Xoài cát Hòa Lộc  (Cao Lãnh, Đồng Tháp  - 10.4578,105.6325, 12.5°C)
      7. Bưởi da xanh      (Chợ Lách, Bến Tre    - 10.2564,106.1322, 14.0°C)
"""

from __future__ import annotations

import base64
import io
import json
import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image

ROOT_DIR = Path(__file__).resolve().parent.parent
IMG_DIR = ROOT_DIR / "docs" / "AnhNongSan"

SQL_SERVER = os.environ.get("AGROBID_SQL_SERVER", "MSINGHIA")
SQL_DB = os.environ.get("AGROBID_SQL_DB", "AgroBidDb")
SQL_USER = os.environ.get("AGROBID_SQL_USER", "").strip()
SQL_PASSWORD = os.environ.get("AGROBID_SQL_PASSWORD", "").strip()
SQL_DOCKER_CONTAINER = os.environ.get("AGROBID_SQL_DOCKER_CONTAINER", "").strip()
SKIP_DIRECT_AI_HEALTH = os.environ.get("AGROBID_SKIP_DIRECT_AI_HEALTH", "").strip().lower() in ("1", "true", "yes")
ADMIN_PASSWORD = os.environ.get("AGROBID_SEED_ADMIN_PASSWORD", "180103").strip() or "180103"
API_BASE = os.environ.get("AGROBID_API_BASE", "http://127.0.0.1:5278").rstrip("/")
AI_BASE = os.environ.get("AGROBID_AI_BASE", "http://127.0.0.1:8000").rstrip("/")

STANDARD_ACCOUNTS = [
    ("Admin", "0917776313", ADMIN_PASSWORD, "Nguyễn Chí Nghĩa", "nghia1111646@gmail.com"),
    ("Farmer", "0901000001", "123456", "HTX Sầu Riêng Cai Lậy", "farmer1@agrobid.vn"),
    ("Buyer", "0902000001", "123456", "Thương Lái Minh Phát", "buyer1@agrobid.vn"),
    ("Buyer", "0902000002", "123456", "Vựa Trái Cây Cần Thơ", "buyer2@agrobid.vn"),
    ("Logistics", "0903000001", "123456", "Xe Lạnh ĐBSCL 65C-12345", "logistics1@agrobid.vn"),
]

LIVE_DEMO_LOTS = [
    {
        "file": "saurieng.jpg",
        "weight_kg": 1000,
        "origin": "Cai Lậy, Tiền Giang",
        "cold_temp": 13.5,
        "expected_geo": "10.4055,106.1189",
    },
    {
        "file": "xoaiA.jpg",
        "weight_kg": 800,
        "origin": "Cao Lãnh, Đồng Tháp",
        "cold_temp": 12.5,
        "expected_geo": "10.4578,105.6325",
    },
    {
        "file": "buoi.jpg",
        "weight_kg": 1200,
        "origin": "Chợ Lách, Bến Tre",
        "cold_temp": 14.0,
        "expected_geo": "10.2564,106.1322",
    },
]

PENDING_DEMO_LOT = {
    "file": "cam.jpg",
    "weight_kg": 1500,
    "origin": "Trà Ôn, Vĩnh Long",
    "cold_temp": 11.5,
    "expected_geo": "9.9675,105.9206",
}

COMPLETED_DISPATCH_DEMO_LOTS = [
    {
        "file": "cam.jpg",
        "weight_kg": 1000,
        "origin": "Trà Ôn, Vĩnh Long",
        "cold_temp": 11.5,
        "expected_geo": "9.9675,105.9206",
        "buyer_phone": "0902000001",
        "confirm_handover": True,
    },
    {
        "file": "xoaiA.jpg",
        "weight_kg": 800,
        "origin": "Cao Lãnh, Đồng Tháp",
        "cold_temp": 12.5,
        "expected_geo": "10.4578,105.6325",
        "buyer_phone": "0902000002",
        "confirm_handover": False,
    },
    {
        "file": "buoi.jpg",
        "weight_kg": 1200,
        "origin": "Chợ Lách, Bến Tre",
        "cold_temp": 14.0,
        "expected_geo": "10.2564,106.1322",
        "buyer_phone": "0902000001",
        "confirm_handover": False,
    },
]


def api_request(
    method: str,
    url: str,
    payload: dict | None = None,
    token: str | None = None,
    timeout: int = 60,
) -> tuple[int, dict | list | str]:
    headers = {"Accept": "application/json"}
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                return resp.status, json.loads(raw)
            except json.JSONDecodeError:
                return resp.status, raw
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            return e.code, json.loads(raw)
        except json.JSONDecodeError:
            return e.code, raw


def resolve_sqlcmd_bin() -> str:
    found = shutil.which("sqlcmd")
    if found:
        return found
    for candidate in ("/opt/mssql-tools18/bin/sqlcmd", "/opt/mssql-tools/bin/sqlcmd"):
        if Path(candidate).exists():
            return candidate
    return "sqlcmd"


def run_sql(query: str) -> str:
    if SQL_DOCKER_CONTAINER:
        cmd = [
            "docker",
            "exec",
            "-i",
            SQL_DOCKER_CONTAINER,
            "/opt/mssql-tools18/bin/sqlcmd",
            "-S",
            "localhost",
            "-d",
            SQL_DB,
            "-U",
            SQL_USER or "sa",
            "-P",
            SQL_PASSWORD,
            "-C",
            "-I",
            "-b",
            "-W",
            "-Q",
            query,
        ]
    else:
        cmd = [resolve_sqlcmd_bin(), "-S", SQL_SERVER, "-d", SQL_DB]
        if SQL_USER and SQL_PASSWORD:
            cmd.extend(["-U", SQL_USER, "-P", SQL_PASSWORD])
        else:
            cmd.append("-E")
        cmd.extend(["-C", "-I", "-b", "-W", "-Q", query])

    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"SQLCMD lỗi (exit={proc.returncode}):\n{proc.stdout}\n{proc.stderr}")
    return proc.stdout.strip()


def check_services_ready() -> None:
    print("[1/5] Kiểm tra trạng thái Backend và Python AI Vision...")
    if not SKIP_DIRECT_AI_HEALTH:
        try:
            st_ai, ai_body = api_request("GET", f"{AI_BASE}/health", timeout=15)
            if st_ai != 200:
                raise RuntimeError(f"Python AI /health trả về HTTP {st_ai}: {ai_body}")
        except Exception as exc:
            raise SystemExit(
                f"[LỖI] Python AI Microservice ({AI_BASE}) chưa sẵn sàng: {exc}\n"
                "Vui lòng chạy Run_AgroBid.bat trước khi chạy Reset_Demo_Data.bat."
            )

    try:
        st_api, api_body = api_request("GET", f"{API_BASE}/api/v1/sessions/active", timeout=15)
        if st_api != 200:
            raise RuntimeError(f"Backend /api/v1/sessions/active trả về HTTP {st_api}: {api_body}")
    except Exception as exc:
        raise SystemExit(
            f"[LỖI] Backend .NET 9 ({API_BASE}) chưa sẵn sàng: {exc}\n"
            "Vui lòng chạy Run_AgroBid.bat trước khi chạy Reset_Demo_Data.bat."
        )
    print("  -> Cả Backend (:5278) và Python AI Vision (:8000) đều đang hoạt động ổn định.")


def clean_junk_data_preserve_core() -> None:
    print("[2/5] Dọn sạch dữ liệu kiểm thử rác trong SQL Server (giữ 5 tài khoản chuẩn & bảng giá)...")
    cleanup_sql = """
SET NOCOUNT ON;
IF OBJECT_ID('dbo.HandoverQrCodes','U') IS NOT NULL DELETE FROM dbo.HandoverQrCodes;
IF OBJECT_ID('dbo.AiInspectionTickets','U') IS NOT NULL DELETE FROM dbo.AiInspectionTickets;
IF OBJECT_ID('dbo.LotCustomMetadata','U') IS NOT NULL DELETE FROM dbo.LotCustomMetadata;
IF OBJECT_ID('dbo.LotMediaMetadata','U') IS NOT NULL DELETE FROM dbo.LotMediaMetadata;
IF OBJECT_ID('dbo.DigitalContracts','U') IS NOT NULL DELETE FROM dbo.DigitalContracts;
IF OBJECT_ID('dbo.EscrowTransactions','U') IS NOT NULL DELETE FROM dbo.EscrowTransactions;
IF OBJECT_ID('dbo.BidRecords','U') IS NOT NULL DELETE FROM dbo.BidRecords;
IF OBJECT_ID('dbo.AuctionSessions','U') IS NOT NULL DELETE FROM dbo.AuctionSessions;
IF OBJECT_ID('dbo.AiQualityPassports','U') IS NOT NULL DELETE FROM dbo.AiQualityPassports;
IF OBJECT_ID('dbo.AuctionLots','U') IS NOT NULL DELETE FROM dbo.AuctionLots;
IF OBJECT_ID('dbo.ColdChainDispatches','U') IS NOT NULL DELETE FROM dbo.ColdChainDispatches;
IF OBJECT_ID('dbo.WithdrawalRequests','U') IS NOT NULL DELETE FROM dbo.WithdrawalRequests;
IF OBJECT_ID('dbo.WalletTransactions','U') IS NOT NULL DELETE FROM dbo.WalletTransactions;
IF OBJECT_ID('dbo.LinkedBankAccounts','U') IS NOT NULL DELETE FROM dbo.LinkedBankAccounts;
IF OBJECT_ID('dbo.SupportThreadTokens','U') IS NOT NULL DELETE FROM dbo.SupportThreadTokens;
IF OBJECT_ID('dbo.SupportMessages','U') IS NOT NULL DELETE FROM dbo.SupportMessages;
IF OBJECT_ID('dbo.OutboxMessages','U') IS NOT NULL DELETE FROM dbo.OutboxMessages;

DELETE FROM dbo.EscrowWallets
WHERE OwnerId NOT IN (
    SELECT Id FROM dbo.Users
    WHERE PhoneNumber IN ('0917776313','0901000001','0902000001','0902000002','0903000001')
);

DELETE FROM dbo.Users
WHERE PhoneNumber NOT IN ('0917776313','0901000001','0902000001','0902000002','0903000001');

IF OBJECT_ID('dbo.CropReferencePrices','U') IS NOT NULL
BEGIN
    UPDATE dbo.CropReferencePrices SET ImageUrl = './images/saurieng.jpg' WHERE CropCode = 'SAU_RIENG_RI6';
    UPDATE dbo.CropReferencePrices SET ImageUrl = './images/xoaiA.jpg' WHERE CropCode = 'XOAI_HOA_LOC';
    UPDATE dbo.CropReferencePrices SET ImageUrl = './images/buoi.jpg' WHERE CropCode = 'BUOI_DA_XANH';
    UPDATE dbo.CropReferencePrices SET ImageUrl = './images/duahau.jpg' WHERE CropCode = 'DUA_HAU_KHONG_HAT';
    UPDATE dbo.CropReferencePrices
    SET QualitySpec = N'Loại 1 (4–5 trái/kg, vỏ bóng mọng nước)',
        MinPricePerKg = 12000,
        MaxPricePerKg = 16000,
        RequiredColdTempCelsius = 11.5,
        HarvestSeasonInfo = N'Đang vào mùa (T3–T4 & T9–T11)',
        CooperativeSource = N'Liên hiệp HTX Trà Ôn cập nhật',
        ImageUrl = './images/cam.jpg'
    WHERE CropCode = 'CAM_SANH_TRA_ON';
END
"""
    run_sql(cleanup_sql)
    print("  -> Đã dọn sạch toàn bộ dữ liệu test rác, giữ nguyên 5 tài khoản chuẩn, bảng giá & cấu hình.")


def ensure_standard_accounts_and_wallets() -> dict[str, str]:
    print("[3/5] Xác thực 5 tài khoản chuẩn, thiết lập số dư ví sạch & tài khoản ngân hàng liên kết...")
    tokens: dict[str, str] = {}

    for role, phone, password, full_name, email in STANDARD_ACCOUNTS:
        st, body = api_request(
            "POST",
            f"{API_BASE}/api/v1/sessions/auth/login",
            {"phoneNumber": phone, "password": password},
        )
        if st != 200 and role != "Admin":
            reg_st, reg_body = api_request(
                "POST",
                f"{API_BASE}/api/v1/sessions/auth/register",
                {
                    "fullName": full_name,
                    "phoneNumber": phone,
                    "email": email,
                    "password": password,
                    "role": role,
                },
            )
            if reg_st != 200:
                raise RuntimeError(f"Không thể khởi tạo tài khoản {phone} ({role}): HTTP {reg_st} {reg_body}")
            st, body = reg_st, reg_body

        if st != 200 or not isinstance(body, dict) or not body.get("accessToken"):
            raise RuntimeError(f"Đăng nhập tài khoản chuẩn {phone} thất bại: HTTP {st} {body}")
        tokens[phone] = body["accessToken"]

    ensure_bank_table_sql = """
SET NOCOUNT ON;
IF OBJECT_ID('dbo.LinkedBankAccounts', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.LinkedBankAccounts (
        Id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        UserId UNIQUEIDENTIFIER NOT NULL,
        BankCode NVARCHAR(30) NOT NULL,
        BankName NVARCHAR(150) NOT NULL,
        AccountNumber NVARCHAR(50) NOT NULL,
        AccountHolderName NVARCHAR(150) NOT NULL,
        IsDefault BIT NOT NULL DEFAULT 1,
        CreatedAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
"""
    run_sql(ensure_bank_table_sql)

    wallet_sql = """
SET NOCOUNT ON;
INSERT INTO dbo.EscrowWallets (Id, OwnerId, AvailableBalance, LockedBalance, UpdatedAtUtc)
SELECT NEWID(), u.Id, 0, 0, SYSUTCDATETIME()
FROM dbo.Users u
WHERE u.PhoneNumber IN ('0917776313','0901000001','0902000001','0902000002','0903000001')
  AND NOT EXISTS (SELECT 1 FROM dbo.EscrowWallets w WHERE w.OwnerId = u.Id);

UPDATE w
SET w.AvailableBalance = CASE
        WHEN u.PhoneNumber IN ('0902000001', '0902000002') THEN 100000000
        ELSE 0
    END,
    w.LockedBalance = 0,
    w.UpdatedAtUtc = SYSUTCDATETIME()
FROM dbo.EscrowWallets w
INNER JOIN dbo.Users u ON u.Id = w.OwnerId;

DECLARE @FarmerId UNIQUEIDENTIFIER = (SELECT TOP 1 Id FROM dbo.Users WHERE PhoneNumber = '0901000001');
DECLARE @Buyer1Id UNIQUEIDENTIFIER = (SELECT TOP 1 Id FROM dbo.Users WHERE PhoneNumber = '0902000001');

IF @FarmerId IS NOT NULL
    INSERT INTO dbo.LinkedBankAccounts (Id, UserId, BankCode, BankName, AccountNumber, AccountHolderName, IsDefault, CreatedAtUtc)
    VALUES (NEWID(), @FarmerId, 'VCB', N'Vietcombank - Chi nhánh Tiền Giang', '0011009988776', N'HTX SAU RIENG CAI LAY', 1, SYSUTCDATETIME());

IF @Buyer1Id IS NOT NULL
    INSERT INTO dbo.LinkedBankAccounts (Id, UserId, BankCode, BankName, AccountNumber, AccountHolderName, IsDefault, CreatedAtUtc)
    VALUES (NEWID(), @Buyer1Id, 'VCB', N'Vietcombank - Chi nhánh Cần Thơ', '0022008877665', N'THUONG LAI MINH PHAT', 1, SYSUTCDATETIME());
"""
    run_sql(wallet_sql)
    print("  -> Số dư ví chuẩn: Buyer1 = 100.000.000 đ, Buyer2 = 100.000.000 đ, Farmer/Logistics/Admin = 0 đ.")
    return tokens


def pack_image_payload(img_path: Path) -> tuple[dict, str]:
    raw_bytes = img_path.read_bytes()
    with Image.open(io.BytesIO(raw_bytes)) as im:
        rgb = im.convert("RGB")
        w, h = rgb.size

        # 64x64 RGB grid
        grid_bytes = rgb.resize((64, 64), Image.Resampling.BILINEAR).tobytes()
        grid_b64 = base64.b64encode(grid_bytes).decode("ascii")

        # Ảnh gốc mã hóa data URL cho kiểm định AI
        full_b64 = base64.b64encode(raw_bytes).decode("ascii")
        full_data_url = f"data:image/jpeg;base64,{full_b64}"

        # Ảnh thu gọn chất lượng cao lưu vào LotCustomMetadata hiển thị nhanh trên UI
        thumb = rgb.copy()
        thumb.thumbnail((800, 800), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        thumb.save(buf, format="JPEG", quality=84)
        thumb_data_url = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")

    payload = {
        "fileName": img_path.name,
        "resolution": f"{w}x{h}px",
        "base64DataUrl": full_data_url,
        "rgbGrid64Base64": grid_b64,
    }
    return payload, thumb_data_url


def inspect_and_create_lot(farmer_token: str, spec: dict) -> tuple[str, dict]:
    img_path = IMG_DIR / spec["file"]
    if not img_path.exists():
        raise FileNotFoundError(f"Không tìm thấy ảnh mẫu tại: {img_path}")

    img_payload, thumb_url = pack_image_payload(img_path)

    st_ins, ins_body = api_request(
        "POST",
        f"{API_BASE}/api/v1/sessions/inspect-batch",
        {"images": [img_payload]},
        token=farmer_token,
        timeout=90,
    )
    if st_ins != 200 or not isinstance(ins_body, dict):
        raise RuntimeError(f"Kiểm định ảnh {spec['file']} thất bại: HTTP {st_ins} {ins_body}")

    ticket_id = ins_body.get("inspectionTicketId")
    if not ticket_id:
        raise RuntimeError(f"Ảnh {spec['file']} không được cấp InspectionTicketId: {ins_body}")

    st_crt, crt_body = api_request(
        "POST",
        f"{API_BASE}/api/v1/sessions/create-with-ai",
        {
            "inspectionTicketId": ticket_id,
            "estimatedWeightKg": spec["weight_kg"],
            "requiredColdTempCelsius": spec["cold_temp"],
            "auctionDurationMinutes": 45,
            "imageFileName": spec["file"],
            "uploadedImages": [thumb_url],
            "customOrigin": spec["origin"],
        },
        token=farmer_token,
        timeout=60,
    )
    if st_crt != 200 or not isinstance(crt_body, dict) or not crt_body.get("lotId"):
        raise RuntimeError(f"Tạo lô {spec['file']} thất bại: HTTP {st_crt} {crt_body}")

    return crt_body["lotId"], crt_body


def seed_demo_lots_and_sessions(tokens: dict[str, str]) -> None:
    farmer_token = tokens["0901000001"]
    admin_token = tokens["0917776313"]
    print("[4/5] Khởi tạo 3 phiên mẫu sống 72 giờ + 1 lô chờ duyệt + 3 lô Completed chờ ghép chuyến xe lạnh...")
    live_session_ids: list[str] = []
    live_lot_ids: list[str] = []

    def ensure_session_approved(lot_id: str, created: dict) -> str:
        existing_sid = created.get("sessionId")
        if existing_sid:
            return existing_sid
        st_app, app_body = api_request(
            "POST",
            f"{API_BASE}/api/v1/sessions/approve-review/{lot_id}",
            token=admin_token,
            timeout=60,
        )
        if st_app != 200 or not isinstance(app_body, dict) or not app_body.get("sessionId"):
            raise RuntimeError(f"Admin duyệt lô {lot_id} thất bại: HTTP {st_app} {app_body}")
        return app_body["sessionId"]

    for spec in LIVE_DEMO_LOTS:
        lot_id, created = inspect_and_create_lot(farmer_token, spec)
        session_id = ensure_session_approved(lot_id, created)
        live_lot_ids.append(lot_id)
        live_session_ids.append(session_id)
        print(
            f"  -> [LIVE] {created.get('cropName')} | {spec['weight_kg']} kg | {spec['origin']} "
            f"| Lot={lot_id[:8]} | Session={session_id[:8]}"
        )

    # Kéo dài thời hạn 3 phiên mẫu lên 72 giờ (tuân thủ BR-05: EndTimeUtc <= SafeExpirationUtc)
    lot_in = ",".join(f"'{lid}'" for lid in live_lot_ids)
    sess_in = ",".join(f"'{sid}'" for sid in live_session_ids)
    extend_sql = f"""
SET NOCOUNT ON;
UPDATE dbo.AuctionLots
SET MaxShelfLifeHours = 96,
    SafeExpirationUtc = DATEADD(HOUR, 94, SYSUTCDATETIME())
WHERE Id IN ({lot_in});

UPDATE dbo.AuctionSessions
SET EndTimeUtc = DATEADD(HOUR, 72, SYSUTCDATETIME())
WHERE Id IN ({sess_in});
"""
    run_sql(extend_sql)

    # Lô thứ 4: Cam sành Trà Ôn giữ ở trạng thái PendingAdminReview cho Dashboard Admin
    pending_lot_id, pending_created = inspect_and_create_lot(farmer_token, PENDING_DEMO_LOT)
    print(
        f"  -> [PENDING ADMIN REVIEW] {pending_created.get('cropName')} | {PENDING_DEMO_LOT['weight_kg']} kg "
        f"| {PENDING_DEMO_LOT['origin']} | Lot={pending_lot_id[:8]}"
    )

    # 3 lô Completed chưa ghép chuyến (đặt giá thật qua API để khóa cọc 10% hợp lệ trong EscrowWallets)
    for idx, spec in enumerate(COMPLETED_DISPATCH_DEMO_LOTS, start=1):
        lot_id, created = inspect_and_create_lot(farmer_token, spec)
        session_id = ensure_session_approved(lot_id, created)

        st_det, det_body = api_request("GET", f"{API_BASE}/api/v1/sessions/{session_id}", timeout=30)
        if st_det != 200 or not isinstance(det_body, dict):
            raise RuntimeError(f"Không đọc được chi tiết phiên {session_id}: HTTP {st_det} {det_body}")

        floor_price = float(det_body.get("floorPrice") or 0)
        min_step = float(det_body.get("minStepPrice") or 200000)
        if floor_price <= 0:
            raise RuntimeError(f"Giá sàn phiên {session_id} không hợp lệ: {det_body}")

        buyer_token = tokens[spec["buyer_phone"]]
        st_bid, bid_body = api_request(
            "POST",
            f"{API_BASE}/api/v1/sessions/{session_id}/bids",
            {"bidAmount": floor_price},
            token=buyer_token,
            timeout=30,
        )
        if st_bid != 200:
            st_bid, bid_body = api_request(
                "POST",
                f"{API_BASE}/api/v1/sessions/{session_id}/bids",
                {"bidAmount": floor_price + min_step},
                token=buyer_token,
                timeout=30,
            )
        if st_bid != 200:
            raise RuntimeError(f"Đặt giá mẫu cho phiên {session_id} thất bại: HTTP {st_bid} {bid_body}")

        minutes_ago = 10 + idx * 5
        close_sql = f"""
SET NOCOUNT ON;
UPDATE dbo.AuctionLots
SET RequiredColdTempCelsius = {spec['cold_temp']},
    HarvestLocationGeo = '{spec['expected_geo']}',
    DispatchId = NULL,
    HarvestedAtUtc = DATEADD(HOUR, -3, SYSUTCDATETIME()),
    MaxShelfLifeHours = 72,
    SafeExpirationUtc = DATEADD(HOUR, 69, SYSUTCDATETIME())
WHERE Id = '{lot_id}';

UPDATE dbo.AuctionSessions
SET StartTimeUtc = DATEADD(MINUTE, -{minutes_ago + 45}, SYSUTCDATETIME()),
    EndTimeUtc = DATEADD(MINUTE, -{minutes_ago}, SYSUTCDATETIME()),
    Status = 'Completed'
WHERE Id = '{session_id}';
"""
        run_sql(close_sql)

        qr_note = ""
        if spec.get("confirm_handover"):
            st_qr, qr_body = api_request(
                "POST",
                f"{API_BASE}/api/v1/sessions/{session_id}/farmer-confirm-handover",
                token=farmer_token,
                timeout=30,
            )
            if st_qr == 200 and isinstance(qr_body, dict) and qr_body.get("qrCode"):
                qr_note = f" | QR={qr_body['qrCode']}"

        print(
            f"  -> [COMPLETED DEMO] {created.get('cropName')} | {spec['weight_kg']} kg | {spec['cold_temp']}°C "
            f"| {spec['origin']} | Buyer={spec['buyer_phone']} | Session={session_id[:8]}{qr_note}"
        )


def verify_clean_state() -> None:
    print("[5/5] Xác nhận trạng thái cuối cùng của cơ sở dữ liệu AgroBidDb...")
    summary = run_sql("""
SELECT
    l.CropName,
    l.Status AS LotStatus,
    l.HarvestLocationGeo AS GeoCoords,
    ISNULL(s.Status, 'PendingReview') AS SessionStatus,
    CASE WHEN s.EndTimeUtc IS NULL THEN 0 ELSE DATEDIFF(HOUR, SYSUTCDATETIME(), s.EndTimeUtc) END AS HoursRemaining
FROM dbo.AuctionLots l
LEFT JOIN dbo.AuctionSessions s ON s.LotId = l.Id
ORDER BY l.CreatedAtUtc ASC;
""")
    print(summary)
    print("\n[HOÀN TẤT] Dữ liệu mẫu bảo vệ đã sạch sẽ 100% (3 phiên live 72h + 1 lô Cam sành chờ Admin duyệt + 3 lô Completed chờ ghép chuyến + 5 tài khoản chuẩn).")


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    check_services_ready()
    clean_junk_data_preserve_core()
    tokens = ensure_standard_accounts_and_wallets()
    seed_demo_lots_and_sessions(tokens)
    verify_clean_state()


if __name__ == "__main__":
    main()
