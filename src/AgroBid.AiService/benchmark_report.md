# Báo cáo Thực nghiệm Định lượng Mô hình AI Thị giác AgroBid

- **Pipeline thực thi**: `YOLOv11n + OpenCLIP ViT-B-32 + OpenCV CIELAB/HSV Metrology`
- **Thời gian nạp mô hình lần đầu**: `5.73 s`
- **Tổng lượt suy luận độc lập (tên file mù 100%)**: `65` ảnh
- **Độ trễ suy luận trung bình**: `272.0 ms/ảnh` (P95: `441.1 ms/ảnh`)

## 1. Nhóm A — Kiểm thử độ bền nhiễu (Robustness) trên 50 biến thể mở rộng từ 5 ảnh gốc (5 lớp × 10 điều kiện chụp)

> **Lưu ý phương pháp luận:** 50 mẫu này được sinh bằng biến đổi ảnh (data augmentation: xoay góc, thiếu sáng, dư sáng, giảm tương phản, nhiễu cảm biến, nén JPEG 45%) từ 5 ảnh thực địa gốc nhằm đánh giá **độ ổn định / độ bền nhiễu (robustness)** của pipeline Zero-Shot, **không đại diện cho độ chính xác tổng quát trên 50 lô nông sản độc lập ngoài vườn**.

- **Tỷ lệ nhất quán nhãn trên tập biến thể (Robustness Consistency)**: **100.0%** (50/50)
- **Macro Precision (tập biến thể)**: **100.0%** | **Macro Recall**: **100.0%** | **Macro F1-Score**: **100.0%**

| Lớp nông sản | Support | TP | FP | FN | Precision (%) | Recall (%) | F1-Score (%) | Confidence TB (%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| sầu riêng | 10 | 10 | 0 | 0 | 100.00 | 100.00 | 100.00 | 90.74 |
| xoài | 10 | 10 | 0 | 0 | 100.00 | 100.00 | 100.00 | 83.72 |
| bưởi | 10 | 10 | 0 | 0 | 100.00 | 100.00 | 100.00 | 71.66 |
| cam | 10 | 10 | 0 | 0 | 100.00 | 100.00 | 100.00 | 89.92 |
| dưa hấu | 10 | 10 | 0 | 0 | 100.00 | 100.00 | 100.00 | 76.92 |

### Ma trận nhầm lẫn (Confusion Matrix — Hàng: Nhãn thật, Cột: Dự đoán)

| Nhãn thật \ Dự đoán | sầu riêng | xoài | bưởi | cam | dưa hấu | REJECTED |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **sầu riêng** | 10 | 0 | 0 | 0 | 0 | 0 |
| **xoài** | 0 | 10 | 0 | 0 | 0 | 0 |
| **bưởi** | 0 | 0 | 10 | 0 | 0 | 0 |
| **cam** | 0 | 0 | 0 | 10 | 0 | 0 |
| **dưa hấu** | 0 | 0 | 0 | 0 | 10 | 0 |

## 2. Nhóm B — Kiểm thử thực nghiệm Cổng sàng lọc BR-01 trên tập mẫu nhỏ / mô phỏng (n = 5 mỗi nhóm)

| Nhóm ca bẫy | Số mẫu | Chặn / Hạ hạng đúng | Tỷ lệ phát hiện (%) | Lọt duyệt tự động (≥ 80%) |
| :--- | :---: | :---: | :---: | :---: |
| `heavy_blur` | 5 | 5/5 | 100.00% | 0 |
| `simulated_rot_lesions` | 5 | 3/5 | 60.00% | 2 |
| `non_agricultural` | 5 | 5/5 | 100.00% | 0 |

## 3. Giới hạn học thuật & Hướng phát triển

- Thực nghiệm này đo lường tính ổn định (robustness) của pipeline Zero-Shot (YOLOv11n pre-trained COCO + OpenCLIP ViT-B-32 + OpenCV CIELAB/HSV) trên 5 ảnh thực địa gốc mở rộng thành 50 biến thể góc chụp/ánh sáng/nhiễu/nén JPEG và 15 ca bẫy.
- Do YOLOv11n pre-trained COCO chưa có bộ trọng số riêng cho 5 nông sản nhiệt đới Việt Nam, hướng phát triển tiếp theo là thu thập 2.000–5.000 ảnh thực địa đa vườn/mùa vụ và fine-tune trực tiếp YOLOv11 cho bài toán vừa khoanh vùng vừa phân loại bệnh lý theo từng giống quả.
