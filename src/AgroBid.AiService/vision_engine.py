import base64
import io
import json
import math
import os
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

try:
    import onnxruntime as ort
    ORT_AVAILABLE = True
except Exception:
    ort = None
    ORT_AVAILABLE = False

SERVICE_DIR = Path(__file__).resolve().parent
MODELS_PROD_DIR = SERVICE_DIR / "models_prod"
OUTPUTS_DIR = SERVICE_DIR / "outputs"
OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)


# ==============================================================================
# MEKONG DELTA 5 KEY CROPS KNOWLEDGE BASE (RAG PRICING + AGRONOMY RULES)
# ==============================================================================
CROP_CATALOG: Dict[str, Dict[str, Any]] = {
    "sầu riêng": {
        "full_name": "Sầu riêng Ri6",
        "ascii_label": "Sau rieng Ri6",
        "origin": "Cai Lậy, Tiền Giang",
        "cold_temp": 13.5,
        "floor_price_per_kg": 65000.0,
        "healthy_rule": "Trái nguyên gai nở đều xanh rêu/nâu tự nhiên, không thối cuống, không nứt vỏ",
        "pathology_rule": "Sàng lọc nấm Phytophthora thối đen vỏ, mốc trắng/xám ở hộc múi và trái biến dạng",
    },
    "xoài": {
        "full_name": "Xoài cát Hòa Lộc",
        "ascii_label": "Xoai cat Hoa Loc",
        "origin": "Cao Lãnh, Đồng Tháp",
        "cold_temp": 12.5,
        "floor_price_per_kg": 32000.0,
        "healthy_rule": "Quả thuôn đều vỏ xanh phấn mịn hoặc vàng tươi căng bóng, không đốm đen thán thư",
        "pathology_rule": "Sàng lọc đốm đen loang lổ bệnh thán thư (Anthracnose), thối đầu cuống và dập chảy nhựa",
    },
    "bưởi": {
        "full_name": "Bưởi da xanh",
        "ascii_label": "Buoi da xanh",
        "origin": "Chợ Lách, Bến Tre",
        "cold_temp": 14.0,
        "floor_price_per_kg": 28000.0,
        "healthy_rule": "Quả cầu tròn vỏ xanh căng bóng đều mắt tinh dầu, cuống tươi chắc",
        "pathology_rule": "Sàng lọc vết thối mềm vàng nâu, sẹo loét sâu, ghẻ sẹo và nấm mốc vỏ",
    },
    "cam": {
        "full_name": "Cam sành Trà Ôn",
        "ascii_label": "Cam sanh Tra On",
        "origin": "Trà Ôn, Vĩnh Long",
        "cold_temp": 11.5,
        "floor_price_per_kg": 14000.0,
        "healthy_rule": "Quả tròn/dẹt vỏ sần bóng màu xanh đậm hoặc vàng cam tươi, không nấm mốc",
        "pathology_rule": "Sàng lọc nấm mốc xanh/trắng (Penicillium) phủ vỏ và vết dập úng nước",
    },
    "dưa hấu": {
        "full_name": "Dưa hấu không hạt",
        "ascii_label": "Dua hau khong hat",
        "origin": "Long Mỹ, Hậu Giang",
        "cold_temp": 12.0,
        "floor_price_per_kg": 12000.0,
        "healthy_rule": "Quả vỏ xanh sọc đậm rõ nét cứng cáp, không nứt vỡ hay thối đít quả",
        "pathology_rule": "Sàng lọc nứt vỡ chảy bọt chua, thối đít quả và dập úng",
    },
}

# Exact class order exported from custom-trained YOLOv11s & EfficientNet-B0 ONNX models
YOLO_CLASSES: List[str] = [
    "durian_fresh",         # 0
    "durian_damaged",       # 1
    "mango_fresh",          # 2
    "mango_damaged",        # 3
    "pomelo_fresh",         # 4
    "pomelo_damaged",       # 5
    "orange_fresh",         # 6
    "orange_damaged",       # 7
    "watermelon_fresh",     # 8
    "watermelon_damaged",   # 9
]
CLS_CLASSES: List[str] = YOLO_CLASSES + ["non_agricultural"]  # 10

PREFIX_TO_CROP_KEY: Dict[str, str] = {
    "durian": "sầu riêng",
    "mango": "xoài",
    "pomelo": "bưởi",
    "orange": "cam",
    "watermelon": "dưa hấu",
}

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)


def _softmax(x: np.ndarray) -> np.ndarray:
    shifted = x - np.max(x, axis=-1, keepdims=True)
    ex = np.exp(shifted)
    return ex / np.sum(ex, axis=-1, keepdims=True)


@dataclass
class DetectionBox:
    x1: int
    y1: int
    x2: int
    y2: int
    label: str
    confidence: float
    is_defect: bool = False
    crop_key: str = ""
    raw_yolo_conf: float = 0.0
    damaged_prob: float = 0.0


@dataclass
class SingleImageAnalysis:
    index: int
    file_name: str
    resolution: str
    is_non_agricultural: bool
    is_damaged_fruit: bool
    detected_crop_key: str
    detected_crop_name: str
    quality_status_label: str
    confidence_score: float
    uniformity_ratio: float
    defect_rate: float
    healthy_score: float
    minor_blemish_score: float
    severe_damage_score: float
    probabilities: Dict[str, float]
    extracted_signs: List[str]
    bounding_box_image_url: str
    annotated_image_data_url: str
    detected_fruit_count: int
    sharpness_score: float
    detections: List[Dict[str, Any]] = field(default_factory=list)


class AgroBidFruitVisionEngine:
    """
    AgroBid Deep Vision Engine v3.0 (Two-Stage Pure-ONNX Architecture):
      - Stage 1: Custom Fine-Tuned YOLOv11s-ONNX (10 Fresh/Damaged Mekong Delta classes + hard negatives)
                 -> Real-time individual fruit localization & plastic-basket/background exclusion (~60 ms CPU)
      - Stage 2: Custom Fine-Tuned EfficientNet-B0-ONNX (11-class fine-grained per-fruit verifier)
                 -> Per-fruit 224x224 surface texture, pathology & non-agricultural verification (~5 ms/crop CPU)
      - Stage 3: Per-Box OpenCV CIELAB Uniformity & Interior Lesion Support
                 -> Size/color uniformity and supplementary interior rot inspection strictly inside detected fruits
    Zero PyTorch / OpenCLIP runtime overhead (~220 MB RAM total, ~90-180 ms/image on Azure CPU).
    """

    def __init__(self) -> None:
        self._yolo_sess = None
        self._yolo_in_name: Optional[str] = None
        self._yolo_imgsz: int = 512

        self._cls_sess = None
        self._cls_in_name: Optional[str] = None

        self._loaded = False
        self._init_errors: List[str] = []
        self._metadata: Dict[str, Any] = {}

    def ensure_models_loaded(self) -> None:
        if self._loaded:
            return
        self._loaded = True

        meta_path = MODELS_PROD_DIR / "model_metadata.json"
        if meta_path.exists():
            try:
                self._metadata = json.loads(meta_path.read_text(encoding="utf-8"))
                self._yolo_imgsz = int(self._metadata.get("imgsz", 512))
            except Exception:
                self._metadata = {}

        if not ORT_AVAILABLE:
            self._init_errors.append("onnxruntime is not installed.")
            return

        sess_opts = ort.SessionOptions()
        sess_opts.intra_op_num_threads = int(os.environ.get("AGROBID_ORT_THREADS", "2"))
        sess_opts.inter_op_num_threads = 1
        sess_opts.enable_mem_pattern = True
        sess_opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL

        # Load Stage-1 YOLOv11s ONNX (fallback to YOLOv11n ONNX if present)
        for candidate in ("agrobid_yolo11s.onnx", "agrobid_yolo11n.onnx"):
            yp = MODELS_PROD_DIR / candidate
            if yp.exists():
                try:
                    self._yolo_sess = ort.InferenceSession(
                        str(yp), sess_options=sess_opts, providers=["CPUExecutionProvider"]
                    )
                    self._yolo_in_name = self._yolo_sess.get_inputs()[0].name
                    break
                except Exception as exc:
                    self._init_errors.append(f"Failed to load {candidate}: {exc}")

        if self._yolo_sess is None:
            self._init_errors.append(f"No YOLOv11 ONNX model found in {MODELS_PROD_DIR}")

        # Load Stage-2 EfficientNet-B0 ONNX
        cp = MODELS_PROD_DIR / "agrobid_effnet_cls.onnx"
        if cp.exists():
            try:
                self._cls_sess = ort.InferenceSession(
                    str(cp), sess_options=sess_opts, providers=["CPUExecutionProvider"]
                )
                self._cls_in_name = self._cls_sess.get_inputs()[0].name
            except Exception as exc:
                self._init_errors.append(f"Failed to load agrobid_effnet_cls.onnx: {exc}")
        else:
            self._init_errors.append(f"Missing {cp}")

    @property
    def engine_name(self) -> str:
        parts = []
        if self._yolo_sess is not None:
            parts.append("AgroBid YOLOv11s-ONNX")
        if self._cls_sess is not None:
            parts.append("EfficientNet-B0-ONNX")
        parts.append("CIELAB Metrology")
        return " + ".join(parts)

    def get_health_info(self) -> Dict[str, Any]:
        self.ensure_models_loaded()
        return {
            "yolo11_ready": self._yolo_sess is not None,
            "effnet_verifier_ready": self._cls_sess is not None,
            "openclip_ready": False,  # Replaced by lighter custom-trained ONNX verifier
            "opencv_ready": True,
            "runtime": "ONNXRuntime CPU (Zero-PyTorch)",
            "engine_name": self.engine_name,
            "model_metadata": {
                "model_name": self._metadata.get("model_name"),
                "imgsz": self._yolo_imgsz,
                "detector_onnx_mb": self._metadata.get("onnx_size_mb"),
                "verifier_onnx_mb": self._metadata.get("stage2_crop_verifier", {}).get("onnx_size_mb"),
                "held_out_test_accuracy_pct": self._metadata.get("stage2_crop_verifier", {}).get("held_out_test_accuracy_pct"),
            },
            "init_notes": self._init_errors,
        }

    # ------------------------------------------------------------------
    # IMAGE DECODING
    # ------------------------------------------------------------------
    @staticmethod
    def decode_base64_image(data_url_or_b64: str) -> Tuple[np.ndarray, Image.Image]:
        raw = data_url_or_b64.strip()
        if "," in raw and raw.startswith("data:"):
            raw = raw.split(",", 1)[1]
        img_bytes = base64.b64decode(raw)
        return AgroBidFruitVisionEngine.decode_bytes_image(img_bytes)

    @staticmethod
    def decode_bytes_image(img_bytes: bytes) -> Tuple[np.ndarray, Image.Image]:
        pil_img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
        max_side = 1024
        if max(pil_img.width, pil_img.height) > max_side:
            pil_img.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
        rgb = np.array(pil_img)
        bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
        return bgr, pil_img

    # ------------------------------------------------------------------
    # STAGE 1: SHARPNESS & EXPOSURE QUALITY
    # ------------------------------------------------------------------
    @staticmethod
    def compute_sharpness_score(bgr: np.ndarray) -> Tuple[float, float]:
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
        h, w = gray.shape
        scale = 512.0 / max(h, w, 1)
        new_size = (max(32, int(w * scale)), max(32, int(h * scale)))
        resized_gray = cv2.resize(gray, new_size, interpolation=cv2.INTER_AREA)
        resized_hsv = cv2.resize(hsv, new_size, interpolation=cv2.INTER_AREA)
        lap = cv2.Laplacian(resized_gray, cv2.CV_64F)

        fg_mask = ~((resized_hsv[:, :, 1] < 20) & (resized_hsv[:, :, 2] > 225))
        if int(np.sum(fg_mask)) >= 500:
            lap_var = float(np.var(lap[fg_mask]))
        else:
            lap_var = float(lap.var())

        score = min(100.0, max(5.0, 100.0 * (1.0 - math.exp(-lap_var / 130.0))))
        return round(score, 1), round(lap_var, 1)

    # ------------------------------------------------------------------
    # STAGE 2: CUSTOM FINE-TUNED YOLOv11s ONNX DETECTOR
    # ------------------------------------------------------------------
    def run_yolo11_onnx(
        self,
        bgr: np.ndarray,
        conf_thr: float = 0.22,
        iou_thr: float = 0.45,
    ) -> List[Tuple[int, int, int, int, int, float]]:
        """Returns list of (x1, y1, x2, y2, yolo_cls_id, conf) sorted by conf descending."""
        if self._yolo_sess is None or self._yolo_in_name is None:
            return []

        h, w = bgr.shape[:2]
        imgsz = self._yolo_imgsz
        r = min(imgsz / float(h), imgsz / float(w))
        nw, nh = int(round(w * r)), int(round(h * r))
        dw, dh = (imgsz - nw) / 2.0, (imgsz - nh) / 2.0
        top, bottom = int(round(dh - 0.1)), int(round(dh + 0.1))
        left, right = int(round(dw - 0.1)), int(round(dw + 0.1))

        resized = cv2.resize(bgr, (nw, nh), interpolation=cv2.INTER_LINEAR)
        padded = cv2.copyMakeBorder(
            resized, top, bottom, left, right, cv2.BORDER_CONSTANT, value=(114, 114, 114)
        )
        rgb = cv2.cvtColor(padded, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        inp = np.transpose(rgb, (2, 0, 1))[None, ...]

        raw = self._yolo_sess.run(None, {self._yolo_in_name: inp})[0]
        preds = raw[0].T  # (N, 4 + num_classes)
        scores = preds[:, 4:]
        cls_ids = np.argmax(scores, axis=1)
        confs = scores[np.arange(len(cls_ids)), cls_ids]

        keep = confs >= conf_thr
        if not np.any(keep):
            return []

        bxy = preds[keep, :4]
        cls_ids = cls_ids[keep]
        confs = confs[keep]

        x1 = np.clip((bxy[:, 0] - bxy[:, 2] / 2.0 - left) / r, 0, w)
        y1 = np.clip((bxy[:, 1] - bxy[:, 3] / 2.0 - top) / r, 0, h)
        x2 = np.clip((bxy[:, 0] + bxy[:, 2] / 2.0 - left) / r, 0, w)
        y2 = np.clip((bxy[:, 1] + bxy[:, 3] / 2.0 - top) / r, 0, h)

        nms_boxes = np.stack([x1, y1, np.maximum(1.0, x2 - x1), np.maximum(1.0, y2 - y1)], axis=1).tolist()
        idxs = cv2.dnn.NMSBoxes(nms_boxes, confs.tolist(), conf_thr, iou_thr)
        if len(idxs) == 0:
            return []

        raw_dets: List[Tuple[int, int, int, int, int, float]] = []
        img_area = float(h * w)
        for i in np.array(idxs).flatten():
            bx1, by1, bx2, by2 = int(round(x1[i])), int(round(y1[i])), int(round(x2[i])), int(round(y2[i]))
            if (bx2 - bx1) < 16 or (by2 - by1) < 16:
                continue
            if ((bx2 - bx1) * (by2 - by1)) < img_area * 0.004:
                continue
            raw_dets.append((bx1, by1, bx2, by2, int(cls_ids[i]), float(confs[i])))

        # Filter giant container-wrapping box if >= 2 individual fruit boxes already sit inside it
        clean_dets: List[Tuple[int, int, int, int, int, float]] = []
        for idx_i, d in enumerate(raw_dets):
            area_d = float((d[2] - d[0]) * (d[3] - d[1]))
            if area_d > img_area * 0.68:
                inside = 0
                for idx_j, o in enumerate(raw_dets):
                    if idx_i == idx_j:
                        continue
                    area_o = float((o[2] - o[0]) * (o[3] - o[1]))
                    if area_o < area_d * 0.65:
                        cx, cy = (o[0] + o[2]) / 2.0, (o[1] + o[3]) / 2.0
                        if d[0] <= cx <= d[2] and d[1] <= cy <= d[3]:
                            inside += 1
                if inside >= 2:
                    continue
            clean_dets.append(d)

        clean_dets.sort(key=lambda t: t[5], reverse=True)
        return clean_dets[:12]

    # ------------------------------------------------------------------
    # STAGE 3: CUSTOM FINE-TUNED EFFICIENTNET-B0 ONNX CROP VERIFIER
    # ------------------------------------------------------------------
    @staticmethod
    def _prep_effnet_crop(bgr_crop: np.ndarray) -> np.ndarray:
        rgb = cv2.cvtColor(cv2.resize(bgr_crop, (224, 224), interpolation=cv2.INTER_LINEAR), cv2.COLOR_BGR2RGB)
        arr = rgb.astype(np.float32) / 255.0
        chw = np.transpose(arr, (2, 0, 1))
        return (chw - IMAGENET_MEAN) / IMAGENET_STD

    def run_effnet_batch(self, bgr_crops: List[np.ndarray]) -> Optional[np.ndarray]:
        if self._cls_sess is None or self._cls_in_name is None or not bgr_crops:
            return None
        batch = np.stack([self._prep_effnet_crop(c) for c in bgr_crops], axis=0).astype(np.float32)
        logits = self._cls_sess.run(None, {self._cls_in_name: batch})[0]
        return _softmax(logits)  # shape (B, 11)

    @staticmethod
    def _extract_padded_crop(bgr: np.ndarray, x1: int, y1: int, x2: int, y2: int, pad: float = 0.06) -> np.ndarray:
        h, w = bgr.shape[:2]
        pw, ph = int((x2 - x1) * pad), int((y2 - y1) * pad)
        cx1, cy1 = max(0, x1 - pw), max(0, y1 - ph)
        cx2, cy2 = min(w, x2 + pw), min(h, y2 + ph)
        if cx2 <= cx1 + 4 or cy2 <= cy1 + 4:
            return bgr
        return bgr[cy1:cy2, cx1:cx2]

    @staticmethod
    def _tight_foreground_box(bgr: np.ndarray) -> Tuple[int, int, int, int]:
        h, w = bgr.shape[:2]
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
        fg = ~(((hsv[:, :, 1] < 20) & (hsv[:, :, 2] > 225)) | (hsv[:, :, 2] < 14))
        fg_u8 = cv2.morphologyEx((fg.astype(np.uint8)) * 255, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
        contours, _ = cv2.findContours(fg_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if contours:
            largest = max(contours, key=cv2.contourArea)
            if cv2.contourArea(largest) >= 0.08 * h * w:
                x, y, bw, bh = cv2.boundingRect(largest)
                return x, y, x + bw, y + bh
        return int(w * 0.06), int(h * 0.06), int(w * 0.94), int(h * 0.94)

    # ------------------------------------------------------------------
    # STAGE 4: PER-BOX CIELAB UNIFORMITY & INTERIOR LESION SUPPORT
    # (Runs STRICTLY inside deep-detected fruit bounding boxes -> ZERO basket bleed!)
    # ------------------------------------------------------------------
    @staticmethod
    def analyze_per_box_metrology(
        bgr: np.ndarray,
        fruit_boxes: List[DetectionBox],
        crop_key: str,
    ) -> Tuple[float, float, List[DetectionBox]]:
        """Returns: (interior_lesion_pct, uniformity_ratio, localized_lesion_boxes)"""
        if not fruit_boxes:
            return 0.0, 72.0, []

        h, w = bgr.shape[:2]
        lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)

        a_vals: List[np.ndarray] = []
        b_vals: List[np.ndarray] = []
        total_inner_px = 0
        total_lesion_px = 0
        lesion_boxes: List[DetectionBox] = []

        for fb in fruit_boxes:
            bw, bh = fb.x2 - fb.x1, fb.y2 - fb.y1
            if bw < 16 or bh < 16:
                continue
            # Shrink inward by 14% margin to stay strictly on fruit skin, avoiding shadows/baskets
            mx, my = int(bw * 0.14), int(bh * 0.14)
            ix1, iy1 = max(0, fb.x1 + mx), max(0, fb.y1 + my)
            ix2, iy2 = min(w, fb.x2 - mx), min(h, fb.y2 - my)
            if ix2 <= ix1 + 6 or iy2 <= iy1 + 6:
                continue

            sub_lab = lab[iy1:iy2, ix1:ix2]
            sub_hsv = hsv[iy1:iy2, ix1:ix2]
            H = sub_hsv[:, :, 0].astype(np.float32) * 2.0
            S = sub_hsv[:, :, 1].astype(np.float32) / 255.0 * 100.0
            V = sub_hsv[:, :, 2].astype(np.float32) / 255.0 * 100.0
            L = sub_lab[:, :, 0].astype(np.float32)
            A = sub_lab[:, :, 1].astype(np.float32)
            B = sub_lab[:, :, 2].astype(np.float32)

            valid = (V > 14) & ~((S < 10) & (V > 88))
            v_px = int(np.sum(valid))
            if v_px < 40:
                continue

            a_vals.append(A[valid])
            b_vals.append(B[valid])
            total_inner_px += v_px

            # Supplementary localized rot/mold mask strictly inside fruit skin
            brown_rot = valid & (H >= 6) & (H <= 30) & (S >= 22) & (S <= 62) & (V >= 15) & (V <= 42) & (A > 130)
            median_L = float(np.median(L[valid]))
            if crop_key in ("xoài", "bưởi", "cam"):
                dark_spots = valid & (L < max(40.0, median_L - 62.0)) & (S < 55) & (A > 122)
            else:
                dark_spots = np.zeros_like(valid, dtype=bool)
            mold = valid & (H >= 140) & (H <= 215) & (S >= 9) & (S <= 27) & (V >= 36) & (V <= 70)

            lesion_u8 = ((brown_rot | dark_spots | mold).astype(np.uint8)) * 255
            lesion_u8 = cv2.morphologyEx(lesion_u8, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
            l_px = int(np.sum(lesion_u8 > 0))
            total_lesion_px += l_px

            if fb.is_defect and l_px >= max(60, int(v_px * 0.04)) and len(lesion_boxes) < 4:
                cnts, _ = cv2.findContours(lesion_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                if cnts:
                    c = max(cnts, key=cv2.contourArea)
                    lx, ly, lw, lh = cv2.boundingRect(c)
                    lesion_boxes.append(
                        DetectionBox(ix1 + lx, iy1 + ly, ix1 + lx + lw, iy1 + ly + lh, "Vết hư/mốc", 85.0, True)
                    )

        if not a_vals or total_inner_px < 40:
            return 0.0, 75.0, lesion_boxes

        all_a = np.concatenate(a_vals)
        all_b = np.concatenate(b_vals)
        a_std = float(np.std(all_a))
        b_std = float(np.std(all_b))
        color_scale = 0.22 if crop_key == "dưa hấu" else 0.40
        color_unif = max(64.0, min(98.5, 102.0 - (a_std + b_std) * color_scale))

        if len(fruit_boxes) >= 2:
            areas = np.array([(b.x2 - b.x1) * (b.y2 - b.y1) for b in fruit_boxes], dtype=np.float32)
            cv_area = float(np.std(areas) / max(1.0, float(np.mean(areas))))
            size_unif = max(65.0, min(98.5, 98.5 - cv_area * 26.0))
            uniformity = 0.65 * color_unif + 0.35 * size_unif
        else:
            uniformity = color_unif

        lesion_pct = min(75.0, (total_lesion_px / max(1, total_inner_px)) * 100.0)
        return round(lesion_pct, 1), round(uniformity, 1), lesion_boxes

    # ------------------------------------------------------------------
    # STAGE 5: SMART NON-OVERLAPPING BOUNDING-BOX IMAGE RENDERER
    # ------------------------------------------------------------------
    @staticmethod
    def render_annotated_image(
        pil_img: Image.Image,
        fruit_boxes: List[DetectionBox],
        defect_boxes: List[DetectionBox],
        banner_text: str,
        is_rejected: bool,
        is_review: bool,
    ) -> Tuple[str, str]:
        canvas = pil_img.copy()
        draw = ImageDraw.Draw(canvas, "RGBA")
        w, h = canvas.size

        line_w = max(2, min(4, int(min(w, h) / 200)))
        try:
            font_size = max(12, min(16, int(min(w, h) / 34)))
            font = ImageFont.truetype("arial.ttf", font_size)
        except Exception:
            font = ImageFont.load_default()

        placed_tags: List[Tuple[int, int, int, int]] = []

        def _overlaps_any(rect: Tuple[int, int, int, int]) -> bool:
            rx1, ry1, rx2, ry2 = rect
            for px1, py1, px2, py2 in placed_tags:
                if rx1 < px2 and rx2 > px1 and ry1 < py2 and ry2 > py1:
                    return True
            return False

        for idx, b in enumerate(fruit_boxes, start=1):
            x1, y1 = max(2, b.x1), max(2, b.y1)
            x2, y2 = min(w - 2, b.x2), min(h - 2, b.y2)
            if x2 <= x1 or y2 <= y1:
                continue

            if b.is_defect or is_rejected:
                box_color = (220, 38, 38, 255)
                fill_tint = (220, 38, 38, 32)
            elif is_review:
                box_color = (217, 119, 6, 255)
                fill_tint = (217, 119, 6, 24)
            else:
                box_color = (16, 185, 129, 255)
                fill_tint = (16, 185, 129, 20)

            draw.rectangle([x1, y1, x2, y2], fill=fill_tint, outline=box_color, width=line_w)

            # YOLOv11-style corner accents
            c_len = max(10, min(22, (x2 - x1) // 5, (y2 - y1) // 5))
            cw = line_w + 1
            for (cx, cy, dx, dy) in [
                (x1, y1, c_len, c_len),
                (x2, y1, -c_len, c_len),
                (x1, y2, c_len, -c_len),
                (x2, y2, -c_len, -c_len),
            ]:
                draw.line([(cx, cy), (cx + dx, cy)], fill=box_color, width=cw)
                draw.line([(cx, cy), (cx, cy + dy)], fill=box_color, width=cw)

            tag = f"#{idx} {b.label} {b.confidence:.0f}%"
            tb = draw.textbbox((0, 0), tag, font=font)
            tw, th = tb[2] - tb[0], tb[3] - tb[1]
            tag_w, tag_h = tw + 10, th + 6

            # Smart non-overlapping pill tag placement
            tx = min(max(4, x1), max(4, w - tag_w - 4))
            ty = max(4, y1 - tag_h - 2)
            for shift in range(6):
                cand = (tx, ty, tx + tag_w, ty + tag_h)
                if not _overlaps_any(cand):
                    break
                ty = min(h - tag_h - 32, ty + tag_h + 2)
            placed_tags.append((tx, ty, tx + tag_w, ty + tag_h))
            draw.rectangle([tx, ty, min(w - 2, tx + tag_w), ty + tag_h], fill=box_color)
            draw.text((tx + 5, ty + 2), tag, fill=(255, 255, 255, 255), font=font)

        for d in defect_boxes:
            draw.rectangle(
                [d.x1, d.y1, d.x2, d.y2],
                fill=(239, 68, 68, 50),
                outline=(239, 68, 68, 255),
                width=max(2, line_w),
            )

        # Clean bottom-left HUD banner
        hb = draw.textbbox((0, 0), banner_text, font=font)
        hw, hh = hb[2] - hb[0], hb[3] - hb[1]
        by1 = max(8, h - hh - 18)
        draw.rectangle([8, by1, min(w - 8, 22 + hw), min(h - 6, by1 + hh + 12)], fill=(20, 61, 40, 230))
        draw.text((15, by1 + 5), banner_text, fill=(163, 230, 53, 255), font=font)

        out_name = f"bbox_{uuid.uuid4().hex[:12]}.jpg"
        out_path = OUTPUTS_DIR / out_name
        canvas.save(out_path, format="JPEG", quality=86)

        preview = canvas.copy()
        preview.thumbnail((640, 640), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        preview.save(buf, format="JPEG", quality=80)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"/outputs/{out_name}", f"data:image/jpeg;base64,{b64}"

    # ------------------------------------------------------------------
    # MAIN TWO-STAGE PURE-ONNX INSPECTION PIPELINE (100% PIXEL-DRIVEN)
    # ------------------------------------------------------------------
    def inspect_single_image(
        self,
        bgr: np.ndarray,
        pil_img: Image.Image,
        file_name: str,
        index: int = 1,
        resolution: Optional[str] = None,
    ) -> SingleImageAnalysis:
        self.ensure_models_loaded()
        h, w = bgr.shape[:2]
        res_str = resolution or f"{w}x{h}px"
        crop_keys_5 = list(CROP_CATALOG.keys())
        signs: List[str] = []

        # 1. Sharpness / Blur assessment
        sharpness_score, lap_var = self.compute_sharpness_score(bgr)
        is_blurry = sharpness_score < 22.0

        # 2. Stage-1 Custom YOLOv11s ONNX Individual Fruit Detection
        yolo_dets = self.run_yolo11_onnx(bgr, conf_thr=0.22, iou_thr=0.45)

        verified_boxes: List[DetectionBox] = []
        species_accum = {k: 0.0 for k in crop_keys_5}
        is_non_agri = False
        damaged_prob_list: List[float] = []
        yolo_conf_list: List[float] = []

        if yolo_dets and self._cls_sess is not None:
            # Stage-2 Batched EfficientNet-B0 ONNX Verification on up to 8 individual fruit crops
            top_dets = yolo_dets[:8]
            crops = [self._extract_padded_crop(bgr, d[0], d[1], d[2], d[3]) for d in top_dets]
            probs_batch = self.run_effnet_batch(crops)
            assert probs_batch is not None

            for (bx1, by1, bx2, by2, y_cid, y_conf), pr in zip(top_dets, probs_batch):
                # Stage-2 hard-negative filter: discard bogus boxes on baskets, hands, keyboards, apples...
                if float(pr[10]) >= 0.45:
                    continue

                # Weighted fusion: 72% Stage-2 fine-grained texture + 28% Stage-1 YOLOv11s localization class
                fused = pr[:10].astype(np.float64) * 0.72
                fused[y_cid] += float(y_conf) * 0.28

                best_10 = int(np.argmax(fused))
                cls_name = YOLO_CLASSES[best_10]
                base_en, qual_state = cls_name.split("_", 1)
                c_key = PREFIX_TO_CROP_KEY[base_en]

                # Per-fruit damaged probability (sum of all 5 damaged channels in Stage-2 + YOLO damaged vote)
                dmg_p = float(np.sum(pr[[1, 3, 5, 7, 9]]))
                if YOLO_CLASSES[y_cid].endswith("_damaged"):
                    dmg_p = max(dmg_p, 0.55 * float(y_conf) + 0.45 * dmg_p)

                box_is_damaged = (qual_state == "damaged") or (dmg_p >= 0.46)
                # Individual per-fruit confidence (authentic model probability for THIS fruit!)
                box_conf_pct = round(min(99.0, max(35.0, float(pr[best_10]) * 100.0)), 1)

                # Accumulate 5-species distribution for UI chart
                for i_c, yn in enumerate(YOLO_CLASSES):
                    ck = PREFIX_TO_CROP_KEY[yn.split("_")[0]]
                    species_accum[ck] += float(fused[i_c])

                ascii_lbl = CROP_CATALOG[c_key]["ascii_label"]
                tag_lbl = f"{ascii_lbl} (Loi)" if box_is_damaged else ascii_lbl

                verified_boxes.append(
                    DetectionBox(
                        x1=bx1,
                        y1=by1,
                        x2=bx2,
                        y2=by2,
                        label=tag_lbl,
                        confidence=box_conf_pct,
                        is_defect=box_is_damaged,
                        crop_key=c_key,
                        raw_yolo_conf=float(y_conf),
                        damaged_prob=dmg_p,
                    )
                )
                damaged_prob_list.append(dmg_p)
                yolo_conf_list.append(float(y_conf))

            if not verified_boxes:
                is_non_agri = True

        elif not yolo_dets and self._cls_sess is not None:
            # Stage-1 found 0 boxes: check Stage-2 on full frame (handles extreme closeup rotten fruit vs non-agri!)
            full_pr = self.run_effnet_batch([bgr])
            assert full_pr is not None
            pr0 = full_pr[0]
            best_10_prob = float(np.max(pr0[:10]))
            non_agri_p = float(pr0[10])

            if non_agri_p >= 0.35 or best_10_prob < 0.55:
                is_non_agri = True
                for i_c, yn in enumerate(YOLO_CLASSES):
                    ck = PREFIX_TO_CROP_KEY[yn.split("_")[0]]
                    species_accum[ck] += float(pr0[i_c])
            else:
                best_10 = int(np.argmax(pr0[:10]))
                cls_name = YOLO_CLASSES[best_10]
                base_en, qual_state = cls_name.split("_", 1)
                c_key = PREFIX_TO_CROP_KEY[base_en]
                dmg_p = float(np.sum(pr0[[1, 3, 5, 7, 9]]))
                box_is_damaged = (qual_state == "damaged") or (dmg_p >= 0.45)
                fx1, fy1, fx2, fy2 = self._tight_foreground_box(bgr)
                ascii_lbl = CROP_CATALOG[c_key]["ascii_label"]
                verified_boxes.append(
                    DetectionBox(
                        x1=fx1,
                        y1=fy1,
                        x2=fx2,
                        y2=fy2,
                        label=f"{ascii_lbl} (Loi)" if box_is_damaged else ascii_lbl,
                        confidence=round(best_10_prob * 100.0, 1),
                        is_defect=box_is_damaged,
                        crop_key=c_key,
                        raw_yolo_conf=0.45,
                        damaged_prob=dmg_p,
                    )
                )
                damaged_prob_list.append(dmg_p)
                yolo_conf_list.append(0.45)
                for i_c, yn in enumerate(YOLO_CLASSES):
                    ck = PREFIX_TO_CROP_KEY[yn.split("_")[0]]
                    species_accum[ck] += float(pr0[i_c])

        elif yolo_dets:
            # Stage-1 only fallback (if Stage-2 ONNX missing)
            for bx1, by1, bx2, by2, y_cid, y_conf in yolo_dets[:8]:
                cls_name = YOLO_CLASSES[y_cid]
                base_en, qual_state = cls_name.split("_", 1)
                c_key = PREFIX_TO_CROP_KEY[base_en]
                box_is_damaged = qual_state == "damaged"
                dmg_p = float(y_conf) if box_is_damaged else 0.05
                species_accum[c_key] += float(y_conf)
                ascii_lbl = CROP_CATALOG[c_key]["ascii_label"]
                verified_boxes.append(
                    DetectionBox(
                        bx1, by1, bx2, by2,
                        f"{ascii_lbl} (Loi)" if box_is_damaged else ascii_lbl,
                        round(float(y_conf) * 100.0, 1),
                        box_is_damaged,
                        c_key,
                        float(y_conf),
                        dmg_p,
                    )
                )
                damaged_prob_list.append(dmg_p)
                yolo_conf_list.append(float(y_conf))
        else:
            is_non_agri = True

        # Normalize 5-crop probabilities map
        acc_sum = sum(species_accum.values())
        if acc_sum > 1e-6:
            probs_5 = {k: round(species_accum[k] / acc_sum * 100.0, 1) for k in crop_keys_5}
            best_crop_key = max(species_accum, key=lambda k: species_accum[k])
        else:
            probs_5 = {k: 20.0 for k in crop_keys_5}
            best_crop_key = "sầu riêng"

        crop_meta = CROP_CATALOG[best_crop_key]

        # 3. Per-box CIELAB Uniformity & Interior Lesion Support (STRICTLY inside deep boxes!)
        pixel_defect_pct, raw_uniformity, defect_boxes = self.analyze_per_box_metrology(
            bgr, verified_boxes, best_crop_key
        )

        # 4. Aggregate Per-Fruit Quality Metrics
        total_fruits = len(verified_boxes)
        damaged_fruits = sum(1 for b in verified_boxes if b.is_defect)
        damaged_ratio = damaged_fruits / max(1, total_fruits)
        distinct_species = {b.crop_key for b in verified_boxes if b.crop_key}
        has_mixed_species = len(distinct_species) > 1

        mean_dmg_prob = float(np.mean(damaged_prob_list)) * 100.0 if damaged_prob_list else 0.0
        max_dmg_prob = float(np.max(damaged_prob_list)) * 100.0 if damaged_prob_list else 0.0
        mean_box_conf = float(np.mean([b.confidence for b in verified_boxes])) if verified_boxes else 0.0
        mean_yolo_conf = float(np.mean(yolo_conf_list)) * 100.0 if yolo_conf_list else 0.0

        severe_damage_score = round(
            min(98.0, max(mean_dmg_prob * 0.85 + pixel_defect_pct * 0.45, damaged_ratio * 95.0)),
            1,
        )
        minor_blemish_score = round(
            min(65.0, pixel_defect_pct * 0.90 + (15.0 if 0 < damaged_fruits < total_fruits else 0.0)),
            1,
        )
        defect_rate = round(
            min(75.0, max(0.8, damaged_ratio * 65.0 + pixel_defect_pct * 0.45 + mean_dmg_prob * 0.25)),
            1,
        )
        healthy_score = round(
            max(4.0, min(99.0, 100.0 - severe_damage_score * 0.82 - minor_blemish_score * 0.18 - (25.0 if is_blurry else 0.0))),
            1,
        )
        uniformity_ratio = round(
            max(35.0, min(98.5, raw_uniformity - defect_rate * 0.55 - (12.0 if has_mixed_species else 0.0))),
            1,
        )

        is_damaged = (
            (damaged_ratio >= 0.34)
            or (mean_dmg_prob >= 45.0)
            or (severe_damage_score >= 42.0)
            or (defect_rate >= 22.0)
        )

        # 5. BR-01 Gate Classification (BR-01a >= 80%, BR-01b 50-79%, BR-01c < 50%)
        if is_blurry:
            confidence = round(min(44.0, max(18.0, sharpness_score * 1.8)), 1)
            is_damaged = True
            status_label = f"🔴 ẢNH MỜ / MẤT NÉT (Độ nét {sharpness_score}% – Yêu cầu chụp lại BR-01c)"
            signs.append(f"Chỉ số độ nét Laplacian = {lap_var} quá thấp → không đủ chi tiết kiểm định bề mặt trái.")
            signs.append("Vui lòng chụp lại ở nơi đủ ánh sáng, giữ chắc tay để hệ thống cấp Hộ chiếu AI.")
        elif is_non_agri:
            confidence = round(min(26.0, max(12.0, 26.0 - (10.0 if not yolo_dets else 0.0))), 1)
            status_label = "🔴 VẬT THỂ NGOÀI DANH MỤC 5 NÔNG SẢN ĐBSCL (Từ chối - BR-01c)"
            signs.append(
                "Mô hình Deep Learning YOLOv11s + EfficientNet-B0 xác nhận ảnh không chứa 1 trong 5 nông sản ĐBSCL (Sầu riêng, Xoài, Bưởi, Cam, Dưa hấu)."
            )
            signs.append("Hệ thống tự động loại bỏ vật thể phi nông sản / rổ trống / trái cây ngoài danh mục.")
        elif is_damaged:
            confidence = round(min(46.5, max(14.0, 82.0 - severe_damage_score * 0.72)), 1)
            status_label = (
                f"🔴 PHÁT HIỆN QUẢ HƯ / BỆNH LÝ ({damaged_fruits}/{total_fruits} trái lỗi – Từ chối BR-01c)"
            )
            signs.append(f"Nhận diện chủng loại: '{crop_meta['full_name']}' ({probs_5[best_crop_key]}%).")
            signs.append(
                f"Phát hiện {damaged_fruits}/{total_fruits} trái có dấu hiệu hư hỏng/bệnh lý (xác suất hư TB {mean_dmg_prob:.1f}%, tối đa {max_dmg_prob:.1f}%)."
            )
            signs.append(f"Cảnh báo nông học: {crop_meta['pathology_rule']}.")
        elif (
            damaged_fruits > 0
            or has_mixed_species
            or defect_rate >= 10.0
            or mean_box_conf < 76.0
            or (mean_yolo_conf < 36.0 and mean_box_conf < 90.0)
            or probs_5[best_crop_key] < 65.0
        ):
            confidence = round(min(78.5, max(58.0, 0.55 * healthy_score + 0.30 * mean_box_conf)), 1)
            status_label = "🟡 ĐẠT HẠNG B (CẦN ADMIN HẬU KIỂM – BR-01b)"
            signs.append(f"Nhận diện chủng loại: '{crop_meta['full_name']}' (Độ khớp: {probs_5[best_crop_key]}%).")
            if damaged_fruits > 0:
                signs.append(f"Phát hiện {damaged_fruits}/{total_fruits} trái nghi ngờ lỗi trong rổ → chuyển hậu kiểm.")
            if has_mixed_species:
                signs.append("Phát hiện nhiều loại trái khác nhau trong cùng ảnh → yêu cầu Admin kiểm tra phân loại.")
            if mean_yolo_conf < 44.0:
                signs.append(
                    f"Phát hiện {total_fruits} trái xếp dày / độ đồng đều hình thái trung bình (YOLOv11s conf {mean_yolo_conf:.1f}%) → chuyển hậu kiểm."
                )
            signs.append(f"Độ nét {sharpness_score}% • Đồng đều {uniformity_ratio}% • Tỷ lệ lỗi {defect_rate}%.")
        else:
            raw_conf = 0.50 * healthy_score + 0.35 * mean_box_conf + 0.15 * min(100.0, sharpness_score + 10.0)
            confidence = round(min(97.5, max(83.5, raw_conf)), 1)
            status_label = "🟢 ĐẠT CHUẨN HẠNG A (TƯƠI NGON – BR-01a ≥ 80%)"
            signs.append(
                f"YOLOv11s + EfficientNet-B0 xác thực: '{crop_meta['full_name']}' ({probs_5[best_crop_key]}%)."
            )
            signs.append(
                f"Phát hiện {total_fruits} trái đạt chuẩn (0 trái hư) • Độ nét {sharpness_score}% • Đồng đều {uniformity_ratio}% • Lỗi {defect_rate}%."
            )
            signs.append(f"Tiêu chuẩn ngoại quan: {crop_meta['healthy_rule']}.")

        # 6. Render clean annotated bounding-box image
        grade_short = "REJECTED" if (is_non_agri or is_damaged) else ("Hang B" if confidence < 80.0 else "Hang A")
        banner = (
            f"AgroBid Deep AI | {'NON-CROP' if is_non_agri else crop_meta['ascii_label']} | {grade_short} ({confidence:.1f}%)"
        )
        bbox_url, annotated_data_url = self.render_annotated_image(
            pil_img,
            [] if is_non_agri else verified_boxes,
            defect_boxes if (is_damaged or defect_rate >= 10.0) else [],
            banner,
            is_rejected=(is_non_agri or is_damaged),
            is_review=(50.0 <= confidence < 80.0),
        )

        all_dets = [
            {
                "bbox": [b.x1, b.y1, b.x2, b.y2],
                "label": b.label,
                "confidence": b.confidence,
                "is_defect": b.is_defect,
            }
            for b in (verified_boxes + defect_boxes)
        ]

        return SingleImageAnalysis(
            index=index,
            file_name=file_name,
            resolution=res_str,
            is_non_agricultural=is_non_agri,
            is_damaged_fruit=is_damaged,
            detected_crop_key="unknown" if is_non_agri else best_crop_key,
            detected_crop_name="Không thuộc 5 nông sản ĐBSCL" if is_non_agri else crop_meta["full_name"],
            quality_status_label=status_label,
            confidence_score=confidence,
            uniformity_ratio=uniformity_ratio,
            defect_rate=defect_rate,
            healthy_score=healthy_score,
            minor_blemish_score=minor_blemish_score,
            severe_damage_score=severe_damage_score,
            probabilities=probs_5,
            extracted_signs=signs,
            bounding_box_image_url=bbox_url,
            annotated_image_data_url=annotated_data_url,
            detected_fruit_count=0 if is_non_agri else total_fruits,
            sharpness_score=sharpness_score,
            detections=all_dets,
        )


VISION_ENGINE = AgroBidFruitVisionEngine()
