"""
AgroBid - One-Click Public Demo Link Launcher (Cloudflare Quick Tunnel)
=======================================================================
Mở 2 đường hầm HTTPS công khai cho Backend (:5278) và Frontend (:3000),
tự cấu hình CORS (AGROBID_CORS_ORIGINS) & NEXT_PUBLIC_API_BASE, rồi in ra
đường link duy nhất để gửi Giảng viên test từ xa.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLOUDFLARED = ROOT / "tools" / "cloudflared" / "cloudflared.exe"
FE_DIR = ROOT / "src" / "AgroBid.Frontend"
BE_DIR = ROOT / "src" / "AgroBid.Backend" / "AgroBid.Presentation"
AI_DIR = ROOT / "src" / "AgroBid.AiService"
URL_RE = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")


def ensure_cloudflared() -> None:
    if CLOUDFLARED.exists():
        return
    CLOUDFLARED.parent.mkdir(parents=True, exist_ok=True)
    print("[1/5] Đang tải cloudflared.exe chính chủ vào tools/cloudflared/...")
    urllib.request.urlretrieve(
        "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe",
        str(CLOUDFLARED),
    )


def start_tunnel(port: int, name: str) -> tuple[subprocess.Popen, str]:
    proc = subprocess.Popen(
        [str(CLOUDFLARED), "tunnel", "--url", f"http://127.0.0.1:{port}", "--no-autoupdate"],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    found: list[str] = []

    def reader() -> None:
        assert proc.stdout is not None
        for line in proc.stdout:
            m = URL_RE.search(line)
            if m and not found:
                found.append(m.group(0))

    t = threading.Thread(target=reader, daemon=True)
    t.start()
    deadline = time.time() + 30
    while time.time() < deadline and not found:
        time.sleep(0.25)
    if not found:
        proc.terminate()
        raise RuntimeError(f"Không lấy được URL Cloudflare Tunnel cho {name} (cổng {port}).")
    return proc, found[0]


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    ensure_cloudflared()

    print("[2/5] Khởi động 2 đường hầm Cloudflare HTTPS (Backend :5278 & Frontend :3000)...")
    t_be, be_url = start_tunnel(5278, "Backend")
    t_fe, fe_url = start_tunnel(3000, "Frontend")
    print(f"  -> Backend HTTPS : {be_url}")
    print(f"  -> Frontend HTTPS: {fe_url}")

    print("[3/5] Ghi NEXT_PUBLIC_API_BASE vào src/AgroBid.Frontend/.env.local & build production...")
    (FE_DIR / ".env.local").write_text(
        f"NEXT_PUBLIC_API_BASE={be_url}\nNEXT_PUBLIC_AI_BASE=http://localhost:8000\n",
        encoding="utf-8",
    )
    subprocess.run("npm run build", cwd=str(FE_DIR), shell=True, check=True)

    print("[4/5] Khởi chạy Python AI (:8000), Backend .NET 9 (:5278 với CORS) và Frontend (:3000)...")
    py_exe = AI_DIR / ".venv" / "Scripts" / "python.exe"
    p_ai = subprocess.Popen([str(py_exe), "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000"], cwd=str(AI_DIR))

    be_env = os.environ.copy()
    be_env["AGROBID_CORS_ORIGINS"] = fe_url
    for bad_key in (
        "CustomBeforeMicrosoftCommonTargets",
        "CustomAfterMicrosoftCommonTargets",
        "CustomBeforeMicrosoftCSharpTargets",
        "CustomAfterMicrosoftCSharpTargets",
    ):
        be_env.pop(bad_key, None)
    be_env["EnableProjectDataOnBuild"] = "false"
    p_be = subprocess.Popen(["dotnet", "run", "--no-build"], cwd=str(BE_DIR), env=be_env)
    p_fe = subprocess.Popen("npm run start", cwd=str(FE_DIR), shell=True)

    print("\n" + "=" * 72)
    print("  [5/5] ĐÃ MỞ LINK DEMO CÔNG KHAI THÀNH CÔNG — GỬI GIẢNG VIÊN:")
    print(f"  >>> LINK TRUY CẬP: {fe_url}")
    print(f"  >>> API BACKEND  : {be_url}")
    print("  (Giữ cửa sổ này mở trong lúc giảng viên test; nhấn Ctrl+C để đóng)")
    print("=" * 72 + "\n")

    try:
        while True:
            time.sleep(2)
    except KeyboardInterrupt:
        print("\nĐang dừng các tiến trình và khôi phục .env.local về localhost...")
    finally:
        for p in (p_fe, p_be, p_ai, t_fe, t_be):
            try:
                p.terminate()
            except Exception:
                pass
        (FE_DIR / ".env.local").write_text(
            "NEXT_PUBLIC_API_BASE=http://localhost:5278\nNEXT_PUBLIC_AI_BASE=http://localhost:8000\n",
            encoding="utf-8",
        )


if __name__ == "__main__":
    main()
