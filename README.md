<p align="center">
  <img src="icons/logo.svg" alt="Ple Dowload logo" width="88" height="88">
</p>

<h1 align="center">Ple Dowload</h1>

<p align="center">
  Tiện ích mở rộng trình duyệt (Manifest V3) hỗ trợ chuẩn bị, nạp toàn bộ trang tài liệu và in sang PDF trên <strong>Studocu</strong> và <strong>Scribd</strong>.
</p>

<p align="center">
  <em>Thuộc bộ nhận diện P-SUITE (P-DOWNLOAD) · Phiên bản 2.2.0 · Yêu cầu Chrome/Edge 119+</em>
</p>

---

## Tính năng chính

- **Chuẩn bị và in tài liệu gốc (Native Print)**:
  - **Studocu** (`*.studocu.com`, `*.studocu.vn`): Tự động cuộn để kích hoạt toàn bộ các trang lazy-load (`.page-content`), ép tải hình ảnh (`loading="eager"`, `data-src` / `data-srcset`), chờ font chữ, đo kích thước từng trang, cô lập vùng nội dung và thiết lập `@page` CSS vừa khít trước khi mở hộp thoại in của trình duyệt.
  - **Scribd** (`scribd.com`, `*.scribd.com`): Quét frame chứa trình xem tài liệu (`.outer_page_container`), nạp các trang và ảnh trong `.image_layer`, hỗ trợ tài liệu có nhiều khổ trang khác nhau và mở hộp thoại in gốc.
- **4 mức tốc độ xử lý**: `Chậm` (Ổn định), `Vừa` (Cân bằng), `Nhanh` (Tối ưu), `Rất nhanh` (Tối đa) — tự động lưu tùy chọn cho những lần dùng sau.
- **Khôi phục trang gốc**: Hoàn tác toàn bộ thay đổi DOM, CSS và vị trí cuộn sau khi chuẩn bị hoặc sau khi đóng hộp thoại in.
- **Xóa cookie Studocu & tải lại**: Xóa toàn bộ cookie thuộc `studocu.com` và `studocu.vn` (bao gồm cookie phân vùng `partitionKey`) và tải lại tab hiện tại chỉ với một lần bấm.
- **Tự động từ chối cookie banner**: Tự động phát hiện và từ chối cookie không cần thiết trên các hộp thoại CMP phổ biến (OneTrust, Didomi, Cookiebot, Usercentrics, Osano, TrustArc...) khi mở Studocu hoặc Scribd.
- **Song ngữ Việt / Anh (`VI` / `EN`)** & giao diện tối **P-SUITE Dark Tech** kèm thanh tiến trình trực quan.

## Cài đặt (Load Unpacked)

1. Tải mã nguồn về máy hoặc clone repository:
   ```bash
   git clone https://github.com/PhongLe206/Ple-Dowload.git
   ```
2. Mở trình duyệt nền Chromium (Chrome, Edge, Brave... phiên bản `119` trở lên) và truy cập:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
3. Bật **Developer mode** (Chế độ dành cho nhà phát triển).
4. Nhấn **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục gốc của dự án (thư mục chứa `manifest.json`).

## Hướng dẫn sử dụng

1. Mở một trang tài liệu trên **Studocu** hoặc **Scribd**.
2. Nhấn vào biểu tượng **Ple Dowload** trên thanh công cụ trình duyệt:
   - Nhãn góc trên hiển thị nền tảng đã nhận diện (`Studocu` hoặc `Scribd`).
   - Có thể chuyển đổi ngôn ngữ giao diện nhanh qua nút `VI / EN`.
3. Chọn mức **Tốc độ** phù hợp (mặc định là `Vừa`, hoặc chọn `Chậm` nếu tài liệu dài/mạng chậm).
4. Nhấn **Bắt đầu** và chờ tiện ích nạp xong các trang và hình ảnh. Khi hộp thoại in mở ra, chọn đích là **Save as PDF / Lưu dưới dạng PDF** để lưu tài liệu.
5. Nếu trang chưa tự khôi phục sau khi đóng hộp thoại in, nhấn **Khôi phục trang**. Với Studocu, có thể dùng **Xóa cookie & tải lại** khi cần làm mới phiên xem tài liệu.

## Cấu trúc dự án

```text
├── manifest.json             # Cấu hình Manifest V3, quyền và content scripts
├── popup.html                # Giao diện popup chính
├── popup.css                 # Style giao diện P-SUITE Dark Tech
├── popup.js                  # Điều khiển popup, i18n VI/EN, tiến trình & giao tiếp tab
├── background.js             # Service worker xử lý xóa cookie Studocu
├── native-print.js           # Engine nạp và chuẩn bị in tài liệu Studocu
├── native-print.css          # CSS cô lập trang in cho Studocu
├── content.js                # Engine nạp và chuẩn bị in tài liệu Scribd (chạy trong frames)
├── auto-reject-cookies.js    # Script tự động từ chối cookie banner trên trang đích
├── _locales/
│   ├── vi/messages.json      # Mô tả tiện ích tiếng Việt
│   └── en/messages.json      # Mô tả tiện ích tiếng Anh
└── icons/
    ├── logo.svg              # Logo vector P-DOWNLOAD
    ├── icon16.png
    ├── icon32.png
    ├── icon48.png
    └── icon128.png
```

## Quyền mở rộng được sử dụng

| Quyền | Mục đích |
| :--- | :--- |
| `activeTab` | Đọc URL tab hiện tại và thực thi chuẩn bị/khôi phục khi người dùng mở popup. |
| `scripting` | Tiêm `native-print.js` / `native-print.css` vào Studocu hoặc tiêm dự phòng `content.js` vào frame Scribd. |
| `cookies` | Xóa cookie của `studocu.com` và `studocu.vn` khi người dùng bấm **Xóa cookie & tải lại**. |
| `webNavigation` | Liệt kê các frame trong tab Scribd để xác định frame chứa trình xem tài liệu. |
| `host_permissions` | Giới hạn hoạt động chỉ trên `*.studocu.com`, `*.studocu.vn`, `scribd.com` và `*.scribd.com`. |

> [!NOTE]
> Tiện ích chỉ chạy cục bộ trên trình duyệt của người dùng, không thu thập hay gửi dữ liệu ra máy chủ bên ngoài.
