import base64
import io
import math
import os
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

# Keep all model weights & caches inside D: workspace so C: drive never fills up
SERVICE_DIR = Path(__file__).resolve().parent
MODELS_DIR = SERVICE_DIR / ".models"
OUTPUTS_DIR = SERVICE_DIR / "outputs"
MODELS_DIR.mkdir(parents=True, exist_ok=True)
OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)

os.environ.setdefault("HF_HOME", str(MODELS_DIR / "huggingface"))
os.environ.setdefault("TORCH_HOME", str(MODELS_DIR / "torch"))
os.environ.setdefault("YOLO_CONFIG_DIR", str(MODELS_DIR / "ultralytics"))
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Optional deep-learning imports (graceful fallback if still installing)
try:
    import torch
    TORCH_AVAILABLE = True
except Exception:
    torch = None
    TORCH_AVAILABLE = False

try:
    from ultralytics import YOLO
    YOLO_AVAILABLE = True
except Exception:
    YOLO = None
    YOLO_AVAILABLE = False

try:
    import open_clip
    OPEN_CLIP_AVAILABLE = True
except Exception:
    open_clip = None
    OPEN_CLIP_AVAILABLE = False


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
        "healthy_rule": "Trái nguyên gai nở đều xanh rêu/nâu tự nhiên HOẶC múi cơm vàng nghệ khô ráo, cùi trắng sạch",
        "pathology_rule": "Sàng lọc nấm Phytophthora thối đen vỏ, mốc trắng/xám ở hộc múi và hiện tượng cơm nhão/sượng",
    },
    "xoài": {
        "full_name": "Xoài cát Hòa Lộc",
        "ascii_label": "Xoai cat Hoa Loc",
        "origin": "Cao Lãnh, Đồng Tháp",
        "cold_temp": 12.5,
        "floor_price_per_kg": 32000.0,
        "healthy_rule": "Quả thuôn dài vỏ xanh phấn mịn hoặc vàng tươi căng bóng, không đốm đen thán thư",
        "pathology_rule": "Sàng lọc đốm đen loang lổ bệnh thán thư (Anthracnose), thối đầu cuống và dập chảy nhựa",
    },
    "bưởi": {
        "full_name": "Bưởi da xanh",
        "ascii_label": "Buoi da xanh",
        "origin": "Chợ Lách, Bến Tre",
        "cold_temp": 14.0,
        "floor_price_per_kg": 28000.0,
        "healthy_rule": "Quả cầu tròn vỏ xanh căng bóng đều mắt tinh dầu HOẶC múi bưởi tôm hồng đỏ mọng nước",
        "pathology_rule": "Sàng lọc vết thối mềm vàng nâu do ruồi đục quả, sẹo loét sâu và nấm mốc vỏ",
    },
    "cam": {
        "full_name": "Cam sành Trà Ôn",
        "ascii_label": "Cam sanh Tra On",
        "origin": "Trà Ôn, Vĩnh Long",
        "cold_temp": 11.5,
        "floor_price_per_kg": 14000.0,
        "healthy_rule": "Quả tròn/dẹt vỏ sần bóng màu xanh đậm hoặc vàng cam tươi trên cành; ruột cam mọng",
        "pathology_rule": "Sàng lọc nấm mốc xanh/trắng (Penicillium) phủ vỏ và vết dập ủng nước",
    },
    "dưa hấu": {
        "full_name": "Dưa hấu không hạt",
        "ascii_label": "Dua hau khong hat",
        "origin": "Long Mỹ, Hậu Giang",
        "cold_temp": 12.0,
        "floor_price_per_kg": 12000.0,
        "healthy_rule": "Quả vỏ xanh sọc đậm rõ nét cứng cáp HOẶC miếng bổ lộ ruột đỏ son giòn đặc",
        "pathology_rule": "Sàng lọc nứt vỡ chảy bọt chua, thối đít quả và úng nhũn ruột",
    },
}

# COCO classes clearly outside agricultural fruit domain
NON_AGRI_COCO_LABELS = {
    "person", "bicycle", "car", "motorcycle", "airplane", "bus", "train", "truck",
    "boat", "traffic light", "dog", "cat", "horse", "sheep", "cow", "bird",
    "backpack", "umbrella", "handbag", "suitcase", "chair", "couch", "bed",
    "tv", "laptop", "mouse", "remote", "keyboard", "cell phone", "microwave",
    "oven", "refrigerator", "book", "clock", "scissors", "teddy bear",
}

FRUIT_COCO_LABELS = {"orange", "apple", "banana", "broccoli"}

# Rich prompt ensemble for Zero-Shot OpenCLIP classification (zero filename dependence!)
CLIP_CROP_PROMPTS: Dict[str, List[str]] = {
    "sầu riêng": [
        "a photo of whole green spiky durian fruits with sharp thorny shells",
        "a photo of opened durian fruit showing creamy golden yellow flesh inside white husk",
        "a pile of fresh green thorny durian fruits in baskets at a market",
        "tropical durian fruit covered in dense pyramid spikes",
    ],
    "xoài": [
        "a photo of fresh smooth green mango fruits piled together",
        "a photo of ripe smooth yellow elongated mango fruits",
        "a photo of oval green-yellow Vietnamese mangoes with smooth skin",
        "fresh mangoes with smooth unspiky skin on a tray or table",
    ],
    "bưởi": [
        "a photo of large round green pomelo citrus fruits hanging on a tree branch",
        "a photo of round green-skinned pomelo fruit",
        "a photo of peeled pomelo fruit with pink red juicy segments and white rind",
        "fresh spherical green grapefruit or pomelo citrus fruits",
    ],
    "cam": [
        "a photo of bright orange tangerine or mandarin citrus fruits growing on a tree",
        "a photo of fresh ripe orange citrus fruits with green leaves",
        "a photo of Vietnamese green-skin oranges or sliced juicy orange halves",
        "a pile of round orange citrus fruits",
    ],
    "dưa hấu": [
        "a photo of a whole round green striped watermelon",
        "a photo of a sliced watermelon showing vivid bright red juicy flesh and green rind",
        "a photo of whole green striped watermelon next to a cut red half",
        "fresh seedless red watermelon fruit",
    ],
    "other_fruit": [
        "a photo of red or green apples",
        "a photo of yellow bananas",
        "a photo of grapes, strawberries, cherries, or dragon fruit",
        "a photo of pineapples, coconuts, papayas, or avocados",
    ],
    "non_crop": [
        "a photo of a human person, face, or selfie",
        "a computer screen, software interface, text document, or smartphone screenshot",
        "a photo of a car, motorcycle, building, road, or landscape without fruit",
        "a photo of a cat, dog, animal, furniture, laptop, or household appliance",
    ],
}

CLIP_HEALTH_PROMPTS: Dict[str, List[str]] = {
    "healthy": [
        "fresh healthy high-quality ripe fruit with clean intact vibrant skin",
        "clean fresh farm-harvested tropical fruit ready for auction",
        "fresh juicy vibrant fruit with no rot, no mold, and no decay",
    ],
    "minor_blemish": [
        "edible fruit with slight surface scratches, mild sunburn, or minor skin blemishes",
        "standard grade fruit with small harmless skin marks or slight unevenness",
    ],
    "severe_damage": [
        "rotten decaying spoiled fruit with dark brown soft mushy rot",
        "moldy fruit covered in white, gray, or green fuzzy fungus mold",
        "heavily bruised, cracked, smashed, or oozing spoiled rotten fruit",
        "severely diseased fruit with large black necrotic anthracnose rot spots",
    ],
}


@dataclass
class DetectionBox:
    x1: int
    y1: int
    x2: int
    y2: int
    label: str
    confidence: float
    is_defect: bool = False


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
    Hybrid Deep Vision Engine for Mekong Delta Fruit Grading:
      1. Ultralytics YOLOv11n (yolo11n.pt) -> Real object localization & non-agricultural rejection
      2. OpenCLIP ViT-B-32 (Zero-Shot Vision) -> Accurate 5-crop classification + pathology/freshness detection
      3. OpenCV CIELAB + HSV Metrology -> Real blur detection, watershed fruit instance boxes,
         enclosed necrotic/rot/mold lesion detection, size & color uniformity, and annotated bbox rendering
    ZERO filename cheating: classification relies 100% on actual image pixels.
    """

    def __init__(self) -> None:
        self._yolo_model = None
        self._yolo_loaded = False
        self._clip_model = None
        self._clip_preprocess = None
        self._clip_crop_features = None
        self._clip_health_features = None
        self._clip_crop_keys: List[str] = list(CLIP_CROP_PROMPTS.keys())
        self._clip_health_keys: List[str] = list(CLIP_HEALTH_PROMPTS.keys())
        self._clip_loaded = False
        self._init_errors: List[str] = []

    def ensure_models_loaded(self) -> None:
        if not self._yolo_loaded:
            self._yolo_loaded = True
            if YOLO_AVAILABLE:
                try:
                    yolo_path = MODELS_DIR / "yolo11n.pt"
                    self._yolo_model = YOLO(str(yolo_path) if yolo_path.exists() else "yolo11n.pt")
                    # Move downloaded weight into MODELS_DIR if downloaded in cwd
                    cwd_weight = Path("yolo11n.pt")
                    if cwd_weight.exists() and not yolo_path.exists():
                        try:
                            cwd_weight.replace(yolo_path)
                        except Exception:
                            pass
                except Exception as exc:
                    self._init_errors.append(f"YOLOv11n init skipped: {exc}")
                    self._yolo_model = None

        if not self._clip_loaded:
            self._clip_loaded = True
            if OPEN_CLIP_AVAILABLE and TORCH_AVAILABLE:
                try:
                    model, _, preprocess = open_clip.create_model_and_transforms(
                        "ViT-B-32",
                        pretrained="laion2b_s34b_b79k",
                        cache_dir=str(MODELS_DIR / "open_clip"),
                    )
                    model.eval()
                    tokenizer = open_clip.get_tokenizer("ViT-B-32")

                    with torch.no_grad():
                        crop_vecs = []
                        for key in self._clip_crop_keys:
                            tokens = tokenizer(CLIP_CROP_PROMPTS[key])
                            feats = model.encode_text(tokens)
                            feats = feats / feats.norm(dim=-1, keepdim=True)
                            mean_feat = feats.mean(dim=0)
                            mean_feat = mean_feat / mean_feat.norm()
                            crop_vecs.append(mean_feat)
                        self._clip_crop_features = torch.stack(crop_vecs, dim=0)

                        health_vecs = []
                        for key in self._clip_health_keys:
                            tokens = tokenizer(CLIP_HEALTH_PROMPTS[key])
                            feats = model.encode_text(tokens)
                            feats = feats / feats.norm(dim=-1, keepdim=True)
                            mean_feat = feats.mean(dim=0)
                            mean_feat = mean_feat / mean_feat.norm()
                            health_vecs.append(mean_feat)
                        self._clip_health_features = torch.stack(health_vecs, dim=0)

                    self._clip_model = model
                    self._clip_preprocess = preprocess
                except Exception as exc:
                    self._init_errors.append(f"OpenCLIP init skipped: {exc}")
                    self._clip_model = None

    @property
    def engine_name(self) -> str:
        parts = []
        if self._yolo_model is not None:
            parts.append("YOLOv11n")
        if self._clip_model is not None:
            parts.append("OpenCLIP ViT-B-32")
        parts.append("OpenCV CIELAB/HSV Metrology")
        return " + ".join(parts)

    def get_health_info(self) -> Dict[str, Any]:
        return {
            "yolo11_ready": self._yolo_model is not None,
            "openclip_ready": self._clip_model is not None,
            "opencv_ready": True,
            "engine_name": self.engine_name,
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
        # Resize very large images for fast, consistent vision metrology while preserving detail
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
        # Normalize size to 512px max side so Laplacian variance is resolution-independent
        h, w = gray.shape
        scale = 512.0 / max(h, w, 1)
        new_size = (max(32, int(w * scale)), max(32, int(h * scale)))
        resized_gray = cv2.resize(gray, new_size, interpolation=cv2.INTER_AREA)
        resized_hsv = cv2.resize(hsv, new_size, interpolation=cv2.INTER_AREA)
        lap = cv2.Laplacian(resized_gray, cv2.CV_64F)

        # Exclude uniform white studio background so clean product shots aren't penalized as blurry
        fg_mask = ~((resized_hsv[:, :, 1] < 20) & (resized_hsv[:, :, 2] > 225))
        if int(np.sum(fg_mask)) >= 500:
            lap_var = float(np.var(lap[fg_mask]))
        else:
            lap_var = float(lap.var())

        score = min(100.0, max(5.0, 100.0 * (1.0 - math.exp(-lap_var / 130.0))))
        return round(score, 1), round(lap_var, 1)

    # ------------------------------------------------------------------
    # STAGE 2: YOLOv11n DETECTION
    # ------------------------------------------------------------------
    def run_yolo_detection(self, bgr: np.ndarray) -> Tuple[List[DetectionBox], List[DetectionBox]]:
        fruit_boxes: List[DetectionBox] = []
        non_agri_boxes: List[DetectionBox] = []
        if self._yolo_model is None:
            return fruit_boxes, non_agri_boxes

        try:
            results = self._yolo_model.predict(bgr, conf=0.28, verbose=False)
            if not results:
                return fruit_boxes, non_agri_boxes
            res = results[0]
            names = res.names or {}
            for box in res.boxes:
                cls_id = int(box.cls[0].item())
                conf = float(box.conf[0].item())
                label = str(names.get(cls_id, "")).lower()
                x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
                det = DetectionBox(x1, y1, x2, y2, label, round(conf * 100.0, 1))
                if label in FRUIT_COCO_LABELS:
                    fruit_boxes.append(det)
                elif label in NON_AGRI_COCO_LABELS and conf >= 0.42:
                    non_agri_boxes.append(det)
        except Exception:
            pass
        return fruit_boxes, non_agri_boxes

    # ------------------------------------------------------------------
    # STAGE 3: ZERO-SHOT OPENCLIP CROP & HEALTH CLASSIFICATION
    # ------------------------------------------------------------------
    def run_clip_classification(
        self, pil_img: Image.Image
    ) -> Optional[Tuple[Dict[str, float], Dict[str, float]]]:
        if self._clip_model is None or self._clip_preprocess is None:
            return None

        try:
            img_tensor = self._clip_preprocess(pil_img).unsqueeze(0)
            with torch.no_grad():
                img_feat = self._clip_model.encode_image(img_tensor)
                img_feat = img_feat / img_feat.norm(dim=-1, keepdim=True)

                crop_logits = (img_feat @ self._clip_crop_features.T) * 28.0
                crop_probs_t = torch.softmax(crop_logits, dim=-1)[0].tolist()
                crop_probs = {
                    self._clip_crop_keys[i]: round(float(crop_probs_t[i]) * 100.0, 1)
                    for i in range(len(self._clip_crop_keys))
                }

                health_logits = (img_feat @ self._clip_health_features.T) * 24.0
                health_probs_t = torch.softmax(health_logits, dim=-1)[0].tolist()
                health_probs = {
                    self._clip_health_keys[i]: round(float(health_probs_t[i]) * 100.0, 1)
                    for i in range(len(self._clip_health_keys))
                }
            return crop_probs, health_probs
        except Exception:
            return None

    # ------------------------------------------------------------------
    # STAGE 3b: PURE OPENCV MULTI-FEATURE FALLBACK CLASSIFIER
    # (Used when OpenCLIP is not available, and also enriches CV signs)
    # ------------------------------------------------------------------
    @staticmethod
    def run_opencv_feature_classifier(bgr: np.ndarray) -> Tuple[Dict[str, float], Dict[str, Any]]:
        h, w = bgr.shape[:2]
        small = cv2.resize(bgr, (256, 256), interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        lab = cv2.cvtColor(small, cv2.COLOR_BGR2LAB)
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)

        H = hsv[:, :, 0].astype(np.float32) * 2.0  # 0..360
        S = hsv[:, :, 1].astype(np.float32) / 255.0 * 100.0
        V = hsv[:, :, 2].astype(np.float32) / 255.0 * 100.0

        # Local gradient & high-frequency corner density (distinguishes spiky durian from smooth mango/pomelo!)
        gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
        gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
        grad_mag = cv2.magnitude(gx, gy)
        corners = cv2.goodFeaturesToTrack(gray, maxCorners=400, qualityLevel=0.04, minDistance=5)
        corner_count = len(corners) if corners is not None else 0

        # Color masks
        valid = (V > 18) & ~((S < 12) & (V > 84))
        total_valid = max(500, int(np.sum(valid)))

        m_orange = valid & (H >= 12) & (H <= 36) & (S >= 48) & (V >= 35)
        m_yellow = valid & (H > 36) & (H <= 58) & (S >= 30) & (V >= 45)
        m_red = valid & ((H < 12) | (H >= 340)) & (S >= 42) & (V >= 30) & (lab[:, :, 1] > 148)
        m_olive_green = valid & (H >= 48) & (H <= 88) & (S >= 22) & (V >= 28) & (V <= 85)
        m_mid_green = valid & (H > 88) & (H <= 155) & (S >= 22) & (V >= 22)
        m_white = (S < 18) & (V >= 60) & (V <= 95)
        m_blue_screen = (H >= 195) & (H <= 275) & (S >= 25)

        p_orange = float(np.sum(m_orange)) / total_valid * 100.0
        p_yellow = float(np.sum(m_yellow)) / total_valid * 100.0
        p_red = float(np.sum(m_red)) / total_valid * 100.0
        p_olive = float(np.sum(m_olive_green)) / total_valid * 100.0
        p_green = float(np.sum(m_mid_green)) / total_valid * 100.0
        p_white = float(np.sum(m_white)) / (256 * 256) * 100.0
        p_blue = float(np.sum(m_blue_screen)) / (256 * 256) * 100.0

        # High-frequency texture specifically on green/olive fruit pixels -> Durian spikes!
        green_or_olive = m_olive_green | m_mid_green
        spiky_ratio = (
            float(np.mean(grad_mag[green_or_olive] > 75.0)) * 100.0
            if np.sum(green_or_olive) > 300
            else 0.0
        )

        # Stripe contrast in green channel (Watermelon rind has bimodal dark/light green stripes)
        stripe_std = (
            float(np.std(V[green_or_olive]))
            if np.sum(green_or_olive) > 300
            else 0.0
        )

        scores = {
            "sầu riêng": 5.0,
            "xoài": 5.0,
            "bưởi": 5.0,
            "cam": 5.0,
            "dưa hấu": 5.0,
            "non_crop": 2.0,
        }

        if p_blue >= 35.0:
            scores["non_crop"] += 150.0

        # Orange: vivid orange pixels
        if p_orange >= 4.0:
            scores["cam"] += p_orange * 4.5 + 30.0

        # Watermelon: strong crimson red flesh + green rind OR bimodal green stripes
        if p_red >= 6.0 and (p_green + p_olive) >= 4.0:
            scores["dưa hấu"] += p_red * 3.8 + 65.0
        elif p_red >= 12.0:
            scores["dưa hấu"] += p_red * 2.5

        # Durian: high spike texture & high corner density on olive-green OR opened yellow+white
        if (p_olive >= 15.0 and spiky_ratio >= 26.0 and corner_count >= 180):
            scores["sầu riêng"] += p_olive * 1.8 + spiky_ratio * 2.2 + 50.0
        if p_yellow >= 10.0 and p_white >= 12.0 and p_orange < 5.0:
            scores["sầu riêng"] += 55.0

        # Smooth green/yellow Mango vs round green Pomelo (distinguished by smoothness & hue!)
        if spiky_ratio < 24.0:
            # Smooth yellow-green/bright yellow -> Mango
            scores["xoài"] += p_yellow * 2.8 + p_olive * 1.6 + (35.0 if (p_olive > 20.0 and spiky_ratio < 16.0) else 0.0)
            # Deeper medium green -> Pomelo
            scores["bưởi"] += p_green * 2.2 + (25.0 if (p_green > 25.0 and p_orange < 4.0 and p_red < 5.0) else 0.0)

        total_s = max(1.0, sum(scores.values()))
        probs = {k: round(v / total_s * 100.0, 1) for k, v in scores.items()}
        features = {
            "spiky_ratio": round(spiky_ratio, 1),
            "corner_count": corner_count,
            "stripe_std": round(stripe_std, 1),
            "p_orange": round(p_orange, 1),
            "p_yellow": round(p_yellow, 1),
            "p_red": round(p_red, 1),
            "p_green": round(p_green, 1),
            "p_olive": round(p_olive, 1),
            "p_blue": round(p_blue, 1),
        }
        return probs, features

    # ------------------------------------------------------------------
    # STAGE 4: SPECIES-AWARE FRUIT INSTANCE SEGMENTATION & DEFECT METROLOGY
    # ------------------------------------------------------------------
    @staticmethod
    def build_fruit_mask(bgr: np.ndarray, crop_key: str) -> np.ndarray:
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
        lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
        H = hsv[:, :, 0].astype(np.float32) * 2.0
        S = hsv[:, :, 1].astype(np.float32) / 255.0 * 100.0
        V = hsv[:, :, 2].astype(np.float32) / 255.0 * 100.0

        # Remove pure white/gray studio bg, deep black shadows, and blue/magenta plastic baskets
        not_bg = (V > 16) & ~((S < 10) & (V > 86)) & ~((H >= 195) & (H <= 325) & (S >= 22))

        if crop_key == "cam":
            mask = not_bg & (
                ((H >= 8) & (H <= 42) & (S >= 40) & (V >= 32))
                | ((H >= 65) & (H <= 140) & (S >= 30) & (V >= 28))
            )
            # Prefer vivid orange regions if enough exist (separates oranges from dark foliage!)
            orange_only = not_bg & (H >= 8) & (H <= 42) & (S >= 42) & (V >= 32)
            if np.mean(orange_only) > 0.03:
                mask = orange_only
        elif crop_key == "sầu riêng":
            mask = not_bg & (
                ((H >= 32) & (H <= 105) & (S >= 20) & (V >= 24))
                | ((S < 18) & (V >= 55) & (V <= 88))  # white pith if opened
            )
        elif crop_key == "xoài":
            mask = not_bg & (H >= 28) & (H <= 125) & (S >= 22) & (V >= 28)
        elif crop_key == "bưởi":
            mask = not_bg & (
                ((H >= 55) & (H <= 150) & (S >= 24) & (V >= 22))
                | (((H < 18) | (H >= 330)) & (S >= 28) & (V >= 35))  # pink pomelo flesh
            )
        elif crop_key == "dưa hấu":
            mask = not_bg & (
                ((H >= 50) & (H <= 155) & (S >= 18) & (V >= 18))
                | (((H < 16) | (H >= 335)) & (S >= 35) & (V >= 28) & (lab[:, :, 1] > 142))
            )
        else:
            mask = not_bg & (S >= 20) & (V >= 22)

        mask_u8 = (mask.astype(np.uint8)) * 255
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
        mask_u8 = cv2.morphologyEx(mask_u8, cv2.MORPH_OPEN, kernel)
        mask_u8 = cv2.morphologyEx(mask_u8, cv2.MORPH_CLOSE, kernel)
        return mask_u8

    @staticmethod
    def localize_fruit_instances(
        bgr: np.ndarray,
        fruit_mask: np.ndarray,
        yolo_fruit_boxes: List[DetectionBox],
        crop_key: str,
        crop_conf: float,
    ) -> List[DetectionBox]:
        h, w = bgr.shape[:2]
        img_area = float(h * w)
        ascii_label = CROP_CATALOG.get(crop_key, {}).get("ascii_label", "Nong san")

        # If YOLOv11 already found solid fruit boxes (e.g. oranges!), adopt them directly
        if crop_key == "cam" and len(yolo_fruit_boxes) >= 1:
            return [
                DetectionBox(b.x1, b.y1, b.x2, b.y2, ascii_label, max(b.confidence, crop_conf), False)
                for b in yolo_fruit_boxes[:12]
            ]

        # Separate touching fruits by carving strong internal shadow/contour boundaries before distance transform
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)
        # Adaptive dark crevice / edge separator between adjacent fruits in piles
        edges = cv2.Canny(blurred, 55, 145)
        edges = cv2.dilate(edges, np.ones((3, 3), np.uint8), iterations=1)
        sep_mask = fruit_mask.copy()
        sep_mask[edges > 0] = 0
        sep_mask = cv2.morphologyEx(
            sep_mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        )

        # Distance-transform peak splitting to separate touching fruits
        dist = cv2.distanceTransform(sep_mask if np.sum(sep_mask > 0) > img_area * 0.08 else fruit_mask, cv2.DIST_L2, 5)
        max_dist = float(dist.max()) if dist.size else 0.0

        boxes: List[DetectionBox] = []
        if max_dist > 12.0:
            win = max(21, int(min(h, w) * 0.08) | 1)
            dilated = cv2.dilate(dist, np.ones((win, win), np.uint8))
            peaks = (dist >= dilated - 1e-3) & (dist > max(12.0, 0.30 * max_dist))
            num_labels, markers = cv2.connectedComponents(peaks.astype(np.uint8))

            if 2 <= num_labels <= 16:
                markers = markers + 1
                markers[fruit_mask == 0] = 0
                ws_markers = cv2.watershed(bgr.copy(), markers.astype(np.int32))
                for lbl in range(2, num_labels + 1):
                    ys, xs = np.where(ws_markers == lbl)
                    if len(xs) < 160:
                        continue
                    x1, y1, x2, y2 = int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())
                    area = float((x2 - x1) * (y2 - y1))
                    if area < img_area * 0.025 or area > img_area * 0.90:
                        continue
                    boxes.append(DetectionBox(x1, y1, x2, y2, ascii_label, round(crop_conf, 1), False))

        # Fallback to standard contour bounding boxes if watershed yielded nothing
        if not boxes:
            contours, _ = cv2.findContours(fruit_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            for cnt in sorted(contours, key=cv2.contourArea, reverse=True)[:10]:
                area = cv2.contourArea(cnt)
                if area < img_area * 0.02:
                    continue
                x, y, bw, bh = cv2.boundingRect(cnt)
                boxes.append(DetectionBox(x, y, x + bw, y + bh, ascii_label, round(crop_conf, 1), False))

        # If still empty, place a centered ROI box
        if not boxes:
            m_x, m_y = int(w * 0.08), int(h * 0.08)
            boxes.append(DetectionBox(m_x, m_y, w - m_x, h - m_y, ascii_label, round(crop_conf, 1), False))

        # Sort largest first, cap to 10 cleanest boxes
        boxes.sort(key=lambda b: (b.x2 - b.x1) * (b.y2 - b.y1), reverse=True)
        return boxes[:10]

    @staticmethod
    def analyze_lesions_and_uniformity(
        bgr: np.ndarray,
        fruit_mask: np.ndarray,
        fruit_boxes: List[DetectionBox],
        crop_key: str,
    ) -> Tuple[float, float, List[DetectionBox]]:
        """
        Inspect pixels STRICTLY INSIDE the eroded fruit mask to detect actual rot/necrosis/mold
        without false positives on shadows between fruits, tree leaves, or basket edges.
        Returns: (pixel_defect_pct, uniformity_ratio, defect_boxes)
        """
        h, w = bgr.shape[:2]
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
        lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
        H = hsv[:, :, 0].astype(np.float32) * 2.0
        S = hsv[:, :, 1].astype(np.float32) / 255.0 * 100.0
        V = hsv[:, :, 2].astype(np.float32) / 255.0 * 100.0
        L = lab[:, :, 0].astype(np.float32)
        A = lab[:, :, 1].astype(np.float32)
        B = lab[:, :, 2].astype(np.float32)

        # Erode fruit mask so border shadows / leaf overlaps are excluded from lesion detection
        erode_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))
        interior = cv2.erode(fruit_mask, erode_k) > 0
        interior_pixels = int(np.sum(interior))

        if interior_pixels < 200:
            interior = fruit_mask > 0
            interior_pixels = int(np.sum(interior))

        if interior_pixels < 50:
            return 0.0, 70.0, []

        # 1. Color uniformity in CIELAB a*, b* inside fruit interior
        a_std = float(np.std(A[interior]))
        b_std = float(np.std(B[interior]))
        # Watermelon cut+whole naturally has red+green dual color; avoid over-penalizing healthy cut watermelon
        color_scale = 0.22 if crop_key == "dưa hấu" else 0.42
        color_unif = max(62.0, min(98.5, 102.0 - (a_std + b_std) * color_scale))

        # 2. Size uniformity across detected fruit bounding boxes
        if len(fruit_boxes) >= 2:
            areas = np.array([(b.x2 - b.x1) * (b.y2 - b.y1) for b in fruit_boxes], dtype=np.float32)
            cv_area = float(np.std(areas) / max(1.0, float(np.mean(areas))))
            size_unif = max(65.0, min(98.5, 98.5 - cv_area * 28.0))
            uniformity = 0.65 * color_unif + 0.35 * size_unif
        else:
            uniformity = color_unif

        # 3. Species-aware lesion mask inside interior
        # Brown soft rot: muddy brown, medium-low saturation, low-medium brightness
        brown_rot = interior & (H >= 6) & (H <= 30) & (S >= 22) & (S <= 62) & (V >= 15) & (V <= 42) & (A > 130)

        # Dark sunken necrotic spots (Anthracnose on mango/citrus/pomelo — excluded on spiky durian shadows!)
        median_L = float(np.median(L[interior])) if interior_pixels > 50 else 128.0
        if crop_key in ("xoài", "bưởi", "cam"):
            dark_spots = interior & (L < max(42.0, median_L - 62.0)) & (S < 55) & (A > 122)
        else:
            dark_spots = np.zeros((h, w), dtype=bool)

        # Gray-green / chalky surface mold (avoid white pith on opened durian/pomelo)
        is_cut_white_crop = crop_key in ("sầu riêng", "bưởi")
        if not is_cut_white_crop:
            mold_mask = interior & (H >= 135) & (H <= 220) & (S >= 8) & (S <= 26) & (V >= 38) & (V <= 72)
        else:
            mold_mask = interior & (H >= 155) & (H <= 215) & (S >= 10) & (S <= 28) & (V >= 35) & (V <= 65)

        lesion_u8 = ((brown_rot | dark_spots | mold_mask).astype(np.uint8)) * 255
        k_small = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        lesion_u8 = cv2.morphologyEx(lesion_u8, cv2.MORPH_OPEN, k_small)

        lesion_pixels = int(np.sum(lesion_u8 > 0))
        pixel_defect_pct = min(75.0, (lesion_pixels / max(1, interior_pixels)) * 100.0)

        # Extract defect bounding boxes for visual overlay
        defect_boxes: List[DetectionBox] = []
        contours, _ = cv2.findContours(lesion_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for cnt in sorted(contours, key=cv2.contourArea, reverse=True)[:5]:
            c_area = cv2.contourArea(cnt)
            if c_area < max(60.0, interior_pixels * 0.008):
                continue
            x, y, bw, bh = cv2.boundingRect(cnt)
            defect_boxes.append(DetectionBox(x, y, x + bw, y + bh, "Defect/Rot", 85.0, True))

        return round(pixel_defect_pct, 1), round(uniformity, 1), defect_boxes

    # ------------------------------------------------------------------
    # STAGE 5: ANNOTATED BOUNDING-BOX IMAGE RENDERER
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

        box_color = (220, 38, 38, 255) if is_rejected else ((217, 119, 6, 255) if is_review else (16, 185, 129, 255))
        fill_tint = (220, 38, 38, 35) if is_rejected else ((217, 119, 6, 30) if is_review else (16, 185, 129, 24))
        line_w = max(2, min(5, int(min(w, h) / 180)))

        try:
            font_size = max(12, min(18, int(min(w, h) / 30)))
            font = ImageFont.truetype("arial.ttf", font_size)
        except Exception:
            font = ImageFont.load_default()

        # Draw fruit bounding boxes with YOLOv11-style corner brackets + pill labels
        for idx, b in enumerate(fruit_boxes, start=1):
            x1, y1 = max(2, b.x1), max(2, b.y1)
            x2, y2 = min(w - 2, b.x2), min(h - 2, b.y2)
            if x2 <= x1 or y2 <= y1:
                continue
            draw.rectangle([x1, y1, x2, y2], fill=fill_tint, outline=box_color, width=line_w)

            # Corner accents
            c_len = max(10, min(24, (x2 - x1) // 5, (y2 - y1) // 5))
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
            ty = max(4, y1 - th - 6)
            draw.rectangle([x1, ty, min(w - 2, x1 + tw + 10), ty + th + 6], fill=box_color)
            draw.text((x1 + 5, ty + 2), tag, fill=(255, 255, 255, 255), font=font)

        # Draw red defect/lesion boxes if any detected
        for d in defect_boxes:
            draw.rectangle([d.x1, d.y1, d.x2, d.y2], fill=(239, 68, 68, 55), outline=(239, 68, 68, 255), width=max(2, line_w))
            draw.text((d.x1 + 3, max(2, d.y1 - 14)), "Lesion/Rot", fill=(255, 255, 255, 255), font=font)

        # Bottom-left HUD banner so it never covers top bounding-box labels
        hb = draw.textbbox((0, 0), banner_text, font=font)
        hw, hh = hb[2] - hb[0], hb[3] - hb[1]
        by1 = max(8, h - hh - 20)
        draw.rectangle([8, by1, min(w - 8, 22 + hw), min(h - 6, by1 + hh + 12)], fill=(20, 61, 40, 225))
        draw.text((15, by1 + 5), banner_text, fill=(163, 230, 53, 255), font=font)

        # Save to outputs directory for static HTTP URL
        out_name = f"bbox_{uuid.uuid4().hex[:12]}.jpg"
        out_path = OUTPUTS_DIR / out_name
        canvas.save(out_path, format="JPEG", quality=86)

        # Also produce compact base64 data URL (max 640px) for fast frontend preview
        preview = canvas.copy()
        preview.thumbnail((640, 640), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        preview.save(buf, format="JPEG", quality=80)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"http://localhost:8000/outputs/{out_name}", f"data:image/jpeg;base64,{b64}"

    # ------------------------------------------------------------------
    # MAIN SINGLE-IMAGE INSPECTION PIPELINE (100% PIXEL-DRIVEN)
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

        # 1. Sharpness / Blur assessment
        sharpness_score, lap_var = self.compute_sharpness_score(bgr)

        # 2. YOLOv11n object detection
        yolo_fruits, yolo_non_agri = self.run_yolo_detection(bgr)

        # 3. Classification: OpenCLIP ViT-B-32 (primary) + OpenCV multi-feature verification
        clip_res = self.run_clip_classification(pil_img)
        cv_probs, cv_feats = self.run_opencv_feature_classifier(bgr)

        crop_keys_5 = list(CROP_CATALOG.keys())
        signs: List[str] = []

        if clip_res is not None:
            clip_crops, clip_health = clip_res
            non_crop_prob = clip_crops.get("non_crop", 0.0)
            other_fruit_prob = clip_crops.get("other_fruit", 0.0)

            # Restrict probabilities map to the 5 Mekong crops (normalized for UI charts)
            five_raw = {k: clip_crops.get(k, 0.0) for k in crop_keys_5}
            # Light boost from YOLOv11 when COCO explicitly detects 'orange'
            if any(b.label == "orange" and b.confidence >= 45.0 for b in yolo_fruits):
                five_raw["cam"] = min(99.0, five_raw["cam"] + 15.0)

            best_crop_key = max(five_raw, key=lambda k: five_raw[k])
            best_crop_raw = five_raw[best_crop_key]
            five_sum = max(1.0, sum(five_raw.values()))
            probs_5 = {k: round(five_raw[k] / five_sum * 100.0, 1) for k in crop_keys_5}

            is_non_agri = (
                non_crop_prob >= 42.0
                or other_fruit_prob >= 48.0
                or (best_crop_raw < 28.0 and (non_crop_prob + other_fruit_prob) >= 48.0)
                or (len(yolo_non_agri) > 0 and len(yolo_fruits) == 0 and best_crop_raw < 55.0)
            )
            clip_healthy = clip_health.get("healthy", 70.0)
            clip_minor = clip_health.get("minor_blemish", 20.0)
            clip_severe = clip_health.get("severe_damage", 10.0)
        else:
            # OpenCV-only fallback
            five_raw = {k: cv_probs.get(k, 0.0) for k in crop_keys_5}
            best_crop_key = max(five_raw, key=lambda k: five_raw[k])
            best_crop_raw = five_raw[best_crop_key]
            five_sum = max(1.0, sum(five_raw.values()))
            probs_5 = {k: round(five_raw[k] / five_sum * 100.0, 1) for k in crop_keys_5}
            is_non_agri = cv_probs.get("non_crop", 0.0) >= 45.0 or (len(yolo_non_agri) > 0 and len(yolo_fruits) == 0)
            clip_healthy, clip_minor, clip_severe = 85.0, 10.0, 5.0

        crop_meta = CROP_CATALOG[best_crop_key]

        # 4. Fruit instance localization + pixel-level lesion/uniformity metrology
        fruit_mask = self.build_fruit_mask(bgr, best_crop_key)
        fruit_boxes = self.localize_fruit_instances(
            bgr, fruit_mask, yolo_fruits, best_crop_key, max(best_crop_raw, probs_5[best_crop_key])
        )
        pixel_defect_pct, raw_uniformity, defect_boxes = self.analyze_lesions_and_uniformity(
            bgr, fruit_mask, fruit_boxes, best_crop_key
        )

        # 5. Calibrated Quality Fusion (CLIP semantic pathology + OpenCV pixel lesions + Sharpness)
        is_blurry = sharpness_score < 22.0
        # Combine CLIP severe rot score and OpenCV pixel lesion ratio
        severe_damage_score = round(
            min(98.0, max(clip_severe * 0.72 + pixel_defect_pct * 1.35, clip_severe if clip_severe >= 52.0 else 0.0)),
            1,
        )
        minor_blemish_score = round(
            min(65.0, clip_minor * 0.55 + pixel_defect_pct * 0.85),
            1,
        )
        defect_rate = round(
            min(75.0, max(0.8, pixel_defect_pct * 0.65 + severe_damage_score * 0.35 + minor_blemish_score * 0.08)),
            1,
        )
        healthy_score = round(
            max(4.0, min(99.0, 100.0 - severe_damage_score * 0.78 - minor_blemish_score * 0.22 - (25.0 if is_blurry else 0.0))),
            1,
        )
        uniformity_ratio = round(
            max(35.0, min(98.5, raw_uniformity - defect_rate * 0.65)),
            1,
        )

        is_damaged = (severe_damage_score >= 38.0) or (defect_rate >= 18.0)

        # 6. Confidence & BR-01 Gate Classification
        if is_non_agri:
            confidence = round(min(32.0, max(12.0, 100.0 - max(cv_feats.get("p_blue", 0.0), 70.0))), 1)
            status_label = "🔴 VẬT THỂ NGOÀI DANH MỤC 5 NÔNG SẢN ĐBSCL (Từ chối - BR-01c)"
            signs.append("AI phát hiện hình ảnh không phải 1 trong 5 loại nông sản chủ lực (Sầu riêng, Xoài, Bưởi, Cam, Dưa hấu).")
            if yolo_non_agri:
                detected_objs = ", ".join(sorted({b.label for b in yolo_non_agri}))
                signs.append(f"YOLOv11n nhận diện vật thể phi nông sản: {detected_objs}.")
        elif is_blurry:
            confidence = round(min(44.0, max(18.0, sharpness_score * 1.8)), 1)
            is_damaged = True
            status_label = f"🔴 ẢNH MỜ / MẤT NÉT (Độ nét {sharpness_score}% – Yêu cầu chụp lại BR-01c)"
            signs.append(f"Chỉ số độ nét Laplacian = {lap_var} quá thấp → không đủ chi tiết kiểm định bề mặt.")
            signs.append("Vui lòng chụp lại ở nơi đủ ánh sáng, giữ chắc tay để hệ thống cấp Hộ chiếu AI.")
        elif is_damaged:
            confidence = round(min(46.5, max(16.0, 82.0 - severe_damage_score * 0.75)), 1)
            status_label = f"🔴 PHÁT HIỆN QUẢ HƯ / NẤM MỐC ({severe_damage_score}% hư hỏng – Từ chối BR-01c)"
            signs.append(f"Nhận diện chủng loại: '{crop_meta['full_name']}' ({probs_5[best_crop_key]}%).")
            signs.append(f"⚠️ Cảnh báo bệnh lý: {crop_meta['pathology_rule']} (Tỷ lệ vết lỗi đo được: {defect_rate}%).")
        elif defect_rate >= 8.5 or minor_blemish_score >= 30.0 or probs_5[best_crop_key] < 55.0:
            confidence = round(min(78.5, max(56.0, healthy_score * 0.85)), 1)
            status_label = "🟡 ĐẠT HẠNG B (CÓ VẾT RÁM NHẸ / CẦN HẬU KIỂM) – CHUYỂN ADMIN"
            signs.append(f"Nhận diện chủng loại: '{crop_meta['full_name']}' (Độ khớp thị giác: {probs_5[best_crop_key]}%).")
            signs.append(f"Phát hiện {len(fruit_boxes)} đối tượng quả • Độ đồng đều {uniformity_ratio}% • Vết rám nhẹ {defect_rate}%.")
            signs.append("BR-01b (50%–79%): Chuyển Quản trị viên hậu kiểm định trước khi mở phiên.")
        else:
            raw_conf = 0.55 * healthy_score + 0.30 * probs_5[best_crop_key] + 0.15 * min(100.0, sharpness_score + 12.0)
            confidence = round(min(97.8, max(83.5, raw_conf)), 1)
            status_label = "🟢 ĐẠT CHUẨN HẠNG A (TƯƠI NGON – BR-01a ≥ 80%)"
            signs.append(f"Nhận diện chính xác: '{crop_meta['full_name']}' (Độ khớp pixel: {probs_5[best_crop_key]}%).")
            signs.append(f"✓ Phát hiện {len(fruit_boxes)} đối tượng quả • Độ nét {sharpness_score}% • Đồng đều {uniformity_ratio}% • Lỗi {defect_rate}%.")
            signs.append(f"✓ Tiêu chuẩn ngoại quan: {crop_meta['healthy_rule']}.")

        # 7. Render real bounding-box image
        grade_short = "REJECTED" if (is_non_agri or is_damaged) else ("Hang B" if confidence < 80.0 else "Hang A")
        banner = (
            f"AgroBid AI | {'NON-CROP' if is_non_agri else crop_meta['ascii_label']} | {grade_short} ({confidence:.1f}%)"
        )
        bbox_url, annotated_data_url = self.render_annotated_image(
            pil_img,
            [] if is_non_agri else fruit_boxes,
            defect_boxes if (is_damaged or defect_rate >= 8.5) else [],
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
            for b in (fruit_boxes + defect_boxes)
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
            detected_fruit_count=0 if is_non_agri else len(fruit_boxes),
            sharpness_score=sharpness_score,
            detections=all_dets,
        )


VISION_ENGINE = AgroBidFruitVisionEngine()
