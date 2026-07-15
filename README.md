# Delta Force Gift Code Auto Redeem (Chrome Extension)

Tự động nhập và nhận thưởng gift code Delta Force trên trang
`https://redeem.df.garena.sg/vi/cdkgarena.html` theo danh sách — không cần bấm từng code thủ công.

## Cách hoạt động

Extension điều khiển đúng ô nhập & nút **"Đổi"** của trang (trang tự ký chữ ký bảo mật),
nên không cần fake API hay token. Kết quả từng code được chặn từ phản hồi thật của server:

- `code === 0` → **Thành công** (kiểm tra mail trong game)
- `code !== 0` → **Lỗi** kèm lý do, ví dụ:
  - `400054` — CDKey không hợp lệ/không khớp
  - `51104` — CDKey đã hết lượt đổi
  - các mã khác — xem cột "Chi tiết"

## Cài đặt

1. Mở Chrome / Edge / Brave, vào `chrome://extensions`
2. Bật **Chế độ dành cho nhà phát triển** (Developer mode) ở góc trên bên phải.
3. Bấm **Tải tiện ích đã giải nén** (Load unpacked) → chọn thư mục `extension`.
4. Biểu tượng 🎁 hiện lên thanh công cụ.

## Sử dụng

1. Mở trang https://redeem.df.garena.sg/vi/cdkgarena.html và **đăng nhập** Garena/Facebook/Google.
   (Extension tự dùng phiên đăng nhập hiện tại — KHÔNG yêu cầu nhập mật khẩu.)
2. Bấm biểu tượng 🎁 → popup hiện ra.
   - Trạng thái phải là **"Đã kết nối"** (xanh). Nếu là "Cần reload trang", bấm F5 trên trang redeem rồi mở lại popup.
3. Dán danh sách gift code vào ô (mỗi code 1 dòng; dòng bắt đầu `#` bị bỏ qua).
4. (Tuỳ chọn) chỉnh **Nghỉ giữa các code (ms)** — mặc định 1200ms để tránh bị chặn.
5. Bấm **Bắt đầu**. Theo dõi tiến trình & kết quả realtime trong bảng.
6. Xong:
   - **Xuất CSV** — lưu kết quả ra file để đối chiếu.
   - **Xóa kết quả** — dọn bảng trước khi chạy lô mới.

## Lưu ý quan trọng

- Mỗi code thường chỉ đổi **1 lần mỗi tài khoản**. Code đã đổi sẽ báo lỗi.
- Hãy chắc chắn đang đăng nhập đúng tài khoản muốn nhận thưởng.
- Đừng set delay quá thấp (dưới ~600ms) để tránh server chặn/rate-limit.
- Extension chỉ chạy trên đúng host `redeem.df.garena.sg` (đã giới hạn trong manifest).

## Cấu trúc thư mục

```
extension/
├── manifest.json        # Cấu hình MV3, host permissions
├── content_main.js      # MAIN world: patch XHR bắt kết quả + redeem 1 code
├── content_bridge.js    # ISOLATED world: điều phối batch, giao tiếp popup
├── popup.html           # Giao diện popup
├── popup.css            # Style popup (giao diện tối)
├── popup.js             # Logic popup + giao tiếp bridge
├── icons/               # icon 16/48/128
└── README.md            # File này
```

## Khắc phục sự cố

| Vấn đề | Cách xử lý |
|--------|-----------|
| Trạng thái "Cần reload trang" | Bấm F5 trên trang redeem, rồi mở lại popup |
| Trạng thái "Chưa mở trang redeem" | Mở https://redeem.df.garena.sg/vi/cdkgarena.html ở tab đang active |
| Tất cả code báo "Quá thời gian chờ" | Chưa đăng nhập, hoặc trang redeem đang ở màn đăng nhập — đăng nhập rồi chạy lại |
| Code báo "đã đổi" | Code đã dùng trên tài khoản này — bình thường |
| Popup không nhận kết quả | Reload trang redeem (F5) để content script nạp lại |
