# PROJECT CONTEXT — MobileSocialMedia (Tài liệu Context Đầu vào cho AI)

> **Mục đích tài liệu:** Cung cấp bức tranh toàn diện, chính xác và chi tiết nhất về kiến trúc, mã nguồn, cơ sở dữ liệu, API contract, luồng nghiệp vụ, quy ước giao diện và các ràng buộc kỹ thuật của dự án **MobileSocialMedia** tính đến hiện tại (nhánh `feat/gap-checklist`, cập nhật qua đợt Stability & Safety `DEC-029`).
>
> **Nguyên tắc tối thượng khi nạp file này cho AI:** Mã nguồn thực tế và `docs/api-contract.md` luôn là nguồn chân lý cao nhất (`RULE.md`). Không bao giờ tự suy diễn API endpoint, không dùng giá trị trong `.env`, và luôn tuân thủ quy tắc đa nền tảng **Android + iOS**.

---

## 1. Tổng quan Dự án & Quy tắc Bắt buộc cho AI

### 1.1. Sản phẩm là gì?
**MobileSocialMedia** là mạng xã hội di động dành cho người Việt (**bắt buộc từ 18 tuổi trở lên**), bao gồm:
- **Ứng dụng di động (`apps/mobile`):** Xây dựng bằng **Expo SDK 57 / React Native 0.86.3 / TypeScript**, hướng tới cả **Android và iOS** (kèm bản Web thử nghiệm).
- **Backend API (`apps/api`):** Xây dựng bằng **NestJS 11 / TypeScript / Prisma 7 / PostgreSQL**, cung cấp REST API dưới tiền tố `/api`, kênh thời gian thực qua **Socket.IO** (`/notifications`), và phục vụ **Trang quản trị Web** tĩnh tại `/api/admin`.
- **Kho lưu trữ tệp (S3-compatible):** Dùng **MinIO** (Docker) khi phát triển cục bộ và **AWS S3 / Cloudflare R2** khi triển khai thật, chia làm 2 bucket: công khai (`S3_BUCKET`) và riêng tư (`S3_PRIVATE_BUCKET`).

Phạm vi tính năng hiện tại tương đương **~30% Facebook/Instagram/Threads** (bảng tin, bài viết chữ/ảnh/video, Reels, Story 24h, 6 cảm xúc, bình luận 2 tầng, theo dõi, tài khoản riêng tư, tìm kiếm, thông báo, nhắn tin 1-1, trang quản trị), nhưng có **điểm nhấn cốt lõi là Hệ thống An toàn & Bảo vệ Người dùng nhiều lớp**:
- Giới hạn độ tuổi 18+ (khóa tài khoản `ageLockedAt` nếu khai dưới 18 tuổi).
- Hộp thư tách biệt **Tin nhắn** và **Tin nhắn chờ** (giới hạn 3 tin chữ, chặn gửi ảnh/link/SĐT/số tài khoản từ người lạ).
- **Nhắn tin ẩn danh 1-1** và **Tương tác Story ẩn danh** (che danh tính tuyệt đối ở phía server trên cả REST, Socket và Push; cho phép tự tiết lộ danh tính; tự động đóng hội thoại và tước quyền ẩn danh ngay khi bị báo cáo).
- **Làm mờ ảnh nhạy cảm (NSFW)** trong tin nhắn và bài viết bằng mô hình AI chạy cục bộ trên tiến trình API (`onnxruntime-node` + `sharp`), không gửi ảnh ra bên thứ ba.
- **Chống lừa đảo:** Phát hiện cụm từ lừa đảo trong tin nhắn và cảnh báo link đáng ngờ/giả mạo ngân hàng (`text-safety.ts`, `linkSafety.ts`).
- **Bảo mật tài khoản:** Xác thực 2 lớp (2FA) qua email, khóa đăng nhập tạm thời sau 5 lần sai mật khẩu, thu hồi phiên trên toàn bộ thiết bị qua `tokenVersion`.
- **Kiểm duyệt & Nhật ký kiểm toán (`AuditLog`):** Hàng đợi báo cáo gom nhóm theo đối tượng và xếp hạng mức độ nghiêm trọng (`CHILD_SAFETY` ưu tiên số 1); mọi thao tác nhạy cảm của Admin (đặc biệt là mở xem danh tính người ẩn danh) đều bắt buộc nhập lý do và ghi vào `AuditLog`.

### 1.2. Quy tắc Bắt buộc khi AI sửa code (`RULE.md` & `apps/mobile/AGENTS.md`)
1. **Đọc tài liệu trước khi sửa:** Luôn đối chiếu `RULE.md`, `docs/api-contract.md`, `docs/decisions.md` và `docs/change.md`.
2. **Quy tắc Đa nền tảng (Cross-Platform Rule — Android + iOS):**
   - Mọi tính năng, sửa lỗi hoặc thay đổi UI trên Mobile **phải hoạt động trên cả Android và iOS**.
   - Cấm dùng API chỉ có trên 1 nền tảng (`ToastAndroid`, `PermissionsAndroid`, `ActionSheetIOS`, `elevation` đơn độc không có shadow iOS...) mà không có nhánh tương đương cho nền tảng kia.
   - Mọi quyền thiết bị (camera, ảnh, thông báo...) phải khai báo đồng thời cho cả iOS (`infoPlist`) và Android (`permissions`) trong `apps/mobile/app.json`.
   - **Báo cáo trung thực:** Mọi báo cáo hoàn thành công việc và mọi mục ghi vào `docs/change.md` bắt buộc phải ghi rõ đã chạy thử trên nền tảng nào (ví dụ: `Android: đã chạy trên BlueStacks; iPhone: chưa chạy`). Tuyệt đối không ghi "hoạt động trên cả hai" nếu chưa chạy thật.
3. **Phân tách trách nhiệm:** Không tự ý sửa `apps/api/` hay schema Prisma khi chỉ được giao task Mobile (Dev A), trừ khi được yêu cầu phối hợp cả hai bên. Không bao giờ tự bịa endpoint hoặc cấu trúc JSON response.
4. **Không dùng hộp thoại hệ điều hành trên Mobile (`DEC-021`):** Không dùng `Alert.alert`. Phản hồi ngắn dùng `showToast`, xác nhận hành động dùng `ConfirmModal`, menu lựa chọn dùng `ActionSheet`.
5. **Ghi nhật ký thay đổi:** Mọi thay đổi có ý nghĩa trong repo phải được nối thêm (append-only, cấm xóa lịch sử cũ) vào `docs/change.md`. Các quyết định kiến trúc ảnh hưởng diện rộng phải ghi vào `docs/decisions.md`.
6. **Bảo mật bí mật:** Không bao giờ đọc hoặc sao chép giá trị thật từ `.env` vào tài liệu/code; không đặt khóa bí mật vào biến `EXPO_PUBLIC_*`.

---

## 2. Kiến trúc Tổng thể & Luồng Dữ liệu Hệ thống

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ ỨNG DỤNG CLIENT (apps/mobile — Expo SDK 57 / React Native 0.86: Android, iOS, Web)│
└───────────────┬───────────────────────────────────────────────────┬───────────────┘
                │ REST JSON + Multipart                             │ Socket.IO (WebSocket)
                │ Authorization: Bearer <JWT>                       │ Namespace: /notifications
                │ Origin: https://<host>/api/...                    │ Handshake: auth.token
                ▼                                                   ▼
┌───────────────────────────────────────────────────────────────────────────────────┐
│ BACKEND API (apps/api — NestJS 11, một tiến trình Node.js)                        │
│  ├─ Global ValidationPipe (whitelist, forbidNonWhitelisted, transform)            │
│  ├─ Global ThrottlerGuard (300 req/phút/IP mặc định; route nhạy cảm gắn @Throttle)│
│  ├─ Global MediaUrlInterceptor (biến đổi s3:<key> và s3p:<key> thành URL thực)    │
│  ├─ JwtAuthGuard + JwtStrategy (kiểm tra tokenVersion, deletedAt, ban/age-lock)   │
│  └─ AdminGuard (kiểm tra role === 'ADMIN' trực tiếp từ DB mỗi request)            │
└───┬─────────────────┬────────────────────┬────────────────────┬───────────────────┘
    │                 │                    │                    │
    ▼                 ▼                    ▼                    ▼
┌──────────┐   ┌──────────────┐   ┌─────────────────┐   ┌───────────────────────────┐
│PostgreSQL│   │ONNX Runtime  │   │SMTP (Nodemailer)│   │Expo Push API (exp.host)   │
│(Prisma 7 │   │+ Sharp       │   │Mã OTP xác thực, │   │Đẩy thông báo tới FCM      │
│+ pg)     │   │Chấm ảnh NSFW │   │reset MK, mã 2FA │   │(Android) & APNs (iOS)     │
└──────────┘   └──────────────┘   └─────────────────┘   └───────────────────────────┘
                      │
                      ▼
┌───────────────────────────────────────────────────────────────────────────────────┐
│ KHO LƯU TRỮ S3 (AWS SDK v3 — MinIO cổng 9000 khi dev / AWS S3 hoặc R2 khi prod)   │
│  ├─ Bucket công khai (S3_BUCKET)          : avatar, ảnh bìa, tệp cũ trước 01/11   │
│  └─ Bucket riêng tư (S3_PRIVATE_BUCKET)   : ảnh/video bài viết mới, poster video, │
│                                             story, ảnh tin nhắn (Signed URL 1h)   │
└───────────────────────────────────────────────────────────────────────────────────┘
  ▲
  └── Điện thoại tải thẳng Video & Story lên S3_PRIVATE_BUCKET qua Presigned PUT URL
```

### 2.1. Quy ước Giao thức & Phản hồi
- **REST API:** Mọi controller (trừ Socket Gateway) chịu tiền tố `/api`. Phản hồi chuẩn bọc trong `{ data: ... }` hoặc `{ data: [...], meta: { page, limit, total, totalPages, ... } }`. Riêng `GET /api/posts/:id` trả trực tiếp đối tượng Post (giữ tương thích ngược).
- **Xử lý mã lỗi `401` vs `400` (`DEC-020`):** Trên Mobile, `httpClient` sẽ tự động xóa phiên và đăng xuất người dùng nếu gặp bất kỳ phản hồi `401 Unauthorized` nào. Do đó, các thao tác khi đã đăng nhập mà người dùng nhập sai mật khẩu xác nhận (đổi mật khẩu, xóa tài khoản, bật/tắt 2FA) **luôn trả về `400 Bad Request`**, tuyệt đối không trả `401`.
- **Socket.IO (`/notifications`):** Nằm ngoài tiền tố `/api` (URL kết nối: `http://<host>:3000/notifications`). Khi kết nối, `NotificationsGateway` xác thực JWT, kiểm tra `tokenVersion` và đưa socket vào phòng `user:<userId>`. Các sự kiện server phát xuống:
  - `notification:new`: có thông báo tương tác mới.
  - `message:new`: `{ conversationId, message, conversation }` khi có tin nhắn mới.
  - `message:read`: `{ conversationId, readAt }` khi đối phương đọc tin.
  - `conversation:updated`: khi người gửi ẩn danh tự tiết lộ danh tính.

### 2.2. Cơ chế Lưu trữ & Phân giải Media URL (`DEC-022`, `DEC-024`, `DEC-029`)
- Trong cơ sở dữ liệu, các cột URL tệp (`User.avatarUrl`, `User.coverUrl`, `PostMedia.url`, `PostMedia.thumbnailUrl`, `Story.url`, `Story.thumbnailUrl`, `Message.imageUrl`) **không lưu URL cứng** mà lưu khóa có tiền tố:
  - `s3:<key>`: nằm ở bucket công khai (`S3_BUCKET`) — dùng cho `avatarUrl`, `coverUrl` và các tệp bài viết/story cũ tải lên trước 01/11/2026.
  - `s3p:<key>`: nằm ở bucket riêng tư (`S3_PRIVATE_BUCKET`) — dùng cho mọi ảnh/video/thumbnail bài viết mới, tệp story mới và toàn bộ ảnh trong tin nhắn.
- Khi trả dữ liệu qua HTTP (nhờ `MediaUrlInterceptor` toàn cục) hoặc phát qua Socket.IO, hàm `resolveMediaUrls()` duyệt đệ quy qua payload và biến đổi mọi trường tên `url` hoặc kết thúc bằng `Url`:
  - `s3:<key>` $\rightarrow$ URL công khai. Nếu `S3_ENDPOINT` đang trỏ `localhost`, host trong URL sẽ được thay bằng chính IP/host mà thiết bị client vừa dùng để gọi API (giúp máy ảo Android `10.0.2.2` và điện thoại thật trên cùng mạng LAN đều xem được ảnh từ cùng một dòng DB).
  - `s3p:<key>` $\rightarrow$ **Presigned GET URL** có chữ ký S3, hết hạn sau **3600 giây (1 giờ)**. Vì chữ ký thay đổi ở mỗi lần gọi API, ứng dụng Mobile cache ảnh theo `id` của tin nhắn/media (`cacheKey` của `expo-image`) thay vì cache theo URL.
- **Hai luồng tải tệp lên:**
  1. **Qua API (Multipart):** Dùng cho ảnh đại diện, ảnh bìa, ảnh bài viết (`POST /api/posts`, tối đa 4 ảnh) và ảnh tin nhắn (`POST /api/conversations/:id/messages`). Lý do: ảnh bài viết và ảnh tin nhắn cần đi qua mô hình ONNX trên server để chấm điểm nhạy cảm (`sensitive`) trước khi lưu lên S3.
  2. **Tải thẳng lên S3 bằng Presigned PUT URL:** Dùng cho video bài viết, ảnh thu nhỏ (poster) của video và tệp Story (`POST /api/media/upload-url` $\rightarrow$ Client `PUT` thẳng lên S3 $\rightarrow$ `POST /api/posts/media` hoặc `POST /api/stories`). Sau khi client báo đã tải xong, server gọi `HeadObject` kiểm tra kích thước thật và MIME type thực tế trên S3; nếu không hợp lệ thì xóa ngay tệp trên S3 và trả lỗi `400`.

### 2.3. Quy tắc Hiển thị Nội dung Tập trung (`visiblePostWhere` & `activeUserWhere`)
Mọi truy vấn đọc bài viết trên toàn bộ hệ thống (bảng tin, chi tiết bài, bài trên trang cá nhân, bình luận, thả cảm xúc, lưu bài, đăng lại, tìm kiếm, luồng Reels) đều bắt buộc đi qua hàm `visiblePostWhere(viewerId)` trong [`apps/api/src/modules/posts/post-view.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/posts/post-view.ts). Một bài viết chỉ hiển thị với `viewerId` khi thỏa mãn đồng thời:
1. Bài chưa bị xóa mềm (`deletedAt: null`).
2. Tác giả bài viết đang hoạt động (`activeUserWhere`: `bannedAt: null`, `ageLockedAt: null`, `deletedAt: null`).
3. Giữa tác giả và người xem **không có quan hệ chặn (`Block`)** theo bất kỳ chiều nào.
4. Quyền riêng tư hợp lệ:
   - Là bài của chính người xem (`authorId === viewerId`); HOẶC
   - Tác giả là tài khoản công khai (`isPrivate: false`) và bài ở chế độ `PUBLIC`; HOẶC
   - Tác giả là tài khoản riêng tư (`isPrivate: true`), bài ở chế độ `PUBLIC`, và người xem đang theo dõi tác giả; HOẶC
   - Bài ở chế độ `FRIENDS` (Bạn bè) và hai người đang **theo dõi lẫn nhau (mutual follow)**.
   - Bài `PRIVATE` (Chỉ mình tôi) chỉ hiển thị cho chính tác giả.

---

## 3. Cấu trúc Thư mục Dự án

```
MobileSocialMedia/
├── AGENTS.md, CLAUDE.md, RULE.md       # Quy tắc bắt buộc cho AI Agent & lập trình viên
├── README.md                           # Hướng dẫn chạy nhanh (Docker MinIO, API, Mobile)
├── docker-compose.yml                  # Dịch vụ dev: MinIO (cổng 9000/9001) + Postgres (profile localdb, cổng 5433)
├── docker-compose.prod.yml             # Cấu hình Docker Compose cho môi trường production
├── apps/
│   ├── api/                            # Backend NestJS 11 + Prisma 7
│   │   ├── prisma/
│   │   │   ├── schema.prisma           # 24 models, 2 enums
│   │   │   └── migrations/             # 17 thư mục migration SQL (chỉ thêm, không sửa cũ)
│   │   ├── scripts/                    # 9 bộ smoke test (*-smoke.cjs), seed-test-users, make-admin, download-moderation-model
│   │   └── src/
│   │       ├── main.ts                 # Khởi tạo app, prefix /api, ValidationPipe, CORS, trust proxy
│   │       ├── app.module.ts           # Nạp 16 modules, ThrottlerModule, MediaUrlInterceptor
│   │       ├── prisma/                 # PrismaModule & PrismaService (dùng @prisma/adapter-pg)
│   │       └── modules/                # 16 module nghiệp vụ (chi tiết ở Mục 4)
│   └── mobile/                         # Ứng dụng di động Expo SDK 57 + React Native 0.86
│       ├── app.json, eas.json          # Cấu hình Expo, quyền Android/iOS, cấu hình build EAS
│       ├── index.ts                    # Điểm vào Expo, đăng ký src/App.tsx
│       ├── scripts/                    # build-legal-content.mjs, verify-ui.mjs, qa/*.ps1
│       ├── __tests__/                  # 15 bộ Jest test (mock) + 3 bộ live/ (gọi API thật)
│       └── src/
│           ├── App.tsx                 # Gốc ứng dụng: nạp font Be Vietnam Pro, SafeArea, AuthSession, Navigation
│           ├── config/                 # api.ts, runtime.ts (USE_MOCK_API), google.ts, links.ts
│           ├── components/             # UI dùng chung: ui/ (Clay*), common/ (Modal, Toast, Header...), icons/
│           ├── navigation/             # RootNavigator, AuthNavigator, MainStackNavigator, MainTabNavigator, ClayTabBar
│           ├── services/               # httpClient.ts, apiError.ts, tokenStorage.ts, uploadFile.ts, followApi.ts
│           ├── theme/                  # palettes.ts (accent-ladder), colors.ts, typography.ts, spacing.ts, clay.ts
│           ├── hooks/, utils/          # useDebounce.ts, formatTimeAgo.ts
│           └── features/               # 13 module tính năng (chi tiết ở Mục 6)
└── docs/
    ├── api-contract.md                 # Hợp đồng API chi tiết giữa Mobile và Backend
    ├── decisions.md                    # 29 quyết định kiến trúc (DEC-001 -> DEC-029)
    ├── change.md                       # Nhật ký thay đổi toàn dự án (append-only)
    ├── deploy.md                       # Hướng dẫn triển khai server & đưa app lên Store
    ├── moderation/MODERATION_PLAN.md   # Thiết kế chi tiết hệ thống an toàn, ẩn danh, 18+, chống lừa đảo
    ├── legal/                          # Nguồn văn bản pháp lý (*.md) -> biên dịch vào app
    ├── handover/                       # Bộ tài liệu bàn giao (README, kien-truc, cai-dat-va-chay, kich-ban-demo, van-de-da-biet)
    ├── report/                         # Báo cáo tính năng hiện có (HTML/PDF + sơ đồ Use Case draw.io)
    └── plan/                           # Kế hoạch mở rộng 30 tính năng tiếp theo (288 trang PDF + 75 flowchart)
```

---

## 4. Chi tiết Backend (`apps/api`)

### 4.1. Khởi tạo & Middleware Toàn cục ([`apps/api/src/main.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/main.ts), [`apps/api/src/app.module.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/app.module.ts))
- **Cổng mặc định:** `3000` (biến môi trường `PORT`).
- **Tiền tố toàn cục:** `/api`.
- **Trust Proxy:** `expressApp.set("trust proxy", 1)` để `@nestjs/throttler` lấy đúng IP thật của client khi đứng sau 1 tầng reverse proxy.
- **ValidationPipe:** `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true` (tự động ép kiểu query/body và từ chối mọi trường lạ không khai báo trong DTO bằng lỗi `400`).
- **Rate Limiting (`ThrottlerModule`):** Mặc định **300 requests / 60 giây / IP**. Các route nhạy cảm trong `AuthController` đặt giới hạn chặt hơn bằng `@Throttle`.
- **Interceptor Toàn cục:** `MediaUrlInterceptor` tự động chuyển đổi `s3:` và `s3p:` thành URL thực trong mọi response JSON.
- **Thứ tự nạp Module quan trọng (`DEC-018`):** Trong `AppModule`, `SearchModule` **bắt buộc phải được import trước `UsersModule`** vì `SearchController` khai báo `GET /api/users/search` còn `UsersController` khai báo `GET /api/users/:id`. Nếu đảo thứ tự, chữ `"search"` sẽ bị hiểu nhầm là `:id`.

### 4.2. Phân tích Chi tiết 16 Module Nghiệp vụ

#### 1. `prisma` (`src/prisma/`)
- **Tệp chính:** [`prisma.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/prisma/prisma.service.ts).
- **Cơ chế:** Sử dụng Prisma 7 (`@prisma/client` sinh ra tại `src/generated/prisma`) kết hợp với driver adapter `@prisma/adapter-pg` và `pg` Pool kết nối qua `DATABASE_URL`. Các lệnh CLI của Prisma (như `migrate deploy`, `migrate dev`) đọc `DIRECT_URL` thông qua [`apps/api/prisma.config.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/prisma.config.ts).

#### 2. `auth` (`src/modules/auth/`)
- **Tệp chính:** [`auth.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/auth/auth.controller.ts), [`auth.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/auth/auth.service.ts), [`session.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/auth/session.ts), [`ban-list.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/auth/ban-list.ts), [`google-verifier.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/auth/google-verifier.service.ts), [`strategies/jwt.strategy.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/auth/strategies/jwt.strategy.ts).
- **Endpoints:**
  - `POST /api/auth/register` (10 req/giờ/IP): Đăng ký bằng `username`, `email`, `password`, `birthDate` (`YYYY-MM-DD`). Kiểm tra đủ 18 tuổi (dưới 18 trả `403 AGE_RESTRICTED`), tạo `User` và gửi mã OTP 6 số xác thực email.
  - `POST /api/auth/verify-email` (10 req/phút/IP): Xác thực mã OTP 6 số, kích hoạt `emailVerifiedAt` và trả luôn `{ accessToken, user }`.
  - `POST /api/auth/resend-verification` (10 req/giờ/IP): Gửi lại mã xác thực email.
  - `POST /api/auth/login` (10 req/phút/IP): Đăng nhập email + mật khẩu. Nếu email chưa xác thực trả `401 EMAIL_NOT_VERIFIED`. Nếu sai mật khẩu 5 lần liên tiếp, khóa đăng nhập mật khẩu 15 phút và trả `423 LOGIN_LOCKED`. Nếu tài khoản bật 2FA, trả `{ twoFactorRequired: true, challengeToken, email }` và gửi mã 6 số qua email.
  - `POST /api/auth/google` (10 req/phút/IP): Xác thực `idToken` của Google. Tự động liên kết với tài khoản email trùng khớp nếu Google báo `email_verified: true` (`DEC-019`). Hỗ trợ thử thách 2FA nếu tài khoản đã bật 2FA.
  - `POST /api/auth/2fa/verify` (10 req/phút/IP) & `POST /api/auth/2fa/resend` (10 req/giờ/IP): Xác minh hoặc gửi lại mã 2FA lúc đăng nhập bằng `challengeToken` (ký bằng khóa riêng `JWT_SECRET + ":login-two-factor"`, hạn 10 phút).
  - `PATCH /api/auth/2fa` (cần JWT): Bật/tắt 2FA, bắt buộc nhập `currentPassword` (tài khoản chỉ dùng Google phải đặt mật khẩu trước, nếu chưa có trả `400 PASSWORD_REQUIRED`).
  - `POST /api/auth/forgot-password` (10 req/giờ/IP) & `POST /api/auth/reset-password` (10 req/phút/IP): Nhận mã OTP qua email và đặt lại mật khẩu mới (đồng thời tăng `tokenVersion` và xóa khóa đăng nhập).
  - `PATCH /api/auth/password` (cần JWT): Đổi mật khẩu (hoặc đặt mật khẩu lần đầu cho tài khoản Google), tăng `tokenVersion` để đăng xuất các thiết bị khác và trả về `accessToken` mới cho thiết bị hiện tại.
  - `POST /api/auth/logout` (cần JWT, `204`): Tăng `User.tokenVersion` trong DB, thu hồi hiệu lực của mọi JWT đã cấp trước đó trên tất cả thiết bị.
- **Bảo mật phiên (`session.ts` & `ban-list.ts`):**
  - JWT có hạn 30 ngày, mang `{ sub: userId, ver: tokenVersion }`.
  - Ở mỗi request có xác thực, `JwtStrategy` kiểm tra tập `bannedUserIds` (trả `401 ACCOUNT_BANNED`), `ageLockedUserIds` (trả `401 AGE_RESTRICTED`) trong bộ nhớ, và gọi `assertSessionValid()` truy vấn DB kiểm tra `deletedAt === null` và `tokenVersion` khớp với `payload.ver` (nếu lệch trả `401 SESSION_REVOKED`).
  - Mã OTP lưu trong bảng `AuthToken` dưới dạng băm HMAC-SHA256 (`OTP_HASH_SECRET`), hạn 5 phút, tối đa 5 lần đoán sai.

#### 3. `users` (`src/modules/users/`)
- **Tệp chính:** [`users.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/users/users.controller.ts), [`users.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/users/users.service.ts).
- **Endpoints (tất cả yêu cầu JWT):**
  - `GET /api/users/me`: Lấy thông tin người dùng hiện tại (`id`, `username`, `email`, `displayName`, `bio`, `avatarUrl`, `coverUrl`, `isPrivate`, `role`, `birthDate`, `allowAnonymousMessages`, `messagePermission`, `twoFactorEnabled`, `onboardedAt`, `hasPassword`).
  - `PATCH /api/users/me`: Cập nhật `displayName`, `bio`, `username`, `isPrivate`, `allowAnonymousMessages`, `messagePermission` (`"EVERYONE"` | `"FOLLOWING"`). Khi chuyển `isPrivate` từ `true` sang `false`, hệ thống tự động chấp nhận toàn bộ `FollowRequest` đang chờ.
  - `PATCH /api/users/me/birth-date`: Khai ngày sinh một lần duy nhất cho tài khoản cũ hoặc tài khoản Google. Nếu dưới 18 tuổi, gán `ageLockedAt` và khóa tài khoản ngay lập tức.
  - `POST /api/users/me/avatar`, `DELETE /api/users/me/avatar`, `POST /api/users/me/cover`, `DELETE /api/users/me/cover`: Tải lên (multipart, tối đa 5 MB, lưu vào `S3_BUCKET` công khai) hoặc xóa ảnh đại diện / ảnh bìa.
  - `POST /api/users/me/onboarding/complete`: Đánh dấu hoàn tất thiết lập lần đầu (`onboardedAt`).
  - `DELETE /api/users/me`: **Xóa tài khoản theo cơ chế "Bia mộ" (Tombstone - `DEC-029`):** Xác nhận bằng mật khẩu (hoặc gõ lại `username` nếu là tài khoản Google). Giữ lại dòng `User` với `deletedAt = now()`, tăng `tokenVersion`, đổi `username` thành `deleted_<hex>`, `email` thành `deleted+<id>@deleted.invalid`, `displayName` thành `"Người dùng đã xóa"`, xóa sạch thông tin cá nhân, bài viết, story, bình luận và tệp trên S3 (trừ ảnh đang nằm trong snapshot của báo cáo chưa xử lý). Nội dung các tin nhắn cũ của người này trong hội thoại với người khác được xóa chữ/ảnh và hiển thị là `"Tin nhắn đã bị xóa"`.
  - `GET /api/users/suggestions`: Gợi ý người dùng nên theo dõi (`FOLLOWS_YOU`, `MUTUAL`, `POPULAR`), kèm danh sách bạn chung.
  - `GET /api/users/me/blocked`, `POST /api/users/:id/block`, `DELETE /api/users/:id/block`: Quản lý chặn người dùng (khi chặn tự động hủy theo dõi và xóa yêu cầu theo dõi cả 2 chiều).
  - `GET /api/users/me/muted`, `POST /api/users/:id/mute`, `DELETE /api/users/:id/mute` (cũng được gắn ở `MutesController`): Tắt tiếng / bỏ tắt tiếng người dùng.
  - `GET /api/users/me/follow-requests`: Danh sách yêu cầu theo dõi đang chờ duyệt.
  - `GET /api/users/:id`, `GET /api/users/:id/posts`, `GET /api/users/:id/reposts`: Xem hồ sơ, bài viết và bài đăng lại của người dùng khác (tuân thủ chặt chẽ `visiblePostWhere` và chặn 2 chiều).

#### 4. `search` (`src/modules/search/`)
- **Tệp chính:** [`search.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/search/search.controller.ts), [`search.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/search/search.service.ts).
- **Endpoints (cần JWT):**
  - `GET /api/users/search?q=&page=&limit=`: Tìm kiếm người dùng theo `username` hoặc `displayName` (loại bỏ người bị khóa/xóa và người có quan hệ chặn với người tìm), có phân trang.
  - `GET /api/hashtags/trending`: Đếm trong bộ nhớ trên 500 bài viết công khai mới nhất trong 7 ngày qua để trả về tối đa 10 hashtag thịnh hành nhất (`{ tag, postsCount }`).

#### 5. `posts` (`src/modules/posts/`)
- **Tệp chính:** [`posts.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/posts/posts.controller.ts), [`mutes.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/posts/mutes.controller.ts), [`posts.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/posts/posts.service.ts), [`post-view.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/posts/post-view.ts).
- **Endpoints (cần JWT):**
  - `GET /api/posts/feed`: Bảng tin chính — trộn bài viết (`type: "POST"`) và bài đăng lại (`type: "REPOST"`) của chính mình và những người mình đang theo dõi (loại trừ bài đã ẩn `HiddenPost`, người đã chặn `Block`, và người đã tắt tiếng `Mute`).
  - `GET /api/posts/search?q=&page=&limit=`: Tìm bài viết theo từ khóa hoặc `#hashtag` bằng `ILIKE` trên các bài mà người xem được phép thấy.
  - `GET /api/posts/saved`: Danh sách bài viết đã lưu của người dùng.
  - `GET /api/posts/:id`: Chi tiết một bài viết.
  - `POST /api/posts`: Tạo bài viết chữ kèm tối đa 4 ảnh (multipart `images`). Mỗi ảnh được kiểm tra qua `ImageModerationService` để gán cờ `sensitive` và lưu vào bucket riêng tư (`s3p:`). Tự động phát thông báo `MENTION` cho tối đa 20 `@username` có quyền xem bài.
  - `POST /api/posts/media`: Tạo bài viết chứa video (sau khi đã tải video và thumbnail lên S3 qua `/api/media/upload-url`). Nếu video có tỷ lệ dọc hoặc vuông và thời lượng $\le 60$ giây, bài viết được gắn `reelEligible = true`.
  - `PATCH /api/posts/:id`, `DELETE /api/posts/:id`: Sửa nội dung/quyền riêng tư/ảnh của bài viết hoặc xóa mềm (`deletedAt`).
  - `POST` / `DELETE /api/posts/:id/repost`: Đăng lại hoặc hủy đăng lại bài viết (gửi thông báo `REPOST` cho tác giả).
  - `POST` / `DELETE /api/posts/:id/save`: Lưu / bỏ lưu bài viết.
  - `POST` / `DELETE /api/posts/:id/hide` & `POST /api/posts/:id/not-interested`: Ẩn bài viết khỏi bảng tin và Reels.

#### 6. `likes` (`src/modules/likes/`)
- **Tệp chính:** [`likes.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/likes/likes.controller.ts), [`likes.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/likes/likes.service.ts).
- **Endpoints (cần JWT):**
  - `POST /api/posts/:id/like` `{ type? }`: Thả hoặc đổi cảm xúc trên bài viết (`LIKE`, `LOVE`, `HAHA`, `WOW`, `SAD`, `ANGRY`). Tạo thông báo `LIKE` cho tác giả bài viết.
  - `DELETE /api/posts/:id/like`: Gỡ cảm xúc.
  - `GET /api/posts/:id/likes`: Danh sách người dùng đã thả cảm xúc trên bài viết kèm thống kê số lượng từng loại trong `meta.reactions`.

#### 7. `comments` (`src/modules/comments/`)
- **Tệp chính:** [`comments.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/comments/comments.controller.ts), [`comments.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/comments/comments.service.ts).
- **Endpoints (cần JWT):**
  - `GET /api/posts/:id/comments`, `POST /api/posts/:id/comments`: Danh sách và tạo bình luận gốc trên bài viết (tối đa 1000 ký tự).
  - `GET /api/comments/:id/replies`, `POST /api/comments/:id/replies`: Danh sách và tạo câu trả lời bình luận (hỗ trợ 2 tầng: trả lời một câu trả lời sẽ tự động gắn `parentId` về bình luận gốc tầng 1).
  - `PATCH /api/comments/:id`: Tác giả sửa bình luận (gán `editedAt`).
  - `DELETE /api/comments/:id`: Tác giả bình luận **hoặc tác giả bài viết** xóa bình luận. Trả về tổng `commentsCount` mới của bài viết.
  - `POST` / `DELETE /api/comments/:id/like`: Thích / bỏ thích bình luận.
  - *Lưu ý kiểm duyệt:* Bình luận bị Admin gỡ sẽ có `removedAt != null` (ẩn khỏi mọi danh sách và bộ đếm nhưng giữ trong DB để có thể khôi phục).

#### 8. `follows` (`src/modules/follows/`)
- **Tệp chính:** [`follows.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/follows/follows.controller.ts), [`follows.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/follows/follows.service.ts).
- **Endpoints (cần JWT):**
  - `POST /api/users/:id/follow`: Nếu mục tiêu là tài khoản công khai $\rightarrow$ tạo `Follow` ngay (`following: true, requested: false`, thông báo `FOLLOW`). Nếu là tài khoản riêng tư $\rightarrow$ tạo `FollowRequest` (`following: false, requested: true`, thông báo `FOLLOW_REQUEST`).
  - `DELETE /api/users/:id/follow`: Hủy theo dõi hoặc rút lại yêu cầu theo dõi đang chờ.
  - `POST /api/users/:id/follow-request/accept`, `DELETE /api/users/:id/follow-request`: Chấp nhận (tạo thông báo `FOLLOW_ACCEPT`) hoặc từ chối yêu cầu theo dõi từ người dùng `:id`.
  - `GET /api/users/:id/followers`, `GET /api/users/:id/following`: Danh sách người theo dõi / đang theo dõi (trả `403` nếu là tài khoản riêng tư mà người xem chưa theo dõi).

#### 9. `reels` (`src/modules/reels/`)
- **Tệp chính:** [`reels.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/reels/reels.controller.ts), [`reels.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/reels/reels.service.ts).
- **Endpoints (cần JWT):**
  - `POST /api/media/upload-url`: Cấp Presigned PUT URL (hạn 10 phút) vào `S3_PRIVATE_BUCKET` cho `video` ($\le 30$ MB), `thumbnail` ($\le 2$ MB) hoặc `image` story ($\le 10$ MB).
  - `GET /api/reels/feed?limit=&exclude=`: Lấy danh sách video ngắn (`Post.reelEligible = true`). Chấm điểm xếp hạng trong bộ nhớ trên 200 video mới nhất dựa trên độ mới, tương tác, ưu tiên người đang theo dõi (`FOLLOWING`, `TRENDING`, `FRESH`) và đẩy các video đã xem trong 7 ngày xuống cuối.
  - `POST /api/interactions`: Ghi nhận tối đa 50 sự kiện xem Reels (`VIEW`, `COMPLETE`, `REPLAY`, `SKIP`, `LIKE`, `SAVE`, `NOT_INTERESTED`) vào bảng `ContentInteraction` với `eventId` do thiết bị sinh để chống trùng lặp.

#### 10. `stories` (`src/modules/stories/`)
- **Tệp chính:** [`stories.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/stories/stories.controller.ts), [`stories.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/stories/stories.service.ts).
- **Endpoints (cần JWT):**
  - `POST /api/stories`: Đăng story ảnh hoặc video ($\le 60$ giây), tự hết hạn sau **24 giờ** (`expiresAt`), tùy chọn `allowAnonymous` (cho phép thả cảm xúc và trả lời ẩn danh).
  - `GET /api/stories/feed`: Khay story của bản thân và người đang theo dõi (ẩn người đã tắt tiếng `Mute`), gom nhóm theo tác giả, ưu tiên nhóm chưa xem.
  - `POST /api/stories/:id/view`: Đánh dấu đã xem story (chỉ dùng để tô vòng đã xem; **chủ story không được xem danh sách người xem** để bảo vệ quyền riêng tư).
  - `POST /api/stories/:id/reactions`, `DELETE /api/stories/:id/reactions`, `GET /api/stories/:id/reactions`: Thả/gỡ cảm xúc trên story (hỗ trợ ẩn danh nếu story cho phép) và danh sách cảm xúc dành cho chủ story (người ẩn danh trả về `user: null`). Thông báo đẩy cảm xúc story được gộp tối đa 1 lần mỗi 15 phút cho mỗi story.
  - `POST /api/stories/:id/reply`: Trả lời story bằng tin nhắn (mở hội thoại thường hoặc hội thoại ẩn danh kèm `storyId`).
  - `DELETE /api/stories/:id`: Xóa story của mình.

#### 11. `messages` (`src/modules/messages/`)
- **Tệp chính:** [`messages.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/messages/messages.controller.ts), [`messages.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/messages/messages.service.ts).
- **Endpoints (cần JWT):**
  - `POST /api/conversations` `{ userId }`: Mở hoặc lấy hội thoại thường (`kind: "DIRECT"`). Nếu người nhận chưa theo dõi người mở: kiểm tra `messagePermission` của người nhận (nếu là `FOLLOWING` thì từ chối `403 MESSAGE_NOT_ALLOWED`), kiểm tra giới hạn mở tối đa **20 tin nhắn chờ mới / 24h** (**5** nếu tài khoản $< 7$ ngày tuổi, vượt quá trả `429 REQUEST_DAILY_LIMIT`), và tạo hội thoại ở trạng thái `PENDING`.
  - `POST /api/conversations/anonymous` `{ userId }`: Mở hội thoại ẩn danh (`kind: "ANON_A"` hoặc `"ANON_B"`). Điều kiện bắt buộc: người nhận bật `allowAnonymousMessages`, người gửi đang theo dõi người nhận, đã xác thực email/Google, tài khoản $\ge 7$ ngày tuổi, chưa bị tước quyền ẩn danh (`anonymousSuspendedAt === null`), tối đa **10 hội thoại ẩn danh mới / 24h**.
  - `GET /api/conversations`: Danh sách hội thoại đã có tin nhắn.
  - `GET /api/conversations/unread-count`: Trả về `{ count, requests }` (`count` chỉ đếm hội thoại đã chấp nhận để hiển thị badge tab Tin nhắn; `requests` đếm số hội thoại đang chờ).
  - `GET /api/conversations/:id/messages?before=&limit=`: Lịch sử tin nhắn phân trang theo con trỏ thời gian `before`, kèm `meta: { hasMore, peerReadAt, conversation }`.
  - `POST /api/conversations/:id/messages`: Gửi tin nhắn chữ ($\le 2000$ ký tự) hoặc kèm 1 ảnh (multipart `image`, $\le 5$ MB). Nhận `clientId` do thiết bị sinh để chống gửi trùng khi rớt mạng.
    - Khi hội thoại đang `PENDING` (người mở gửi) hoặc đang ẩn danh (chưa tiết lộ): **cấm gửi ảnh** (`IMAGES_NOT_ALLOWED`), **chặn mọi link, SĐT, số tài khoản** (`CONTACT_INFO_BLOCKED`), và giới hạn tối đa **3 tin nhắn** khi đang `PENDING` (`REQUEST_LIMIT`).
    - Nếu người nhận trả lời trong hội thoại `PENDING`, hội thoại tự động chuyển sang `ACCEPTED`.
  - `POST /api/conversations/:id/read`: Đánh dấu đã đọc và phát sự kiện socket `message:read`.
  - `POST /api/conversations/:id/accept`, `POST /api/conversations/:id/decline`: Người nhận chấp nhận hoặc xóa âm thầm tin nhắn chờ (khi `decline`, người gửi không biết nhưng các tin gửi tiếp theo sẽ không phát socket hay push cho người nhận nữa).
  - `POST /api/conversations/:id/close`: Người nhận chặn vĩnh viễn hội thoại ẩn danh mà không làm lộ danh tính người gửi.
  - `POST /api/conversations/:id/reveal`: Người gửi ẩn danh tự tiết lộ danh tính thật (không thể hoàn tác).

#### 12. `notifications` (`src/modules/notifications/`)
- **Tệp chính:** [`notifications.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/notifications/notifications.controller.ts), [`notifications.gateway.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/notifications/notifications.gateway.ts), [`notifications.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/notifications/notifications.service.ts).
- **Endpoints (cần JWT):**
  - `GET /api/notifications?page=&limit=`: Danh sách thông báo (`LIKE`, `COMMENT`, `REPLY`, `FOLLOW`, `FOLLOW_REQUEST`, `FOLLOW_ACCEPT`, `REPOST`, `MENTION`, `STORY_REACTION`) kèm `meta.unreadCount`.
  - `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`: Đánh dấu đã đọc 1 hoặc toàn bộ thông báo.
  - `POST /api/notifications/devices`, `DELETE /api/notifications/devices?token=`: Đăng ký / hủy đăng ký Expo Push Token.
- **Push Notification:** Gửi qua `https://exp.host/--/api/v2/push/send` (hoặc `EXPO_PUSH_URL` khi chạy smoke test). Tự động xóa token chết nếu Expo trả về lỗi `DeviceNotRegistered`. Tin nhắn chờ và tin ẩn danh chỉ hiện nội dung chung chung trên màn hình khóa (`"Bạn có tin nhắn chờ mới"`, `"Bạn có tin nhắn ẩn danh mới"`) để bảo vệ người nhận.

#### 13. `reports` (`src/modules/reports/`)
- **Tệp chính:** [`reports.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/reports/reports.controller.ts), [`reports.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/reports/reports.service.ts).
- **Endpoint (cần JWT):**
  - `POST /api/reports` `{ targetType, targetId, reason, note? }`:
    - `targetType`: `POST` | `COMMENT` | `USER` | `CONVERSATION`.
    - `reason` (7 mức độ nghiêm trọng từ 1 đến 7): `CHILD_SAFETY` (1) $\rightarrow$ `SCAM` (2) $\rightarrow$ `HARASSMENT` (3) $\rightarrow$ `SENSITIVE` (4) $\rightarrow$ `MISINFORMATION` (5) $\rightarrow$ `SPAM` (6) $\rightarrow$ `OTHER` (7).
    - Nếu báo cáo `CONVERSATION`: lưu bản chụp (`snapshot` JSON) 50 tin nhắn gần nhất làm bằng chứng. Nếu là hội thoại ẩn danh: **đóng hội thoại ngay lập tức** (`closedAt`) và **tước quyền nhắn ẩn danh của người gửi ngay lập tức** (`anonymousSuspendedAt`).

#### 14. `admin` (`src/modules/admin/`)
- **Tệp chính:** [`admin.controller.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/admin/admin.controller.ts), [`admin.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/admin/admin.service.ts), [`admin.html`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/admin/admin.html).
- **Endpoints:**
  - `GET /api/admin` (công khai): Phục vụ giao diện Web quản trị tĩnh (`admin.html`).
  - Các route JSON bên dưới bắt buộc đi qua `JwtAuthGuard` + `AdminGuard` (kiểm tra `user.role === "ADMIN"` từ DB ở mỗi request):
  - `GET /api/admin/stats`: Số liệu thống kê tổng quan và trạng thái mô hình nhận diện ảnh (`imageModeration: "ready" | "unavailable"`).
  - `GET /api/admin/reports?status=&page=&limit=`: Hàng đợi báo cáo đã gom nhóm theo `(targetType, targetId)`, sắp xếp theo mức độ nghiêm trọng (`severity` 1 $\rightarrow$ 7), số người báo cáo khác nhau (`reportCount`) và thời gian cũ nhất. Với báo cáo `CONVERSATION`, danh tính thật và nội dung tin nhắn mặc định bị ẩn (`identityHidden: true`).
  - `POST /api/admin/reports/:id/identity` `{ reason }`: Mở xem danh tính thật và bản chụp 50 tin nhắn của báo cáo hội thoại. Bắt buộc nhập `reason` (3–500 ký tự) và ghi ngay hành động `VIEW_IDENTITY` vào bảng `AuditLog`.
  - `POST /api/admin/reports/:id/resolve` `{ action, reason? }`: Xử lý nhóm báo cáo (`DISMISS`, `REMOVE_CONTENT`, `BAN_USER`). Gỡ bình luận sẽ gán `Comment.removedAt` (khôi phục được). Bỏ qua (`DISMISS`) báo cáo ẩn danh sẽ trả lại quyền ẩn danh cho người gửi, trừ khi người đó bị $\ge 3$ người khác nhau báo cáo trong 30 ngày qua.
  - `POST /api/admin/comments/:id/restore` `{ reason? }`: Khôi phục bình luận đã bị gỡ (`removedAt = null`).
  - `GET /api/admin/users?q=&page=&limit=`: Tìm kiếm và liệt kê người dùng.
  - `POST` / `DELETE /api/admin/users/:id/ban`: Khóa / mở khóa tài khoản (cập nhật `bannedUserIds` trong bộ nhớ và ghi `AuditLog`).
  - `DELETE /api/admin/users/:id/age-lock`: Mở khóa tuổi và xóa `birthDate` để người dùng khai lại.
  - `POST` / `DELETE /api/admin/users/:id/anonymous`: Cấp lại hoặc tước quyền nhắn ẩn danh bằng tay.
  - `GET /api/admin/audit?page=&limit=`: Xem nhật ký thao tác nhạy cảm của quản trị viên (`AuditLog`).

#### 15. `moderation` (`src/modules/moderation/`)
- **Tệp chính:** [`image-moderation.service.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/moderation/image-moderation.service.ts), [`text-safety.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/moderation/text-safety.ts), [`age.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/api/src/modules/moderation/age.ts).
- **Chức năng:**
  - `ImageModerationService`: Chạy mô hình ONNX `AdamCodd/vit-base-nsfw-detector` (tải về `apps/api/models/nsfw-vit/` qua `scripts/download-moderation-model.cjs`) kết hợp `sharp` giải mã ảnh $384 \times 384$. Nếu xác suất `nsfw` $\ge$ `IMAGE_MODERATION_THRESHOLD` (mặc định `0.7`) thì gắn `sensitive = true`.
  - `text-safety.ts`: Chuẩn hóa tiếng Việt (bỏ dấu, chữ thường) để phát hiện thông tin liên lạc bị cấm (`findBlockedContact`: link `http`/`www`/tên miền viết lách kiểu `chấm com`, SĐT Việt Nam `09...`/`+84...`, chuỗi 8–19 chữ số tài khoản ngân hàng) và phát hiện cụm từ lừa đảo (`hasScamWarning`: chuyển khoản, mã OTP, việc nhẹ lương cao, hoa hồng, tiền ảo...).
  - `age.ts`: Tính tuổi chính xác theo múi giờ Việt Nam (`UTC+7`).

#### 16. `storage` (`src/modules/storage/`) & `mail` (`src/modules/mail/`)
- **`storage`:** Quản lý kết nối S3 (`@aws-sdk/client-s3`), tự động tạo `S3_BUCKET` (công khai) và `S3_PRIVATE_BUCKET` (riêng tư) khi khởi động server, tạo Presigned PUT/GET URL, và cung cấp `MediaUrlInterceptor`.
- **`mail`:** Gửi email giao dịch qua SMTP (`nodemailer`) cho mã xác thực đăng ký, mã đặt lại mật khẩu và mã đăng nhập 2FA bằng tiếng Việt.

---

## 5. Cơ sở Dữ liệu (`apps/api/prisma/schema.prisma`)

Database PostgreSQL gồm **24 bảng (models)** và **2 enums** (`AuthTokenPurpose`, `PostPrivacy`), quản lý qua 17 bản migration trong `apps/api/prisma/migrations/`.

| Nhóm | Bảng (Model) | Khóa chính / Unique | Vai trò & Các trường quan trọng |
|---|---|---|---|
| **Tài khoản & Bảo mật** | `User` | `id` (UUID), `@unique`: `username`, `email`, `googleId` | Danh tính, hồ sơ (`displayName`, `bio`, `avatarUrl`, `coverUrl`), bảo mật (`passwordHash`, `emailVerifiedAt`, `tokenVersion`, `failedLoginCount`, `loginLockedUntil`, `twoFactorEnabled`), quyền & trạng thái (`role`: `USER`/`ADMIN`, `bannedAt`, `birthDate`, `ageLockedAt`, `deletedAt`, `onboardedAt`), cài đặt quyền riêng tư (`isPrivate`, `allowAnonymousMessages`, `anonymousSuspendedAt`, `messagePermission`). |
| | `AuthToken` | `id` (CUID), `@unique`: `tokenHash` | Lưu mã OTP đã băm HMAC theo `purpose` (`EMAIL_VERIFICATION`, `PASSWORD_RESET`, `LOGIN_TWO_FACTOR`), `attemptCount`, `expiresAt`, `usedAt`. |
| | `DeviceToken` | `token` (String) | Lưu Expo Push Token theo `userId` và `platform` (`android` / `ios`). |
| **Bài viết & Tương tác** | `Post` | `id` (CUID) | Bài viết của `authorId`, `content`, `privacy` (`PUBLIC`, `FRIENDS`, `PRIVATE`), xóa mềm `deletedAt`, cờ `reelEligible` (video dọc/vuông $\le 60$s). |
| | `PostMedia` | `id` (CUID) | Tệp đính kèm của bài viết: `type` (`image`/`video`), `order`, `url` (`s3:`/`s3p:`), `thumbnailUrl`, `width`, `height`, `durationMs`, `sizeBytes`, cờ `sensitive` (ảnh nhạy cảm bị làm mờ). |
| | `Like` | `@@id([userId, postId])` | Cảm xúc trên bài viết; cột `type` lưu 1 trong 6 giá trị: `LIKE`, `LOVE`, `HAHA`, `WOW`, `SAD`, `ANGRY`. |
| | `Comment` | `id` (CUID) | Bình luận bài viết, hỗ trợ 2 tầng qua `parentId`, lưu `editedAt` khi sửa và `removedAt` khi bị Admin gỡ. |
| | `CommentLike` | `@@id([userId, commentId])` | Thích bình luận. |
| | `Repost` | `id` (CUID), `@@unique([userId, postId])` | Đăng lại bài viết của người khác lên tường và bảng tin. |
| | `Save` | `@@id([userId, postId])` | Lưu (bookmark) bài viết để xem lại. |
| | `HiddenPost` | `@@id([userId, postId])` | Ẩn bài viết hoặc đánh dấu "Không quan tâm" khỏi bảng tin/Reels của người dùng. |
| | `ContentInteraction` | `id` (Client UUID) | Nhật ký hành vi xem Reels (`VIEW`, `COMPLETE`, `REPLAY`, `SKIP`, `LIKE`, `SAVE`, `NOT_INTERESTED`, `watchMs`, `durationMs`) làm đầu vào cho thuật toán xếp hạng. |
| **Story 24 giờ** | `Story` | `id` (CUID) | Tin 24h (`type`: `image`/`video`, `url`, `thumbnailUrl`, `durationMs`, `expiresAt`, `allowAnonymous`). |
| | `StoryReaction` | `@@id([storyId, userId])` | Cảm xúc trên story (`type`, `isAnonymous`). |
| | `StoryView` | `@@id([storyId, viewerId])` | Ghi nhận lượt đã xem story để tô màu vòng story trên ứng dụng. |
| **Đồ thị Xã hội** | `Follow` | `@@id([followerId, followingId])` | Quan hệ theo dõi đã được chấp nhận. |
| | `FollowRequest` | `@@id([requesterId, targetId])` | Yêu cầu theo dõi tài khoản riêng tư (`User.isPrivate = true`) đang chờ duyệt. |
| | `Block` | `@@id([blockerId, blockedId])` | Chặn hai chiều (ẩn toàn bộ nội dung, tìm kiếm, thông báo, tin nhắn của nhau). |
| | `Mute` | `id` (CUID), `@@unique([muterId, mutedId])` | Tắt tiếng: ẩn bài viết, bài đăng lại, Reels và Story của `mutedId` khỏi bảng tin của `muterId` mà đối phương không biết. |
| **Tin nhắn 1-1** | `Conversation` | `id` (CUID), `@@unique([userAId, userBId, kind])` | Luôn chuẩn hóa `userAId < userBId`. `kind`: `DIRECT` (thường), `ANON_A` (`userA` ẩn danh với `userB`), `ANON_B` (`userB` ẩn danh với `userA`). `status`: `ACCEPTED` / `PENDING` (tin nhắn chờ). Lưu `requesterId`, `userAReadAt`, `userBReadAt`, `revealedAt`, `closedAt`. |
| | `Message` | `id` (Client ID) | Tin nhắn trong hội thoại (`senderId`, `content`, `imageUrl` dạng `s3p:`, `sensitive`, `storyId` nếu trả lời story). |
| **Thông báo & Kiểm duyệt** | `Notification` | `id` (CUID) | Thông báo trong ứng dụng (`recipientId`, `actorId`, `type`, `postId`, `commentId`, `readAt`). |
| | `Report` | `id` (CUID), `@@unique([reporterId, targetType, targetId])` | Báo cáo vi phạm (`POST`, `COMMENT`, `USER`, `CONVERSATION`), `reason`, `status` (`OPEN`, `RESOLVED`, `DISMISSED`), `snapshot` (JSON lưu 50 tin nhắn gần nhất khi báo cáo hội thoại). |
| | `AuditLog` | `id` (CUID) | Nhật ký kiểm toán mọi thao tác nhạy cảm của Admin (`actorId`, `action`, `targetType`, `targetId`, `reason`, `createdAt`). |

---

## 6. Chi tiết Frontend Mobile (`apps/mobile`)

### 6.1. Ngôn ngữ Thiết kế & Quy ước UI (`DEC-021`, `DEC-027`)
- **Phong cách `accent-ladder` (Light):**
  - Bảng màu duy nhất trong [`apps/mobile/src/theme/palettes.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/theme/palettes.ts): nền chính `canvas: #F6F1F3`, bề mặt thẻ/hàng `surface: #FFFFFF`, bề mặt phụ `surfaceWell: #EFE9EC`, chữ chính `text: #1B1417`, chữ phụ `textSecondary: #5C4F55`.
  - Màu thương hiệu hồng đậm `primary: #CC2F6E` chỉ dùng cho các điểm nhấn nhỏ (1 nút chính trên mỗi màn hình, tab đang chọn, trạng thái đã thích, chấm chưa đọc). Các vùng nền nhấn dùng sắc độ nhạt (`primarySoft: #F9E3EC`, `primaryTrack: #F2C9DA`, `primaryInk: #7A1841`).
  - Trình xem media toàn màn hình (`ReelViewerScreen`, `StoryViewerScreen`) dùng nền đen tuyền.
- **Typography:** Sử dụng font **Be Vietnam Pro** (`400Regular`, `500Medium`, `600SemiBold`, `700Bold`) qua component `<ClayText>`. Không gắn `fontWeight` trực tiếp kèm `fontFamily` để tránh lỗi rơi về font hệ thống trên Android (`DEC-016`).
- **3 Tầng bề mặt (`<ClaySurface>`):**
  1. `flat`: Màn hình, hàng danh sách (chỉ dùng đường kẻ mảnh `hairline`, không bóng đổ).
  2. `card`: Thẻ bài viết trên bảng tin (`borderRadius: 8` hoặc `12`, viền `1px`, không bóng đổ lúc nghỉ).
  3. `floating`: Hộp thoại, bottom sheet, toast (có bóng đổ `floating`).
- **Tên component giữ tiền tố `Clay*`:** Để tránh sửa hàng loạt import không cần thiết, các primitive UI trong `src/components/ui/` vẫn giữ tên `ClayButton`, `ClayInput`, `ClaySurface`, `ClayText`, `ClayIcon` (bọc `lucide-react-native`), `FolderTabs`.

### 6.2. Kiến trúc Điều hướng (`src/navigation/`)
[`RootNavigator.tsx`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/navigation/RootNavigator.tsx) đọc trạng thái từ `useAuthSession()` và phân nhánh theo thứ tự ưu tiên:
1. **Chưa đăng nhập (`status !== 'authenticated'`):** Render [`AuthNavigator`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/navigation/AuthNavigator.tsx) gồm: `Intro` $\rightarrow$ `Login`, `Register`, `ForgotPassword`, `VerifyCode` (dùng chung cho xác thực email, quên mật khẩu và nhập mã 2FA), `NewPassword`, `Legal`.
2. **Đã đăng nhập nhưng `user.birthDate === null`:** Chặn tại màn hình [`BirthDateScreen`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/features/auth/screens/BirthDateScreen.tsx) (bắt buộc khai ngày sinh một lần và tích đồng ý điều khoản). Nếu tài khoản bị khóa tuổi (`ageLocked`), hiển thị màn hình thông báo khóa tuổi.
3. **Đã có ngày sinh nhưng `user.onboardedAt === null`:** Render [`OnboardingScreen`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/features/onboarding/screens/OnboardingScreen.tsx) (chọn tên, ảnh đại diện, gợi ý theo dõi).
4. **Đã hoàn tất:** Render [`MainStackNavigator`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/navigation/MainStackNavigator.tsx):
   - Màn hình gốc `MainTabs` ([`MainTabNavigator.tsx`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/navigation/MainTabNavigator.tsx) với thanh [`ClayTabBar.tsx`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/navigation/ClayTabBar.tsx)) gồm **5 tab**:
     1. `Home` (Trang chủ — Bảng tin / Reels & Khay Story, kèm nút chuông mở Thông báo ở góc phải header).
     2. `Search` (Tìm kiếm người dùng, bài viết, hashtag thịnh hành).
     3. `Create` (Đăng bài viết chữ, ảnh, video).
     4. `Messages` (Hộp thư Tin nhắn & Tin nhắn chờ, có badge đếm hội thoại chưa đọc).
     5. `Profile` (Hồ sơ cá nhân của tôi).
   - Các màn hình đẩy chồng lên Stack (`MainStackParamList`): `UserProfile`, `FollowList`, `FollowRequests`, `PostDetail`, `PostLikes`, `SavedPosts`, `ReelViewer`, `Notifications`, `Chat`, `NewMessage`, `StoryViewer`, `StoryReactions`, `Settings`, `ChangePassword`, `TwoFactor`, `BlockedUsers`, `MutedUsers`, `AnonymousMessages`, `DeleteAccount`, `Legal`.
- **Deep Links & Web URLs ([`navigationRef.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/navigation/navigationRef.ts)):** Hỗ trợ scheme `mobilesocial://p/:postId`, `mobilesocial://u/:userId` và ánh xạ đường dẫn URL đầy đủ khi chạy trên Web (`/`, `/search`, `/create`, `/messages`, `/profile`, `/settings`, `/settings/2fa`, `/settings/muted`, v.v.).

### 6.3. Phân tích Chi tiết 13 Feature Modules (`apps/mobile/src/features/`)

| Feature | Đường dẫn | Màn hình (Screens) | Components / Hooks / Services chính & Luồng hoạt động |
|---|---|---|---|
| **1. `auth`** | `src/features/auth/` | `SplashScreen`, `LoginScreen`, `RegisterScreen`, `ForgotPasswordScreen`, `VerifyCodeScreen`, `NewPasswordScreen`, `BirthDateScreen` | - `authSession.tsx`: Context quản lý phiên, lưu/đọc token qua `expo-secure-store` (`authTokenStorage.ts`), kiểm tra `/users/me` lúc khởi động (timeout 8s), xử lý lỗi `AGE_RESTRICTED` và `ACCOUNT_BANNED`.<br>- `authService.ts`, `passwordResetService.ts`, `googleSignIn.ts`: Giao tiếp API xác thực, 2FA, đặt lại mật khẩu, Google Sign-In.<br>- `LegalConsent.tsx`: Ô tích đồng ý Điều khoản & Chính sách bắt buộc khi đăng ký và khai ngày sinh. |
| **2. `onboarding`** | `src/features/onboarding/` | `IntroScreen`, `OnboardingScreen` | - `IntroScreen`: 3 slide giới thiệu sản phẩm trước khi đăng nhập (`IntroPicture.tsx`), lưu trạng thái đã xem vào `introStorage.ts`.<br>- `OnboardingScreen`: Thiết lập hồ sơ lần đầu và gợi ý người dùng để theo dõi. |
| **3. `feed`** | `src/features/feed/` | `HomeScreen`, `PostDetailScreen`, `PostLikesScreen`, `SavedPostsScreen` | - `HomeScreen`: Chuyển đổi giữa tab "Bảng tin" và "Reels", hiển thị `StoriesTray` ở đầu bảng tin, nút chuông thông báo có chấm đỏ từ `unreadStore`.<br>- `PostCard.tsx`: Hiển thị bài viết và bài đăng lại (`REPOST`), ảnh mờ nhạy cảm (`SensitiveCover.tsx`), video poster (`FeedVideo.tsx`), thanh chọn 6 cảm xúc khi nhấn giữ (`ReactionPicker.tsx`).<br>- `usePostList.ts` & `feedEvents.ts`: Hook phân trang, kéo làm mới, cập nhật lạc quan (optimistic UI) và đồng bộ trạng thái thích/lưu/bình luận/xóa/tắt tiếng xuyên suốt các màn hình đang mở. |
| **4. `post`** | `src/features/post/` | `CreateScreen` | - `CreateScreen`: Soạn bài viết ($\le 500$ ký tự), chọn quyền riêng tư (`PostPrivacyModal`), đính kèm tối đa 4 ảnh (`useImagePicker`) hoặc 1 video (`useVideoPicker`). Video được trích ảnh poster bằng `expo-video-thumbnails` và tải thẳng lên S3 qua `uploadFile.ts` có thanh tiến độ.<br>- Các modal quản lý bài: `PostOptionsModal`, `EditPostModal`, `DeletePostModal`, `SharePostModal`. |
| **5. `comment`** | `src/features/comment/` | *(Hiển thị trong `CommentModal` hoặc `PostDetailScreen`)* | - `CommentThread.tsx`, `CommentItem.tsx`, `useCommentThread.ts`, `commentService.ts`: Xem, thêm, sửa, xóa bình luận và trả lời bình luận 2 tầng, thích bình luận, xử lý `@mention`. |
| **6. `reel`** | `src/features/reel/` | `ReelsFeed`, `ReelViewerScreen` | - `ReelPlayer.tsx` (dùng `expo-video`), `ReelOverlay.tsx`: Phát video dọc toàn màn hình, tự động tạm dừng khi rời màn hình (`useIsScreenFocused`), ghi nhận thời gian xem (`useReelViewTracker.ts`) và gửi batch sự kiện về `/api/interactions`. |
| **7. `stories`** | `src/features/stories/` | `StoryViewerScreen`, `StoryReactionsScreen` | - `StoriesTray.tsx`: Khay story tròn ở đầu Trang chủ, cho phép đăng story mới (có hộp chọn cho phép tương tác ẩn danh).<br>- `StoryViewerScreen`: Xem story toàn màn hình kèm thanh tiến độ, thả 6 cảm xúc hoặc trả lời story (có nút gạt Ẩn danh nếu chủ story cho phép).<br>- `StoryReactionsScreen`: Chủ story xem danh sách cảm xúc đã nhận. |
| **8. `messages`** | `src/features/messages/` | `ConversationsScreen`, `ChatScreen`, `NewMessageScreen` | - `ConversationsScreen`: Hộp thư chia 2 tab `FolderTabs` ("Tin nhắn" và "Tin nhắn chờ").<br>- `ChatScreen`: Nhắn tin realtime qua Socket.IO, hiển thị trạng thái "Đã xem", thanh chấp nhận/xóa/báo cáo cho tin nhắn chờ, giao diện mặt nạ ẩn danh (`PeerAvatar.tsx`), nút tự tiết lộ danh tính, lớp phủ làm mờ ảnh nhạy cảm, cảnh báo tin nhắn lừa đảo, và kiểm tra link đáng ngờ khi bấm (`linkSafety.ts`).<br>- `chatOutbox.ts`: Giữ các tin nhắn gửi lỗi/mất mạng trong bộ nhớ để người dùng bấm gửi lại mà không bị mất khi rời màn chat. |
| **9. `notifications`**| `src/features/notifications/`| `NotificationsScreen` | - `NotificationsScreen`, `NotificationItem.tsx`: Danh sách thông báo phân trang khi cuộn, lọc Tất cả / Chưa đọc, chấp nhận yêu cầu theo dõi ngay trên dòng thông báo.<br>- `notificationSocket.ts`: Kết nối Socket.IO `/notifications`, lắng nghe cả sự kiện thông báo lẫn tin nhắn realtime.<br>- `pushService.ts`: Đăng ký Expo Push Token, tạo kênh thông báo Android, cập nhật badge icon app và điều hướng màn hình khi người dùng chạm vào thông báo đẩy (kể cả khi mở app từ trạng thái đóng hoàn toàn — cold start). |
| **10. `profile`** | `src/features/profile/` | `ProfileScreen`, `UserProfileScreen`, `FollowListScreen`, `FollowRequestsScreen` | - `ProfileView.tsx`, `ProfileHeader.tsx`, `EditProfileModal.tsx`: Hiển thị ảnh bìa, avatar, thống kê, tab Bài viết / Đăng lại, gợi ý kết bạn ("Bạn bè có thể quen").<br>- Trên `UserProfileScreen`: Nút Theo dõi / Đang chờ, Nhắn tin, **Nhắn ẩn danh** (khi đối phương bật `allowAnonymousMessages` và mình đang theo dõi họ), menu Chặn / Tắt tiếng / Báo cáo. |
| **11. `search`** | `src/features/search/` | `SearchScreen` | - Tìm kiếm kết hợp Người dùng và Bài viết (có debounce qua `useDebounce`), hiển thị danh sách Hashtag thịnh hành và gợi ý người dùng khi ô tìm kiếm trống. |
| **12. `settings`** | `src/features/settings/` | `SettingsScreen`, `ChangePasswordScreen`, `TwoFactorScreen`, `AnonymousMessagesScreen`, `BlockedUsersScreen`, `MutedUsersScreen`, `DeleteAccountScreen`, `LegalScreen` | - Quản lý toàn bộ cài đặt tài khoản, bật/tắt 2FA qua email, bật/tắt tài khoản riêng tư, chọn "Ai được nhắn tin cho tôi" (`EVERYONE` / `FOLLOWING`), bật/tắt nhận tin ẩn danh (có màn hình giải thích rủi ro riêng), danh sách đã chặn & đã tắt tiếng, văn bản pháp lý (`legalContent.ts`), đăng xuất và xóa tài khoản. |
| **13. `report`** | `src/features/report/` | *(Hiển thị qua `ReportModal`)* | - `ReportModal.tsx`, `reportService.ts`: Bottom sheet báo cáo vi phạm dùng chung cho Bài viết, Bình luận, Người dùng và Hội thoại với 7 lý do chuẩn hóa. |

### 6.4. Chế độ Dữ liệu Mẫu (Mock Mode) vs Live API (`DEC-017`, `DEC-027`)
- Biến cấu hình duy nhất: `USE_MOCK_API` trong [`apps/mobile/src/config/runtime.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/config/runtime.ts), đọc từ `EXPO_PUBLIC_USE_MOCK=true`.
- **Mặc định (`EXPO_PUBLIC_USE_MOCK` không bật):** Ứng dụng gọi API thật qua [`httpClient.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/services/httpClient.ts) và không tự động rơi về dữ liệu mẫu khi lỗi mạng.
- **Khi `EXPO_PUBLIC_USE_MOCK=true`:** Tự động bỏ qua đăng nhập (vào thẳng bằng tài khoản mẫu `user-001`) và mọi service trả dữ liệu mẫu nội bộ (có sẵn bài viết ảnh mờ, hội thoại ẩn danh, tin nhắn chờ, cảnh báo lừa đảo để kiểm thử UI). Nếu đặt thêm `EXPO_PUBLIC_MOCK_SIGNED_OUT=true`, ứng dụng vẫn dùng dữ liệu mẫu nhưng khởi động ở màn hình Intro/Login để kiểm tra giao diện xác thực.
- **Khi chạy Jest (`corepack pnpm test`):** `jest.config.js` luôn ép `USE_MOCK_API = true` trừ khi truyền biến môi trường `LIVE_API=1`.

---

## 7. Kiểm thử, Vận hành & Trạng thái Thực tế trên Các Nền tảng

### 7.1. Các bộ Kiểm thử Tự động hiện có
1. **Backend Smoke Suites (`apps/api/scripts/*-smoke.cjs` — tổng cộng 441 phép thử trên API + DB + MinIO thật):**
   - `api-smoke.cjs` (72 checks): Đăng ký, OTP, đăng nhập, hồ sơ, bài viết, quyền riêng tư, bình luận, lưu, báo cáo.
   - `social-smoke.cjs` (73 checks): Bảng tin theo dõi, 6 cảm xúc, tài khoản riêng tư, yêu cầu theo dõi, story, tin nhắn 1-1, admin cơ bản.
   - `safety-smoke.cjs` (77 checks): Giới hạn 18+, tin nhắn chờ, nhắn ẩn danh, che danh tính, chặn link/SĐT/số tài khoản, cảnh báo lừa đảo, làm mờ ảnh nhạy cảm, báo cáo hội thoại.
   - `reels-smoke.cjs` (28 checks): Presigned upload, tạo bài video, luồng Reels, ghi nhận tương tác.
   - `account-security-smoke.cjs` (42 checks): `tokenVersion` thu hồi phiên, khóa đăng nhập 5 lần sai (`423`), 2FA qua email.
   - `messaging-safety-smoke.cjs` (30 checks): Quyền nhắn tin `EVERYONE`/`FOLLOWING`, giới hạn 20/5 tin chờ mỗi ngày, im lặng sau khi từ chối tin chờ.
   - `visibility-smoke.cjs` (62 checks): Ẩn nội dung tài khoản bị khóa/xóa, tắt tiếng (`Mute`), làm mờ ảnh bài viết, signed URL cho media bài viết/story riêng tư.
   - `moderation-smoke.cjs` (46 checks): Hàng đợi báo cáo gom nhóm theo mức độ ưu tiên `CHILD_SAFETY`, `AuditLog`, mở xem danh tính ẩn danh có lý do, gỡ/khôi phục bình luận, xóa tài khoản dạng bia mộ.
   - `push-smoke.cjs` (11 checks): Kiểm tra gửi push, ẩn nội dung nhạy cảm trên push, dọn dẹp token `DeviceNotRegistered` với fake Expo server.
2. **Mobile Jest Suites (`apps/mobile/__tests__/`):**
   - 15 bộ test chạy ở chế độ mock (`113 passed`): `smoke`, `regression`, `week3`, `week4_features`, `gapFeatures`, `accountSecurity`, `birthDate`, `chatOutbox`, `linkSafety`, `postUpload`, `forgotPassword`, `passwordReset`, `verifyCode`, `clayButton`, `perf`.
   - 3 bộ test chạy với API thật (`apps/mobile/__tests__/live/`: `liveApi.test.ts`, `gapLive.test.ts`, `safetyLive.test.ts` — `39 tests`, kích hoạt khi `LIVE_API=1`).

### 7.2. Trạng thái Thực thi trên các Nền tảng (Theo Cross-Platform Rule)
- **Android (BlueStacks / Expo Go):** Đã chạy và xác minh các luồng cốt lõi đến hết đợt Safety 17/10/2026. Lưu ý: Giao diện mới dựng lại bằng `taste-skill` (`DEC-027`) và các màn hình của đợt `DEC-029` (01/11–09/11) mới được kiểm tra trên bản Web 390px và qua Jest/Smoke test, **chưa chạy lại trên máy ảo/thiết bị Android**.
- **iOS / iPhone:** **Chưa từng chạy thử** (cả Simulator lẫn máy thật). Theo `RULE.md`, không được phép tuyên bố bất kỳ tính năng nào là "đã hoàn tất trên iOS" cho đến khi được chạy thử thực tế trên iPhone/Simulator.
- **Web (`expo start --web`):** Đang ở mức thử nghiệm (cột 640px ở giữa màn hình, phục vụ kiểm tra giao diện nhanh với `EXPO_PUBLIC_USE_MOCK=true`). Các module native như `expo-secure-store`, `expo-file-system`, `expo-video-thumbnails` và Google Sign-In không có bản cài đặt cho Web.
- **Thông báo đẩy (Push) & Google Sign-In:** Đã có đầy đủ code ở cả Mobile và Backend nhưng **chưa từng chạy trên thiết bị thật** vì yêu cầu bản Development Build (`expo-dev-client`), cấu hình `extra.eas.projectId`, khóa FCM/APNs và Google OAuth Client ID.

---

## 8. Các Điểm Làm Tắt Có Chủ Đích (`shortcut:`) & Lưu Ý Quan Trọng Cho AI

Khi chỉnh sửa hoặc mở rộng dự án, AI cần nắm rõ các giới hạn thiết kế hiện tại (chi tiết trong [`docs/handover/van-de-da-biet.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/docs/handover/van-de-da-biet.md)):

1. **Trạng thái lưu trong bộ nhớ 1 tiến trình API:** Tập tài khoản bị khóa (`bannedUserIds`, `ageLockedUserIds`), bộ đếm giới hạn tần suất (`ThrottlerModule`), các phòng Socket.IO và mốc gộp thông báo cảm xúc story (15 phút) hiện nằm trong RAM của một tiến trình Node.js. Nếu mở rộng lên nhiều instance API, cần chuyển các phần này sang Redis.
2. **Quản lý phiên không có Refresh Token:** Access token sống 30 ngày và thu hồi toàn cục qua `User.tokenVersion`. Chưa có bảng quản lý từng phiên thiết bị riêng lẻ.
3. **Trang quản trị (`admin.html`) và 2FA:** `admin.html` hiện gọi `POST /api/auth/login` và đọc ngay `res.data.user.role`, chưa có bước nhập mã `challengeToken` nếu tài khoản Admin bật 2FA.
4. **Đóng socket khi thu hồi phiên:** Khi tăng `tokenVersion` hoặc khóa tài khoản, các kết nối Socket.IO đang mở sẵn chưa bị ngắt ngay lập tức (chỉ bị chặn ở lần bắt tay kết nối lại tiếp theo).
5. **Hộp chờ gửi tin nhắn (`chatOutbox.ts`):** Tin nhắn gửi lỗi lúc mất mạng hiện được giữ trong bộ nhớ RAM (rời màn hình chat quay lại vẫn còn, nhưng tắt hẳn ứng dụng thì mất).
6. **Phân trang & Tìm kiếm đơn giản:**
   - Bảng tin (`GET /api/posts/feed`) trộn bài viết và bài đăng lại trong bộ nhớ theo offset.
   - Tìm bài viết dùng `ILIKE` chưa có chỉ mục toàn văn (`pg_trgm`).
   - Hashtag thịnh hành và xếp hạng Reels tính toán trong bộ nhớ trên tập 500 bài / 200 video mới nhất.
7. **Biên dịch văn bản pháp lý (`DEC-028`):** Không bao giờ sửa trực tiếp file [`apps/mobile/src/features/settings/legalContent.ts`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/src/features/settings/legalContent.ts). Hãy sửa các file Markdown trong `docs/legal/*.md` rồi chạy `node apps/mobile/scripts/build-legal-content.mjs`.

---

## 9. Bản đồ Tài liệu Tham chiếu Nhanh trong Repo

Khi AI cần đi sâu vào một mảng cụ thể, hãy đọc file tương ứng dưới đây:
- **Quy tắc cộng tác & Đa nền tảng:** [`RULE.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/RULE.md), [`apps/mobile/AGENTS.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/apps/mobile/AGENTS.md)
- **Hợp đồng API chi tiết (Request/Response/Error codes):** [`docs/api-contract.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/docs/api-contract.md)
- **Lý do đằng sau các quyết định kỹ thuật (`DEC-001` $\rightarrow$ `DEC-029`):** [`docs/decisions.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/docs/decisions.md)
- **Kiến trúc & Bàn giao tổng thể:** [`docs/handover/README.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/docs/handover/README.md), [`docs/handover/kien-truc.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/docs/handover/kien-truc.md)
- **Hướng dẫn cài đặt, chạy cục bộ & chạy 9 bộ Smoke Test:** [`docs/handover/cai-dat-va-chay.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/docs/handover/cai-dat-va-chay.md)
- **Thiết kế Kiểm duyệt, Nhắn ẩn danh, 18+ & Chống lừa đảo:** [`docs/moderation/MODERATION_PLAN.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/docs/moderation/MODERATION_PLAN.md)
- **Danh sách lỗi đã biết, rủi ro bảo mật & giới hạn mở rộng:** [`docs/handover/van-de-da-biet.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/docs/handover/van-de-da-biet.md)
- **Hướng dẫn triển khai Production (Docker, S3/R2, EAS Build, Store):** [`docs/deploy.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/docs/deploy.md)
- **Nhật ký thay đổi lịch sử:** [`docs/change.md`](file:///c:/Users/capta/Downloads/Mobile/MobileSocialMedia/docs/change.md)
