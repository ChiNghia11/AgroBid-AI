import cv2
import numpy as np
from pathlib import Path
from PIL import Image
from vision_engine import VISION_ENGINE


def main() -> None:
    VISION_ENGINE.ensure_models_loaded()
    print("HEALTH:", VISION_ENGINE.get_health_info())

    img_dir = Path(__file__).resolve().parent.parent.parent / "docs" / "AnhNongSan"
    cases = [
        ("saurieng.jpg", "sầu riêng"),
        ("xoai.jpg", "xoài"),
        ("buoi.jpg", "bưởi"),
        ("cam.jpg", "cam"),
        ("duahau.jpg", "dưa hấu"),
    ]
    passed = 0
    for idx, (fname, expected) in enumerate(cases, 1):
        bgr, pil = VISION_ENGINE.decode_bytes_image((img_dir / fname).read_bytes())
        r = VISION_ENGINE.inspect_single_image(bgr, pil, f"blind_{idx}.jpg", idx)
        ok = r.detected_crop_key == expected and not r.is_non_agricultural and not r.is_damaged_fruit
        if ok:
            passed += 1
        print(
            f"[{'PASS' if ok else 'FAIL'}] {fname} -> {r.detected_crop_name} "
            f"({r.probabilities[r.detected_crop_key]}%) | conf={r.confidence_score}% | "
            f"unif={r.uniformity_ratio}% | defect={r.defect_rate}% | sharp={r.sharpness_score} | "
            f"boxes={r.detected_fruit_count} | {r.quality_status_label}"
        )

    # Synthetic blur test
    blur_bgr = cv2.GaussianBlur(cv2.imread(str(img_dir / "xoai.jpg")), (51, 51), 15)
    blur_pil = Image.fromarray(cv2.cvtColor(blur_bgr, cv2.COLOR_BGR2RGB))
    r_blur = VISION_ENGINE.inspect_single_image(blur_bgr, blur_pil, "blind_blur.jpg", 6)
    blur_ok = r_blur.is_damaged_fruit and r_blur.confidence_score < 50.0
    print(f"[{'PASS' if blur_ok else 'FAIL'}] BLUR -> conf={r_blur.confidence_score}% | sharp={r_blur.sharpness_score}")

    # Synthetic non-crop test
    blue = np.full((320, 480, 3), (220, 110, 30), dtype=np.uint8)
    r_non = VISION_ENGINE.inspect_single_image(
        blue, Image.fromarray(cv2.cvtColor(blue, cv2.COLOR_BGR2RGB)), "blind_noncrop.jpg", 7
    )
    non_ok = r_non.is_non_agricultural and r_non.confidence_score < 50.0
    print(f"[{'PASS' if non_ok else 'FAIL'}] NON_CROP -> non_agri={r_non.is_non_agricultural} | conf={r_non.confidence_score}%")

    print(f"\nSUMMARY: {passed}/5 Mekong fruits + blur={blur_ok} + non_crop={non_ok}")


if __name__ == "__main__":
    main()
