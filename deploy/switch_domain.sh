#!/usr/bin/env bash
# ==============================================================================
# AgroBid AI - Đổi tên miền công khai (vd: agrobid.id.vn) & gắn mã xác minh Google Search Console
# Cách dùng:
#   1. Chỉ gắn mã Google Search Console (giữ nguyên tên miền hiện tại):
#      sudo ./deploy/switch_domain.sh --google-code="MA_XAC_MINH_GOOGLE"
#   2. Chuyển sang tên miền mới .id.vn (sau khi đã trỏ bản ghi DNS A -> 85.211.177.96):
#      sudo ./deploy/switch_domain.sh agrobid.id.vn
#   3. Đổi tên miền + gắn mã Google cùng lúc:
#      sudo ./deploy/switch_domain.sh agrobid.id.vn --google-code="MA_XAC_MINH_GOOGLE"
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

if [ ! -f ".env" ]; then
  echo "[LỖI] Không tìm thấy .env tại ${ROOT_DIR}/.env"
  exit 1
fi

NEW_DOMAIN=""
GOOGLE_CODE=""

for arg in "$@"; do
  case "$arg" in
    --google-code=*)
      GOOGLE_CODE="${arg#*=}"
      ;;
    *)
      if [ -z "${NEW_DOMAIN}" ]; then
        NEW_DOMAIN="${arg}"
      fi
      ;;
  esac
done

upsert_env() {
  local key="$1"
  local val="$2"
  if grep -q "^${key}=" .env; then
    sed -i "s|^${key}=.*|${key}=${val}|" .env
  else
    echo "${key}=${val}" >> .env
  fi
}

if [ -n "${NEW_DOMAIN}" ]; then
  echo "[1/3] Cap nhat ten mien moi: ${NEW_DOMAIN}"
  upsert_env "AGROBID_DOMAIN" "${NEW_DOMAIN}"
  upsert_env "AGROBID_CORS_ORIGINS" "https://${NEW_DOMAIN}"
  upsert_env "NEXT_PUBLIC_SITE_URL" "https://${NEW_DOMAIN}"
fi

if [ -n "${GOOGLE_CODE}" ]; then
  echo "[1/3] Gan ma xac minh Google Search Console..."
  upsert_env "NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION" "${GOOGLE_CODE}"
fi

echo "[2/3] Rebuild nhanh Frontend (cap nhat sitemap/robots/OpenGraph/Google meta)..."
docker compose up -d --build frontend backend caddy

echo "[3/3] Kiem tra trang thai..."
docker compose ps
echo "Hoan tat! Caddy se tu dong cap chung chi HTTPS moi trong 5-15 giay."
