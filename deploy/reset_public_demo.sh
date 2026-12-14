#!/usr/bin/env bash
# ==============================================================================
# AgroBid AI - Script Làm Mới Dữ Liệu Public Sandbox (Chạy định kỳ 00:00 mỗi ngày)
# - Dọn rác giao dịch/tài khoản test của khách vãng lai, giữ 5 tài khoản chuẩn
# - Tái tạo 3 phiên đấu giá 72h qua luồng Python AI thật + 1 lô Cam sành chờ Admin duyệt
# - Dọn ảnh Bounding Box cũ quá 7 ngày trong volume AI để chống đầy ổ đĩa Azure
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

if [ ! -f ".env" ]; then
  echo "[LỖI] Không tìm thấy tệp .env tại ${ROOT_DIR}/.env"
  exit 1
fi

set -a
# shellcheck disable=SC1091
source ".env"
set +a

if [[ "${AGROBID_DOMAIN:-:80}" == ":80" ]]; then
  API_URL="http://127.0.0.1"
else
  API_URL="https://${AGROBID_DOMAIN}"
fi

echo "[$(date -u '+%Y-%m-%d %H:%M:%S UTC')] Bắt đầu làm mới dữ liệu Public Sandbox tại ${API_URL}..."

# Dọn ảnh Bounding Box cũ hơn 7 ngày để bảo vệ dung lượng đĩa VM
docker exec agrobid-ai sh -c 'find /app/outputs -maxdepth 1 -name "bbox_*.jpg" -mtime +7 -delete' || true

# Khởi động lại ngắn Backend để đặt lại bộ đếm Rate Limit trước khi seeder chạy 4 lượt kiểm định AI
docker compose restart backend >/dev/null
for i in $(seq 1 30); do
  if curl -fsSk "${API_URL}/health" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

AGROBID_SQL_DOCKER_CONTAINER="agrobid-sqlserver" \
AGROBID_SQL_USER="sa" \
AGROBID_SQL_PASSWORD="${MSSQL_SA_PASSWORD}" \
AGROBID_SEED_ADMIN_PASSWORD="${AGROBID_SEED_ADMIN_PASSWORD}" \
AGROBID_API_BASE="${API_URL}" \
AGROBID_SKIP_DIRECT_AI_HEALTH="1" \
python3 "${ROOT_DIR}/scripts/seed_clean_demo.py"

echo "[$(date -u '+%Y-%m-%d %H:%M:%S UTC')] Hoàn tất làm mới Public Sandbox!"
