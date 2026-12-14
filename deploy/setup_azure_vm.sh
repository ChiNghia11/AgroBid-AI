#!/usr/bin/env bash
# ==============================================================================
# AgroBid AI - One-Command Deployment Script cho Azure for Students (Ubuntu 24.04)
# Tối ưu đặc biệt cho máy ảo Standard_B2s (2 vCPU, 4 GB RAM):
#   1. Tạo 4 GB Swap SSD chống tràn RAM (OOM) khi nạp PyTorch + OpenCLIP + SQL Server
#   2. Cài Docker Engine + Docker Compose + Python3 Pillow (cho seeder)
#   3. Bật tường lửa UFW chỉ mở đúng cổng 22 (SSH), 80 (HTTP) và 443 (HTTPS)
#   4. Tự sinh mật khẩu mạnh ngẫu nhiên (SQL SA, JWT Secret, Admin) vào .env (không lưu Git)
#   5. Build & chạy 6 container (SQL Server + Init + Python AI + .NET 9 + Next.js + Caddy SSL)
#   6. Nạp dữ liệu mẫu 72 giờ sạch + cài cron tự làm mới lúc 00:00 (giờ Việt Nam) mỗi ngày
#
# Cách chạy trên VM Ubuntu Azure:
#   chmod +x deploy/setup_azure_vm.sh
#   sudo ./deploy/setup_azure_vm.sh agrobid-demo.southeastasia.cloudapp.azure.com
# ==============================================================================
set -euo pipefail

DOMAIN="${1:-:80}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

echo "======================================================================"
echo "  AGROBID AI - TRIEN KHAI PUBLIC SANDBOX TREN AZURE FOR STUDENTS"
echo "  Ten mien / Che do: ${DOMAIN}"
echo "======================================================================"

# 1. Tạo 4 GB Swap trên ổ SSD (chống OOM cho 4 GB RAM Standard_B2s)
if ! swapon --show | grep -q "/swapfile"; then
  echo "[1/6] Tao 4 GB Swap SSD (bao ve RAM cho AI OpenCLIP + SQL Server)..."
  fallocate -l 4G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=4096 status=progress
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q "/swapfile" /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
  sysctl -w vm.swappiness=20 >/dev/null
  echo 'vm.swappiness=20' > /etc/sysctl.d/99-agrobid-swap.conf
else
  echo "[1/6] Swap 4 GB da san sang."
fi

# 2. Cài đặt Docker Engine, Docker Compose plugin & python3-pil
echo "[2/6] Kiem tra va cai dat Docker Engine, Compose & Python Pillow..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg lsb-release openssl python3 python3-pil ufw

if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
fi

# 3. Khóa tường lửa UFW: CHỈ mở 22, 80, 443 (chặn hoàn toàn 1433, 5278, 8000 từ ngoài)
echo "[3/6] Cau hinh tuong lua UFW (chi mo 22/SSH, 80/HTTP, 443/HTTPS)..."
ufw allow 22/tcp >/dev/null || true
ufw allow 80/tcp >/dev/null || true
ufw allow 443/tcp >/dev/null || true
ufw --force enable >/dev/null || true

# 4. Tạo tệp .env với khóa bí mật ngẫu nhiên nếu chưa tồn tại
echo "[4/6] Khoi tao cau hinh bao mat .env..."
if [ ! -f ".env" ]; then
  SQL_PASS="AgB!$(openssl rand -hex 8)9a"
  JWT_KEY="$(openssl rand -hex 32)"
  ADMIN_PASS="Adm!$(openssl rand -hex 6)7z"
  if [ "${DOMAIN}" = ":80" ]; then
    PUBLIC_ORIGIN="http://localhost"
  else
    PUBLIC_ORIGIN="https://${DOMAIN}"
  fi

  cat > .env <<EOF
AGROBID_DOMAIN=${DOMAIN}
AGROBID_CORS_ORIGINS=${PUBLIC_ORIGIN}
MSSQL_SA_PASSWORD=${SQL_PASS}
AGROBID_JWT_SECRET=${JWT_KEY}
AGROBID_SEED_ADMIN_PASSWORD=${ADMIN_PASS}
EOF
  chmod 600 .env
  echo "  -> Da sinh moi .env an toan."
  echo "  -> [LUU LAI NGAY] Tai khoan Quan tri (Admin) cho ban public:"
  echo "       SDT     : 0917776313"
  echo "       Mat khau: ${ADMIN_PASS}"
else
  echo "  -> Su dung tep .env hien co."
fi

# 5. Build và khởi chạy toàn bộ cụm Docker (lần đầu tải PyTorch CPU + build mất ~5-8 phút)
echo "[5/6] Build va khoi chay cum Docker (SQL Server + AI + .NET 9 + Next.js + Caddy)..."
docker compose up -d --build

echo "  -> Dang doi Backend + HTTPS Caddy san sang..."
if [ "${DOMAIN}" = ":80" ]; then
  CHECK_URL="http://127.0.0.1/health"
else
  CHECK_URL="https://${DOMAIN}/health"
fi

for i in $(seq 1 45); do
  if curl -fsSk "${CHECK_URL}" >/dev/null 2>&1; then
    echo "  -> He thong da phan hoi healthy!"
    break
  fi
  sleep 3
done

# 6. Nạp bộ dữ liệu mẫu 72 giờ sạch + cài cron tự làm mới lúc 00:00 giờ Việt Nam (17:00 UTC)
echo "[6/6] Nap bo du lieu demo 72h & cai dat tu dong lam moi 00:00 (gio VN) moi ngay..."
chmod +x "${ROOT_DIR}/deploy/reset_public_demo.sh"
"${ROOT_DIR}/deploy/reset_public_demo.sh"

CRON_LINE="0 17 * * * root ${ROOT_DIR}/deploy/reset_public_demo.sh >> /var/log/agrobid-daily-reset.log 2>&1"
echo "${CRON_LINE}" > /etc/cron.d/agrobid-daily-reset
chmod 644 /etc/cron.d/agrobid-daily-reset

echo ""
echo "======================================================================"
echo "  TRIEN KHAI HOAN TAT!"
if [ "${DOMAIN}" = ":80" ]; then
  echo "  Link truy cap : http://$(curl -s ifconfig.me || echo '<AZURE_PUBLIC_IP>')"
else
  echo "  Link HTTPS    : https://${DOMAIN}"
fi
echo "  Tai khoan demo cong khai:"
echo "    - Khach vang lai : Xem truc tiep khong can dang nhap"
echo "    - Thuong lai 1   : 0902000001 / 123456 (Vi 100.000.000 d)"
echo "    - Nha vuon       : 0901000001 / 123456"
echo "    - Van chuyen     : 0903000001 / 123456"
echo "    - Hoac tu dang ky tai khoan moi tai /register"
echo "  (KHONG cong khai mat khau Admin trong .env cho nguoi la!)"
echo "======================================================================"
