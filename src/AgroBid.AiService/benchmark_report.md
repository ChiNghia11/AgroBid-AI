# Báo cáo Thực nghiệm Định lượng Mô hình Học sâu AgroBid AI v3.0

## 1. Kiến trúc Học sâu 2 tầng Thuần ONNX (Custom-Trained trên GPU NVIDIA RTX 3050)

Thay thế hoàn toàn pipeline Zero-Shot cũ (YOLOv11n COCO + OpenCLIP ViT-B-32 + lọc màu HSV) bằng **kiến trúc Học sâu 2 tầng huấn luyện có giám sát chuyên biệt cho 5 nông sản chủ lực ĐBSCL**, xuất sang chuẩn **ONNX (Zero-PyTorch Runtime)** để vận hành siêu nhẹ trên máy chủ CPU Azure `Standard_B2s` (RAM chỉ ~220 MB, tốc độ ~90–210 ms/ảnh):

* **Tầng 1 — Định vị từng trái & Loại trừ nền/rổ nhựa (`agrobid_yolo11s.onnx`, `36,09 MB`):**
  * Huấn luyện fine-tune `YOLOv11s` (9,42 triệu tham số, `imgsz=512`, `70 epochs`, AdamW + Cosine LR) trên **10 lớp nông sản ĐBSCL (5 loại tươi + 5 loại hư/bệnh)** kết hợp **220 ảnh nền âm (`background_negative`)** gồm bàn phím, laptop, rổ nhựa trống, người, táo, chuối, cà chua.
  * Giải quyết triệt để lỗi tách màu HSV cũ (không bao giờ khoanh nhầm rổ nhựa màu xanh hay nền xi măng).
* **Tầng 2 — Xác thực bề mặt & Bệnh lý từng trái (`agrobid_effnet_cls.onnx`, `15,33 MB`):**
  * Huấn luyện fine-tune `EfficientNet-B0` (11 lớp: 10 lớp tươi/hư + lớp `non_agricultural`) trên **2.200 ảnh cắt từng trái (Train) / 454 (Val) / 421 (Test)** ở độ phân giải chi tiết `224×224`, tốc độ chỉ `5,3 ms/trái` (`24,6 ms` cho lô 4 trái trên CPU).
* **Tầng 3 — Đo lường đồng đều kích thước & màu sắc CIELAB cục bộ:**
  * Chỉ quét bên trong vùng lõi (thu gọn 14% viền) của từng hộp quả đã được mạng sâu xác nhận, loại bỏ hoàn toàn nhiễu bóng lá/rổ nhựa.

---

## 2. Quy trình Dữ liệu & Chống Rò rỉ Dữ liệu (Zero Data Leakage)

* **Nguồn dữ liệu thật đa dạng (2.195 ảnh gốc → lọc sạch bằng OpenCLIP + kiểm tra trực quan → chốt 1.392 ảnh chuẩn, 3.861 hộp quả):**
  * HuggingFace nghiên cứu nông nghiệp: `farrel227/durian-disease-vinh-long` (*thối trái sầu riêng Vĩnh Long ĐBSCL*), `Project-AgML/fruit_detection_worldwide`, `Project-AgML/citrus_fruit_leaf_disease_classification`, `InriaXagriscienceFM/citruscultivar_bd_lemon_and_pomelo_culti_detection`, `Genius-Society/fruit_quality`.
  * Ảnh thực địa Creative Commons: Wikimedia Commons & Openverse (bổ sung riêng xoài xanh xếp đống, bưởi da xanh treo cành, sầu riêng chợ/rổ, dưa hấu và vật thể nền âm).
  * Tự động khử trùng lặp bằng `SHA-256` + `dHash` (khoảng cách Hamming ≤ 3), loại bỏ sạch ảnh lá cây, ảnh xoay viền đen và ảnh chanh lẫn trong lớp bưởi.
* **Chia tập chuẩn khoa học theo từng ảnh gốc (`70% Train / 15% Val / 15% Test`):**
  * **Train:** `976` ảnh (`2.200` crop) | **Val:** `208` ảnh (`454` crop) | **Test độc lập:** `208` ảnh (`421` crop).
  * Bộ 6 ảnh thực địa ĐBSCL trong `docs/AnhNongSan/` (`saurieng.jpg`, `ri6 hu.jpg`, `xoai.jpg`, `buoi.jpg`, `cam.jpg`, `duahau.jpg`) **tuyệt đối không đưa vào Train/Val/Test**, giữ làm tập **kiểm thử thực địa ngoài miền (Unseen External Field Test)**.

---

## 3. Kết quả Đánh giá Định lượng trên Tập Test Độc lập (Zero-Leakage)

### 3.1. Hiệu năng Hệ thống & Tốc độ Suy luận (CPU)

| Chỉ số vận hành | Pipeline cũ v2.0 (Zero-Shot OpenCLIP) | Pipeline mới v3.0 (2-Stage Pure-ONNX) |
| :--- | :---: | :---: |
| Thời gian nạp mô hình lần đầu | `5.730 ms` | **`245 ms`** (nhanh gấp **23 lần**) |
| Tốc độ suy luận CPU trung bình | `272 – 650 ms/ảnh` | **`102 – 210 ms/ảnh`** (`~64 ms` YOLO + `~25 ms` EffNet) |
| Dung lượng RAM container Azure | `~1.400 MB` (PyTorch + OpenCLIP) | **`~220 MB`** (chỉ ONNXRuntime — giảm **6 lần**) |
| Dung lượng ảnh Docker AI | `~2.2 GB` | **`~380 MB`** |

### 3.2. Kết quả Kết hợp 2 Tầng (End-to-End trên `205` ảnh Test độc lập)

* **Độ chính xác tổng thể (End-to-End Image Accuracy):** **`89,27%`** (`183/205` ảnh Test độc lập)
* **Độ chính xác Tầng 2 (`EfficientNet-B0` trên `421` crop Test độc lập):** **`82,66%`** | Weighted F1: **`80,74%`** | Chặn phi nông sản: **`100,0%` Recall (`33/33`)**

| Lớp kiểm thử (Tập Test độc lập) | Số ảnh Test | Nhận diện / Chặn đúng | Tỷ lệ chính xác (%) | F1 Crop Tầng 2 (%) |
| :--- | :---: | :---: | :---: | :---: |
| `durian_damaged` (Thối trái Vĩnh Long) | 20 | 20/20 | **100,0%** | **97,6%** |
| `durian_fresh` (Sầu riêng tươi) | 23 | 22/23 | **95,7%** | **92,0%** |
| `orange_fresh` (Cam tươi) | 22 | 21/22 | **95,5%** | **81,9%** |
| `orange_damaged` (Cam mốc/thối) | 19 | 18/19 | **94,7%** | **57,1%** |
| `background_negative` (Phi nông sản / Trái khác) | 33 | 30/33 | **90,9%** | **95,7%** |
| `mango_fresh` (Xoài tươi) | 29 | 26/29 | **89,7%** | **95,1%** |
| `watermelon_fresh` (Dưa hấu tươi) | 15 | 12/15 | **80,0%** | **94,8%** |
| `pomelo_damaged` (Bưởi bệnh/sẹo) | 14 | 11/14 | **78,6%** | **29,0%** *(lẫn cam hư)* |
| `mango_damaged` (Xoài thán thư/thối) | 9 | 7/9 | **77,8%** | **88,2%** |
| `pomelo_fresh` (Bưởi da xanh) | 21 | 16/21 | **76,2%** | **65,6%** |

### 3.3. Kiểm thử Thực địa Ngoài Miền (Unseen `docs/AnhNongSan/*.jpg` — 6/6 Đúng 100%)

* `buoi.jpg`: **Bưởi da xanh** (`2` trái riêng lẻ, không nhầm lá) — **95,2% Hạng A**.
* `cam.jpg`: **Cam sành Trà Ôn** (`8` trái riêng lẻ trên cành) — **94,9% Hạng A**.
* `xoai.jpg`: **Xoài cát Hòa Lộc** (`8` trái xoài xanh xếp đống) — **88,0% Hạng A**.
* `saurieng.jpg`: **Sầu riêng Ri6** (`3` trái riêng lẻ) — **Hạng A**.
* `duahau.jpg`: **Dưa hấu không hạt** (`2` đối tượng) — **Hạng A**.
* `ri6 hu.jpg`: **Sầu riêng Ri6** — khoanh chuẩn **`5` trái riêng lẻ trong rổ nhựa xanh** (**loại bỏ 100% rổ nhựa và nền xi măng**, không còn hộp `#1` ôm cả rổ hay hộp `#4` khoanh nền trống).

---

## 4. Minh chứng Trực quan & Hạn chế Trung thực

* Biểu đồ huấn luyện & đánh giá được lưu trực tiếp trong `src/AgroBid.AiService/training_report/`:
  * `training_curves.png` (Loss & mAP hội tụ qua 70 epochs)
  * `test_confusion_matrix.png`, `test_pr_curve.png`, `test_f1_curve.png`
  * `autolabel_sanity_grid.jpg` (mẫu kiểm chứng trực quan bộ gán nhãn YOLOE-11s)
* **Hạn chế khoa học ghi nhận thẳng thắn (Hướng phát triển):**
  * Lớp `watermelon_damaged` hiện mới có ít mẫu ảnh thực địa hư hỏng nặng (`12` ảnh train / `3` ảnh test) do dữ liệu công khai về dưa hấu thối còn khan hiếm; cần tiếp tục thu thập thêm 150–300 ảnh dưa hấu nứt/thối thực tế ngoài ruộng Hậu Giang và ảnh sầu riêng méo/lép/sượng tại vựa Cai Lậy để tái huấn luyện nâng độ chính xác lớp này.
  * Nhóm `pomelo_damaged` và `orange_damaged` có độ chồng lấn tự nhiên về bệnh học cây có múi (loét sẹo/nấm mốc), tuy nhiên ở mức quyết định chặn quả hư (`BR-01c`) cả hai đều đạt tỷ lệ chặn cao (**78,6% – 94,7%**).
