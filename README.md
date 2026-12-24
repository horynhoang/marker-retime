# Marker Retime

Panel ScriptUI cho After Effects: phát lại từng đoạn của precomp theo marker, tự đồng bộ khi marker thay đổi.

## Độc lập với script khác

- Chỉ đọc và sửa layer đã bấm **Enable / Update Retiming**. Layer khác không bị đụng tới, kể cả khi có marker trùng tên.
- Không chạy ngầm, không dùng tác vụ hẹn giờ. Marker mới trong precomp được cập nhật khi rê chuột vào panel hoặc bấm nút.
- Muốn ngừng dùng cho một layer: chọn layer, bấm **Remove Retiming**.

## Cài đặt (một lần)

1. Tải [Marker_Retime.jsx](https://raw.githubusercontent.com/horynhoang/marker-retime/main/Marker_Retime.jsx) (chuột phải > Lưu liên kết).
2. Chép vào `Adobe After Effects <phiên bản>/Support Files/Scripts/ScriptUI Panels`.
3. Trong Preferences, bật **Allow Scripts to Write Files and Access Network**.
4. Mở lại After Effects, chọn panel trong menu **Window**.

Panel tự kiểm tra bản mới mỗi ngày một lần khi được mở.

## Phát hành bản mới

1. Sửa `Marker_Retime.jsx` và tăng số `VERSION`.
2. Giữ nguyên dòng cuối `// END_OF_MARKER_RETIME`; chỉ dùng ký tự ASCII.
3. Đẩy file lên nhánh `main`.
