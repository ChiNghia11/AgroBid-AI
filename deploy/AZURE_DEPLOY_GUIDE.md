# Hướng Dẫn Triển Khai AgroBid AI Công Khai Trên Azure for Students (\$100 Miễn Phí)

Tài liệu này hướng dẫn từng bước đưa toàn bộ hệ thống **AgroBid AI** (SQL Server + .NET 9 SignalR + Python AI YOLOv11n/OpenCLIP + Next.js 15 + HTTPS tự động) lên máy ảo **Azure for Students** — **không cần thẻ tín dụng**, tối ưu cho gói **\$100/năm** để chạy mượt cho cộng đồng, giảng viên và nhà tuyển dụng dùng thử.

---

## 1. Các tối ưu kỹ thuật đã được tích hợp sẵn cho bản Public Sandbox

1. **Đóng gói 1 tên miền HTTPS duy nhất (Caddy Reverse Proxy):**
   - Toàn bộ web, REST API (`/api/*`), WebSocket SignalR (`/hubs/bidding`), ảnh nông sản (`/images/*`) và ảnh Bounding Box AI (`/outputs/*`) đi qua **duy nhất cổng `443` (HTTPS)**, tự cấp chứng chỉ SSL Let's Encrypt miễn phí — không còn lỗi CORS hay Mixed Content.
   - **SQL Server (`:1433`), Backend (`:5278`) và Python AI (`:8000`) được cô lập hoàn toàn bên trong mạng nội bộ Docker**, không lộ cổng ra Internet.
2. **Tối ưu RAM & Chi phí cho máy ảo `Standard_B2s` (2 vCPU, 4 GB RAM — ~\$30/tháng):**
   - **PyTorch CPU-only wheel** (bỏ ~2,5 GB thư viện CUDA thừa), 1 worker Uvicorn duy nhất, giới hạn `OMP_NUM_THREADS=2`.
   - **SQL Server Express Linux** giới hạn cứng `MSSQL_MEMORY_LIMIT_MB=1024`.
   - **Next.js `output: "standalone"`** giảm dung lượng image xuống ~180 MB và RAM chạy còn ~120 MB.
   - **Tự động tạo 4 GB Swap trên ổ SSD** giúp hệ thống có tổng 8 GB bộ nhớ khả dụng, chạy ổn định không bị tràn RAM (OOM).
3. **Bảo vệ bản dùng thử công khai chống phá hoại:**
   - Chạy ở chế độ `ASPNETCORE_ENVIRONMENT=Production` → **tự động tắt vĩnh viễn endpoint `reset-clean-state` (`404`)**.
   - Tự động sinh khóa ngẫu nhiên mạnh cho `MSSQL_SA_PASSWORD`, `AGROBID_JWT_SECRET` và mật khẩu `Admin` vào `.env` (chỉ hiển thị cho bạn khi cài đặt — không công khai cho người lạ).
   - **Cron tự động làm mới lúc `00:00` giờ Việt Nam mỗi đêm** (`deploy/reset_public_demo.sh`): dọn rác người dùng thử trong ngày, xóa ảnh Bounding Box cũ > 7 ngày, và tạo lại 3 phiên sống 72 giờ sạch đẹp cho ngày mới.
   - Rate Limiting (`429`), kiểm tra Magic Bytes, nén ảnh client `< 1 MB`, vé `InspectionTicketId` chống giả mạo AI và chống cộng/duyệt trùng tài chính đều đang bật sẵn.

---

## 2. Bước 1 — Kích hoạt Azure for Students (\$100, không cần thẻ)

1. Truy cập https://azure.microsoft.com/en-us/free/students/ → bấm **Start free**.
2. Đăng nhập bằng tài khoản Microsoft và xác thực bằng **email sinh viên của trường (`.edu.vn`)**.
3. Sau khi kích hoạt xong, bạn vào https://portal.azure.com và thấy mục **Azure for Students** có sẵn **\$100 credit (hạn 12 tháng)**.

---

## 3. Bước 2 — Tạo máy ảo Ubuntu trên Azure Portal (3 phút)

1. Tại Azure Portal, tìm **Virtual machines** → bấm **Create → Azure virtual machine**.
2. Điền đúng các thông số tối ưu sau:
   - **Resource group:** Tạo mới, đặt tên `rg-agrobid-demo`.
   - **Virtual machine name:** `vm-agrobid-public`.
   - **Region:** Chọn **`(Asia Pacific) Southeast Asia`** *(Singapore — độ trễ về Việt Nam chỉ ~30–40 ms)*.
   - **Image:** `Ubuntu Server 24.04 LTS - x64 Gen2`.
   - **Size:** Chọn **`Standard_B2s`** (`2 vCPU, 4 GiB memory` — giá ~\$30/tháng; đủ chạy **3–4 tháng** bằng gói \$100).
   - **Authentication type:** Chọn `Password` (hoặc `SSH public key`), đặt username `agrobid` và mật khẩu quản trị máy chủ.
   - **Inbound port rules (Select inbound ports):** Tích chọn **`SSH (22)`**, **`HTTP (80)`**, **`HTTPS (443)`**.
3. Chuyển sang tab **Disks**:
   - **OS disk size:** Chọn **`64 GiB (Standard SSD)`** (đủ thoải mái chứa Docker images + 4 GB Swap + trọng số AI YOLOv11/OpenCLIP).
4. Chuyển sang tab **Management** *(Mẹo tiết kiệm credit kéo dài lên 4–5 tháng)*:
   - Tích chọn **Enable auto-shutdown** nếu bạn muốn máy tự tắt lúc **`01:00 AM (UTC+07:00)`** (hoặc bỏ tích nếu muốn chạy 24/7 liên tục).
5. Bấm **Review + create → Create** và đợi khoảng 1–2 phút cho máy khởi động xong.

---

## 4. Bước 3 — Lấy tên miền miễn phí `.cloudapp.azure.com` (để có HTTPS tự động)

1. Mở máy ảo `vm-agrobid-public` vừa tạo → tại mục **Overview**, bấm vào chữ **Not configured** cạnh dòng **DNS name**.
2. Nhập tên bạn muốn vào ô **DNS name label**, ví dụ: `agrobid-dbscl` → bấm **Save**.
3. Bạn sẽ có ngay tên miền công khai **miễn phí vĩnh viễn theo máy ảo**:
   `agrobid-dbscl.southeastasia.cloudapp.azure.com`

---

## 5. Bước 4 — Triển khai toàn bộ AgroBid AI bằng 1 lệnh duy nhất

Mở PowerShell / Terminal trên máy Windows của bạn và kết nối SSH vào máy ảo Azure:

```bash
ssh agrobid@agrobid-dbscl.southeastasia.cloudapp.azure.com
```

Sau khi vào được terminal Ubuntu, chạy đúng 3 dòng sau *(thay đúng tên miền Azure của bạn)*:

```bash
git clone https://github.com/ChiNghia11/AgroBid-AI.git
cd AgroBid-AI
chmod +x deploy/setup_azure_vm.sh
sudo ./deploy/setup_azure_vm.sh agrobid-dbscl.southeastasia.cloudapp.azure.com
```

- Lần đầu tiên chạy sẽ mất khoảng **6–9 phút** để cài Docker, tải PyTorch CPU, build .NET 9 & Next.js và tải mô hình YOLOv11n + OpenCLIP vào volume lưu trữ.
- Khi màn hình báo **`TRIEN KHAI HOAN TAT!`** kèm mật khẩu tài khoản **Admin** tự sinh (hãy sao chép lại mật khẩu này giữ riêng cho bạn và giảng viên), bạn mở trình duyệt truy cập ngay:
  `https://agrobid-dbscl.southeastasia.cloudapp.azure.com`

---

## 6. Mẹo vận hành & kiểm soát chi phí \$100

- **Kiểm tra trạng thái 5 dịch vụ & mức RAM đang dùng:**
  ```bash
  docker compose ps
  docker stats --no-stream
  free -h
  ```
- **Làm mới dữ liệu sạch thủ công bất cứ lúc nào (ví dụ trước buổi chấm điểm):**
  ```bash
  sudo ./deploy/reset_public_demo.sh
  ```
- **Cập nhật phiên bản code mới từ GitHub:**
  ```bash
  git pull origin main
  docker compose up -d --build
  ```
- **Theo dõi quỹ \$100 Azure for Students:** Vào Azure Portal → tìm **Education** (biểu tượng mũ cử nhân) để xem chính xác số tiền còn lại theo từng ngày. Khi gần hết \$100, Azure tự dừng tài nguyên chứ **không bao giờ thu thêm tiền** vì bạn không gắn thẻ ngân hàng.
