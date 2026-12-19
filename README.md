# TaskFlow V1.1 — Google Login + Google Sheets
Ứng dụng website tĩnh tương thích GitHub Pages (HTML/CSS/JS). Không yêu cầu máy chủ riêng. Bản demo luôn có dữ liệu mẫu, không tự động tải dữ liệu mẫu lên Google Drive.

## 1. Chạy thử / triển khai
Mở website đã xuất bản hoặc giải nén mã nguồn và chạy static server từ thư mục chứa index.html (ví dụ python3 -m http.server 8000).
Để triển khai GitHub Pages: đưa index.html, app.js, google-config.js, style.css và .nojekyll vào root repository. Settings → Pages → Deploy from a branch → main → / (root).

## 2. Chủ ứng dụng thiết lập Google một lần
Không dùng Client Secret, mật khẩu, service account key hay refresh token ở frontend.

1. Truy cập https://console.cloud.google.com/ và tạo/chọn một project.
2. Trong APIs & Services → Library, bật **Google Sheets API** và **Google Drive API**.
3. Google Auth Platform: thiết lập Branding, Audience (External nếu dùng Gmail cá nhân), Data Access. Nếu ứng dụng trong trạng thái Testing, thêm tài khoản Gmail của bạn vào Test users. Chỉ yêu cầu quyền drive.file và thông tin nhận diện tài khoản (openid, email, profile).
4. Trong Google Auth Platform → Clients → Create client, chọn Web application. Thêm Authorized JavaScript origins: origin hosting bạn dùng (ví dụ https://taskflow-sheets-demo.juicybunting16.chatgpt.site hoặc https://USERNAME.github.io). Không thêm path repository hoặc dấu / cuối. Nếu chạy thử localhost thì thêm http://localhost:8000.
5. Sao chép **OAuth Client ID** dạng …apps.googleusercontent.com. Trong TaskFlow, mở Đăng nhập Google → Thiết lập dành cho chủ sở hữu → nhập Client ID → Lưu cấu hình. Cấu hình lưu trong trình duyệt. Nếu muốn mọi người đăng nhập ngay, chủ website khai báo Client ID một lần trong google-config.js rồi deploy lại. Client ID là mã công khai của ứng dụng, không phải secret.
6. Nhấn Tiếp tục với Google, chọn tài khoản và cấp quyền. Sau đó chọn "Tạo bảng TaskFlow mới" hoặc một bảng đã cấp quyền. Hệ thống khởi tạo tab Tasks, 9 cột dữ liệu và đồng bộ. Sau khi đăng nhập lại bằng cùng tài khoản, TaskFlow tự mở bảng được kết nối gần nhất nếu còn truy cập được.

### Chọn một file đang có sẵn trong Drive (tuỳ chọn)
Nếu muốn chọn file chưa từng cấp quyền cho TaskFlow: bật **Google Picker API** trong cùng Google Cloud project, tạo API key giới hạn Application restriction = Websites (HTTP referrers) theo đúng website và API restriction = Google Picker API. Nhập key và **Project Number** của cùng dự án trong thiết lập chủ sở hữu (hoặc google-config.js). Sau đó dùng nút "Chọn bảng tính khác từ Google Drive". Không dùng API key không hạn chế. Nếu không cấu hình Picker, bạn vẫn tạo bảng mới và chọn những file mà TaskFlow đã được cấp quyền.
Người dùng có thể chọn một tài khoản khác; TaskFlow tách dữ liệu và nhớ bảng đã kết nối theo Google account sub. Không lưu nội dung bảng thật hoặc access token vào localStorage.

## 3. Cấu trúc dữ liệu
Tab Tasks, A:I: id,title,project,status,priority,due,assignee,notes,updated_at.
- status: todo, doing, done; priority: low, medium, high.
- due: YYYY-MM-DD (Plain text). Mỗi ID duy nhất. Dòng mới có title mà thiếu ID được cấp ID trong lúc đồng bộ.
- Giữ nguyên tên và thứ tự các cột. Với bảng đã có tab Tasks không đúng schema, ứng dụng không ghi đè tiêu đề. Nên chọn bảng thử nghiệm trước.
- Chỉnh từ website ghi ngay qua Sheets API, chỉnh trong Sheet sẽ tự nhận sau 15/30/60 giây hoặc nút đồng bộ. Xóa công việc xóa hẳn dòng trong Sheet.
- Đồng bộ chạy khi website mở và hiển thị. Sau khi access token hết hạn cần đăng nhập lại; việc đóng trang không chạy đồng bộ nền.
- Không nên thao tác đồng thời trên cùng một hàng từ nhiều thiết bị, hoặc sắp xếp/chèn dòng trong khi ứng dụng đang ghi. Lần ghi sau có thể thay thế giá trị cũ.

## 4. Kiểm thử
Chạy `node --check dist/app.js` và `node tests/sync.test.cjs` từ checkout. Kiểm thử mock offline xác nhận login contract, tạo bảng, thêm/sửa/xóa, pull thay đổi, nhớ bảng theo tài khoản và không lưu token/dữ liệu thật vào localStorage. OAuth và Picker thật cần Client ID và tài khoản Google do người dùng cấp quyền.
