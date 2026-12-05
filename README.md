# FireWatch — web cảnh báo khói và lửa

Ứng dụng chạy cục bộ với mô hình `best.pt`: dùng camera trong trình duyệt hoặc tải ảnh lên, hiển thị vùng phát hiện và phát âm cảnh báo. Âm thanh và nhật ký chỉ hoạt động khi trang đang mở.

## Cài đặt

Trong PowerShell, tại thư mục dự án (đã kiểm tra với Python 3.15 trên Windows):

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py
```

Mở **http://127.0.0.1:8000**. Cho phép trình duyệt truy cập camera khi được hỏi. File `best.pt` cần nằm cùng thư mục với `app.py`.

## Cách dùng

- **Bật camera**: phân tích khoảng một khung hình mỗi giây. Âm thanh vang lên sau hai khung hình liên tiếp phát hiện khói hoặc lửa.
- **Kiểm tra ảnh**: phân tích một ảnh JPEG, PNG hoặc WebP.
- **Chạy video**: chọn một trong ba clip mẫu (hai cảnh lửa, một cảnh khói) và phân tích khung hình qua cùng API với camera.
- **Ngưỡng tin cậy**: điều chỉnh mức lọc từ 10% đến 95%.
- **Âm thanh cảnh báo**: bật hoặc tắt tại bảng cài đặt.

Mô hình chỉ phân loại `smoke` và `fire`. Cảnh báo này không thay thế đầu báo cháy đạt chuẩn hoặc quy trình ứng phó khẩn cấp. Không có thông báo khi trang đóng, camera ngắt hoặc máy chủ dừng.

Nguồn video mẫu:

- `demo/fire-demo.webm`: [ABOedit2015-Video-Fire.webm](https://commons.wikimedia.org/wiki/File:ABOedit2015-Video-Fire.webm), BrillLyle, CC0 1.0.
- `demo/fire-basket.webm`: [Fire basket in Brastad - mute.webm](https://commons.wikimedia.org/wiki/File:Fire_basket_in_Brastad_-_mute.webm), W.carter, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- `demo/industrial-smoke.webm`: [Fire at the Moscow Oil Refinery on June 18, 2026](https://commons.wikimedia.org/wiki/File:Fire_at_the_Moscow_Oil_Refinery_on_June_18,_2026_(video_20260618_132816).webm), Rotafinus, CC0 1.0.
