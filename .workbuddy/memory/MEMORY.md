# WiseBite 项目长期记忆

## 文档约定（D:\WBDir）
- 文件名版本号必须与内容版本号一致；每次修订升内容版本时，同步重命名文件名，并在附录 D 登记修改历史。
- 当前版本：`思想元素－知食AI管家_部署方案_V2.1.docx`（内容 V2.1）；`思想元素－知食AI管家_PRD_V1.1.docx`（内容 V1.1，2026-12-23 首页改版后文件名同步对齐）；`思想元素－知食AI管家_代码说明_V1.0.docx`（内容 V1.0）。PRD 修订流程与部署方案一致：每次修订须同步升封面/文档信息版本号、页眉页脚版本、附录 D 修订记录、更新目录页码，并重命名文件；旧文件不留双份。

## 首启门禁与首页（2026-12-23）
- 入口页 `pages/welcome/index`（app.json 首页）：仅「创建家庭」「加入家庭」两个按钮；`app.js` 不再启动自动建家，点击创建才调用 `/v1/family/bootstrap`；加入家庭提交申请后由管理员在家庭页审批，通过后欢迎页自动进首页。
- 首页中部：新用户（未聊过 `everChatted`）显示「欢迎新朋友，让我们快速开始！」+ 3 条（创建第一份身体档案/快来试试您的第一份菜谱/邀请家人，守护全家健康）；老用户按 `utils/greeting.js` 时间/节日节气问候 + 3 条（邀请他人获得积分好礼/快速设置提醒/查下我过去一周的菜谱）。
- 底部：`custom-tab-bar/` 悬浮胶囊导航（图标在上文字在下，`app.json tabBar.custom=true`，4 个 tab 页 onShow 设 selected），首页输入区 `position:fixed` 悬浮于导航上方；页面底部留白。
- 邀请：老用户弹层用 `assets/miniprogram-code/invite-code.jpg`（源自 `D:\资料\项目\知食小程序\小程序码\gh_834f75eebe39_430.jpg`）+ 分享链接；家庭页用 `utils/qrcode.js`（qrcode-generator 1.4.4，MIT）在 canvas 2d 画邀请二维码并用 `wx.showShareImageMenu` 发送。
- 记录页 `pages/followup/index` 支持 `/v1/menus?days=7` 直查近 7 天菜谱；首页老用户第 3 条经 `recordAutoQuery` 进入并自动查询。
- `cloudfunctions/api/index.js`：`/v1/profile/family` 与 bootstrap 返回 `family_code`；新增 `GET /v1/menus`、`GET /v1/family/join-requests`；main 兼容 `path?query` 查询串。已部署 api（Active 2026-12-23 14:10:18）。agent-runtime 未改。

## Agent 同步链路
- 唯一源码：`D:\TigPrograms\WiseBite\agent-runtime\`（19 个源码/提示词文件）。
- 云端执行函数：`agt-wisebite-4gu4sxi3bd11afd1`（SCF 模式 Agent，WS，1024MB，Session-Based，MaximumIdleTimeInSeconds=300），与 `agent-runtime` 无关且不会自动同步。
- 一键同步：`npm run deploy:agent`（`scripts/deploy-agent.cjs`）：哈希比对 → 同步到 `.agent-deploy/agt-wisebite-4gu4sxi3bd11afd1/`（含 node_modules，约 255MB）→ 整包上传（最多 3 次）→ 轮询至 Active → 校验 `tcb agent detail` 已就绪 → 写 `.sync-hash.json`。仅更新代码，不动环境变量与配置。
- 参数：`--dry-run` 只看差异；`--force` 强制上传；`--sync-only` 只同步本地包不上传。
- `.sync-hash.json` 缺失时（如 2026-12-23 检查时缺失），下次运行会判定全量变化并完整上传一次以建立基线，之后无变化自动跳过。
- 状态机：更新中 `tcb fn detail` 的 Status 为 Updating、`tcb agent detail` 未就绪属正常过渡（本次 12:44 更新、12:59 转 Active 且已就绪），等其完成即可；出现 UpdateFailed 才需重试。

## 其他云函数
- `cloudfunctions/api`（小程序数据代理，含 `/v1/push-subscribe`、`PUT /v1/profile/member/:member_id`）、`scheduler`、`admin` 各自独立部署，改动后需单独 `tcb fn code update`。
- 备案期页面地址用 CloudBase 默认域名（`.../privacy.html`、`.../agreement.html`），备案后替换为 `https://admin.lat30.tech/...`。
