# AgroBid — Sàn Đấu Giá Nông Sản & Chuỗi Cung Ứng Lạnh ĐBSCL

> **Đồ án 2** · Sinh viên: **Nguyễn Chí Nghĩa (MSSV: 234794)**  
> **Bản chạy trực tuyến (Public Sandbox):** [https://agrobid.id.vn](https://agrobid.id.vn)  
> **Trạng thái:** Code Freeze + Public Sandbox Cloud-Ready (`19/19` Unit Test PASS · `41/41` Real-World Human UAT PASS · `28/28` Next.js Routes PASS)

## 1. Kiến trúc tổng thể (3 dịch vụ)

| Dịch vụ | Công nghệ | Cổng mặc định | Vai trò chính |
| :--- | :--- | :---: | :--- |
| **Frontend Web** | Next.js 15 (App Router, TypeScript, Tailwind CSS) | `:3000` | 5 cổng vai trò tách biệt (Khách, Thương lái, Nhà vườn, Vận chuyển, Quản trị) với 25 màn hình giao diện |
| **Backend API & SignalR** | .NET 9 Clean Architecture / DDD, EF Core, SQL Server, SignalR | `:5278` | Đấu giá thời gian thực, khóa đồng thời, Worker tự chốt phiên, Ví ký quỹ Escrow Sandbox, QR bàn giao 2 phía, Rate Limiting & JWT/PBKDF2 |
| **AI Vision Microservice** | Python FastAPI, YOLOv11n, OpenCLIP ViT-B-32, OpenCV | `:8000` | Nhận diện 5 nông sản ĐBSCL, đo độ đồng đều/tỷ lệ lỗi (CIELAB/HSV), xuất ảnh Bounding Box thật và cấp phiếu `InspectionTicketId` |

## 2. Yêu cầu môi trường tiên quyết (Windows)

- **.NET 9 SDK** (`dotnet --version`)
- **Node.js 20+** (`node -v`, `npm -v`)
- **Python 3.10–3.12 (64-bit)**
- **SQL Server** (mặc định cơ sở dữ liệu `AgroBidDb`)

## 3. Cấu hình bí mật nội bộ (bắt buộc trước khi chạy)

File `appsettings.json` chỉ chứa placeholder (`CHANGE_ME_VIA_ENV_OR_USER_SECRETS`) để đảm bảo an toàn khi đẩy mã nguồn lên GitHub. Hãy tạo file `src/AgroBid.Backend/AgroBid.Presentation/appsettings.Development.json` (đã nằm trong `.gitignore`) hoặc cấu hình biến môi trường:

```json
{
  "ConnectionStrings": {
    "DefaultConnection": "Server=YOUR_SQL_SERVER;Database=AgroBidDb;Trusted_Connection=True;TrustServerCertificate=True;"
  },
  "Jwt": {
    "SecretKey": "Thay_Bang_Chuoi_Bi_Mat_Toi_Thieu_32_Ky_Tu_An_Toan!"
  }
}
```

Hoặc đặt biến môi trường: `AGROBID_CONNECTION_STRING`, `AGROBID_JWT_SECRET`, `AGROBID_CORS_ORIGINS`.

## 4. Hướng dẫn cài đặt & khởi chạy nhanh

1. **Cài môi trường Python AI:**
   ```powershell
   cd src\AgroBid.AiService
   python -m venv .venv
   .\.venv\Scripts\pip install -r requirements.txt
   ```
2. **Cài gói Frontend Next.js:**
   ```powershell
   cd src\AgroBid.Frontend
   npm install
   ```
3. **Chạy toàn hệ thống bằng 1 cú nhấp (đường dẫn tương đối):**
   - Nháy đúp **`Run_AgroBid.bat`** để bật đồng thời Python AI (`:8000`), Backend .NET 9 (`:5278`) và Frontend Next.js (`:3000`).
   - Nháy đúp **`Reset_Demo_Data.bat`** để dọn sạch dữ liệu kiểm thử và nạp lại bộ mẫu 72 giờ sạch (3 phiên đang mở + 1 lô Cam sành Trà Ôn chờ Admin duyệt + 5 tài khoản chuẩn).

## 5. Danh sách 5 tài khoản thử nghiệm chuẩn (Môi trường Sandbox)

| Vai trò | Số điện thoại | Mật khẩu | Ghi chú |
| :--- | :--- | :--- | :--- |
| **Quản trị viên (Admin)** | `0917776313` | `180103` | Hậu kiểm AI, duyệt rút tiền Maker–Checker (VietQR + UNC), giám sát & đóng khẩn cấp |
| **Nhà vườn / HTX (Farmer)** | `0901000001` | `123456` | Tải ảnh kiểm định AI, đăng lô bằng `InspectionTicketId`, cấp mã QR bàn giao CSPRNG |
| **Thương lái 1 (Buyer 1)** | `0902000001` | `123456` | Ví Sandbox `100.000.000 đ` — tham gia đặt giá real-time, khóa cọc 10% |
| **Thương lái 2 (Buyer 2)** | `0902000002` | `123456` | Ví Sandbox `100.000.000 đ` — dùng kiểm thử vượt giá & hoàn cọc 100% (`AUC-04`) |
| **Đơn vị vận chuyển (Logistics)** | `0903000001` | `123456` | Xem lịch thu gom, tọa độ vườn và nhập mã QR 2 phía để quyết toán |

> **Cảnh báo Sandbox:** Đây là hệ thống đồ án vận hành ở chế độ **Sandbox**. Vui lòng không sử dụng mật khẩu cá nhân thật và không thực hiện chuyển khoản tiền thật.

## 6. Kiểm thử tự động

```powershell
# Chạy 19 Unit Test nghiệp vụ lõi
cd src\AgroBid.Backend
dotnet test
```

## 7. Triển khai công khai 24/7 trên Azure for Students (Docker + HTTPS tự động)

Dự án đã đóng gói sẵn bộ triển khai tối ưu cho máy ảo **Azure for Students (`Standard_B2s` — 2 vCPU, 4 GB RAM + 4 GB Swap SSD, $100/năm không cần thẻ Visa)**:
- `docker-compose.yml` + `deploy/Dockerfile.{backend,ai,frontend}` (PyTorch CPU-only, Next.js standalone, SQL Server Express giới hạn RAM).
- `deploy/Caddyfile`: Reverse proxy 1 tên miền HTTPS duy nhất (tự cấp SSL Let's Encrypt, hỗ trợ SignalR WebSocket, ẩn hoàn toàn cổng `1433 / 5278 / 8000`).
- `deploy/setup_azure_vm.sh` & `deploy/reset_public_demo.sh`: Cài đặt bằng 1 lệnh, tự sinh khóa bảo mật ngẫu nhiên và tự làm mới dữ liệu Sandbox lúc `00:00` mỗi ngày.
- Xem hướng dẫn từng bước tại **[deploy/AZURE_DEPLOY_GUIDE.md](deploy/AZURE_DEPLOY_GUIDE.md)**.
