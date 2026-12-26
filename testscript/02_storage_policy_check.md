# 02 私有桶与头像云存储核验（人工）

适用范围：CloudBase PG 存储桶 `wisebite-files`（地域上海，私有，无客户端 RLS 策略），MIME 白名单 `image/jpeg`、`image/png`、`image/webp`、`image/heic`、`image/heif`，单文件上限 10 MB；目录约定 `avatars/`（成员头像）、`health/`（体检与健康图片）、`measurements/`（测量记录图片）、`ingredients/`（食材与包装图片），新增目录沿用 `<目录名>/` 前缀并在安全策略中登记即可，无需修改 MIME 白名单。

## 一、当前实际状态（2026-12-24 核实）

- 环境为 PG 模式，云存储为 PG 存储桶（pgstore），不是旧 COS 存储；`wx.cloud.uploadFile` 等旧 NoSQL 接口不可用（报 `STORAGE_BUCKET_NOT_FOUND -501000`）。
- 桶 `wisebite-files`：`public=false`、`file_size_limit=10000000`、`allowed_mime_types=[image/jpeg, image/png, image/webp, image/heic, image/heif]`；`tcb storage policies list` 显示无 RLS 策略（默认拒绝客户端直读）。
- 注意：控制台「允许的文件类型」一栏是 **MIME 类型白名单**，不是目录前缀。历史误填为 `health/*`、`measurements/*`、`ingredients/*`，导致任何真实图片上传返回 415 `STORAGE_MIME_TYPE_NOT_ALLOWED`，已于本轮修正。
- 头像链路：小程序选图 → 压缩 base64 → `PUT /v1/profile/member/:id`（api 云函数）→ 服务端持环境变量 `CLOUDBASE_APIKEY`（service_role）调用 PG Storage HTTP API 上传到 `avatars/<family_id>/<member_id>/<时间戳>.jpg` → 数据库 `members.profile.avatar_url` 只存对象键 → `GET /v1/profile/family` 批量签名返回 `avatar_display`（有效期 7200 秒）。
- 目录只作前缀约定：新增目录（如后续 `reports/`）无需改 MIME 白名单，只需约定路由与签名逻辑。

## 二、核验步骤

1. 桶与策略：
   ```bash
   tcb storage buckets list -e env-d2gnfannv88df6587
   tcb storage policies list -e env-d2gnfannv88df6587
   ```
   期望：`wisebite-files`、Public=false、Size Limit 10000000、MIME 为上述 5 种图片类型；No RLS policies found。
2. 端到端（小程序档案页 → 换照片）：上传成功后 `members.profile.avatar_url` 应为对象键（`avatars/...` 开头，不是 `data:`），档案页重新进入仍能显示头像。
3. 签名链接：`GET /v1/profile/family` 返回成员 `avatar_display`，抓取该 URL 应返回 200 且 `content-type: image/jpeg`；token 有效期不超过 7200 秒（PRD 约定 ≤ 2 小时）。
4. 未授权访问：不带 token 直接访问对象 URL 应被拒绝（桶私有、无客户端策略）。

## 三、通过标准

- 桶列表与 MIME 白名单与上表一致，无 RLS 客户端策略。
- 头像只存对象键，数据库不出现 base64 或永久公网 URL。
- 小程序内换照片成功、重启后可显示、无 415/500 错误。
- 服务端凭据 `CLOUDBASE_APIKEY` 只在云函数环境变量与本机 `.env.local`，不写入仓库文件。
