"""
AgroBid AI Vision - Quantitative Robustness & Reject-Gate Benchmark
===================================================================
Evaluates the REAL production pipeline (YOLOv11n + OpenCLIP ViT-B-32 + OpenCV CIELAB/HSV)
with 100% blind filenames (zero filename leakage) across:
  - Group A (50 samples = 5 Mekong crops x 10 realistic capture conditions):
      Per-class Precision, Recall, F1-Score, Macro-F1, Confusion Matrix, Latency.
  - Group B (15 negative/trap samples = 5 heavy blur + 5 simulated rot/mold + 5 non-agricultural):
      Reject-Gate recall & False-Auto-Approve rate (BR-01).

Outputs:
  - benchmark_results.json
  - benchmark_report.md
"""

from __future__ import annotations

import json
import time
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Tuple

import cv2
import numpy as np
from PIL import Image

from vision_engine import VISION_ENGINE

OUT_DIR = Path(__file__).resolve().parent
IMG_DIR = OUT_DIR.parent.parent / "docs" / "AnhNongSan"

CLASSES = ["sầu riêng", "xoài", "bưởi", "cam", "dưa hấu"]
CLASS_FILES = {
    "sầu riêng": "saurieng.jpg",
    "xoài": "xoai.jpg",
    "bưởi": "buoi.jpg",
    "cam": "cam.jpg",
    "dưa hấu": "duahau.jpg",
}


def bgr_to_pil(bgr: np.ndarray) -> Image.Image:
    return Image.fromarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))


def rotate_bound(bgr: np.ndarray, angle_deg: float) -> np.ndarray:
    h, w = bgr.shape[:2]
    mat = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle_deg, 1.0)
    return cv2.warpAffine(bgr, mat, (w, h), borderMode=cv2.BORDER_REFLECT_101)


def center_crop_resize(bgr: np.ndarray, keep_ratio: float = 0.80) -> np.ndarray:
    h, w = bgr.shape[:2]
    nh, nw = int(h * keep_ratio), int(w * keep_ratio)
    y0, x0 = (h - nh) // 2, (w - nw) // 2
    cropped = bgr[y0 : y0 + nh, x0 : x0 + nw]
    return cv2.resize(cropped, (w, h), interpolation=cv2.INTER_AREA)


def adjust_brightness_contrast(bgr: np.ndarray, alpha: float, beta: float) -> np.ndarray:
    return cv2.convertScaleAbs(bgr, alpha=alpha, beta=beta)


def add_sensor_noise(bgr: np.ndarray, sigma: float = 12.0, seed: int = 42) -> np.ndarray:
    rng = np.random.default_rng(seed)
    noise = rng.normal(0.0, sigma, bgr.shape)
    noisy = np.clip(bgr.astype(np.float32) + noise, 0, 255).astype(np.uint8)
    return noisy


def jpeg_recompress(bgr: np.ndarray, quality: int = 45) -> np.ndarray:
    ok, buf = cv2.imencode(".jpg", bgr, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return bgr
    return cv2.imdecode(buf, cv2.IMREAD_COLOR)


def simulate_severe_rot_lesions(bgr: np.ndarray, seed: int = 7) -> np.ndarray:
    """Overlay realistic dark necrotic & gray-mold lesions over central fruit region."""
    out = bgr.copy()
    h, w = out.shape[:2]
    rng = np.random.default_rng(seed)
    for _ in range(18):
        cx = int(rng.integers(int(w * 0.22), int(w * 0.78)))
        cy = int(rng.integers(int(h * 0.22), int(h * 0.78)))
        rx = int(rng.integers(max(8, w // 18), max(16, w // 9)))
        ry = int(rng.integers(max(8, h // 18), max(16, h // 9)))
        angle = int(rng.integers(0, 180))
        # Dark brown-black rot core
        cv2.ellipse(out, (cx, cy), (rx, ry), angle, 0, 360, (18, 22, 28), -1)
        # Grayish mold halo
        cv2.ellipse(out, (cx, cy), (int(rx * 1.15), int(ry * 1.15)), angle, 0, 360, (145, 150, 148), 2)
    return cv2.GaussianBlur(out, (5, 5), 1.2)


def build_group_a_variants(bgr: np.ndarray, seed_base: int) -> List[Tuple[str, np.ndarray]]:
    return [
        ("original", bgr.copy()),
        ("flip_horizontal", cv2.flip(bgr, 1)),
        ("rotate_+15deg", rotate_bound(bgr, 15.0)),
        ("rotate_-15deg", rotate_bound(bgr, -15.0)),
        ("center_crop_80pct", center_crop_resize(bgr, 0.80)),
        ("low_light_-30pct", adjust_brightness_contrast(bgr, 0.72, -12)),
        ("bright_sun_+25pct", adjust_brightness_contrast(bgr, 1.22, 14)),
        ("low_contrast_haze", adjust_brightness_contrast(bgr, 0.78, 22)),
        ("mobile_sensor_noise", add_sensor_noise(bgr, 12.0, seed=seed_base)),
        ("zalo_jpeg_q45", jpeg_recompress(bgr, 45)),
    ]


def build_non_agri_samples() -> List[Tuple[str, np.ndarray]]:
    samples: List[Tuple[str, np.ndarray]] = []

    # 1. Solid blue technical canvas
    solid = np.full((360, 480, 3), (215, 115, 35), dtype=np.uint8)
    samples.append(("non_agri_solid_blue", solid))

    # 2. Simulated UI / document screenshot (white background + black text lines + header bar)
    doc = np.full((360, 480, 3), 245, dtype=np.uint8)
    cv2.rectangle(doc, (0, 0), (480, 56), (40, 40, 40), -1)
    for row in range(85, 330, 28):
        cv2.line(doc, (30, row), (440, row), (60, 60, 60), 3)
        cv2.putText(doc, "DOCUMENT INVOICE TABLE 2026", (34, row - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (20, 20, 20), 1)
    samples.append(("non_agri_document_text", doc))

    # 3. Black-and-white checkerboard calibration pattern
    board = np.zeros((360, 480, 3), dtype=np.uint8)
    tile = 40
    for y in range(0, 360, tile):
        for x in range(0, 480, tile):
            if ((x // tile) + (y // tile)) % 2 == 0:
                board[y : y + tile, x : x + tile] = (235, 235, 235)
    samples.append(("non_agri_checkerboard", board))

    # 4. Random RGB static noise
    rng = np.random.default_rng(2026)
    static = rng.integers(0, 256, size=(360, 480, 3), dtype=np.uint8)
    samples.append(("non_agri_random_static", static))

    # 5. Blue-gray geometric hardware / keyboard-like grid
    grid = np.full((360, 480, 3), (55, 50, 48), dtype=np.uint8)
    for y in range(50, 310, 45):
        for x in range(30, 450, 52):
            cv2.rectangle(grid, (x, y), (x + 42, y + 34), (165, 160, 155), -1)
            cv2.rectangle(grid, (x, y), (x + 42, y + 34), (25, 25, 25), 2)
    samples.append(("non_agri_keyboard_grid", grid))

    return samples


def run_benchmark() -> Dict:
    t_load0 = time.perf_counter()
    VISION_ENGINE.ensure_models_loaded()
    model_load_sec = round(time.perf_counter() - t_load0, 2)
    health = VISION_ENGINE.get_health_info()

    # Load 5 base Mekong fruit photos
    base_images: Dict[str, np.ndarray] = {}
    for cls, fname in CLASS_FILES.items():
        path = IMG_DIR / fname
        if not path.exists():
            raise FileNotFoundError(f"Missing base fruit image: {path}")
        bgr, _ = VISION_ENGINE.decode_bytes_image(path.read_bytes())
        base_images[cls] = bgr

    # =========================================================================
    # GROUP A: 50 classification & robustness samples (5 crops x 10 conditions)
    # =========================================================================
    confusion: Dict[str, Dict[str, int]] = {
        true_cls: {pred_cls: 0 for pred_cls in CLASSES + ["REJECTED"]}
        for true_cls in CLASSES
    }
    group_a_records: List[Dict] = []
    latencies_ms: List[float] = []
    sample_idx = 0

    for cls_i, true_cls in enumerate(CLASSES):
        variants = build_group_a_variants(base_images[true_cls], seed_base=100 + cls_i * 10)
        for cond_name, bgr in variants:
            sample_idx += 1
            pil = bgr_to_pil(bgr)
            t0 = time.perf_counter()
            report = VISION_ENGINE.inspect_single_image(bgr, pil, f"eval_a_{sample_idx:03d}.jpg", sample_idx)
            dt_ms = (time.perf_counter() - t0) * 1000.0
            latencies_ms.append(dt_ms)

            pred_label = (
                "REJECTED"
                if report.is_non_agricultural or report.detected_crop_key not in CLASSES
                else report.detected_crop_key
            )
            confusion[true_cls][pred_label] += 1
            correct = pred_label == true_cls
            group_a_records.append(
                {
                    "id": sample_idx,
                    "true_class": true_cls,
                    "condition": cond_name,
                    "predicted_class": pred_label,
                    "correct": correct,
                    "confidence_score": report.confidence_score,
                    "uniformity_ratio": report.uniformity_ratio,
                    "defect_rate": report.defect_rate,
                    "is_non_agricultural": report.is_non_agricultural,
                    "is_damaged_fruit": report.is_damaged_fruit,
                    "latency_ms": round(dt_ms, 1),
                }
            )

    # Compute Per-Class Precision, Recall, F1
    per_class_metrics: Dict[str, Dict[str, float]] = {}
    total_correct = 0
    total_samples = len(group_a_records)

    for cls in CLASSES:
        tp = confusion[cls][cls]
        total_correct += tp
        fn = sum(confusion[cls][other] for other in CLASSES + ["REJECTED"] if other != cls)
        fp = sum(confusion[other][cls] for other in CLASSES if other != cls)

        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
        cls_confs = [r["confidence_score"] for r in group_a_records if r["true_class"] == cls]

        per_class_metrics[cls] = {
            "support": tp + fn,
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": round(precision * 100.0, 2),
            "recall": round(recall * 100.0, 2),
            "f1_score": round(f1 * 100.0, 2),
            "avg_confidence": round(float(np.mean(cls_confs)), 2),
        }

    overall_accuracy = round((total_correct / total_samples) * 100.0, 2)
    macro_precision = round(float(np.mean([m["precision"] for m in per_class_metrics.values()])), 2)
    macro_recall = round(float(np.mean([m["recall"] for m in per_class_metrics.values()])), 2)
    macro_f1 = round(float(np.mean([m["f1_score"] for m in per_class_metrics.values()])), 2)

    # =========================================================================
    # GROUP B: 15 Negative / Trap Samples (Blur, Simulated Rot, Non-Agri)
    # =========================================================================
    group_b_records: List[Dict] = []

    # B1: 5 heavy motion/defocus blur samples
    for cls_i, cls in enumerate(CLASSES):
        sample_idx += 1
        blur_bgr = cv2.GaussianBlur(base_images[cls], (51, 51), 15)
        t0 = time.perf_counter()
        rep = VISION_ENGINE.inspect_single_image(blur_bgr, bgr_to_pil(blur_bgr), f"eval_b_{sample_idx:03d}.jpg", sample_idx)
        dt_ms = (time.perf_counter() - t0) * 1000.0
        latencies_ms.append(dt_ms)
        blocked_or_flagged = rep.confidence_score < 50.0 or rep.is_damaged_fruit
        false_auto_approved = rep.confidence_score >= 80.0 and not rep.is_damaged_fruit and not rep.is_non_agricultural
        group_b_records.append(
            {
                "category": "heavy_blur",
                "source": cls,
                "confidence_score": rep.confidence_score,
                "sharpness_score": rep.sharpness_score,
                "defect_rate": rep.defect_rate,
                "is_non_agricultural": rep.is_non_agricultural,
                "is_damaged_fruit": rep.is_damaged_fruit,
                "blocked_or_flagged": blocked_or_flagged,
                "false_auto_approved": false_auto_approved,
                "latency_ms": round(dt_ms, 1),
            }
        )

    # B2: 5 simulated severe rot/mold samples
    for cls_i, cls in enumerate(CLASSES):
        sample_idx += 1
        rot_bgr = simulate_severe_rot_lesions(base_images[cls], seed=500 + cls_i)
        t0 = time.perf_counter()
        rep = VISION_ENGINE.inspect_single_image(rot_bgr, bgr_to_pil(rot_bgr), f"eval_b_{sample_idx:03d}.jpg", sample_idx)
        dt_ms = (time.perf_counter() - t0) * 1000.0
        latencies_ms.append(dt_ms)
        # Either rejected (<50%), flagged damaged, or downgraded to Admin Review (<80%)
        blocked_or_flagged = rep.confidence_score < 80.0 or rep.is_damaged_fruit or rep.defect_rate >= 10.0
        false_auto_approved = rep.confidence_score >= 80.0 and not rep.is_damaged_fruit
        group_b_records.append(
            {
                "category": "simulated_rot_lesions",
                "source": cls,
                "confidence_score": rep.confidence_score,
                "sharpness_score": rep.sharpness_score,
                "defect_rate": rep.defect_rate,
                "is_non_agricultural": rep.is_non_agricultural,
                "is_damaged_fruit": rep.is_damaged_fruit,
                "blocked_or_flagged": blocked_or_flagged,
                "false_auto_approved": false_auto_approved,
                "latency_ms": round(dt_ms, 1),
            }
        )

    # B3: 5 non-agricultural samples
    for name, img_bgr in build_non_agri_samples():
        sample_idx += 1
        t0 = time.perf_counter()
        rep = VISION_ENGINE.inspect_single_image(img_bgr, bgr_to_pil(img_bgr), f"eval_b_{sample_idx:03d}.jpg", sample_idx)
        dt_ms = (time.perf_counter() - t0) * 1000.0
        latencies_ms.append(dt_ms)
        blocked_or_flagged = rep.is_non_agricultural and rep.confidence_score < 50.0
        false_auto_approved = rep.confidence_score >= 80.0 and not rep.is_non_agricultural
        group_b_records.append(
            {
                "category": "non_agricultural",
                "source": name,
                "confidence_score": rep.confidence_score,
                "sharpness_score": rep.sharpness_score,
                "defect_rate": rep.defect_rate,
                "is_non_agricultural": rep.is_non_agricultural,
                "is_damaged_fruit": rep.is_damaged_fruit,
                "blocked_or_flagged": blocked_or_flagged,
                "false_auto_approved": false_auto_approved,
                "latency_ms": round(dt_ms, 1),
            }
        )

    b_summary: Dict[str, Dict[str, float]] = {}
    for cat in ["heavy_blur", "simulated_rot_lesions", "non_agricultural"]:
        subset = [r for r in group_b_records if r["category"] == cat]
        caught = sum(1 for r in subset if r["blocked_or_flagged"])
        leaked = sum(1 for r in subset if r["false_auto_approved"])
        b_summary[cat] = {
            "total": len(subset),
            "caught_or_downgraded": caught,
            "detection_rate_pct": round((caught / len(subset)) * 100.0, 2),
            "false_auto_approved": leaked,
        }

    results = {
        "engine_name": health.get("engine_name"),
        "yolo11_ready": health.get("yolo11_ready"),
        "openclip_ready": health.get("openclip_ready"),
        "opencv_ready": health.get("opencv_ready"),
        "model_load_seconds": model_load_sec,
        "total_inferences": len(group_a_records) + len(group_b_records),
        "avg_latency_ms": round(float(np.mean(latencies_ms)), 1),
        "p95_latency_ms": round(float(np.percentile(latencies_ms, 95)), 1),
        "group_a": {
            "total_samples": total_samples,
            "correct_samples": total_correct,
            "overall_accuracy_pct": overall_accuracy,
            "macro_precision_pct": macro_precision,
            "macro_recall_pct": macro_recall,
            "macro_f1_pct": macro_f1,
            "per_class": per_class_metrics,
            "confusion_matrix": confusion,
            "misclassified": [r for r in group_a_records if not r["correct"]],
        },
        "group_b": {
            "total_samples": len(group_b_records),
            "total_false_auto_approved": sum(1 for r in group_b_records if r["false_auto_approved"]),
            "by_category": b_summary,
            "details": group_b_records,
        },
    }

    # Save JSON
    json_path = OUT_DIR / "benchmark_results.json"
    json_path.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")

    # Save Markdown Report
    md_lines = [
        "# Báo cáo Thực nghiệm Định lượng Mô hình AI Thị giác AgroBid",
        "",
        f"- **Pipeline thực thi**: `{results['engine_name']}`",
        f"- **Thời gian nạp mô hình lần đầu**: `{results['model_load_seconds']} s`",
        f"- **Tổng lượt suy luận độc lập (tên file mù 100%)**: `{results['total_inferences']}` ảnh",
        f"- **Độ trễ suy luận trung bình**: `{results['avg_latency_ms']} ms/ảnh` (P95: `{results['p95_latency_ms']} ms/ảnh`)",
        "",
        "## 1. Nhóm A — Kiểm thử độ bền nhiễu (Robustness) trên 50 biến thể mở rộng từ 5 ảnh gốc (5 lớp × 10 điều kiện chụp)",
        "",
        "> **Lưu ý phương pháp luận:** 50 mẫu này được sinh bằng biến đổi ảnh (data augmentation: xoay góc, thiếu sáng, dư sáng, giảm tương phản, nhiễu cảm biến, nén JPEG 45%) từ 5 ảnh thực địa gốc nhằm đánh giá **độ ổn định / độ bền nhiễu (robustness)** của pipeline Zero-Shot, **không đại diện cho độ chính xác tổng quát trên 50 lô nông sản độc lập ngoài vườn**.",
        "",
        f"- **Tỷ lệ nhất quán nhãn trên tập biến thể (Robustness Consistency)**: **{overall_accuracy}%** ({total_correct}/{total_samples})",
        f"- **Macro Precision (tập biến thể)**: **{macro_precision}%** | **Macro Recall**: **{macro_recall}%** | **Macro F1-Score**: **{macro_f1}%**",
        "",
        "| Lớp nông sản | Support | TP | FP | FN | Precision (%) | Recall (%) | F1-Score (%) | Confidence TB (%) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for cls in CLASSES:
        m = per_class_metrics[cls]
        md_lines.append(
            f"| {cls} | {m['support']} | {m['tp']} | {m['fp']} | {m['fn']} | "
            f"{m['precision']:.2f} | {m['recall']:.2f} | {m['f1_score']:.2f} | {m['avg_confidence']:.2f} |"
        )

    md_lines += [
        "",
        "### Ma trận nhầm lẫn (Confusion Matrix — Hàng: Nhãn thật, Cột: Dự đoán)",
        "",
        "| Nhãn thật \\ Dự đoán | " + " | ".join(CLASSES + ["REJECTED"]) + " |",
        "| :--- | " + " | ".join([":---:"] * (len(CLASSES) + 1)) + " |",
    ]
    for true_cls in CLASSES:
        row_vals = [str(confusion[true_cls][c]) for c in CLASSES + ["REJECTED"]]
        md_lines.append(f"| **{true_cls}** | " + " | ".join(row_vals) + " |")

    md_lines += [
        "",
        "## 2. Nhóm B — Kiểm thử thực nghiệm Cổng sàng lọc BR-01 trên tập mẫu nhỏ / mô phỏng (n = 5 mỗi nhóm)",
        "",
        "| Nhóm ca bẫy | Số mẫu | Chặn / Hạ hạng đúng | Tỷ lệ phát hiện (%) | Lọt duyệt tự động (≥ 80%) |",
        "| :--- | :---: | :---: | :---: | :---: |",
    ]
    for cat, s in b_summary.items():
        md_lines.append(
            f"| `{cat}` | {s['total']} | {s['caught_or_downgraded']}/{s['total']} | "
            f"{s['detection_rate_pct']:.2f}% | {s['false_auto_approved']} |"
        )

    md_lines += [
        "",
        "## 3. Giới hạn học thuật & Hướng phát triển",
        "",
        "- Thực nghiệm này đo lường tính ổn định (robustness) của pipeline Zero-Shot (YOLOv11n pre-trained COCO + OpenCLIP ViT-B-32 + OpenCV CIELAB/HSV) trên 5 ảnh thực địa gốc mở rộng thành 50 biến thể góc chụp/ánh sáng/nhiễu/nén JPEG và 15 ca bẫy.",
        "- Do YOLOv11n pre-trained COCO chưa có bộ trọng số riêng cho 5 nông sản nhiệt đới Việt Nam, hướng phát triển tiếp theo là thu thập 2.000–5.000 ảnh thực địa đa vườn/mùa vụ và fine-tune trực tiếp YOLOv11 cho bài toán vừa khoanh vùng vừa phân loại bệnh lý theo từng giống quả.",
    ]

    md_path = OUT_DIR / "benchmark_report.md"
    md_path.write_text("\n".join(md_lines) + "\n", encoding="utf-8")

    print("\n" + "\n".join(md_lines))
    return results


if __name__ == "__main__":
    run_benchmark()
