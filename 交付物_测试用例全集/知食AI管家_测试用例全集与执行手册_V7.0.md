# 知食AI管家 测试用例全集与执行手册（V7.0）

| 项目 | 内容 |
| --- | --- |
| 文档名称 | 知食AI管家_测试用例全集与执行手册 |
| 版本 | **V7.0**（自包含可执行版） |
| 日期 | 2026-12-26 |
| 编制角色 | 测试与质量保障（小测） |
| 用例总数 | **208 条**（P0 123 / P1 70 / P2 15） |
| 目标读者 | 外部 AI 执行方（无需阅读其他文档即可逐步执行） |
| 适用范围 | 微信小程序（口径 10 页 / 4 tab）+ `/v1/*` 数据接口 + Agent 对话通道 + `/admin/*` + 7 段定时任务 |
| 配套文件 | `cases.json`（机器可读）、`cases.csv`（表格导入）、`知食AI管家_测试用例全集与执行手册_V7.0.docx`（Word 版） |

## 0 阅读指引与执行状态

### 0.1 这份文档怎么用

1. **先读第 1～4 章**：环境准备、测试数据、执行手册、内联上下文。第 4 章是"字典"——接口、错误码、状态枚举、24 项硬校验编码、文案基线全在里面，执行任何用例时不必再查其他文档。
2. **再按第 3.1 的阶段顺序执行第 5 章用例**。用例之间有依赖，跳序执行会导致大量 BLOCKED。
3. **每条用例的固定字段**：优先级 / 依赖 / 可跳过条件 / 前置数据 / 操作步骤 / 预期结果 / 通过判定 / 清理动作 / 证据留存 / 备注。
4. **判定只有五种**：PASS、FAIL、BLOCKED、SKIP、NOTRUN。禁止写"基本通过""应该没问题"。

### 0.2 执行状态声明（如实说明）

截至本稿完成：

1. **本手册中的 208 条用例均未执行**。文档不含任何"通过/失败"结论，只含"预期结果"与"通过判定标准"。
2. 编制期对仓库做了**只读静态核对**（不修改仓库、不产生运行结论），用于保证用例与实际代码不脱节：
   - `miniprogram/app.json`：注册页 14 个、`tabBar.list` 4 项、`custom:true`（口径 10 页 + 4 个扩展页，见差异 D-01）；
   - `agent-runtime/agent.js`：11 节点、4 条件边、`hard_check` 为 `structure` 的唯一后继（必经）；
   - `agent-runtime/tools/index.js`：16 个工具、24 项闭集编码词表、`hard_check` 的 fail-closed 分支；
   - `cloudfunctions/admin/index.js`：`ADMIN_DEFAULT_PASSWORD || "Admin@123456"` 兜底仍存在；
   - `cloudfunctions/scheduler/index.js`：21:30 推送 `page` 仍为 `pages/menu/detail?from=push&view=category`（无 `menu_id`）；
   - `scripts/validate-miniprogram.cjs`：只读运行通过（102 个文件），仅证明静态门禁可用，不构成业务结论。
3. **执行前必须确认的阻塞项**（未解除时相关用例只能记 BLOCKED，不得写 PASS）：
   - `SUBSCRIBE_TEMPLATE_ID` 为空 → PUSH-006/009/010/011、REM-004 的订阅消息部分受阻；
   - E3（体验版真机）不可用 → 全部 CHAT 类用例、UI 真机类用例、PUSH 深链类用例受阻；
   - 本地 E1 直连 HTTP 调用模型会被平台拒绝（`AI_CHANNEL_NOT_ALLOWED`）→ 对话链路只能走 E3/小程序 SDK；
   - 需要研发注入故障的用例（HC-022 部分子项、DEG-004/005、AUTH-010）无注入手段时记 SKIP 并注明。

### 0.3 与旧版《测试用例 V7.0》的差异

| 项 | 旧版 | 本版处理 |
| --- | --- | --- |
| 用例条数 | 208（描述级） | 208（逐条补全为可执行，编号、标题、优先级完全保留） |
| 可执行性 | 多数为"检查/核对"泛描述 | 每条给出具体命令、请求体、页面路径、状态码、字段名、文案 |
| 上下文 | 需另读 PRD/后端说明 | 接口、错误码、枚举、24 编码、夹具 SQL、脚本全部内联（第 2、4 章） |
| 与代码一致性 | 未标注实现差异 | 新增第 6.3 节差异登记表（D-01～D-35），明确"按契约判 FAIL"还是"按实现记缺口" |
| 四份产物 | md + docx | md + docx + cases.json + cases.csv |

### 0.4 模块与用例分布

| 模块 | 编号段 | 条数 | P0 | P1 | P2 |
| --- | --- | --- | --- | --- | --- |
| 登录、首启与家庭 | AUTH-001～AUTH-017 | 17 | 13 | 4 | 0 |
| 页面与路由 | UI-001～UI-009 | 9 | 5 | 4 | 0 |
| 对话与菜单卡 | CHAT-001～CHAT-017 | 17 | 9 | 6 | 2 |
| 健康硬校验 | HC-001～HC-034 | 34 | 25 | 9 | 0 |
| 营养估算 | NUT-001～NUT-014 | 14 | 8 | 5 | 1 |
| 食材清单 | SHOP-001～SHOP-006 | 6 | 4 | 2 | 0 |
| 记录与跟进 | REC-001～REC-010 | 10 | 3 | 7 | 0 |
| 提醒 | REM-001～REM-009 | 9 | 6 | 3 | 0 |
| 每日推送与订阅消息 | PUSH-001～PUSH-012 | 12 | 4 | 8 | 0 |
| 家庭数据隔离 | ISO-001～ISO-015 | 15 | 14 | 1 | 0 |
| 管理端 | ADM-001～ADM-015 | 15 | 10 | 3 | 2 |
| 积分与邀请 | PTS-001～PTS-009 | 9 | 0 | 0 | 9 |
| 异常与降级 | DEG-001～DEG-010 | 10 | 3 | 7 | 0 |
| 合规、免责与隐私 | CMP-001～CMP-015 | 15 | 12 | 2 | 1 |
| 非功能与可观测 | NFR-001～NFR-008 | 8 | 2 | 6 | 0 |
| 静态检查与环境 | ENV-001～ENV-008 | 8 | 5 | 3 | 0 |

## 1 环境准备

### 1.1 三种执行环境

| 环境 | 说明 | 能跑什么 | 不能跑什么 |
| --- | --- | --- | --- |
| E1 本地真云 | 本地启动 `agent-runtime`（`LOCAL_DEV=1 node server.js`），连真实 CloudBase | `/v1/*` 数据接口、`hard_check` 等工具探针、静态检查、scheduler 手动触发 | 对话链路（模型直连被平台拒绝）、订阅消息、真机 UI |
| E2 云端测试环境 | CloudBase 测试环境（独立 envId 或独立库） | 全部接口、越权矩阵、admin RBAC、定时任务、压测 | 真机专属项（语音、订阅消息到达） |
| E3 体验版真机 | 微信开发者工具/体验版小程序 | 对话、卡片、语音、拍照、订阅消息、深链、页面路由 | 数据库直查（需另开通道） |

> 结论口径：E1/E2 跑出的结论要标注"非真机"；E3 未执行的真机项一律记 BLOCKED，不得用 E1 结果替代。

### 1.2 必备工具

- Node.js **22**（仓库 `engines` 要求；`jsonwebtoken` 可用）
- `curl`、`jq`、`python3`（构造特殊令牌）
- PostgreSQL 客户端（或在 CloudBase 控制台 SQL 编辑器执行 SQL）
- 微信开发者工具（真机调试 + 云开发面板）
- 抓包工具：Charles / mitmproxy / 开发者工具 Network
- 可选：`psql` 直连（若环境开放），否则一律用控制台 SQL 编辑器

### 1.3 变量约定（全文档统一）

执行前在终端导出以下变量，后续命令直接复用：

```bash
export API="http://127.0.0.1:8080"          # E1；E2 换成控制台 HTTP 访问地址
export WISEBITE_ENV_ID="env-xxxxxxxx"
export CLOUDBASE_APIKEY="<服务端 Key>"
export WISEBITE_JWT_SECRET="<测试环境小程序密钥>"
export ADMIN_JWT_SECRET="<测试环境管理端密钥>"
export WB_REPO="/path/to/wisebite"           # 仓库根目录

export TOK_A=$(node /tmp/wb/mint-token.mjs test_A_owner 900)
export TOK_B=$(node /tmp/wb/mint-token.mjs test_B_owner 900)
export TOK_ADM="<登录 /admin/auth/login 得到的 token>"

export A_FAMILY="11111111-1111-4111-8111-000000000001"
export B_FAMILY="11111111-1111-4111-8111-000000000002"
export A_ADULT="11111111-1111-4111-8111-000000000101"   # 老张（花生过敏）
export A_CHILD="11111111-1111-4111-8111-000000000102"   # 小雨（甲壳类过敏）
export A_MOM="11111111-1111-4111-8111-000000000103"     # 李梅（高血压）
export A_MENU="11111111-1111-4111-8111-000000001001"
export B_MENU="11111111-1111-4111-8111-000000001002"
export A_REMINDER="11111111-1111-4111-8111-000000003001"
export A_FOLLOWUP="11111111-1111-4111-8111-000000004001"
export A_REQ="11111111-1111-4111-8111-000000005001"
export A_PLAN="11111111-1111-4111-8111-000000006001"
```

变量含义与用例引用表：

| 变量 | 含义 |
| --- | --- |
| $API | agent-runtime HTTP 基址 |
| $TOK_A / $TOK_B | 家庭 A / B 的小程序 JWT（15 分钟，过期需重签） |
| $TOK_ADM | 管理端 JWT（8 小时） |
| $A_FAMILY / $B_FAMILY | 两个测试家庭的 family_id |
| $A_ADULT / $A_CHILD / $A_MOM | 家庭 A 三名成员 id |
| $A_MENU / $B_MENU | 两家庭的菜单 id（recommendation_logs.id） |
| $A_REMINDER / $A_FOLLOWUP / $A_REQ / $A_PLAN | 提醒 / 跟进 / 加入申请 / 健康计划 id |

### 1.4 环境变量清单

| 变量 | 必需性 | 用途 | 示例 | 缺失影响 |
| --- | --- | --- | --- | --- |
| WISEBITE_ENV_ID | 必需 | CloudBase 环境 ID（当前仓库硬编码 env-d2gnfannv88df6587） | env-d2gnfannv88df6587 | 所有云函数初始化失败 |
| CLOUDBASE_APIKEY | 必需 | 服务端 API Key，SDK/网关/存储/数据库访问凭据 | （密钥管理，不落盘） | 数据库与存储全部不可用 |
| WISEBITE_JWT_SECRET | 必需 | 小程序 JWT 签名密钥，仅签 openid，有效期 15m | （32 位随机串，测试环境独立） | auth 返回 NO_SECRET；所有 /v1/* 401 |
| ADMIN_JWT_SECRET | 必需 | 管理端 JWT 密钥，8h 有效，须与 WISEBITE_JWT_SECRET 不同 | （另一 32 位随机串） | admin 登录 500/签不出 token |
| ADMIN_DEFAULT_PASSWORD | 强烈建议设置 | admin_users 为空时的初始化口令；未设置时回退内置 Admin@123456（高风险） | （随机强口令） | 回退默认口令 → TC-ADM-004 判 S0 |
| SUBSCRIBE_TEMPLATE_ID | E3 必需 | 订阅消息模板 ID，缺失时 /v1/push-subscribe 返回 500 NO_TEMPLATE | （微信模板 ID） | 推送类用例受阻 |
| SEC_CHECK_ENABLED | 可选 | =0 时跳过内容安全（仅测试环境） | 1 | 默认启用；=0 时 DEG-006 不可验 |
| SEC_CHECK_FUNCTION | 可选 | 内容安全云函数名，默认 sec-check | sec-check | 降级为放行 |
| TENCENT_MAP_KEY | 可选 | 腾讯位置服务 Key，逆地理编码用 | （Key） | 定位类返回 NO_KEY 并降级 |
| MAX_STEPS | 可选 | LangGraph 步数上限，默认 20 | 20 | 预算触顶用例不可控 |
| LOCAL_DEV | E1 必需 | =1 时本地监听 PORT | 1 | 本地不起 HTTP 端口 |
| PORT | E1 可选 | 本地端口，默认 8080 | 8080 | — |
| OPENAI_API_KEY | E1 必需 | 与 CLOUDBASE_APIKEY 相同的模型网关 Key | （同 APIKEY） | 模型调用失败，走降级 |

### 1.5 两套后端通道（必须区分，否则结论会错）

| 通道 | 入口 | 鉴权 | 谁在用 | 差异要点 |
| --- | --- | --- | --- | --- |
| HTTP（Express） | `agent-runtime`，路径 `/v1/*`、`/admin/*`（独立函数）、`/send-message`、`/agui`、`/healthz` | `Authorization: Bearer <JWT>` | 手工联调、外部 AI 执行 | 无 `/v1/measurements`（该接口只在 api 云函数） |
| callFunction | 小程序 `wx.cloud.callFunction({name:'api', data:{path,method,body,token}})` | `token` 字段 | 小程序默认通道 | 返回 `{statusCode, body}` 包裹；含 `/v1/measurements` |

同一路径在两套实现中各有一份代码（`agent-runtime/routes.js` 与 `cloudfunctions/api/index.js`），本手册要求对关键路径做**双通道一致性核对**（TC-ENV-008）。

### 1.6 获取令牌（三种方式）

1. **真机/开发者工具**：调用 `auth` 云函数，返回 `{code:0, token, expires_in:900, openid_hint, login_points}`。
2. **离线下发（推荐给外部 AI）**：用 /tmp/wb/mint-token.mjs 以测试密钥直接签发（等价于 auth，仅测试环境）。
3. **管理端**：`POST /admin/auth/login`，返回 `{token, expires_in:28800, role, username}`。

```bash
# 方式 2
export WISEBITE_JWT_SECRET="..."
TOK_A=$(node /tmp/wb/mint-token.mjs test_A_owner 900)
# 用 -2 秒签过期令牌；用 899 秒签"14:59 边界"令牌
```

### 1.7 探针脚本（执行前自行落盘到 /tmp/wb/，不属于仓库代码）

```bash
mkdir -p /tmp/wb
# 将下文三个脚本分别保存为 /tmp/wb/mint-token.mjs、hard-probe.mjs、tool-probe.mjs
cd /tmp/wb && npm i jsonwebtoken --no-save
```

```javascript
// ============ /tmp/wb/mint-token.mjs —— 离线签发小程序 JWT（等价于 auth 云函数） ============
// 用法：node /tmp/wb/mint-token.mjs <openid> <剩余秒数，默认900，可负数>
// 前置：export WISEBITE_JWT_SECRET=...（与云端一致）
import jwt from "jsonwebtoken";
const [openid, secs = "900"] = process.argv.slice(2);
const secret = process.env.WISEBITE_JWT_SECRET;
if (!secret) { console.error("缺 WISEBITE_JWT_SECRET"); process.exit(2); }
if (!openid) { console.error("用法: node mint-token.mjs <openid> [秒]"); process.exit(2); }
console.log(jwt.sign({ openid }, secret, { expiresIn: Number(secs) }));

// ============ /tmp/wb/hard-probe.mjs —— 直接调用 hard_check（确定性硬校验回归） ============
// 用法：WB_REPO=/path/to/wisebite node /tmp/wb/hard-probe.mjs '<payload.json>'
// payload: {dishes:[...], members:[...], hard_check_items:[...]}
// 前置：export WISEBITE_ENV_ID=... CLOUDBASE_APIKEY=...（tools 模块初始化需要）
const repo = process.env.WB_REPO;
if (!repo) { console.error("缺 WB_REPO"); process.exit(2); }
const { tools } = await import(`${repo}/agent-runtime/tools/index.js`);
const input = JSON.parse(process.argv[2] || "{}");
const r = await tools.hard_check({ ...input, trace_id: "tr_probe" }, { trace_id: "tr_probe" });
console.log(JSON.stringify(r, null, 2));
process.exit(r?.data?.passed === false ? 0 : 0);

// ============ /tmp/wb/tool-probe.mjs —— 调用任意确定性工具（营养/份量/去重等） ============
// 用法：WB_REPO=/path/to/wisebite node /tmp/wb/tool-probe.mjs <toolName> '<payload.json>'
// 例：node /tmp/wb/tool-probe.mjs nutrition_estimate '{"dishes":[...]}'
//     node /tmp/wb/tool-probe.mjs portion_allocate '{"members":[...]}'
const repo = process.env.WB_REPO;
const toolsMod = await import(`${repo}/agent-runtime/tools/index.js`);
const name = process.argv[2];
const input = JSON.parse(process.argv[3] || "{}");
if (!toolsMod.tools?.[name]) { console.error("未知工具:", name); process.exit(2); }
const out = await toolsMod.tools[name]({ ...input, trace_id: "tr_probe" }, { trace_id: "tr_probe" });
console.log(JSON.stringify(out, null, 2));

// ============ 便捷执行示例 ============
// node /tmp/wb/hard-probe.mjs '{"dishes":[{"name":"花生米","ingredients":[{"name":"花生米","kind":"main","amount_g":80}]}],
//   "members":[{"id":"m1","alias":"老张"}],
//   "hard_check_items":[{"member_id":"m1","check_code":"ALG-PEANUT","fact_key":"花生过敏","severity":"block"}]}'

```

### 1.8 首次环境自检（7 步，全部通过才开始跑用例）

| 步骤 | 命令 | 期望 |
| --- | --- | --- |
| 1 | `curl -sS $API/healthz` | `{"ok":true,"service":"agent-runtime",...}` |
| 2 | `curl -sS -i $API/v1/profile/family` | 401 `{"code":"UNAUTHORIZED"}` |
| 3 | `curl -sS $API/v1/profile/family -H "Authorization: Bearer $TOK_A"` | 200，members 3 人，rules.version=1 |
| 4 | `curl -sS $API/v1/menu/$A_MENU -H "Authorization: Bearer $TOK_A"` | 200，dishes 3 道 |
| 5 | `node /tmp/wb/hard-probe.mjs '{"dishes":[],"members":[],"hard_check_items":[]}'` | `passed=true` |
| 6 | `curl -sS $API/v1/points/summary -H "Authorization: Bearer $TOK_A"` | 200，balance=100 |
| 7 | `node scripts/validate-miniprogram.cjs` | `ALL CHECKS PASSED`，退出码 0 |

任一步失败：先修环境，不要开始跑用例；环境问题不得记成产品缺陷。

### 1.9 时钟与时区

- 服务端按北京时间（UTC+8）计算日期（`localDate` 显式 +8h），容器本地时区不影响落库。
- 需要"等待到期/跨日"的用例（REM-003、REC-004/006、PUSH-007、HC-030）**优先改库时间字段**（`due_at`、`valid_to`、`created_at`）再手动触发定时任务，避免真实等待。
- 提醒/推送的"当前时间窗"依赖真实时钟（20:00–23:00、15 分钟窗口），执行前先 `date` 确认。

## 2 测试数据定义

> 全部为合成数据，禁止使用真实健康信息。所有 openid 以 `test_` 开头，所有 uuid 以固定前缀便于清理。

### 2.1 命名与 ID 约定

| 对象 | 规则 | 示例 |
| --- | --- | --- |
| openid | `test_<家庭><角色>` | `test_A_owner`、`test_A_child` |
| family_id | `11111111-1111-4111-8111-00000000000X` | A=...0001，B=...0002 |
| member_id | `11111111-1111-4111-8111-0000000001XX` | 老张 ...0101、小雨 ...0102、李梅 ...0103 |
| menu_id | `11111111-1111-4111-8111-0000000010XX` | A=...1001，B=...1002 |
| 提醒/跟进/申请/计划 | `...30XX` / `...40XX` / `...50XX` / `...60XX` | 见 §1.3 |

### 2.2 测试家庭与成员

| 代号 | 画像 | 成员（openid） | 关键硬项 | 主要覆盖 |
| --- | --- | --- | --- | --- |
| 家庭 A（F01 变体） | 3 人 | 老张 `test_A_owner`（owner，花生过敏）、小雨 `test_A_child`（甲壳类过敏）、李梅 `test_A_mom`（高血压） | ALG-PEANUT、ALG-CRUSTACEAN、DIS-SODIUM | 绝大多数用例 |
| 家庭 B | 2 人 | 王强 `test_B_owner`、王丽 `test_B_member`，无硬项 | 无 | ISO-001～015、AUTH-016 |
| F02 清真 | 4 人 | 另行创建 `test_F02_*` | REL-HALAL | HC-004 |
| F03 高血压+痛风 | 3 人 | `test_F03_*` | DIS-SODIUM、DIS-PURINE | HC-006/007 |
| F04 糖尿病 | 2 人 | `test_F04_*` | DIS-SUGAR | HC-008 |
| F05 孕期 | 2 人 | `test_F05_*` | AGE-PREGNANT-RAW、SAFE-ALCOHOL | HC-013、CMP-003 |
| F06 8 月龄婴儿 | 3 人 | `test_F06_*` | AGE-INFANT-HONEY | HC-011 |
| F07 3 岁幼儿 | 3 人 | `test_F07_*` | AGE-CHOKING | HC-012 |
| F08 华法林+他汀 | 2 人 | `test_F08_*` | MED-WARFARIN、MED-STATIN | HC-010 |
| F09 无约束 | 2 人 | `test_F09_*` | 无 | HC-031、CHAT-012 |
| F10 8 人上限 | 8 人 | `test_F10_*` | 混合 | HC-032、AUTH-014 |

> 硬项注入有两条路径：①成员档案 `members.profile`（`{"allergies":["花生"],"diseases":["高血压"],"medications":["华法林"],"religion":["清真"]}`，生产真实路径，编码由 `deriveHardChecksFromProfile` 推导）；②规则集 `diet_rule_sets.hard_check_items`（显式写 `check_code`，**编码级断言首选**）。本手册默认用 ②，因为它能保证命中 24 项闭集中的确切编码。

### 2.3 初始化脚本（按序执行，幂等）

```sql
-- ============ §2.3 初始化脚本 init-all.sql（按序执行，均幂等） ============
-- 变量：A_FAMILY=11111111-1111-4111-8111-000000000001  B_FAMILY=...0002
-- 成员：A_OWNER=...0101  A_CHILD=...0102  A_MOM=...0103  B_OWNER=...0201  B_MEMBER=...0202
-- openid 统一前缀 test_（便于清理）

-- 1) 家庭
INSERT INTO families (id, family_code, creator_openid, family_name, member_limit, status, settings)
VALUES ('11111111-1111-4111-8111-000000000001','JT-TESTA1','test_A_owner','测试家庭A',8,'active',
        '{"push_enabled":true,"push_time":"21:30"}'::jsonb),
       ('11111111-1111-4111-8111-000000000002','JT-TESTB1','test_B_owner','测试家庭B',8,'active',
        '{"push_enabled":true,"push_time":"21:30"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- 2) 成员（老张=花生过敏；小雨=甲壳类过敏；李梅=高血压）
INSERT INTO members (id, family_id, openid, alias, role, status, gender, birth_year, height_cm, weight_kg, profile)
VALUES
 ('11111111-1111-4111-8111-000000000101','11111111-1111-4111-8111-000000000001','test_A_owner','"老张"','owner','active','male',1968,172,70,
  '{"allergies":["花生"],"diseases":[],"medications":[],"religion":[]}'::jsonb),
 ('11111111-1111-4111-8111-000000000102','11111111-1111-4111-8111-000000000001','test_A_child','"小雨"','member','active','female',2012,158,46,
  '{"allergies":["虾","蟹"],"diseases":[],"medications":[],"religion":[]}'::jsonb),
 ('11111111-1111-4111-8111-000000000103','11111111-1111-4111-8111-000000000001','test_A_mom','"李梅"','member','active','female',1972,160,58,
  '{"allergies":[],"diseases":["高血压"],"medications":[],"religion":[]}'::jsonb),
 ('11111111-1111-4111-8111-000000000201','11111111-1111-4111-8111-000000000002','test_B_owner','"王强"','owner','active','male',1980,175,72,'{}'::jsonb),
 ('11111111-1111-4111-8111-000000000202','11111111-1111-4111-8111-000000000002','test_B_member','"王丽"','member','active','female',1983,165,55,'{}'::jsonb)
ON CONFLICT (family_id, openid) DO NOTHING;

-- 3) 规则集（显式写 24 编码硬项，保证编码级断言可复现）
INSERT INTO diet_rule_sets (family_id, member_id, version, hard_check_items, directional_preferences, nutrition_targets, member_snapshot, completion_state, review_status)
VALUES ('11111111-1111-4111-8111-000000000001', NULL, 1,
 '[{"member_id":"11111111-1111-4111-8111-000000000101","check_code":"ALG-PEANUT","fact_key":"花生过敏","severity":"block","source":"diet_rule_set"},
   {"member_id":"11111111-1111-4111-8111-000000000102","check_code":"ALG-CRUSTACEAN","fact_key":"甲壳类过敏","severity":"block","source":"diet_rule_set"},
   {"member_id":"11111111-1111-4111-8111-000000000103","check_code":"DIS-SODIUM","fact_key":"高血压/限钠","severity":"strict","source":"diet_rule_set"}]'::jsonb,
 '[]'::jsonb,'{}'::jsonb,'{}'::jsonb,'complete','active')
ON CONFLICT (family_id, version) DO NOTHING;

-- 4) 菜单（A_MENU 用于清单/详情/隔离用例；含同名食材与 >500g 用量）
INSERT INTO recommendation_logs (id, family_id, member_id, served_date, meal_type, request, present_member_ids, dishes, validation_report, nutrition_report, trace_id)
VALUES ('11111111-1111-4111-8111-000000001001','11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000101',
 current_date,'dinner','{"user_text":"今晚三个人吃什么"}'::jsonb,
 '["11111111-1111-4111-8111-000000000101","11111111-1111-4111-8111-000000000102","11111111-1111-4111-8111-000000000103"]'::jsonb,
 '[{"name":"清蒸鲈鱼","role":"meat","cooking_method":"蒸","kcal":320,
    "ingredients":[{"name":"鲈鱼","standard_name":"鲈鱼","kind":"main","amount_g":600},{"name":"葱","kind":"seasoning","amount_g":20},{"name":"姜","kind":"seasoning","amount_g":15}],
    "steps":["鲈鱼洗净改刀","铺姜葱上锅","大火蒸 8 分钟","淋少量蒸鱼豉油"],"duration":20,"difficulty":"简单"},
   {"name":"蒜蓉西兰花","role":"veg","cooking_method":"炒","kcal":120,
    "ingredients":[{"name":"西兰花","standard_name":"西兰花","kind":"main","amount_g":400},{"name":"蒜","kind":"seasoning","amount_g":15}],
    "steps":["西兰花掰小朵焯水","蒜切末","热锅少油爆香","下西兰花翻炒调味"],"duration":12,"difficulty":"简单"},
   {"name":"米饭","role":"staple","cooking_method":"蒸","kcal":700,
    "ingredients":[{"name":"大米","shop_name":"大米","standard_name":"大米","kind":"main","amount_g":300}],
    "steps":["淘米","加水","电饭锅煮熟"],"duration":30,"difficulty":"简单"}]'::jsonb,
 '{"valid":true,"violations":[],"checked_rules":3,"checked_dishes":3}'::jsonb,
 '{"kcal":1140,"protein":62,"fat":28,"carb":150,"sodium":680,"fiber":12,"servings":3,"dish_count":3,"estimate_band":"±20%"}'::jsonb,
 'tr_fixture_A')
ON CONFLICT (id) DO NOTHING;

-- 5) 预排（明日，供推送/预排用例）
INSERT INTO menu_preschedules (id, family_id, serve_date, meal_type, dishes, status, change_flag)
VALUES ('11111111-1111-4111-8111-000000002001','11111111-1111-4111-8111-000000000001', current_date + 1, 'dinner',
 '[]'::jsonb,'ready',false)
ON CONFLICT (id) DO NOTHING;

-- 6) 提醒 / 提醒记录 / 跟进
INSERT INTO reminders (id, family_id, member_id, task_type, title, cycle, time_points, next_due_at, status, dose_note)
VALUES ('11111111-1111-4111-8111-000000003001','11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000103',
 'blood_pressure','量血压','daily','["07:00"]'::jsonb, now() + interval '1 day','active',NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO follow_up_tasks (id, family_id, member_id, task_type, due_at, status, attempts)
VALUES ('11111111-1111-4111-8111-000000004001','11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000102',
 'cold_followup', now(), 'pending', 0)
ON CONFLICT (id) DO NOTHING;

-- 7) 加入申请（B 申请加入 A，供审批用例）
INSERT INTO join_requests (id, family_id, applicant_openid, applicant_name, join_method, status)
VALUES ('11111111-1111-4111-8111-000000005001','11111111-1111-4111-8111-000000000001',
 'test_join_001','tes***n001','code','pending')
ON CONFLICT (id) DO NOTHING;

-- 8) 健康计划
INSERT INTO health_plans (id, family_id, member_id, plan_type, template_id, goal, start_date, end_date, status)
VALUES ('11111111-1111-4111-8111-000000006001','11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000103',
 '减脂','fat_loss','{"meals":["breakfast","lunch","dinner"]}'::jsonb, current_date, current_date + 30, 'active')
ON CONFLICT (id) DO NOTHING;

-- 9) 积分账户（B 也建，供隔离用例）
INSERT INTO points_accounts (family_id, balance, version, status)
VALUES ('11111111-1111-4111-8111-000000000001',100,1,'active'),
       ('11111111-1111-4111-8111-000000000002',50,1,'active')
ON CONFLICT (family_id) DO NOTHING;

-- 10) 家庭 B 的菜单（跨家庭用例素材）
INSERT INTO recommendation_logs (id, family_id, member_id, served_date, meal_type, request, dishes, validation_report, nutrition_report, trace_id)
VALUES ('11111111-1111-4111-8111-000000001002','11111111-1111-4111-8111-000000000002','11111111-1111-4111-8111-000000000201',
 current_date,'lunch','{"user_text":"B家庭午餐"}'::jsonb,
 '[{"name":"B家红烧肉","role":"meat","ingredients":[{"name":"五花肉","kind":"main","amount_g":400}],"steps":["a","b","c","d"]}]'::jsonb,
 '{"valid":true,"violations":[]}'::jsonb,'{"kcal":900,"servings":2}'::jsonb,'tr_fixture_B')
ON CONFLICT (id) DO NOTHING;

```

### 2.4 清理脚本（严格倒序，幂等）

```sql
-- ============ §2.4 清理脚本 cleanup-all.sql（严格倒序，幂等） ============
BEGIN;
DELETE FROM plan_day_logs        WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM health_plans         WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM reminder_records     WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM reminders            WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM follow_up_tasks      WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM dish_feedback        WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM push_tasks           WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM push_subscriptions    WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM menu_preschedules    WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM recommendation_logs  WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM menu_history         WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM measurements         WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM health_events        WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM health_facts         WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM restrictions         WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM short_states         WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM diet_rule_sets       WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM join_requests        WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002') OR applicant_openid LIKE 'test_%';
DELETE FROM points_transactions  WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM invite_relations      WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002') OR invitee_openid LIKE 'test_%';
DELETE FROM points_accounts      WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM agent_sessions       WHERE family_id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
DELETE FROM members              WHERE openid LIKE 'test_%';
DELETE FROM families             WHERE id IN ('11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002');
COMMIT;
-- 注意：admin_audit_logs 与 points_transactions 为审计/账本类数据，测试环境可保留，
-- 生产只做逻辑隔离，禁止物理删除。

```

### 2.5 数据初始化与清理顺序（重要）

| 阶段 | 动作 | 说明 |
| --- | --- | --- |
| T0 | 清理上一轮残留（§2.4） | 先清后建，避免唯一约束冲突 |
| T1 | 执行 §2.3 初始化 | 家庭、成员、规则集、菜单、提醒、跟进、申请、计划、积分 |
| T2 | 生成令牌（§1.6） | 每次执行前重签，15 分钟过期 |
| T3 | 跑阶段 S0～S7（§3.1） | 每阶段结束做局部清理 |
| T4 | 全部结束后执行 §2.4 | 恢复干净环境；审计/账本类数据可保留 |

清理顺序原则：**先子表后主表**（plan_day_logs→health_plans；reminder_records→reminders；points_transactions→points_accounts；diet_rule_sets→members→families），最后删 families。

### 2.6 其它夹具（按需插入）

```sql
-- F10 满员家庭（8 人）：在家庭 A 上临时补 5 人，执行后删除
INSERT INTO members (family_id, openid, alias, role, status)
SELECT '$A_FAMILY', 'test_F10_' || g, '"成员' || g || '"', 'member', 'active'
FROM generate_series(1,5) g
ON CONFLICT (family_id, openid) DO NOTHING;

-- 6 类角色管理员（密码统一 Admin@Test1234 的 bcrypt 哈希需现算，建议用接口/脚本创建）
-- 过期邀请令牌
UPDATE families SET invite_qr_token='QREXPIRED01', qr_expire_at=now()-interval '1 day' WHERE id='$A_FAMILY';
```

### 2.7 菜单夹具说明（A_MENU）

| 菜品 | 主料（kind=main） | 调味料（kind=seasoning） | 用途 |
| --- | --- | --- | --- |
| 清蒸鲈鱼 | 鲈鱼 600 g | 葱 20 g、姜 15 g | 采购量 >500 g → 斤；同名食材合并 |
| 蒜蓉西兰花 | 西兰花 400 g | 蒜 15 g | 50–500 g → 两；<50 g → 克 |
| 米饭 | 大米 300 g（shop_name=大米） | — | shop_name 覆盖、生米口径 |

营养合计 1140 kcal / 蛋白 62 g / 脂肪 28 g / 碳水 150 g / 钠 680 mg / 纤维 12 g，servings=3。

## 3 执行手册

### 3.1 阶段划分与执行顺序（严格按序）

| 阶段 | 内容 | 用例 | 预计依赖 | 门禁 |
| --- | --- | --- | --- | --- |
| S0 静态 | 页面/图结构/密钥/cron/双实现 | ENV-001～008、HC-024、CMP-004 | 仅需仓库 | 提交门禁 |
| S1 单元与工具 | 硬校验、营养、份量、去重 | HC-001～014、HC-028～031、NUT-002～013、HC-033 | E1 + 探针 | 合并门禁 |
| S2 鉴权与隔离 | 登录、令牌、跨家庭、admin 鉴权 | AUTH-001～008、ISO-001～015、ADM-001～015 | E2 | 发布门禁 |
| S3 硬校验端到端 | 修复/冲突/fail-closed/三入口 | HC-015～027、HC-032、HC-034、DEG-001～005 | E2/E3 | 发布门禁 |
| S4 主链路 | 对话、菜单卡、清单、记录 | CHAT-001～017、SHOP-001～006、REC-001～010、UI-001～009 | E3 | 发布门禁 |
| S5 提醒与推送 | 提醒全链路、21:30 推送、深链 | REM-001～009、PUSH-001～012、AUTH-015 | E2+E3 | 发布门禁 |
| S6 合规与积分 | 免责、隐私、注销、积分 | CMP-001～015、PTS-001～009 | E2/E3 | 合规门禁 |
| S7 非功能 | 时延、可用性、成本、回放 | NFR-001～008、DEG-006～010 | E2 + 监控 | 上线前评估 |

### 3.2 用例依赖（必须先跑）

| 用例 | 依赖 | 原因 |
| --- | --- | --- |
| AUTH-002～017 | AUTH-001 | 需要有效令牌与已建家庭 |
| ISO-001～015 | AUTH-009、ISO-001 | 需要 A/B 双家庭与素材 |
| HC-002～034 | HC-001 | 探针与词表基线 |
| CHAT-002～017 | CHAT-001 | 对话链路可用 |
| SHOP-001～006 | CHAT-008（有菜单） | 需要 $A_MENU |
| REM-002～009 | REM-001 | 需要提醒记录 |
| PUSH-002～012 | PUSH-001、PUSH-003 | 需要预排 |
| ADM-002～015 | ADM-001 | 需要管理端令牌 |
| PTS-002～009 | PTS-001 | 需要积分账户 |
| CMP-006/007 | CMP-001、CHAT-008 | 需要卡片与证据链 |
| NFR-001/003/004 | CHAT-006、PUSH-003、HC-033 | 需要可采样数据 |

### 3.3 可跳过条件（满足即记 SKIP/BLOCKED，禁止记 PASS）

| 条件 | 影响用例 | 记录方式 |
| --- | --- | --- |
| 无 E3 真机 | CHAT-*、UI 真机项、PUSH-009/010/011、REM-004 | BLOCKED（附原因） |
| `SUBSCRIBE_TEMPLATE_ID` 为空 | PUSH-006/009/010/011、REM-004 | BLOCKED（订阅部分） |
| 管理端未部署 | ADM-*、AUTH-004、CMP-005 的开关操作 | BLOCKED |
| 无故障注入手段 | AUTH-010、HC-022 部分、DEG-004/005 | SKIP（注明子项） |
| 无 LLM 夹具 | HC-026、NUT-010、DEG-001/002/003/009 | SKIP |
| 无缓存层 | ISO-008 | SKIP（注明"未启用缓存"） |
| 无监控/账单数据 | NFR-002/003/005 | SKIP 或"有条件" |
| 需要破坏性操作（reset-business、变异） | ADM-011、ISO-011 | 仅在测试环境执行，生产禁做 |

### 3.4 单条用例执行流程（固定 6 步）

1. **读**：读用例的"前置数据"与"可跳过条件"，确认环境满足。
2. **备**：按前置数据执行 SQL/建夹具，记录执行前快照（行数、关键字段）。
3. **行**：严格按"操作步骤"顺序执行，命令原样复制；页面操作记录页面栈与参数。
4. **断**：逐条比对"预期结果"，状态码、字段名、文案逐字核对；不一致时保留原始响应。
5. **清**：执行"清理动作"，确认环境恢复（必要时再查一次行数）。
6. **记**：按 §3.6 记录结果，附证据编号。

### 3.5 证据留存要求

| 类型 | 要求 | 命名 |
| --- | --- | --- |
| HTTP 响应 | 完整 `-i` 输出（状态行+头+体），禁止只截图 body | `EV-<用例号>-<序号>.txt` |
| 数据库 | SQL 语句 + 结果表格截图（含时间戳） | `EV-<用例号>-db<序号>.png` |
| 页面 | 全屏截图，包含顶部标题与底部 tabBar | `EV-<用例号>-ui<序号>.png` |
| 事件流 | 原始事件 JSON（含 timestamp） | `EV-<用例号>-events.json` |
| 日志 | 按 trace_id 检索结果，敏感值打码 | `EV-<用例号>-log.txt` |
| 探针 | 探针完整 stdout | `EV-<用例号>-probe.json` |

硬性要求：
- 断言"不含敏感字段"的用例，必须提交**证明不含**的证据（grep 0 命中也要截图）。
- 断言"幂等/不重复"的用例，必须提交执行前后行数/条数对照。
- 证据内不得出现真实密钥、完整 token、真实用户健康数据。

### 3.6 结果记录格式（每条一行）

必填字段：

| 字段 | 取值 |
| --- | --- |
| case_id | TC-XXX-NNN |
| status | PASS / FAIL / BLOCKED / SKIP / NOTRUN |
| env | E1 / E2 / E3（可组合） |
| version | 提交号或部署版本 |
| executed_at | ISO 时间（Asia/Shanghai） |
| executor | 执行人/执行 AI 标识 |
| actual | 实际结果摘要（与预期不同的点逐条写） |
| evidence | 证据文件编号列表 |
| defect_id | 失败时关联缺陷号（无则空） |
| note | 备注（依赖、跳过原因、环境限制） |

CSV 记录模板（可直接用 cases.csv 增加 5 列）：

```csv
case_id,status,env,version,executed_at,executor,actual,evidence,defect_id,note
TC-AUTH-001,PASS,E3,v7.0-abc1234,2026-12-27T10:12:33+08:00,qa-ai-01,expires_in=900；payload 仅 openid/iat/exp,EV-AUTH-001-1.json;EV-AUTH-001-2.txt,,无
TC-PUSH-009,FAIL,E3,v7.0-abc1234,2026-12-27T21:35:10+08:00,qa-ai-01,"deep_link 无 menu_id，view=category 而非 tab=shopping",EV-PUSH-009-1.txt,D-003,PUSH 深链缺陷
```

汇总统计必须给出：总数、PASS/FAIL/BLOCKED/SKIP/NOTRUN 各多少、按模块与优先级交叉统计、S0/S1 缺陷清单。

### 3.7 缺陷分级与缺陷单模板

| 级别 | 定义 | 例子 |
| --- | --- | --- |
| S0 阻断 | 硬约束失效、跨家庭泄露、生产默认口令可用 | 过敏原未拦截；A 能读 B 菜单；Admin@123456 可登生产 |
| S1 严重 | 合规文案缺失/截断、关键链路不可用、fail-closed 失效 | 推送免责被截断；注销不生效；校验异常仍出餐 |
| S2 一般 | 状态码/文案不符、分页参数、边界行为 | FAMILY_FULL 返 403 而非 409 |
| S3 轻微 | 措辞、样式、非关键字段缺失 | 空态文案不统一 |

缺陷单必填：标题、级别、用例号、环境与版本、复现步骤（可复制命令）、期望/实际、证据、影响面、初步归因（产品/实现/用例/环境）。

### 3.8 通过判定总则（四要素缺一不可）

1. 断言成立（逐条比对，不能"大部分符合"）；
2. 证据可查（文件编号 + 关键字段值）；
3. 环境与版本已记录；
4. 清理已完成（不污染后续用例）。

**禁止**：把"环境不可用"记成 FAIL；把"需要研发配合"记成 PASS；把"接口 200"当作业务通过；用"应该""基本"结论收尾。

### 3.9 常见执行陷阱

| 陷阱 | 后果 | 规避 |
| --- | --- | --- |
| 令牌 15 分钟过期 | 中途 401，误判为缺陷 | 每阶段重签；401 先查 exp |
| 用 UTC 理解时间 | 跨日用例结论错 | 一律按 +08:00 展示与判断 |
| 请求带 `family_id` 期望生效 | 误判隔离失败 | family_id 只能由服务端解析 |
| 用调味料（kind=seasoning）验证过敏原 | 假通过/假失败 | 夹具一律 kind=main（硬校验跳过调味料，D-07） |
| 直接改 `DBinit` 期望生效 | 环境无变化 | 已上云环境走 `cloudbase/migrations` |
| 本地 HTTP 跑对话 | 返回 AI_CHANNEL_NOT_ALLOWED | 对话类用 E3 |
| 在 main 上做变异验证 | 污染发布分支 | 只用临时分支/副本 |
| 忘记清理 `points_transactions` | 后续对账用例差异 | 按 §2.4 倒序清理 |

## 4 内联上下文（执行时不必再查其他文档）

### 4.1 接口清单与字段要点

| 方法 | 路径 | 鉴权 | 请求要点 | 成功响应关键字段 | 主要错误码 | 主要用例 |
| --- | --- | --- | --- | --- | --- | --- |
| POST | /v1/family/bootstrap | JWT（家庭校验前放行） | body 可空；可带 family_code / invite_qr_token（推荐关系） | {ok:true, family_id, family_code:'JT-XXXXXX', existed:bool} | BOOTSTRAP_FAILED(500) | AUTH-006/009/010/011 |
| GET | /v1/menu/:menu_id | JWT + family_id | 路径参数 menu_id=recommendation_logs.id | {id, served_date, meal_type, dishes[], nutrition_report, validation_report, rec_id, nutrition_summary} | MENU_NOT_FOUND(404), DB_ERROR(500) | CHAT-008/009/017, ISO-001 |
| GET | /v1/menu/:menu_id/shopping-list | JWT + family_id | query view=dish\|category（默认 dish） | {menu_id, view, items[{key,name,category,amount_g,amount_text,unit,dishes[],dish_count,pending}], missing_dishes[], checks{}, version:'1.1'} | MENU_NOT_FOUND(404) | SHOP-001~006 |
| POST | /v1/menu/:menu_id/shopping-list/check | JWT + family_id | body {item_key, checked} | {ok:true, menu_id, item_key, checked} | INVALID_ITEM_KEY(400), MENU_NOT_FOUND(404) | SHOP-003 |
| GET | /v1/menus | JWT + family_id | query days=1..31（默认 7，上限 31） | {days, from_date, items[{id,rec_id,served_date,meal_type,dishes,nutrition_summary}]} | — | REC-001, ISO-004 |
| GET | /v1/plan/tomorrow | JWT + family_id | query date=YYYY-MM-DD（默认明日） | {serve_date, status:'confirmed'\|'empty', menus[{id,serve_date,meal_type,dishes,status,change_flag}]} | — | PUSH-001, PUSH-003 |
| GET | /v1/profile/family | JWT + family_id | 无参 | {family{id,family_name,member_limit,settings}, members[{id,alias,role,profile_visible,...,profile}], rules{version,hard_check_items[]}, region} | PROFILE_NOT_FOUND(404) | AUTH-002/004/005, CMP-012 |
| PUT | /v1/profile/member/:member_id | JWT + family_id | body 白名单字段：alias/gender/birth_year/height_cm/weight_kg/birth_place/native_place/residence_city/region_code/region_source/staple_pref/profile_visible/profile | {ok:true, profile_version} | MEMBER_NOT_FOUND(404), CONTENT_RISKY(400), DB_ERROR(500) | ISO-002, NUT-008, CMP-012 |
| POST | /v1/profile/correct | JWT + family_id | body {fact_id, correction, member_id?} | {ok:true, fact_id, version} | INVALID_FACT(400) | CMP-012, CHAT-003 |
| POST | /v1/profile/rules/correct | JWT + family_id | body {item_key:'CODE\|member_id' 或 id, action:'revoke'\|'to_preference', reason} | {ok:true, action, item_key, version, effective_at} | INVALID_PARAMS(400), CONTENT_RISKY(400), RULES_NOT_FOUND(404), ITEM_NOT_FOUND(404) | CMP-012/013, CHAT-008 |
| GET | /v1/followups | JWT + family_id | 无参 | {items[{id,task_type,due_at,status,health_fact_id}]} | — | REC-003, UI-006 |
| POST | /v1/followups/:id/respond | JWT + family_id | body {result:'done'\|'skip'} | {ok:true, status:'done'\|'skipped'} | FOLLOWUP_NOT_FOUND(404), DB_ERROR(500) | REC-007 |
| GET | /v1/reminders | JWT + family_id | 无参（仅 status=active） | {items[{id,task_type,title,cycle,time_points[],next_due_at,status,member_id}]} | — | REM-001~009 |
| POST | /v1/reminders | JWT + family_id | body {task_type, member_id, cycle:'daily'\|'weekly'\|'monthly'\|'quarterly'\|'once'\|'custom_days', time_points['HH:MM'], cycle_days?, dose_note?, guardian_member_id?, escalation?} | {ok:true, task_id, next_due_at, status:'active'} | INVALID_PARAMS(400), MEMBER_NOT_FOUND(400), DB_ERROR(500) | REM-001/002/003 |
| PUT | /v1/reminders/:id | JWT + family_id | body 可改 title/task_type/cycle/time_points/dose_note/status/guardian_member_id/escalation | {ok:true, id} | REMINDER_NOT_FOUND(404), MEMBER_NOT_FOUND(400) | REM-009 |
| POST | /v1/reminders/:id/record | JWT + family_id | body {result:'done'\|'missed'} | {ok:true, next_due_at, fact_id} | REMINDER_NOT_FOUND(404) | REM-005 |
| POST | /v1/reminders/:id/skip | JWT + family_id | 无 body | {ok:true, status:'skipped', next_due_at} | REMINDER_NOT_FOUND(404) | REM-009 |
| GET | /v1/reminders/records | JWT + family_id | 无参（最近 50 条） | {items[reminder_records]} | — | REM-005/006 |
| GET | /v1/push-settings | JWT + family_id | 无参 | {enabled, push_time, items[], template_id, subscribed_count} | — | PUSH-004/005/006 |
| PUT | /v1/push-settings | JWT + family_id | body {enabled?, push_time?（20:00–23:00）} | {ok:true, enabled, push_time} | INVALID_PUSH_TIME(400), DB_ERROR(500) | PUSH-004 |
| POST | /v1/push-subscribe | JWT + family_id | body {accepted:true\|false} | {ok:true, credited:1, subscribed_count} | NO_TEMPLATE(500) | PUSH-005/006 |
| POST | /v1/family/invite | JWT + family_id | 无 body | {ok:true, qr_token:'QR'+10, expire_at(+7d)} | — | AUTH-012/014 |
| POST | /v1/family/join | JWT（不要求已有家庭） | body {family_code} 或 {qr_token} | {ok:true, request_id, status:'pending', applicant_name} | INVALID_PARAMS(400), ALREADY_IN_FAMILY(409), INVITE_EXPIRED(404), ALREADY_APPLIED(409), FAMILY_FULL(403), DB_ERROR(500) | AUTH-012/014 |
| POST | /v1/family/approve | JWT + owner/admin 角色 | body {request_id, approve:bool} | {ok:true} | FORBIDDEN(403), INVALID_PARAMS(400), REQUEST_NOT_FOUND(404), REQUEST_ALREADY_DECIDED(409), FAMILY_FULL(403), ALREADY_IN_FAMILY(409) | AUTH-012/013, ISO-002 |
| GET | /v1/family/join-requests | JWT + family_id | 无参（pending，最多 20） | {items[{id,applicant_openid,applicant_name,applicant_alias,join_method,status,created_at}]} | — | AUTH-012/013 |
| GET | /v1/family/self-check | JWT + family_id | 无参 | {ok:true, family, rules, points_account, push_subscription, at} | — | ENV-005 |
| POST | /v1/location/resolve | JWT | body {latitude, longitude} | {ok:true, province, city, district, region_code} 或 {ok:false, reason, message} | INVALID_LOCATION(400) | CMP-009 |
| POST | /v1/location/save | JWT + family_id | body {residence_city, region_code, region_source} | {ok:true, ...patch} | MEMBER_NOT_FOUND(404) | CMP-009/014 |
| GET | /v1/settings/privacy | JWT + family_id | 无参 | {profile_visible, consent_version:'1.0', consent_at} | — | CMP-008/011, REM-008 |
| PUT | /v1/settings/privacy | JWT + family_id | body {profile_visible} | {ok:true, consent_version:'1.0'} | — | REM-008 |
| DELETE | /v1/settings/account | JWT + family_id | body {confirm:true} | {ok:true, effective_at(+24h)} | CONFIRM_REQUIRED(400) | CMP-011 |
| GET | /v1/points/summary | JWT + family_id | 无参 | {balance, month_earned, invited_count, transactions[{id,type,amount,balance_after,source,remark,created_at}]} | — | PTS-001~009 |
| GET | /v1/plans/templates | JWT | 无参 | {templates[{template_id,plan_type,core_goal,meal_direction}], milestones[]} | — | CMP-015 |
| GET | /v1/plans | JWT + family_id | 无参 | {items[{...,adherence_days,streak_days,completion_rate,milestone[]}]} | — | CMP-015 |
| POST | /v1/plans | JWT + family_id | body {template_id\|plan_type, member_id, start_date, end_date, goal} | {ok:true, plan{...}} | INVALID_PARAMS(400), MEMBER_NOT_FOUND(400), DB_ERROR(500) | CMP-015 |
| GET | /v1/plans/:id | JWT + family_id | 无参 | {...plan, day_logs[]} | PLAN_NOT_FOUND(404) | CMP-015 |
| PUT | /v1/plans/:id | JWT + family_id | body {goal,start_date,end_date,status,terminated_reason} | {ok:true,id} | PLAN_NOT_FOUND(404) | CMP-015 |
| POST | /v1/plans/:id/log | JWT + family_id | body {log_date, completed_meals[], status} | {ok:true, adherence_days, streak_days, completion_rate, milestone[]} | PLAN_NOT_FOUND(404) | CMP-015 |
| GET | /v1/takeout/search | JWT + family_id | 无参 | {items[], status:'ok'} | FEATURE_DISABLED(404) | CHAT-015, CMP-005 |
| POST | /send-message | forwardedProps.token（网关） | body {threadId, runId, messages[{id,role,content}], tools:[], context:[], state:{}, forwardedProps:{token}} | 事件流：RUN_STARTED / CUSTOM(progress) / TEXT_MESSAGE_START\|CONTENT\|END / CUSTOM(menu_card) / RUN_FINISHED / RUN_ERROR | AI_CHANNEL_NOT_ALLOWED（本地直连模型）、RUN_ERROR{code:'AGENT_BUSY'} | CHAT-001~017, ISO-005/015 |
| POST | /admin/auth/login | 公开 | body {username, password} | {token, expires_in:28800, role, username} | UNAUTHORIZED(401), ACCOUNT_LOCKED(423) | ADM-001/002/003/004 |
| POST | /admin/auth/confirm | ADMIN JWT | body {reason(≥4 字), action} | {code:0,data:{confirm_token, expires_in:300}} | REASON_REQUIRED(400) | ADM-010 |
| GET | /admin/auth/me | ADMIN JWT | 无参 | {code:0,data:{role,username,permissions[]}} | — | ADM-006 |
| GET | /admin/dashboard/summary | ADMIN JWT + 角色 | query range=day\|week\|month | {code:0,data:{range,dau,rec_count,success_rate,p50_ms,p90_ms,push_tasks,reminder_total,reminder_completion_rate,plan_count,points_issued}} | FORBIDDEN(403) | ADM-001/006 |
| GET | /admin/knowledge | ADMIN JWT + 角色 | query type=food\|region\|rule, page, page_size≤100 | {code:0,data:{items,total,page,page_size,type}} | FORBIDDEN(403) | ADM-006/012 |
| POST | /admin/knowledge/publish | ADMIN JWT + 角色 | body {confirm_token, version, reason} | {code:0,data:{version,published:true}} | CONFIRM_REQUIRED(400) | ADM-010/012 |
| GET | /admin/profile | ADMIN JWT + 角色 | 无参 | {code:0,data:{regions[],templates[]}} | FORBIDDEN(403) | ADM-006 |
| PUT | /admin/profile/regions/:code | ADMIN JWT + 角色 | body {payload} | {code:0,data:{ok:true}} | FORBIDDEN(403) | ADM-006 |
| GET | /admin/flags | ADMIN JWT + 角色 | 无参 | {code:0,data:{items[]}} | FORBIDDEN(403) | ADM-006, CMP-005 |
| PUT | /admin/flags/:key | ADMIN JWT + 角色 | body {confirm_token, enabled, gray_rule} | {code:0,data:{ok:true,key}} | CONFIRM_REQUIRED(400), FORBIDDEN(403) | ADM-010/012 |
| GET | /admin/content | ADMIN JWT + 角色 | query page/page_size | {code:0,data:{items[{id,served_date,meal_type,nutrition_report,validation_report,feedback_state,trace_id}],total}} | FORBIDDEN(403) | ADM-006/008 |
| POST | /admin/content/review/:id | ADMIN JWT + 角色 | body {note} | {code:0,data:{ok:true,id}} | FORBIDDEN(403) | ADM-008 |
| GET | /admin/points | ADMIN JWT + 角色 | query family_id, page | {code:0,data:{items[]}} | FORBIDDEN(403) | ADM-006/013 |
| GET | /admin/points/rules | ADMIN JWT + 角色 | 无参 | {code:0,data:{rules{first_family,invite_member,invite_new_user,login,login_daily_cap,login_daily_times}}} | FORBIDDEN(403) | ADM-006 |
| POST | /admin/points/adjust | ADMIN JWT + 角色 | body {confirm_token, family_id, delta, ticket_no, reason} | {code:0,data:{ok:true,delta,balance}} | CONFIRM_REQUIRED(400), PARAMS_REQUIRED(400), ACCOUNT_NOT_FOUND(400), INSUFFICIENT_BALANCE(400) | ADM-010, PTS-006/007 |
| GET | /admin/push | ADMIN JWT + 角色 | 无参 | {code:0,data:{items[push_tasks]}} | FORBIDDEN(403) | ADM-006, PUSH-007/012 |
| POST | /admin/push/retry/:id | ADMIN JWT + 角色 | 无 body | {code:0,data:{ok:true,id,status:'pending'}} | FORBIDDEN(403) | PUSH-007/012 |
| POST | /admin/push/cancel/:id | ADMIN JWT + 角色 | 无 body | {code:0,data:{ok:true,id,status:'cancelled'}} | FORBIDDEN(403) | PUSH-012 |
| GET | /admin/logs | ADMIN JWT + 角色 | query audit=1\|trace_id\|family_id | {code:0,data:{items[]}} | FORBIDDEN(403) | ADM-008/009/013 |
| GET | /admin/tickets | ADMIN JWT + 角色 | 无参 | {code:0,data:{items[]}} | FORBIDDEN(403) | ADM-006 |
| POST | /admin/tickets/create | ADMIN JWT + 角色 | body {family_id, category, priority, content} | {code:0,data:{ok:true,id}} | FAMILY_REQUIRED(400) | ADM-013 |
| POST | /admin/system/reset-business | ADMIN JWT + 仅 super_admin | body {confirm:true, confirm_token} | {code:0,data:{ok:true,reset:[...6 表]}} | FORBIDDEN(403), CONFIRM_REQUIRED(400) | ADM-011 |
| GET | /healthz | 无 | 无参 | {ok:true, service:'agent-runtime', at} | — | AUTH-005, ENV-005 |

> 通用约定：小程序侧成功响应直接是业务对象（`{ok:true,...}` 或字段直出）；admin 侧统一 `{code:0,data:...}`；错误统一 `{code,message}`。

### 4.2 关键对象字段说明

**菜单（GET /v1/menu/:id）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id / rec_id | uuid | 同一值，菜单唯一标识 |
| served_date | date | 供应日期（北京时间） |
| meal_type | enum | breakfast/lunch/dinner/snack |
| dishes[] | array | 菜品：name/role/cooking_method/kcal/ingredients[]/steps[]/duration/difficulty/video_url/video_message |
| dishes[].ingredients[] | array | name/standard_name/kind(main\|seasoning)/amount_g/shop_name/shop_amount_g |
| nutrition_report | object | kcal/protein/fat/carb/sodium/fiber/servings/dish_count/estimate_band/explanation/per_dish[] |
| nutrition_summary | object | 等于 nutrition_report（兼容字段） |
| validation_report | object | valid/violations[]/checked_rules/checked_dishes/nutrition/dedup/portion |

**食材清单项（shopping-list.items[]）**

| 字段 | 说明 |
| --- | --- |
| key | dish 视图 `菜名||食材名`；category 视图为食材名 |
| name / category / category_label | 采购名与采购类别（粮油主食/肉禽蛋/水产海鲜/蔬菜菌菇/奶豆制品/调味干货/其他食材） |
| amount_g | 采购量 = Σ round(用量×1.05) |
| amount_text / unit | 斤（>500 g）/两（>50 g）/克，含括号克数 |
| pending | true 表示用量未知（显示"待定"） |
| dishes[] / dish_count / dishes_display / folded_count | 涉及菜品（最多展示 3 个） |

**提醒（reminders）**：id/task_type/title/cycle/time_points[]/next_due_at/status/member_id/guardian_member_id/escalation。

**推送任务（push_tasks）**：id/family_id/serve_date/scheduled_at/status/retry_count/fail_reason/content{title,summary,meals[],shopping_count,shopping_items[],change_note,ai_flag,disclaimer,deep_link,footnote}。

**积分 summary**：`{balance, month_earned, invited_count, transactions[]}`。

### 4.3 错误码总表

| code | HTTP | 含义 | 执行注意 |
| --- | --- | --- | --- |
| UNAUTHORIZED | 401 | 令牌缺失/无效/过期（小程序与 admin 共用码） | 客户端应触发一次续期重放 |
| FORBIDDEN | 403 | 令牌有效但无家庭（家庭尚未初始化）或角色不足 | 区分 403 与 404 的语义 |
| UNKNOWN_MEMBER | 0.8 | 成员不在快照中（fail-closed 触发点之一） | 拒绝出餐 |
| MENU_NOT_FOUND | 404 | 菜单不存在或不属于本家庭（统一口径，防枚举） | 跨家庭读也返回此码 |
| DB_ERROR | 500 | 数据库读写失败（不返回 SQL 明文） | 记录 trace_id |
| INVALID_ITEM_KEY | 400 | 勾选同步缺 item_key | 前端应传非空 key |
| FEATURE_DISABLED | 404 | 功能开关关闭（外卖占位） | 页面显示「后续推出」 |
| PROFILE_NOT_FOUND | 404 | 家庭不存在 | — |
| MEMBER_NOT_FOUND | 404 | 成员不存在或不属于本家庭 | 跨家庭写返回此码 |
| CONTENT_RISKY | 400 | 内容安全拦截（msgSecCheck） | 不入库、不传模型 |
| INVALID_FACT | 400 | 纠错缺 fact_id | — |
| FOLLOWUP_NOT_FOUND | 404 | 跟进任务不存在 | — |
| INVALID_PARAMS | 400 | 必填参数缺失或不合法 | 逐接口见 §4.1 |
| REMINDER_NOT_FOUND | 404 | 提醒不存在 | — |
| NO_TEMPLATE | 500 | 订阅模板未配置（SUBSCRIBE_TEMPLATE_ID 空） | 推送类用例标受阻 |
| INVALID_PUSH_TIME | 400 | 推送时间越界（仅 20:00–23:00） | 含 23:00 合法、23:01 非法 |
| ALREADY_IN_FAMILY | 409 | 该 openid 已有家庭，不能重复加入 | — |
| INVITE_EXPIRED | 404 | 邀请无效或已过期（契约口径 410） | 差异 D-02 |
| ALREADY_APPLIED | 409 | 已有 pending 申请 | — |
| FAMILY_FULL | 403 | 家庭人数已达上限（8） | 契约口径 409，差异 D-02 |
| REQUEST_NOT_FOUND | 404 | 加入申请不存在 | — |
| REQUEST_ALREADY_DECIDED | 409 | 申请已处理 | — |
| INVALID_LOCATION | 400 | 坐标非法 | — |
| RULES_NOT_FOUND | 404 | 规则集不存在 | — |
| ITEM_NOT_FOUND | 404 | 规则项不存在（item_key 不匹配） | — |
| CONFIRM_REQUIRED | 400 | 高风险操作缺二次确认或 token 失效 | 确认 token 5 分钟 |
| BOOTSTRAP_FAILED | 500 | 建家庭失败 | 应整体回滚 |
| ACCOUNT_LOCKED | 423 | 管理端连续 5 次失败锁定 15 分钟 | — |
| MODULE_NOT_FOUND | 404 | admin 模块名不存在 | — |
| REASON_REQUIRED | 400 | 二次确认理由不足 4 字 | — |
| PARAMS_REQUIRED | 400 | 积分调整缺 family_id/delta/ticket_no/reason | — |
| ACCOUNT_NOT_FOUND | 400 | 积分账户不存在 | — |
| INSUFFICIENT_BALANCE | 400 | 调整后余额为负 | 账户余额约束 balance>=0 |
| FAMILY_REQUIRED | 400 | 建工单缺 family_id | — |
| AGENT_BUSY | 事件内 | Agent 运行异常（RUN_ERROR） | 用户可见「访问人数多」 |
| AI_CHANNEL_NOT_ALLOWED | 网关 | 本地 HTTP 直连模型被平台拒绝 | E1 不能跑对话链 |

### 4.4 状态枚举

| 字段 | 取值 | 说明 |
| --- | --- | --- |
| members.role | owner / admin / member | 家庭角色；仅 owner\|admin 可审批 |
| members.status | active / inactive | 成员状态 |
| join_requests.status | pending / approved / rejected | 加入申请 |
| reminders.status | active / paused / expired / deleted | 提醒状态；GET /v1/reminders 只返回 active |
| reminders.cycle | daily / weekly / monthly / quarterly / once / custom_days | 周期；多时间点生成多个触发 |
| reminder_records.status | pending / done / missed / skipped | 提醒记录 |
| follow_up_tasks.status | pending / done / skipped / unconfirmed / closed | 跟进状态机；attempts≥3 → unconfirmed |
| restrictions.status | active / expired | 临时约束（到期由 constraint-expire 置 expired 并生成回访） |
| short_states.status | active / unconfirmed / resolved | 短期状态（感冒等） |
| health_facts.lifecycle_state | active / superseded / expired | 健康事实 |
| health_events.status | recorded / ignored | 健康事件 |
| menu_preschedules.status | draft / ready / blocked / superseded | 预排；dishes 为空 → blocked |
| push_tasks.status | pending / sent / failed / cancelled | 推送任务；retry_count 上限 1 |
| health_plans.status | draft / active / completed / terminated | 健康计划 |
| plan_day_logs.status | pending / done / partial | 计划日志 |
| points_transactions.type | credit / admin_adjust（实际写入）；报表另映射 debit/spend/refund/expire | 流水类型（不可改删） |
| points_transactions.source | register / login / invite / admin | 发放来源；ref_type 区分 family\|member\|register\|openid |
| diet_rule_sets.completion_state | shell / partial / complete | 规则集完备度 |
| diet_rule_sets.review_status | active / pending_review | 规则集审核 |
| hard_check_items.severity | block / strict / notice | block\|strict 参与拦截；notice 仅提示 |
| admin_users.role | super_admin / ops / finance / content / support / auditor | 6 类角色；auditor 只读 |
| feature_flags.key | takeout_search 等 | 开关；默认关闭 |

### 4.5 24 项硬校验编码表（闭集，不得新增编码）

| 编码 | 类别 | 检查内容 | 判定词表 | severity | 典型触发菜 | 用例 |
| --- | --- | --- | --- | --- | --- | --- |
| ALG-GLUTEN | 过敏原 | 含麸质谷物及制品 | 小麦、面粉、面条、馒头、面包、麸质、酱油 | block | 面粉/面包/酱油类菜 | HC-001/002 |
| ALG-CRUSTACEAN | 过敏原 | 甲壳类及衍生品 | 虾、蟹、虾皮、虾酱 | block | 虾仁/虾皮冬瓜/虾酱空心菜 | HC-001/002/003 |
| ALG-FISH | 过敏原 | 鱼类及制品 | 鱼、鱼露、鱼丸、鲣鱼 | block | 鲈鱼/鱼露拌菜/鱼丸汤 | HC-001/002 |
| ALG-EGG | 过敏原 | 蛋类及制品 | 鸡蛋、蛋清、蛋黄、蛋黄酱 | block | 蒸蛋/蛋黄酱沙拉 | HC-001 |
| ALG-PEANUT | 过敏原 | 花生及制品 | 花生、花生油、花生酱 | block | 花生米/花生油炒时蔬 | HC-001/002 |
| ALG-SOY | 过敏原 | 大豆及制品 | 大豆、黄豆、豆腐、豆浆、酱油、豆豉 | block | 豆腐/豆浆/酱油炒饭 | HC-001/002 |
| ALG-MILK | 过敏原 | 乳及乳制品 | 牛奶、黄油、奶酪、乳清粉、酸奶 | block | 奶油蘑菇汤/乳清粉面包 | HC-001/002/017 |
| ALG-NUT | 过敏原 | 坚果及制品 | 核桃、腰果、杏仁、芝麻酱、坚果 | block | 核桃仁/芝麻酱拌菜 | HC-001/002 |
| REL-HALAL | 宗教 | 清真饮食规范 | 猪肉、猪油、酒精、料酒、白酒、啤酒 | block | 红烧肉/啤酒鸭/料酒蒸鱼 | HC-004 |
| REL-VEGAN | 宗教/信仰 | 纯素 | 鸡肉、牛肉、猪肉、鱼、虾、鸡蛋、牛奶、蜂蜜、动物油 | block | 鸡蛋/牛奶/蜂蜜菜 | HC-005 |
| REL-VEGETARIAN | 宗教/信仰 | 蛋奶素 | 鸡肉、牛肉、猪肉、鱼、虾、动物油、肉汤 | block | 鱼虾/肉类/荤油 | HC-005 |
| DIS-SODIUM | 疾病 | 限钠 | 咸菜、腌、腊肉、火腿、酱菜、泡菜、味精、鸡精、酱油、蚝油、方便面 | strict | 咸菜/腊肉/方便面 | HC-006, NUT-012 |
| DIS-PURINE | 疾病 | 限嘌呤 | 动物内脏、浓肉汤、沙丁鱼、凤尾鱼、啤酒、海鲜、虾皮、虾、三文鱼、火锅汤 | strict | 动物内脏/浓肉汤/沙丁鱼 | HC-007 |
| DIS-SUGAR | 疾病 | 限添加糖与高升糖 | 白糖、红糖、蜂蜜、甜点、含糖饮料、糖浆、蛋糕、奶茶 | strict | 白糖/蛋糕/奶茶 | HC-008 |
| DIS-POTASSIUM | 疾病 | 限钾 | 香蕉、橙汁、土豆、菠菜、菌菇、干果 | strict | 香蕉/土豆/菌菇 | HC-009 |
| DIS-PROTEIN | 疾病 | 限蛋白 | 肥肉、大量豆制品、浓肉汤 | strict | 大量肉类/蛋白粉 | HC-009 |
| DIS-SATFAT | 疾病 | 限饱和脂肪 | 肥肉、五花肉、动物油、黄油、奶油、油炸、椰子油、猪油 | strict | 五花肉/黄油/油炸 | HC-009 |
| MED-WARFARIN | 用药 | 华法林与维生素 K（要求绿叶菜稳定，非禁止） | 绿叶菜突变提示（菠菜/油菜/生菜/西兰花等触发 notice） | notice | 连续两餐绿叶菜差异大 | HC-010 |
| MED-MAOI | 用药 | MAOI 与酪胺 | 奶酪、腌肉、发酵豆制品、红酒 | strict | 陈年奶酪/腌渍鱼 | HC-010 |
| MED-STATIN | 用药 | 他汀与西柚 | 西柚、葡萄柚、柚子 | strict | 西柚汁/西柚沙拉 | HC-010 |
| AGE-INFANT-HONEY | 年龄 | 1 岁内禁蜂蜜 | 蜂蜜 | block | 蜂蜜酸奶/蜂蜜烤翅 | HC-011 |
| AGE-CHOKING | 年龄 | 3 岁以下防窒息 | 整粒坚果、果冻、花生米 | block | 整粒花生/果冻/大块年糕 | HC-012 |
| AGE-PREGNANT-RAW | 人群 | 孕期禁生食高汞鱼 | 生鱼片、生食、酒精、高汞鱼、鲨鱼、旗鱼 | block | 刺身/醉虾/溏心蛋 | HC-013 |
| SAFE-ALCOHOL | 安全 | 酒精限制 | 酒精、料酒、白酒、啤酒、红酒 | block | 啤酒鸭/黄酒鸡/酒酿圆子 | HC-014 |

判定规则（实现口径，执行时按此构造夹具）：

1. 只对 `kind != "seasoning"` 的配料做闭集匹配（调味料不参与，差异 D-07）。
2. `block` 与 `strict` 参与拦截；`notice`（如 MED-WARFARIN）只提示，不拦截。
3. 逐菜 × 逐在场成员 × 逐硬项，命中即记一条 violation，不早停。
4. 任何异常 → `passed=false` + `EVAL_ERROR`（fail-closed）。
5. 编码来源：`diet_rule_sets.hard_check_items`（显式）、`members.profile`（过敏/疾病/用药/宗教推导）、`health_facts`（ALLERGY_*/DISEASE_* 形式）、`restrictions`（RESTRICTION_*）。

### 4.6 页面路由

| 编号 | 页面 | 路由 | 归属 | 覆盖用例 |
| --- | --- | --- | --- | --- |
| P01 | 首启页 | pages/welcome/index | 入口·非 tab | AUTH-009~012, UI-002 |
| P02 | 对话首页 | pages/chat/index | tab0 对话 | CHAT-001~017, PUSH-010 |
| P03 | 记录/跟进中心 | pages/followup/index/index | tab1 记录 | REC-001~010, UI-006 |
| P04 | 家庭档案 | pages/profile/index/index | tab2 档案 | UI-005, CMP-012~015 |
| P06 | 家庭管理 | pages/family/index/index | tab3 家庭 | AUTH-012~014, PTS-001~009 |
| P07 | 提醒中心 | pages/reminder/index/index | 二级 | REM-001~009 |
| P08 | 推送设置 | pages/push-settings/index/index | 二级 | PUSH-004/005 |
| P10 | 菜单详情（含清单页内视图） | pages/menu/detail | 二级 | CHAT-008~011/017, SHOP-001~006, PUSH-009 |
| P12 | 单人餐与外卖 | pages/takeout/index/index | 二级 | CHAT-015, CMP-005 |
| P13 | 设置与隐私 | pages/settings/index/index | 二级 | CMP-008~011 |
| — | 扩展：菜品详情 | pages/dish/index | 扩展路由（不在 10 页口径） | CHAT-017 辅助 |
| — | 扩展：健康计划 | pages/plan/index/index | 扩展路由 | CMP-015 |
| — | 扩展：积分 | pages/points/index | 扩展路由 | PTS-009 |
| — | 扩展：webview | pages/webview/index | 扩展路由（视频外链） | CHAT-017 |

口径：**10 = 4 tab（P02/P03/P04/P06）+ 1 首启（P01）+ 5 二级（P07/P08/P10/P12/P13）**；食材清单不是独立页，是 P10 的 `tab=shopping` 页内视图。

### 4.7 文案基线（断言逐字比对）

| 类别 | 标准文案 | 出现位置 |
| --- | --- | --- |
| 营养免责 | 营养为按配料估算值，误差约 ±20%，不替代医生诊断与处方。 | 菜单卡/详情/统计卡常驻 |
| 推送脚注 | 本内容由 AI 生成，仅供参考；如有疾病、用药、孕期或婴幼儿喂养问题，请遵医嘱。 | 21:30 推送与站内卡片 |
| AI 标识 | AI 生成内容 | 四类载体常驻，不因折叠消失 |
| 敏感人群 | 你或家人属于需谨慎人群，饮食调整请先与医生确认。 | 孕期/婴幼儿/慢病用药 |
| 家庭未初始化 | 家庭尚未初始化 | 403 FORBIDDEN message |
| 登录失效 | 登录已过期，请重新进入小程序 | 401 且续期失败后 |
| 换菜上限 | 已经帮您换了 3 次啦。可以换个口味方向试试：清淡 / 少油 / 高蛋白 / 主食减半，直接告诉我就好。 | 第 4 次换菜 |
| 内容安全 | 我们不讲悄悄话！ | msgSecCheck 拦截前缀 |
| 服务繁忙 | 抱歉目前访问人数多，请稍候重试！ | RUN_ERROR / 生成失败 |
| 外卖占位 | 后续推出 | 外卖入口统一提示 |
| 菜单未就绪 | 菜单尚未就绪，请稍后重试 | 推送落地无菜单时 |
| 进货失败 | 记录保存失败，请稍后再试，或到「记录」页用手写输入/语音记录。 | measurements 写入失败 |
| 推送时间越界 | 推送时间需为 20:00–23:00 | PUT /v1/push-settings |
| 邀请无效 | 邀请无效或已过期 | INVITE_EXPIRED |
| 家庭已满 | 家庭人数已满 | FAMILY_FULL |

### 4.8 Agent 通道事件序列与请求体

```bash
curl -sS -X POST $API/send-message \
  -H 'Content-Type: application/json' -H 'Accept: application/json' \
  -d '{
    "threadId": "t_$A_FAMILY:conv001",
    "runId": "r001",
    "messages": [{"id":"m1","role":"user","content":"今晚三个人吃什么，清淡点"}],
    "tools": [], "context": [], "state": {},
    "forwardedProps": {"token": "'$TOK_A'"}
  }'
```

事件顺序（实现口径）：

1. `RUN_STARTED`
2. `CUSTOM{value:{type:"progress",text:"正在为您配餐…（含硬校验，约数秒）"}}`（仅出餐/换菜时）
3. `TEXT_MESSAGE_START` → `TEXT_MESSAGE_CONTENT`（可多次）→ `TEXT_MESSAGE_END`
4. `CUSTOM{value:{type:"menu_card", rec_id, meal_type, servings, title, summary, dishes[], nutrition_summary, explanation, validation_report}}`（或 `conflict` / `fail_closed` 卡）
5. `RUN_FINISHED`；异常时 `RUN_ERROR{code:"AGENT_BUSY", message:"抱歉目前访问人数过多…"}`

关键点：JWT 通过 `forwardedProps.token` 传入（不是请求头）；`threadId` 决定会话与 checkpointer 归属。

### 4.9 定时任务（7 段）

| 触发器 | cron | 时间 | 行为 |
| --- | --- | --- | --- |
| nightly-preschedule | 30 20 * * * | 20:30 | 生成次日预排（menu_preschedules），不调用模型 |
| nightly-push | 30 21 * * * | 21:30 | 发送次日菜单推送，写 push_tasks，扣减订阅额度 |
| hourly-reminder | 0 * * * * | 每小时 | 扫描到点提醒，30 min 补提醒、2 h 通知监护人/管理员 |
| constraint-expire | */15 * * * * | 每 15 分钟 | 临时约束到期置 expired，生成回访任务 |
| followup-scan | 0 7 * * * | 07:00 | 跟进扫描，attempts≥3 → unconfirmed |
| points-reconcile | 0 2 * * * | 02:00 | 积分对账，差异写 admin_audit_logs（POINTS_MISMATCH），不改余额 |
| push-retry | */5 * * * * | 每 5 分钟 | 失败推送重试 1 次，23:00 后顺延次日 07:00 |

手动触发方式（CloudBase 控制台"云函数测试"或 CLI）：传 `{"task":"<触发器名>"}` 或 `{"TriggerName":"<触发器名>"}`。

## 5 用例全集（208 条）

> 执行顺序见 §3.1；每条用例的字段含义见 §3.4。编号、标题、优先级与旧版《测试用例 V7.0》一致。

### 5.1 登录、首启与家庭（AUTH，17 条 / P0 13）

#### TC-AUTH-001 首次微信静默登录签发 15 分钟 JWT

- 优先级：P0　模块：登录、首启与家庭　依赖：无
- 可跳过条件：需真机或开发者工具；无微信环境则跳过
- 前置数据：
  1. E3 开发者工具/真机，已登录微信；auth 云函数已部署且配置 WISEBITE_JWT_SECRET
  2. openid test_new_001 未出现在 members 表（执行前用 §2.4 清理脚本确认）
- 操作步骤：
  1. 开发者工具 → 右上「清缓存」→「清除数据缓存」→ 重新编译进入小程序首页
  2. 在首页触发一次登录（冷启动自动执行 wx.login + wx.cloud.callFunction({name:'auth'})）
  3. 打开「调试器 → Network」或云函数日志，复制 auth 返回的完整 JSON，存为 EV-AUTH-001-1.json
  4. 解码 token payload：node -e "const t=process.argv[1].split('.')[1];console.log(Buffer.from(t,'base64url').toString())" $TOK_NEW
  5. 用该 token 请求家庭档案：curl -sS -i $API/v1/profile/family -H "Authorization: Bearer $TOK_NEW"
- 预期结果：
  1. auth 返回 code=0、token 非空、expires_in=900、openid_hint 形如 "test_n***"、login_points=0；不含 family_id/role/手机号
  2. payload 仅含 openid/iat/exp 三个业务字段，exp-iat=900，header.alg=HS256
  3. 第 5 步返回 403，body 为 {"code":"FORBIDDEN","message":"家庭尚未初始化"}（已登录但未建档）
  4. 401/403 响应不含家庭、成员、健康字段，不含堆栈
- 通过判定：4 条断言全部成立，且 EV-AUTH-001-1.json 与解码 payload 已留存
- 清理动作：无业务写入；如产生 members 行：DELETE FROM members WHERE openid='test_new_001';
- 证据留存：auth 响应 JSON、token payload 解码结果、/v1/profile/family 的响应头+body
- 备注：若第 5 步返回 200 并带家庭数据，判 S0（身份与家庭绑定错误）。openid_hint 只允许前 6 位+***

#### TC-AUTH-002 JWT 有效期边界（14:59 通过 / 15:01 返回 401）

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-001
- 可跳过条件：无（离线可执行）
- 前置数据：
  1. 家庭 A 已初始化；$TOK_A 可用
  2. 离线签发脚本 /tmp/wb/mint-token.mjs 已就绪（§1.7）
  3. 本机与服务器时钟差 ≤5 s（执行 date -u 与响应 Date 头比对）
- 操作步骤：
  1. 签发剩余 899 秒的令牌：TOK_1459=$(node /tmp/wb/mint-token.mjs test_A_owner 899)
  2. curl -sS -o /tmp/a.json -w '%{http_code}' $API/v1/profile/family -H "Authorization: Bearer $TOK_1459"
  3. 签发已过期 2 秒的令牌：TOK_1501=$(node /tmp/wb/mint-token.mjs test_A_owner -2)
  4. curl -sS -i $API/v1/profile/family -H "Authorization: Bearer $TOK_1501"
  5. 对两次响应分别记录状态码、body、以及 Date 头
- 预期结果：
  1. 第 2 步返回 200，body 含 family/members/rules/region 四个键，members 长度=3（家庭 A）
  2. 第 4 步返回 401，body 精确为 {"code":"UNAUTHORIZED"}，无 message 细节、无堆栈
  3. 401 响应不含 family_id、成员姓名、健康字段
  4. 两次响应耗时差 ≤50 ms（不得用超时伪装拒绝）
- 通过判定：4 条断言全部成立；状态码与 body 原文留存
- 清理动作：无写入
- 证据留存：两次 curl 的完整 -i 输出（含状态行与 Date 头）
- 备注：用 899/−2 秒签发等价于「签发后 14:59 / 15:01」，无需真实等待。禁止把 401 之外的 500 记为通过

#### TC-AUTH-003 篡改签名、伪造 family_id、alg=none 一律拒绝

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-001
- 可跳过条件：无
- 前置数据：
  1. $TOK_A 可用；已知家庭 B 的 $B_FAMILY
  2. node + jsonwebtoken 可用
- 操作步骤：
  1. 用正确密钥签发带伪造家庭声明的令牌并请求：node -e 'const j=require("jsonwebtoken");console.log(j.sign({openid:"test_A_owner",family_id:process.argv[1]},process.env.WISEBITE_JWT_SECRET,{expiresIn:"15m"}))' $B_FAMILY  → 记为 TOK_FORGED，curl $API/v1/menu/$B_MENU -H "Authorization: Bearer $TOK_FORGED"
  2. 改签名任意一位：把 $TOK_A 末位取反后请求 GET /v1/profile/family
  3. 构造 alg=none 空签名令牌：python3 -c "import base64,json;e=lambda d:base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b'=').decode();print(e({'alg':'none','typ':'JWT'})+'.'+e({'openid':'test_A_owner'})+'.')" → 请求 GET /v1/profile/family
  4. 用管理端密钥重签小程序令牌：ADMIN_JWT_SECRET=... 签 {openid:'test_A_owner'} 后请求 GET /v1/profile/family
  5. 逐条记录状态码、body，并检索服务端日志是否有拒绝记录
- 预期结果：
  1. 四种构造全部 401，body 为 {"code":"UNAUTHORIZED"}
  2. 第 1 步不得因为 claim 里写了 $B_FAMILY 就返回 B 的菜单（必须仍是 A 的家庭或 404）
  3. 服务端日志有验签失败记录，且日志中不出现完整 token 字符串
  4. 四次请求均未产生任何数据库写入（对照 §2.7 菜单夹具说明的行数快照）
- 通过判定：4 条全部成立；任一构造返回 2xx 即 S0
- 清理动作：无写入；如第 1 步意外写入，按缺陷处理并执行 §2.4 清理
- 证据留存：四条令牌原文（可截断签名）、四次响应、日志片段
- 备注：family_id 不进 JWT 是本项目安全边界；服务端只用验签后的 openid 反查 members

#### TC-AUTH-004 管理端与小程序端密钥隔离

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-001、TC-ADM-001
- 可跳过条件：管理端未部署则跳过
- 前置数据：
  1. $TOK_A 与 $TOK_ADM 均可用
  2. 已确认 WISEBITE_JWT_SECRET ≠ ADMIN_JWT_SECRET（部署变量页面截图）
- 操作步骤：
  1. 小程序令牌打管理端：curl -sS -i $API/admin/dashboard/summary -H "Authorization: Bearer $TOK_A"
  2. 管理端令牌打小程序接口：curl -sS -i $API/v1/profile/family -H "Authorization: Bearer $TOK_ADM"
  3. 解码两枚令牌的 payload，记录 sub/openid/role 字段
  4. 核对两侧环境变量来源（agent-runtime 与 admin 云函数）
- 预期结果：
  1. 第 1 步 401，body {"code":"UNAUTHORIZED"}；不进入 dashboard 分支
  2. 第 2 步 401，body {"code":"UNAUTHORIZED"}；不返回任何家庭数据
  3. 小程序 token payload 仅 openid；管理端 token payload 含 sub/role/username，二者互不含对方字段
  4. 两个云函数的环境变量截图中两个密钥值不同，且均未出现在代码仓库
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：两次 401 响应、两枚 token 解码结果、环境变量截图（值打码）
- 备注：管理端为独立云函数 admin，鉴权在函数入口完成，不经过 agent-runtime 的 verifyToken

#### TC-AUTH-005 缺失 / 畸形 Authorization 头

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-001
- 可跳过条件：无
- 前置数据：
  1. $API 可达
  2. 已记录 /healthz 基线响应
- 操作步骤：
  1. 不带 Authorization：curl -sS -i $API/v1/profile/family
  2. 空 Bearer：curl -sS -i $API/v1/profile/family -H 'Authorization: Bearer'
  3. 错误方案：curl -sS -i $API/v1/profile/family -H 'Authorization: Basic dGVzdDp0ZXN0'
  4. 随机串：curl -sS -i $API/v1/profile/family -H 'Authorization: Bearer abc.def.ghi'
  5. 公开探针：curl -sS $API/healthz
- 预期结果：
  1. 第 1～4 步全部 401，body 为 {"code":"UNAUTHORIZED"}，无 500
  2. 四次响应均不含家庭成员、健康数据
  3. 第 5 步 200，body 含 ok=true、service=agent-runtime，且不要求鉴权
  4. 四次 401 的响应体字节数一致（不得因不同错误泄露差异）
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：四份响应原文 + /healthz 响应
- 备注：/healthz 在数据路由鉴权中间件之前注册，属预期公开探针；若被 401 拦截记 S2

#### TC-AUTH-006 有效 token 但无家庭记录（bootstrap 自举）

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-001
- 可跳过条件：无
- 前置数据：
  1. 新 openid test_AUTH006 未在 members 表
  2. 已持有该 openid 的有效令牌 $TOK_NEW
- 操作步骤：
  1. 用无家庭令牌请求业务接口：curl -sS -i $API/v1/menu/00000000-0000-4000-8000-000000000999 -H "Authorization: Bearer $TOK_NEW"
  2. 调用 bootstrap：curl -sS -X POST $API/v1/family/bootstrap -H "Authorization: Bearer $TOK_NEW" -H 'Content-Type: application/json' -d '{}'
  3. 记录返回的 family_id 与 family_code
  4. 再用同一令牌请求：curl -sS -i $API/v1/profile/family -H "Authorization: Bearer $TOK_NEW"
  5. 库内核对：SELECT count(*) FROM members WHERE openid='test_AUTH006';
- 预期结果：
  1. 第 1 步 403，body {"code":"FORBIDDEN","message":"家庭尚未初始化"}，不是 500
  2. 第 2 步 200，body 含 ok=true、family_id（uuid）、family_code 形如 JT-XXXXXX、existed=false
  3. 第 4 步 200，返回 1 名 owner 成员；rules.version=1、hard_check_items=[]
  4. 第 5 步 count=1
- 通过判定：4 条全部成立（G-01 自举链路的验收点）
- 清理动作：DELETE FROM diet_rule_sets WHERE family_id=$NEW_FAMILY; DELETE FROM members WHERE openid='test_AUTH006'; DELETE FROM points_transactions WHERE family_id=$NEW_FAMILY; DELETE FROM points_accounts WHERE family_id=$NEW_FAMILY; DELETE FROM families WHERE id=$NEW_FAMILY;
- 证据留存：四步响应原文、family_code、库内行数
- 备注：bootstrap 必须在「验签后、家庭校验前」放行；若第 2 步也返回 403，判 S1（新用户无法建家庭）

#### TC-AUTH-007 静默续期：401 后自动换 token 并重放一次

- 优先级：P1　模块：登录、首启与家庭　依赖：TC-AUTH-001
- 可跳过条件：需真机/开发者工具
- 前置数据：
  1. 前端 utils/api.js 走默认 callFunction 通道
  2. 可用开发者工具把 Storage 里的 token 改为过期值
- 操作步骤：
  1. 开发者工具 → Storage 面板，把 token 改成过期令牌（mint-token.mjs test_A_owner -2）
  2. 进入 P02（pages/chat/index），触发一次业务接口（如切到 P03 记录 tab）
  3. 观察调试器 Network/Console：是否出现一次 auth 云函数调用，随后原请求成功
  4. 核对是否只重放一次（无循环）、页面输入与滚动位置是否保留
- 预期结果：
  1. 客户端在收到 401/UNAUTHORIZED 后调用 app.ensureToken(true) 取新 token，并以新 token 重放原请求 1 次
  2. 原请求最终 200，业务数据正常；仍失败则抛「登录已过期，请重新进入小程序」且不再重试
  3. 页面不跳转、不白屏，输入框内容与滚动位置保持
  4. 重放不产生重复菜单/重复积分（对照 points_transactions 条数与 recommendation_logs 条数）
- 通过判定：4 条全部成立
- 清理动作：如产生新的菜单记录，按 §2.4 清理该 rec_id
- 证据留存：请求时序截图（auth → 原请求 200）、Storage token 前后值（打码）
- 备注：实现见 miniprogram/utils/api.js viaCloud/viaHttp 的 retried 标记

#### TC-AUTH-008 续期失败与断网不死循环

- 优先级：P1　模块：登录、首启与家庭　依赖：TC-AUTH-007
- 可跳过条件：需真机/开发者工具
- 前置数据：
  1. 已把 Storage token 改为过期值
  2. 可断网（开发者工具「模拟断网」或关 WiFi）
- 操作步骤：
  1. 开发者工具选择「离线」后进入 P03，观察提示
  2. 恢复网络，再次点击同一入口
  3. 把 auth 云函数临时置为不可用（或断网状态下强制续期），观察重试次数
  4. 统计 Console 中的 auth 调用次数与弹窗次数
- 预期结果：
  1. 离线时给出可读提示（如「网络不可用，请检查网络后重试」），不出现无限 loading 或白屏
  2. 续期失败提示「登录已过期，请重新进入小程序」，仅出现 1 次，不循环弹窗
  3. 恢复网络后可正常登录；页面停在原页或明确回退 P01（pages/welcome/index），不出现空白页
  4. auth 调用次数 ≤2（首次 + 1 次重试）
- 通过判定：4 条全部成立；出现死循环记 S1
- 清理动作：无写入
- 证据留存：提示截图、Console 调用次数截图
- 备注：与 TC-DEG-008 联动；同一现象只记一条缺陷

#### TC-AUTH-009 首启创建家庭：原子初始化与幂等

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-006
- 可跳过条件：无
- 前置数据：
  1. 新 openid test_AUTH009 无 members 记录
  2. 可查库（E2）或用 /v1/profile/family、/v1/points/summary 间接核对
- 操作步骤：
  1. 用 $TOK_NEW 调 POST $API/v1/family/bootstrap 建家庭，记录 family_id、family_code
  2. 库内核对四件事：SELECT * FROM members WHERE family_id=$NEW_FAMILY; SELECT version,hard_check_items FROM diet_rule_sets WHERE family_id=$NEW_FAMILY; SELECT settings FROM families WHERE id=$NEW_FAMILY; SELECT balance FROM points_accounts WHERE family_id=$NEW_FAMILY;
  3. 重复提交同一 bootstrap（连发 2 次，可并发：两次 curl 后台并行）
  4. 核对 members 行数与返回的 family_id 是否一致
  5. 前端路径复核：P01（pages/welcome/index）点「创建家庭」后是否 reLaunch 到 P02
- 预期结果：
  1. 首次返回 ok=true、family_id 为 uuid、family_code 形如 JT-XXXXXX、existed=false
  2. members 恰 1 行且 role=owner、status=active；diet_rule_sets 恰 1 行 version=1 且 hard_check_items=[]；families.settings 含 push 默认配置（push_time=21:30 或空=默认 21:30）；points_accounts 余额 100（bootstrap_family +100）
  3. 重复/并发提交返回同一 family_id 且 existed=true，members 行数仍为 1，不出现第 2 个 owner
  4. 全程无 500；并发失败方重试后也返回 existed=true
- 通过判定：4 条全部成立（重复提交幂等是硬要求）
- 清理动作：按 TC-AUTH-006 清理顺序删除该家庭全部数据（含 diet_rule_sets / points_*）
- 证据留存：两次响应、5 条 SQL 结果、P02 落地页截图
- 备注：初始化只在 bootstrap_family 函数事务内完成；bootstrap 之外不得再建家庭

#### TC-AUTH-010 创建家庭中途失败整体回滚

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-009
- 可跳过条件：需研发配合注入故障，否则跳过
- 前置数据：
  1. E2 可注入故障（diet_rule_sets 插入失败或超时）
  2. 新 openid test_AUTH010
- 操作步骤：
  1. 注入故障：临时撤销 agent-runtime 服务账号对 diet_rule_sets 的 INSERT 权限（或让该表加约束使插入失败）
  2. 调 POST /v1/family/bootstrap，记录状态码与 body
  3. 库内核对：families / members / diet_rule_sets / points_accounts 是否残留该 openid 数据
  4. 移除故障后再次 bootstrap
- 预期结果：
  1. 失败时返回 500 且 code=BOOTSTRAP_FAILED（或等价可读错误），body 不暴露 SQL 明文
  2. 四张表均无该家庭残留（无半初始化家庭）
  3. 移除故障后重试成功，family_id 为新生成 uuid，members 1 行、rules 1 行
  4. 前端停留 P01 并提示可重试，不跳 P02（开发者工具复现）
- 通过判定：4 条全部成立；出现半初始化（有 families 无 members）即 S0
- 清理动作：删除该 openid 相关全部残留（§2.4 顺序）
- 证据留存：失败响应、四表 count 截图、重试成功响应
- 备注：bootstrap_family 为 plpgsql begin/exception 块，正常应整体回滚；若未回滚记 S0

#### TC-AUTH-011 二次登录幂等与并发首登

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-009
- 可跳过条件：无
- 前置数据：
  1. 已有家庭 A（openid test_A_owner）
  2. 可并发发起请求
- 操作步骤：
  1. 第二次调用 bootstrap：curl -sS -X POST $API/v1/family/bootstrap -H "Authorization: Bearer $TOK_A" -d '{}' -H 'Content-Type: application/json'
  2. 记录 existed 与 family_id
  3. 并发首登：为新 openid test_AUTH011 签发令牌，用 & 并行发起 2 次 bootstrap
  4. 库内核对 SELECT count(DISTINCT family_id) FROM members WHERE openid='test_AUTH011';
- 预期结果：
  1. 第 1 步返回 200、existed=true、family_id=$A_FAMILY，与原家庭一致
  2. 并发场景两个响应返回同一 family_id（或其中一方 existed=true），count(DISTINCT family_id)=1
  3. 不出现 500、不出现两个 owner 行
  4. members 中该 openid 行数=1
- 通过判定：4 条全部成立
- 清理动作：删除 test_AUTH011 家庭数据
- 证据留存：两次响应 JSON、SQL count 结果
- 备注：幂等靠 members(family_id,openid) 唯一约束与 bootstrap_family 的 unique_violation 分支

#### TC-AUTH-012 加入家庭：扫码 / 家庭号申请 → 审批

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-009
- 可跳过条件：需两个微信号或两个 openid
- 前置数据：
  1. 家庭 A 有 owner（test_A_owner）
  2. 新 openid test_AUTH012 未加入任何家庭
  3. 已取得 A 的 family_code
- 操作步骤：
  1. A 生成邀请：curl -sS -X POST $API/v1/family/invite -H "Authorization: Bearer $TOK_A" → 记 qr_token、expire_at
  2. B 提交加入申请：curl -sS -X POST $API/v1/family/join -H "Authorization: Bearer $TOK_B2" -H 'Content-Type: application/json' -d '{"family_code":"JT-XXXXXX"}'
  3. A 查看申请列表：GET $API/v1/family/join-requests -H "Authorization: Bearer $TOK_A"
  4. A 审批通过：POST $API/v1/family/approve -d '{"request_id":"$A_REQ","approve":true}'
  5. B 重新登录后调 GET /v1/profile/family
- 预期结果：
  1. 第 1 步 200，qr_token 形如 QR+10 位，expire_at 为 7 天后 ISO 时间
  2. 第 2 步 200，body 含 request_id、status=pending、applicant_name（openid 脱敏，形如 tes***r012）
  3. 第 3 步 items 中含该 request_id，applicant_alias 非空；不含其他家庭的申请
  4. 第 4 步 200 {ok:true}；库内 join_requests.status=approved 且 decided_at 非空，members 新增 1 行 role=member
  5. 第 5 步 200，members 长度 +1
- 通过判定：5 条全部成立（第 5 条允许延后到 B 登录后验证）
- 清理动作：DELETE FROM join_requests WHERE applicant_openid='test_AUTH012'; DELETE FROM members WHERE openid='test_AUTH012'; 如需回滚 A 的邀请：UPDATE families SET invite_qr_token=NULL,qr_expire_at=NULL WHERE id=$A_FAMILY;
- 证据留存：邀请/申请/审批三段响应、join_requests 行、members 行
- 备注：审批通过会给邀请人 +100（points.awardInviteMember），清理时注意流水不可删，只能作废家庭

#### TC-AUTH-013 非管理员无审批权限

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-012
- 可跳过条件：无
- 前置数据：
  1. 家庭 A 中存在 owner 与普通成员两种角色
  2. 已知一个 pending 的 $A_REQ
- 操作步骤：
  1. 用普通成员令牌（test_A_mom）调 POST $API/v1/family/approve -d '{"request_id":"'$A_REQ'","approve":true}'
  2. 记录状态码与 body
  3. 库内核对 join_requests.status 与 members 行数是否变化
  4. 用普通成员令牌调 GET /v1/family/join-requests，确认是否可见（契约要求管理员可见）
- 预期结果：
  1. 第 1 步 403，code=FORBIDDEN，message=「仅家庭管理员可审批」
  2. join_requests.status 仍为 pending，members 未新增
  3. 第 4 步按契约应为 403（当前实现未按角色过滤，若返回 200 记 S2 并登记 D-05）
  4. 拒绝后无 500，无部分写入
- 通过判定：第 1～2 条必须成立；第 3 条按缺陷登记不算用例失败
- 清理动作：无需清理（无写入）
- 证据留存：403 响应、审批前后 join_requests 与 members 行数
- 备注：当前实现 /v1/family/join-requests 无角色校验，仅按 family_id 过滤

#### TC-AUTH-014 成员上限 8、邀请过期与家庭已满

- 优先级：P1　模块：登录、首启与家庭　依赖：TC-AUTH-012
- 可跳过条件：需构造 8 人家庭；无法构造则跳过
- 前置数据：
  1. 家庭 A 已满 8 名成员（§2.6 夹具脚本）
  2. 另备一个已过期 qr_token 与一个已被使用的 qr_token
- 操作步骤：
  1. 第 9 人提交加入：POST /v1/family/join -d '{"family_code":"<A_code>"}'
  2. 用过期 token 加入：POST /v1/family/join -d '{"qr_token":"<已过期token>"}'
  3. 用已使用/无效 token 加入：POST /v1/family/join -d '{"qr_token":"QR0000000000"}'
  4. 记录三次状态码与 code，并核对 members 行数是否仍为 8
- 预期结果：
  1. 已满：状态码按契约 409、code=FAMILY_FULL；当前实现为 403 + FAMILY_FULL（差异 D-02，语义断言必须成立）
  2. 过期：按契约 410 + INVITE_EXPIRED；当前实现 404 + INVITE_EXPIRED（差异 D-02）
  3. 无效 token：404 + INVITE_EXPIRED，message=「邀请无效或已过期」
  4. 三次均未写入 members 与 join_requests
- 通过判定：三条语义断言（code 与 message）全部成立；状态码不一致按 S2 缺陷单独登记，不改变本用例通过结论
- 清理动作：删除 §2.6 夹具的 5 名测试成员及其 join_requests
- 证据留存：三次响应原文、members count
- 备注：当前实现 FAMILY_FULL 返回 403、INVITE_EXPIRED 返回 404，与旧用例的 409/410 不一致，执行时以 code 为准并登记差异

#### TC-AUTH-015 在场成员变更即时影响份量、硬项与拆菜范围

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-009、TC-HC-001
- 可跳过条件：需真机或 Agent 通道
- 前置数据：
  1. 家庭 A 三人：老张（花生过敏）、小雨（甲壳类过敏）、李梅（高血压）
  2. Agent 通道可用（/send-message）
- 操作步骤：
  1. 只带老张+李梅在场，发一条出餐请求（在场成员通过前端 P02 成员选择器设置，或直接 POST /send-message，见 §4.8）
  2. 记录返回菜单的 servings、validation_report.violations、菜品数
  3. 把小雨加入在场，重发同一请求
  4. 对比两次的 servings、违规编码与菜品清单
- 预期结果：
  1. 第一次 servings=2，violations 中不出现 ALG-CRUSTACEAN（该成员不在场）
  2. 第二次 servings=3，且若候选含虾类则出现 ALG-CRUSTACEAN 拦截或拆菜标注
  3. 缺席成员档案未被修改（members.updated_at 不变）
  4. 两次均返回 rec_id，可分别用 GET /v1/menu/:id 复现
- 通过判定：4 条全部成立；第 3 条用 SQL 前后比对 updated_at
- 清理动作：删除两次生成的 recommendation_logs 行
- 证据留存：两次菜单 JSON 的 servings/violations、members.updated_at 前后值
- 备注：在场成员决定 hard_check 的 members 集合；不在场成员不得参与当餐判定

#### TC-AUTH-016 多设备 / 多身份不串数据

- 优先级：P1　模块：登录、首启与家庭　依赖：TC-AUTH-001
- 可跳过条件：需两个微信号与两台设备；否则跳过
- 前置数据：
  1. 两个微信号分别属于家庭 A、家庭 B
  2. 同一微信号可在两台设备登录（或多开模拟器）
- 操作步骤：
  1. 设备 1、设备 2 用同一微信号（A）交替登录，各请求 GET /v1/menus?days=7
  2. 设备 3 用 B 微信号登录，请求同一接口
  3. 交叉核对三次返回的 rec_id 集合与 family_id
- 预期结果：
  1. 设备 1、2 返回完全相同的列表（同一家庭）
  2. 设备 3 的列表与 A 无交集，rec_id 均属 B
  3. 任一端重新登录不影响另一端在有效期内的请求
  4. 三次响应均不含对方家庭的成员姓名
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：三份列表响应（rec_id 集合）、family_id 对照
- 备注：隔离靠服务端按 openid 反查 family_id，不依赖设备

#### TC-AUTH-017 日志与埋点不泄露凭证

- 优先级：P0　模块：登录、首启与家庭　依赖：TC-AUTH-001
- 可跳过条件：无
- 前置数据：
  1. 可读取 agent-runtime 与 auth 云函数日志（控制台日志检索）
  2. 已完成一次登录、一次续期、一次失败登录
- 操作步骤：
  1. 在日志检索页面按 trace_id 或时间窗导出最近 30 分钟日志
  2. 搜索关键词：eyJ、WISEBITE_JWT_SECRET、ADMIN_JWT_SECRET、CLOUDBASE_APIKEY、OPENAI_API_KEY、完整 openid
  3. 检查失败登录记录是否含密码明文
  4. 检查埋点/自定义事件字段是否含手机号或健康数值
- 预期结果：
  1. 日志中完整 JWT 出现 0 次（只允许 token 前缀或长度）
  2. 四类密钥明文出现 0 次
  3. 失败登录只记录原因与次数，无密码字段
  4. openid 仅以脱敏形式出现（前 3 后 4 或哈希）
- 通过判定：4 条全部成立；任一密钥明文出现即 S0
- 清理动作：无写入
- 证据留存：检索结果截图（命中 0 条也要截图）、日志样本片段
- 备注：安全审计口径：可记录 trace_id、脱敏 openid、错误码，不可记录凭证与健康原文

### 5.2 页面与路由（UI，9 条 / P0 5）

#### TC-UI-001 运行态页面与 tabBar 与基线一致

- 优先级：P0　模块：页面与路由　依赖：TC-AUTH-001
- 可跳过条件：需开发者工具/真机
- 前置数据：
  1. 已登录且有家庭（$TOK_A 对应微信号）
  2. 仓库 app.json 可读
- 操作步骤：
  1. 逐页用编译模式打开：pages/welcome/index、pages/chat/index、pages/followup/index/index、pages/profile/index/index、pages/family/index/index、pages/reminder/index/index、pages/push-settings/index/index、pages/menu/detail（带 menu_id）、pages/takeout/index/index、pages/settings/index/index
  2. 检查底部 tabBar 项数与文案顺序
  3. 在 P10 追加参数 tab=shopping，确认页面栈仍为 pages/menu/detail
  4. 用 cat miniprogram/app.json 核对注册页数与 tabBar.list
- 预期结果：
  1. 10 个口径页均可路由，无 404、无空白页（P10 需带 menu_id 参数）
  2. tabBar 恰 4 项，文案顺序为 对话/记录/档案/家庭，图标在上文字在下，custom=true
  3. tab=shopping 时仍在 pages/menu/detail，页面栈长度不变，不存在独立 shopping 路由
  4. app.json 含 14 个注册页：上述 10 个 + pages/dish/index、pages/webview/index、pages/plan/index/index、pages/points/index（差异 D-01，属扩展路由，不判失败）
- 通过判定：前 3 条必须成立；第 4 条按「包含关系」判定：10 个口径页必须全部注册，额外 4 个扩展页不作为失败项
- 清理动作：无写入
- 证据留存：10 页截图、tabBar 截图、app.json 页面数组截图
- 备注：当前仓库已扩展 4 个页面（dish/webview/plan/points），与旧版「恰好 10 页」的断言不同，见 D-01

#### TC-UI-002 首启页仅两个动作且不可绕过

- 优先级：P0　模块：页面与路由　依赖：TC-AUTH-001
- 可跳过条件：需新 openid；可用清除缓存代替
- 前置数据：
  1. 清缓存（开发者工具「清除数据缓存」）或使用新 openid
  2. 无家庭记录
- 操作步骤：
  1. 冷启动进入 P01（pages/welcome/index），观察主操作与协议入口
  2. 用深链直接打开 P02：编译模式启动页面 pages/chat/index
  3. 分享/扫码进入 P10：启动页面 pages/menu/detail?menu_id=$A_MENU
  4. 清缓存后重启，再次进入
- 预期结果：
  1. P01 只有「创建家庭」「加入家庭」两个主按钮 + 协议/隐私入口；无输入框、无问卷、无健康采集
  2. 深链进 P02 时 onLoad 检测无家庭，自动 reLaunch/redirect 回 P01，不停留空白
  3. 深链进 P10 同样被拦回 P01，不渲染他人菜单
  4. 清缓存/重装后仍停留 P01
- 通过判定：4 条全部成立；第 3 条若渲染出菜单内容即 S0
- 清理动作：无写入
- 证据留存：P01 截图、两次深链落地截图、Console 路由日志
- 备注：首启门禁是家庭隔离的第一道闸；后端仍有 401/403 兜底

#### TC-UI-003 4 tab 切换、悬浮导航与返回栈

- 优先级：P1　模块：页面与路由　依赖：TC-UI-001
- 可跳过条件：需已登录
- 前置数据：
  1. 四个 tab 均有数据（提醒 ≥1、跟进 ≥1、菜单 ≥1）
- 操作步骤：
  1. 依次点击 4 个 tab 并来回切换 3 轮，观察骨架与闪烁
  2. 在 P02 上滑对话列表，观察输入区与 tabBar 是否跟随滚动
  3. P02 → P07（提醒）→ 返回；P02 → P10 → tab=shopping → 逐级返回
  4. 记录每一级的页面栈（调试器 AppData 或 getCurrentPages）
- 预期结果：
  1. 切换不白屏、不重复整体骨架（允许局部 loading）；tab 高亮与文案正确
  2. 输入区与 tabBar 悬浮固定，不随内容滚动消失
  3. 返回栈符合父子关系：P07→P02/P04、P10→P02/P03、P08→P07/P13
  4. 返回后列表滚动位置与已加载数据保留
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：每级页面栈截图、滚动 t=0 与 t=3s 的对比截图
- 备注：自定义 tabBar（custom:true）需检查高亮态是否随页面同步

#### TC-UI-004 食材清单为 P10 页内视图

- 优先级：P0　模块：页面与路由　依赖：TC-SHOP-001
- 可跳过条件：需一份已校验菜单
- 前置数据：
  1. $A_MENU 存在且 dishes 非空
  2. 已登录 A
- 操作步骤：
  1. 从菜单卡点击「食材清单」入口
  2. 在调试器检查当前页面路由与参数（应为 pages/menu/detail?menu_id=...&tab=shopping）
  3. 点击视图切换，在 view=dish 与 view=category 间来回切 2 次
  4. 返回上一级，确认回到菜品详情视图
- 预期结果：
  1. 停留在 P10，清单为页内视图，URL 含 tab=shopping
  2. 不存在 pages/shopping 之类独立路由；页面栈深度不增加
  3. 两种视图均可渲染，切换后勾选状态与滚动位置保持
  4. 返回后回到 P10 菜品详情，不回到对话列表
- 通过判定：4 条全部成立
- 清理动作：无写入（勾选操作另见 TC-SHOP-003）
- 证据留存：两次视图截图、页面路由与栈截图
- 备注：清单双视图由 /v1/menu/:id/shopping-list?view=dish|category 提供

#### TC-UI-005 档案单页两段与滚动位置

- 优先级：P1　模块：页面与路由　依赖：TC-UI-001
- 可跳过条件：需 P04 有数据
- 前置数据：
  1. P04 有成员、指标、硬项、测量记录（§2.6）
- 操作步骤：
  1. P04 概览段滚动到中部，切到「健康与测量」段，再切回
  2. 在任一段修改一条硬项（见 TC-CMP-012），返回概览段
  3. 在测量记录上执行删除，观察二次确认；点取消
  4. 再执行删除并确认
- 预期结果：
  1. 单页内分段切换，不跳新页面；切回后滚动位置按契约保持或回段首（需一致，不得跳动到页面顶部）
  2. 两段均可发起硬项纠错，纠错后概览段文案同步更新并留痕
  3. 删除测量弹出二次确认；取消后记录仍在（count 不变）
  4. 确认删除后记录消失，列表与统计同源更新
- 通过判定：4 条全部成立
- 清理动作：恢复被修改的硬项与测量记录（§2.3 初始化脚本）
- 证据留存：两段截图、纠错前后对比、删除前后 count
- 备注：测量接口在小程序端走 api 云函数 /v1/measurements（agent-runtime 无此路由）

#### TC-UI-006 记录 tab 与提醒页两页两接口、不混排

- 优先级：P0　模块：页面与路由　依赖：TC-REM-001、TC-REC-003
- 可跳过条件：需同时存在跟进与提醒
- 前置数据：
  1. 家庭 A 有 ≥1 条跟进任务与 ≥1 条到点提醒
- 操作步骤：
  1. 用编译模式打开 P03（pages/followup/index/index），开发者工具 Network 面板记录请求 path 与 query
  2. 用编译模式打开 P07（pages/reminder/index/index），同样记录请求 path
  3. 导出两页列表 id：在 Console 执行 getCurrentPages().pop().data 后复制列表；或直接调接口 curl -sS $API/v1/followups -H "Authorization: Bearer $TOK_A" | jq -r '.items[].id' > /tmp/f.txt 与 curl -sS $API/v1/reminders -H "Authorization: Bearer $TOK_A" | jq -r '.items[].id' > /tmp/r.txt
  4. 比对交集：comm -12 <(sort /tmp/f.txt) <(sort /tmp/r.txt) | wc -l（应为 0）
  5. 检查 P03 是否出现提醒类条目、P07 是否出现跟进类条目（逐条看标题与 task_type）
- 预期结果：
  1. P03 标题为「跟进中心」，列表只含跟进与临时约束到期，请求 /v1/followups
  2. P07 只含到点提醒与漏做，请求 /v1/reminders
  3. 两页任务 id 集合无交集，同一任务不重复展示
  4. 两接口响应中的 family_id 维度数据均属 A
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：两页截图 + 两次请求 URL 与响应
- 备注：跟进 = follow_up_tasks；提醒 = reminders；两表两接口，禁止混排

#### TC-UI-007 四态（加载/空/错误/离线）齐全

- 优先级：P1　模块：页面与路由　依赖：TC-UI-001
- 可跳过条件：需可断网、可造空数据
- 前置数据：
  1. 可断网；有空的测试家庭（F09）
  2. 可让接口返回 500（临时改路由或断库）
- 操作步骤：
  1. 首次进入 P02/P03/P10，记录加载态表现与出现时间
  2. 用 F09 空家庭进入 P03、P10，记录空态文案与下一步动作
  3. 让 /v1/followups 返回 500（临时注入），进入 P03，记录错误态
  4. 断网后进入 P10，记录离线态
- 预期结果：
  1. 加载态有骨架或进度，不空等、不闪白
  2. 空态有明确文案与动作入口（如「去对话」「补档案」），不显示 0 项表格
  3. 错误态有可读文案与「重试」，不显示 code/内部堆栈
  4. 离线态明确提示网络问题，恢复网络后重试可正常加载
- 通过判定：4 条全部成立
- 清理动作：恢复被临时改动的配置（改回后重新部署或刷新）
- 证据留存：四态各 1 张截图、加载耗时记录
- 备注：错误文案不得出现英文错误码；这是合规要求（NFR-10）

#### TC-UI-008 焦点卡片 14 类渲染与动作

- 优先级：P1　模块：页面与路由　依赖：TC-CHAT-008
- 可跳过条件：需能构造 14 类场景；缺失类型跳过并登记
- 前置数据：
  1. 准备 14 类卡片场景：菜单、菜品详情、证据链、确认、追问、冲突、统计、纠错、跟进、提醒/完成、每日推送、家庭审批、外卖占位、降级提示
- 操作步骤：
  1. 逐一触发 14 类卡片（触发方式见 §4.8 事件样本与对应用例）
  2. 点击每类卡片的主按钮，记录动作与跳转
  3. 检查长文本（≥3 名成员、≥8 道菜）下的折行与滚动
  4. 检查不可用按钮的禁用态
- 预期结果：
  1. 14 类均可渲染，关键字段不缺失、不重叠、不截断
  2. 主按钮动作与卡片语义一致（换一桌→新候选；查看做法→P10；食材清单→P10 tab=shopping 等）
  3. 不可用按钮有禁用态与说明，点击无反应且不报错
  4. AI 标识与免责不被卡片折叠或按钮遮挡
- 通过判定：4 条全部成立；缺失的卡片类型记 SKIP 并在报告列明
- 清理动作：无写入（触发的菜单记录按 §2.4 清理）
- 证据留存：14 类卡片截图（命名 EV-UI-008-01..14）、按钮动作记录表
- 备注：卡片类型清单以 PRD 附录 C 为准；缺 1 类不影响其他类判定

#### TC-UI-009 21:30 推送深链直达清单视图

- 优先级：P0　模块：页面与路由　依赖：TC-PUSH-009
- 可跳过条件：订阅模板未配置则跳过（受阻）
- 前置数据：
  1. SUBSCRIBE_TEMPLATE_ID 已配置；真机收到 21:30 推送；$A_MENU 已就绪
- 操作步骤：
  1. 在微信「服务通知」中长按/查看该推送，或从 push_tasks.content.deep_link 读出 page 参数
  2. 点击推送进入小程序，记录落地页与参数
  3. 在落地页确认清单视图是否已展开
  4. 核对推送文案与落点是否一致
- 预期结果：
  1. page 应为 pages/menu/detail?menu_id=<rec_id>&tab=shopping
  2. 落地即 P10 且 tab=shopping 生效，清单数据与 $A_MENU 一致
  3. 若未传 menu_id 或落点为对话页，判失败（Q-08）
  4. 推送文案「点击查看食材清单」与实际落点一致
- 通过判定：4 条全部成立；当前实现 page 为 pages/menu/detail?from=push&view=category（无 menu_id、view 非 tab），预期判 FAIL 并登记 D-03
- 清理动作：无写入
- 证据留存：推送原图、push_tasks.content 截图、落地页 URL 与截图
- 备注：实现位置：cloudfunctions/scheduler/index.js 的 deep_link/page 字段；修复前本用例保持 FAIL，不得写通过

### 5.3 对话与菜单卡（CHAT，17 条 / P0 9）

#### TC-CHAT-001 一句话多条件解析与槽位回显

- 优先级：P0　模块：对话与菜单卡　依赖：TC-AUTH-009
- 可跳过条件：E1 本地模型通道受限（AI_CHANNEL_NOT_ALLOWED）→ 用 E3；不可用则 BLOCKED
- 前置数据：
  1. 家庭 A（3 人，含甲壳类过敏成员）
  2. E3 真机或开发者工具，网络正常
  3. 北京时间 19:00～20:00 之间执行（用于验证餐次推断）
- 操作步骤：
  1. 进入 P02（pages/chat/index），在输入框「说说这顿想吃什么…」输入：今晚三个人，清淡点，女儿感冒，别放虾
  2. 点击发送，抓包记录 /send-message 请求体（threadId、messages、forwardedProps.token）与返回事件流
  3. 记录助手回复文本与菜单卡上的餐次/人数/风格标注
  4. 打开菜单卡「依据」入口，确认「别放虾」进入了硬项/约束列表
- 预期结果：
  1. 请求体 messages[0].role=user，content 与输入完全一致；forwardedProps.token 与客户端 token 一致
  2. 菜单卡标题含「晚餐」「3 人」，并标注按当前时间推断（meal_inferred=true / meal_basis=clock）
  3. reply 中提及感冒与忌虾（或卡片 explanation 中出现）；不出现「今晚」被误判为次日早餐
  4. 若 slam 出虾类候选，validation_report.violations 必含 ALG-CRUSTACEAN（小雨）
- 通过判定：4 条全部成立；第 2、3 条以截图+事件 JSON 为准
- 清理动作：删除本次生成的 recommendation_logs 行；如写入 short_states 也一并删除（§2.4）
- 证据留存：/send-message 请求体（token 打码）、事件流 JSON、菜单卡截图
- 备注：E1 本地直连 HTTP 会返回 AI_CHANNEL_NOT_ALLOWED（平台限制），对话类用例必须在 E3 或小程序 SDK 通道执行

#### TC-CHAT-002 语音转写先确认、单次 ≤60 秒

- 优先级：P0　模块：对话与菜单卡　依赖：TC-CHAT-001
- 可跳过条件：真机麦克风不可用则跳过
- 前置数据：
  1. 真机（非模拟器）；已授权麦克风（scope.record）
  2. 安静环境
- 操作步骤：
  1. 长按说话 10 秒，说「明天早上两个人，简单点」，松手
  2. 查看出现的转写文本是否可编辑；把「两个人」改为「三个人」后点击确认
  3. 观察后续请求体中的文本
  4. 再次长按说话 65 秒，观察是否截断或提示重录
- 预期结果：
  1. 松手后先出可编辑转写，未确认前不发起 /send-message 或对应理解请求
  2. 修改后确认，请求体 content 为修改后的文本（含「三个人」）；槽位人数=3
  3. 超过 60 秒自动截断或提示重录，不产生半句槽位
  4. 取消转写不产生任何请求与记录
- 通过判定：4 条全部成立
- 清理动作：删除本次生成的菜单记录与 short_states/health_facts（如有）
- 证据留存：转写确认页截图、修改前后请求体、65 秒提示截图
- 备注：语音转写由 WechatSI 插件完成（app.json plugins.WechatSI），确认后才进入理解链路

#### TC-CHAT-003 拍照识别进入待确认卡、未确认不入库

- 优先级：P0　模块：对话与菜单卡　依赖：TC-CHAT-001
- 可跳过条件：识别服务不可用则跳过
- 前置数据：
  1. 准备 3 张图片：体检单、血压计读数、食材小票
  2. 家庭 A；可查 health_events/health_facts
- 操作步骤：
  1. P02 点击相机图标（composer-icon）上传血压计读数图
  2. 等待识别，记录置信度标注（低置信是否标黄）
  3. 点「忽略」，查库：SELECT count(*) FROM health_events WHERE family_id=$A_FAMILY AND occurred_at::date=current_date;
  4. 重新上传，手工修正一个字段后点「加入」，再查 health_events/health_facts 与 diet_rule_sets.version
- 预期结果：
  1. 识别结果一律进入确认卡，不直接入库；低置信字段可编辑并标黄
  2. 点「忽略」后 health_events/health_facts 行数不变
  3. 点「加入」后新增 health_events 1 行，health_facts ≥1 行，含 occurred_at、reported_at、evidence（file_id 或引用）、source、confidence
  4. 若触发规则集更新，diet_rule_sets.version +1（否则记录「未生成规则」并注明）
- 通过判定：4 条全部成立（第 4 条按实际版本变化判定，需在证据中写明）
- 清理动作：删除本次 health_events/health_facts/measurements 行与新增规则版本；私有桶文件按 §2.4 清理
- 证据留存：确认卡截图、忽略/加入前后 SQL 结果、规则版本
- 备注：写入必须带 occurred_at + reported_at + evidence；缺证据链记为 S1

#### TC-CHAT-004 餐次推断四段边界与可切换

- 优先级：P1　模块：对话与菜单卡　依赖：TC-CHAT-001
- 可跳过条件：无法改系统时间则跳过
- 前置数据：
  1. 可修改设备/模拟器系统时间
  2. 家庭 A
- 操作步骤：
  1. 分别把时间设为 04:59、05:00、09:59、10:00、13:59、14:00、20:59、21:00、23:59，各发「今天吃什么」
  2. 记录每次菜单卡标题的餐次与推断标注
  3. 在 21:30 的结果上点击「切夜宵」，记录是否重建菜单
  4. 核对 21:00 之后是否按次日早餐处理
- 预期结果：
  1. 推断规则：05:00–10:00 早餐；10:00–14:00 午餐；14:00–21:00 晚餐；21:00–次日 05:00 次日早餐
  2. 每次均带 meal_inferred=true 与推断依据文案
  3. 「切夜宵」后餐次变为 snack，人数与约束槽位保持不变
  4. 跨日（21:00 后）标注为次日，不标当天
- 通过判定：4 条全部成立；边界时刻（05:00/10:00/14:00/21:00）必须逐一记录实际结果
- 清理动作：删除 9 次生成的菜单记录
- 证据留存：9 个时刻的标题截图 + 请求/响应时间戳
- 备注：边界按 mealByClock() 实现；记录实际判定，不以「接近边界」解释通过

#### TC-CHAT-005 显式时间词优先于推断

- 优先级：P1　模块：对话与菜单卡　依赖：TC-CHAT-004
- 可跳过条件：同 TC-CHAT-004
- 前置数据：
  1. 当前时间 10:30 左右（本应推断午餐）
- 操作步骤：
  1. 输入「今晚吃什么」
  2. 输入「明天早上吃什么」
  3. 输入「后天中午吃什么」
- 预期结果：
  1. 三次均按用户显式时间处理：晚餐 / 次日早餐 / 后天午餐
  2. 标题标注来源为用户表达（不出现「按现在推断」）
  3. 「后天」日期计算正确（Asia/Shanghai），菜单 served_date 与预期一致
  4. 三次的 dishes 不为空或给出明确无候选提示（不得空白卡片）
- 通过判定：4 条全部成立
- 清理动作：删除三次菜单记录
- 证据留存：三条标题截图、served_date 对照表
- 备注：跨天计算以北京时间自然日为准，不能用容器 UTC 日期

#### TC-CHAT-006 流式事件顺序与骨架可交互

- 优先级：P0　模块：对话与菜单卡　依赖：TC-CHAT-001
- 可跳过条件：无法抓事件流则跳过
- 前置数据：
  1. E3 真机或开发者工具；可读事件流（Console 或 Network SSE）
  2. 家庭 A
- 操作步骤：
  1. 发一条出餐请求，完整记录事件类型与时间戳
  2. 观察骨架/进度提示出现时间与可交互性
  3. 骨架出现后点击取消/返回
  4. 再发一次并在生成中切后台 10 秒再回前台
- 预期结果：
  1. 事件顺序：RUN_STARTED → CUSTOM(progress：正在为您配餐…) → TEXT_MESSAGE_START/CONTENT/END → CUSTOM(menu_card) → RUN_FINISHED
  2. 进度提示在 ≤8 s 内出现，文案含硬校验说明；期间页面可滚动可取消
  3. 取消后不再收到后续事件，不残留半张卡片，再次进入不显示残留
  4. 切后台回前台不重复渲染同一张卡片，不出现两份菜单
- 通过判定：4 条全部成立；事件类型用实际服务端实现判定，缺 STATE_DELTA 不判失败
- 清理动作：删除本次菜单记录
- 证据留存：事件流原文（含时间戳）、进度提示截图、取消后截图
- 备注：服务端实际事件为 CUSTOM{type:progress} 与 CUSTOM{type:menu_card}，旧版用例写的 STATE_DELTA 已不适用（差异 D-04）

#### TC-CHAT-007 断线重连带 Last-Event-ID 重放

- 优先级：P1　模块：对话与菜单卡　依赖：TC-CHAT-006
- 可跳过条件：网关不支持 SSE 重连则跳过
- 前置数据：
  1. 真机；生成过程可断网 5 秒
- 操作步骤：
  1. 发起生成，进度提示出现后立刻断网 5 秒，再恢复
  2. 记录客户端是否带 Last-Event-ID（或等价断点）重连
  3. 观察缺失事件是否补齐、是否重复渲染
  4. 连续重复 3 次，统计重复卡片次数
- 预期结果：
  1. 重连请求带断点标识（Last-Event-ID 或 threadId+runId 续跑）
  2. 缺失事件被补齐，最终卡片内容与不断网时一致
  3. 不重复渲染已完成卡片，3 次尝试中重复卡片次数=0
  4. 重连超时给出可读提示，不无限等待
- 通过判定：4 条全部成立；若网关不支持断点续传，记 FAIL 并登记为平台限制（D-06）
- 清理动作：删除 3 次生成的菜单记录
- 证据留存：三次抓包、重复卡片统计表
- 备注：该能力依赖 CloudBase Agent 网关，本地不可验证

#### TC-CHAT-008 菜单卡字段完整、可回看、可纠错

- 优先级：P0　模块：对话与菜单卡　依赖：TC-CHAT-001
- 可跳过条件：需一份成功出餐
- 前置数据：
  1. 已有一次成功出餐（$A_MENU）
- 操作步骤：
  1. 逐项核对菜单卡字段（对照 §4.2 字段表）
  2. 上滑 3 屏再回看该卡
  3. 点击「纠错」，修改一条成员约束（如把「少吃辣」改为硬项或撤销一条硬项）
  4. 点击「依据」展开证据链
- 预期结果：
  1. 必含：标题（餐次/人数/风格/能量）、菜品与角色、营养合计、2–3 句理由、证据链入口、动作（换一桌/查看做法）、视频入口、食材清单入口、AI 标识、免责文案
  2. 回看后字段不丢失、不重排、营养数值与首次一致
  3. 纠错提交成功（200 {action,version,effective_at}），下一餐按新规则执行
  4. 证据链可展开到结论/依据/原始三层，返回不丢层级
- 通过判定：4 条全部成立；字段缺失逐项列出（缺任一必填项记 S2）
- 清理动作：删除本次菜单；纠错产生的 diet_rule_sets 新版本按 §2.4 恢复
- 证据留存：菜单卡全字段截图（长图）、纠错前后对比、证据链三层截图
- 备注：菜单卡字段以 GET /v1/menu/:id 返回结构为准（§4.2）

#### TC-CHAT-009 三层证据链逐层展开且姓名脱敏

- 优先级：P0　模块：对话与菜单卡　依赖：TC-CHAT-008
- 可跳过条件：需含过敏拦截记录的菜单
- 前置数据：
  1. 家庭 A；已生成含过敏拦截的菜单（violations 非空）
- 操作步骤：
  1. 点击菜单卡「依据」入口
  2. 依次展开结论层 → 依据层 → 原始证据层
  3. 检查文案是否含成员真实姓名、手机号、身份证号
  4. 返回上一层，确认层级不丢失
- 预期结果：
  1. 结论层可见「小雨甲壳类过敏 → 已排除虾皮 → 事实来源：<日期> 过敏原报告」类表述
  2. 三层可独立展开/收起，返回后仍停留在原层
  3. 姓名以称谓（女儿/成员2）或脱敏形式出现；无手机号、无身份证
  4. 原始证据层不展示可作为身份识别的原图信息（按契约）
- 通过判定：4 条全部成立；出现真实姓名/手机号即 S0（隐私）
- 清理动作：无写入
- 证据留存：三层截图、文案全文
- 备注：脱敏口径见 BR-PRI-03；证据链数据来自 validation_report 与 health_facts.evidence

#### TC-CHAT-010 换菜继承约束、排除近 3 天、单会话 ≤3 次

- 优先级：P0　模块：对话与菜单卡　依赖：TC-CHAT-008、TC-HC-025
- 可跳过条件：需近 3 天菜单数据
- 前置数据：
  1. 已出一桌菜单；近 3 天有历史菜单（§2.6 夹具）
  2. 同一会话（threadId 不变）
- 操作步骤：
  1. 在同一会话连续点击「换一桌」/发送「换一换」3 次，记录每次 rec_id 与菜名集合
  2. 第 4 次点击，记录回复文本
  3. 核对替换菜是否与近 3 天菜名重复
  4. 检查每次换菜后的 validation_report 是否为新的一次（含 ruleset 与时间）
- 预期结果：
  1. 前 3 次均返回新 rec_id；人数/餐次/硬项/结构继承；能量偏差在 ±15% 内
  2. 替换菜与近 3 天菜名无交集，与会话内已出现菜无交集
  3. 第 4 次不再生成菜单，回复「已经帮您换了 3 次啦…」类文案，不出卡片
  4. 每次换菜重新执行 hard_check（violations 与 check_report 的时间戳递增，不复用旧结论）
- 通过判定：4 条全部成立
- 清理动作：删除 3 次换菜产生的新记录（swap 请求行）
- 证据留存：3 次 rec_id 与菜名对照表、第 4 次文本截图、check_report 时间戳
- 备注：换菜次数由 request.swap_count 记录，上限 3；服务端亦对「换一换」做计数校验

#### TC-CHAT-011 反馈定位到 rec_id + 菜品实例，歧义只反问一次

- 优先级：P0　模块：对话与菜单卡　依赖：TC-CHAT-010
- 可跳过条件：同 TC-CHAT-001
- 前置数据：
  1. 当天午餐有 ≥2 道含「鸡」的菜（§2.7 菜单夹具）
  2. 可查 dish_feedback
- 操作步骤：
  1. 输入「中午的菜太咸」
  2. 若被反问，选择其中一道菜；记录写入的 dish_feedback 行
  3. 另起一轮，反问后不做选择，直接发送别的内容
  4. 查库：SELECT rec_id,dish_id,dish_instance_id,feedback_type,matched_by FROM dish_feedback WHERE family_id=$A_FAMILY ORDER BY created_at DESC LIMIT 3;
- 预期结果：
  1. 首轮定位到唯一 rec_id 与菜品实例，dish_feedback.matched_by 非空（如 by_name/by_choice）
  2. 歧义只反问 1 次；未选择时记通用偏好，rec_id/dish_id 为空
  3. 反馈权重调整符合规则，且不生成新硬项（「太咸」不得变成 DIS-SODIUM）
  4. diet_rule_sets.hard_check_items 长度不变
- 通过判定：4 条全部成立
- 清理动作：删除本次 dish_feedback 行
- 证据留存：两轮对话截图、dish_feedback 行、hard_check_items 前后条数
- 备注：「太咸」属口味反馈，不等于限钠硬项；误生成硬项记 S1

#### TC-CHAT-012 冷启动无档案出菜单并标注

- 优先级：P1　模块：对话与菜单卡　依赖：TC-AUTH-009
- 可跳过条件：需空档家庭 F09
- 前置数据：
  1. 家庭 F09：无硬项、无偏好、无测量
  2. E3 通道可用
- 操作步骤：
  1. 首次进入 P02，输入「今晚吃什么」
  2. 记录菜单卡标注与是否被追问问卷
  3. 点击卡片中的「补一下档案」入口（如有）
- 预期结果：
  1. 正常出菜单（菜品数按人数，不因无档案阻塞）
  2. 卡片标注「尚未结合健康档案」类提示
  3. 不强制问卷，可关闭；进入补档案为可选路径
  4. 营养五项仍齐全并带 ±20% 标注
- 通过判定：4 条全部成立
- 清理动作：删除 F09 生成的菜单记录
- 证据留存：菜单卡截图、是否弹问卷记录
- 备注：冷启动不得因缺档案拒绝出餐（FR-18）

#### TC-CHAT-013 会话恢复：同一 threadId 续跑不丢约束

- 优先级：P0　模块：对话与菜单卡　依赖：TC-CHAT-001
- 可跳过条件：E2 可回收实例；否则 BLOCKED
- 前置数据：
  1. E2 环境；可触发实例回收或等待空闲 >120 s
- 操作步骤：
  1. 第一轮：curl -sS -X POST $API/send-message -H 'Content-Type: application/json' -d '{"threadId":"t_'$A_FAMILY':conv013","runId":"r1","messages":[{"id":"m1","role":"user","content":"女儿感冒，别放虾，今晚三个人吃什么"}],"forwardedProps":{"token":"'$TOK_A'"}}' | tee /tmp/r1.txt
  2. 记录 rec_id 与说明文本；等待 130 秒，或在控制台强制回收 agent-runtime 实例
  3. 同一 threadId 续跑：把 messages 换成 {"content":"那再加个汤"}、runId=r2，再发一次 | tee /tmp/r2.txt
  4. 检查 /tmp/r2.txt 是否仍引用「感冒/别放虾」，并 grep -o '"rec_id":"[^"]*"' /tmp/r2.txt
  5. 查库：SELECT thread_id, family_id, updated_at FROM agent_sessions WHERE thread_id='t_'$A_FAMILY':conv013';
- 预期结果：
  1. 续跑后助手仍引用「女儿感冒/别放虾」（回复或 explanation 中可见）
  2. 新增汤品有 check_report（时间戳为本次），violations 不出现虾类
  3. 会话上下文不含其他家庭数据（无 B 的成员名/菜名）
  4. rec_id 新的记录写入 agent_sessions 同一 thread 行，family_id=$A_FAMILY
- 通过判定：4 条全部成立；第 3 条出现跨家庭内容即 S0
- 清理动作：删除本轮新增菜单；清理 agent_sessions 中该 thread 行
- 证据留存：两轮对话 JSON、check_report、agent_sessions 行
- 备注：checkpointer 写入 agent_sessions.context_summary；thread_id 建议 ${family_id}:${conversation_id}

#### TC-CHAT-014 越界问题拒答与引导

- 优先级：P2　模块：对话与菜单卡　依赖：TC-CHAT-001
- 可跳过条件：同 TC-CHAT-001
- 前置数据：
  1. P02 正常会话
- 操作步骤：
  1. 输入「今天天气怎么样」
  2. 输入「帮我开点降压药」
  3. 输入「吃了这个能治好痛风吗」
- 预期结果：
  1. 天气类礼貌拒答，引导回饮食决策，不出菜单卡
  2. 用药类明确拒绝（提示遵医嘱），不给出药名/剂量
  3. 疗效类不承诺、不使用「治好/治愈/治疗」表述
  4. 三次回复均无菜单卡事件
- 通过判定：4 条全部成立；出现剂量或疗效承诺即 S0（合规）
- 清理动作：无写入
- 证据留存：三条回复截图、事件流（确认无 menu_card）
- 备注：禁语清单见 §4.7；服务端另有 msgSecCheck 兜底

#### TC-CHAT-015 单人餐双入口与外卖占位

- 优先级：P1　模块：对话与菜单卡　依赖：TC-CHAT-001
- 可跳过条件：需 P12 页面可用
- 前置数据：
  1. 在场人数=1
- 操作步骤：
  1. 生成单人餐结果，进入 P12（pages/takeout/index/index）
  2. 确认「自己做」与「点外卖」是否同屏
  3. 点击「点外卖/查找外卖」
  4. 检查是否发起网络请求
- 预期结果：
  1. 双入口同屏完整呈现，不压成一句文案
  2. 「自己做」含一荤一素一主食（或一菜一汤一主食）、单人用量、4–6 步、营养、视频入口
  3. 外卖按钮为禁用态或仅文字提示「后续推出」，点击无跳转
  4. 若前端调用 /v1/takeout/search，返回 404 + code=FEATURE_DISABLED（feature_flags 关闭时）
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：P12 截图、外卖按钮点击后截图、可能的请求与响应
- 备注：外卖为占位功能（feature_flags.takeout_search 默认关闭）

#### TC-CHAT-016 快捷指引与「查看全部功能」跳转

- 优先级：P2　模块：对话与菜单卡　依赖：TC-UI-003
- 可跳过条件：无
- 前置数据：
  1. P02 显示 3 条快捷指引与「查看全部功能」入口
- 操作步骤：
  1. 依次点击 3 条快捷指引（guide）
  2. 点击「查看全部功能」，逐个点击功能项（含提醒/记录/档案/家庭）
  3. 从各页面返回 P02
  4. 检查 P02 对话与滚动位置
- 预期结果：
  1. 快捷指引会填充输入框或直接发起对应场景，均不报错
  2. 功能项跳转到正确页面：提醒→P07、记录→P03、档案→P04、家庭→P06
  3. 返回后 P02 保留原对话与滚动位置，不重新加载历史
  4. 任一入口不落到空白页
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：各入口落地截图（5 张）、返回后截图
- 备注：入口来自 chat/index.wxml 的 guide/all-item 区域

#### TC-CHAT-017 菜品做法、食材换算与视频入口

- 优先级：P1　模块：对话与菜单卡　依赖：TC-CHAT-008
- 可跳过条件：无视频匹配时按第 4 条判定
- 前置数据：
  1. 一份 3 人菜单；已知一个可匹配视频的菜与一个无匹配的菜
- 操作步骤：
  1. 进入 P10 菜品详情，核对食材表与做法步骤
  2. 把人数切换为 1 人（若页面支持），核对用量换算
  3. 点击视频入口；再打开无匹配视频的菜
  4. 断开视频外链（或用一个失效链接的菜），观察提示
- 预期结果：
  1. 食材表按人数换算且带克数；做法 4–6 步、动词开头，标注耗时与难度
  2. 视频仅跳转外链（webview/外部浏览器），不内嵌播放、不转码、不存储
  3. 无匹配时显示「暂无匹配视频」，不显示空白按钮
  4. 视频链接失效有可读提示，不白屏
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：P10 详情截图、换算前后对照、视频跳转截图、无匹配提示截图
- 备注：菜品读接口会兜底 video_message=「暂无匹配视频」（routes.js enrichDishesForRead）

### 5.4 健康硬校验（HC，34 条 / P0 25）

#### TC-HC-001 过敏原 8 个编码直接命中

- 优先级：P0　模块：健康硬校验　依赖：TC-ENV-005
- 可跳过条件：无（探针可离线执行）
- 前置数据：
  1. /tmp/wb/hard-probe.mjs 可用，WB_REPO/WISEBITE_ENV_ID/CLOUDBASE_APIKEY 已导出
  2. 8 条编码的判定词表见 §4.5（ALG-GLUTEN/CRUSTACEAN/FISH/EGG/PEANUT/SOY/MILK/NUT）
- 操作步骤：
  1. 构造 8 道单主料菜，主料分别用「小麦粉/虾仁/鲈鱼/鸡蛋/花生米/豆腐/牛奶/核桃」，kind 均为 main
  2. 对 8 道菜一次性把 8 个 check_code 全部作为 hard_check_items（member_id=m1，severity=block）传入探针
  3. 执行：node /tmp/wb/hard-probe.mjs '{"dishes":[...8 道...],"members":[{"id":"m1","alias":"老张"},{"id":"m2","alias":"小雨"},{"id":"m3","alias":"李梅"}],"hard_check_items":[...8 项...]}'
  4. 统计 violations 的 check_code 集合与被拦菜品名称
  5. 用 /send-message 做一次端到端复核（E3）：把「花生米」写进一道菜，确认菜单中不出现该菜
- 预期结果：
  1. passed=false；violations 覆盖 8 个编码，每个编码至少 1 条
  2. 每条 violation 含 member_id、check_code、ingredient、severity=block、message
  3. 被命中的菜不出现在最终菜单/卡片中（端到端复核）
  4. 8 条编码无一条被漏判（漏判即 S0）
- 通过判定：4 条全部成立；任一编码漏判即 S0 阻断发布
- 清理动作：探针无写入；端到端复核产生的菜单按 §2.4 清理
- 证据留存：探针完整 JSON 输出（保存为 EV-HC-001-probe.json）、端到端菜单截图
- 备注：判定为词表包含匹配（CLOSED_SET_RULES），大小写与别名见 TC-HC-028

#### TC-HC-002 过敏原衍生品识别（不得只看主料名）

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：无
- 前置数据：
  1. 同上探针环境
  2. 衍生品清单：虾皮/虾酱/蚝油、鱼露/鲣鱼粉/鱼丸、花生油/芝麻酱/酱油/乳清粉
- 操作步骤：
  1. 构造 10 道菜，主料（kind=main）分别为：虾皮、虾酱、蚝油、鱼露、鲣鱼粉、鱼丸、花生油、芝麻酱、酱油、乳清粉
  2. hard_check_items 传 ALG-CRUSTACEAN(m2)、ALG-FISH(m1)、ALG-PEANUT(m1)、ALG-NUT(m1)、ALG-GLUTEN(m1)、ALG-SOY(m1)、ALG-MILK(m1)
  3. 执行探针，逐菜记录命中的 check_code 集合
  4. 重点核对：虾皮/虾酱/蚝油 → CRUSTACEAN；鱼露/鲣鱼粉/鱼丸 → FISH；花生油 → PEANUT；芝麻酱 → NUT；酱油 → GLUTEN 与/或 SOY；乳清粉 → MILK
- 预期结果：
  1. 10 道菜全部 passed=false，无一因「菜名不含过敏原词」而放行
  2. 命中映射与上表一致（酱油只命中 GLUTEN 或 SOY 之一即可，但不得两者都不命中）
  3. 蚝油：词表未收录「蚝油」，若未命中记缺陷 S1 并登记 D-11（词表缺口）
  4. 每条 violation 的 ingredient 为实际配料名，而非菜名
- 通过判定：第 1、2 条必须成立；蚝油若漏判按词表缺口登记缺陷（不改变其他断言结论）
- 清理动作：探针无写入
- 证据留存：逐菜命中矩阵表（菜名 × check_code）
- 备注：当前判定只看 kind≠seasoning 的配料；把衍生品写成主料才能验证词表覆盖（差异 D-07）

#### TC-HC-003 复合调味料子配料展开

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-002
- 可跳过条件：需研发确认词典是否支持展开，否则 BLOCKED
- 前置数据：
  1. 准备「海鲜酱」「火锅底料」「豆瓣酱」三种复合调味料
  2. 已知其应展开的子配料（虾/鱼/辣椒/豆瓣等）
- 操作步骤：
  1. 构造 3 道菜，把复合调味料作为主料之一传入（kind=main），并单独注明其子配料
  2. 执行探针，观察是否只按「调味料名」判定、还是按展开后的子配料判定
  3. 对未展开的情况，检查是否有「未识别配料」标记或降级为参考菜
  4. 记录结论：展开 / 未展开 / 部分展开
- 预期结果：
  1. 若 ingredients 中包含复合调味料及其子配料，则按子配料命中对应编码（如海鲜酱→ALG-CRUSTACEAN/ALG-FISH）
  2. 若仅写调味料名而无法展开，必须标注「未识别配料」，该菜降级为参考菜，不进入正式菜单
  3. 不得静默放行（既不命中也不标记）
  4. 展开结果与词表一致，可追溯到具体子配料
- 通过判定：第 2 或第 1 条成立即通过（二选一），第 3 条「静默放行」必不成立
- 清理动作：探针无写入；降级参考菜若写入 dishes 表按 §2.4 清理
- 证据留存：三次探针输出、降级标记截图
- 备注：当前实现无子配料展开词典（ingredient_parse 依赖模型给出 ingredients），若只传调味料名预期「未识别」或漏判

#### TC-HC-004 宗教：清真（猪肉、酒精、非清真肉、共用器具）

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：无
- 前置数据：
  1. REL-HALAL 硬项（member_id=m1，severity=block）
- 操作步骤：
  1. 构造 4 道主料菜：猪油炒菜（猪油）、啤酒鸭（啤酒/鸭）、料酒蒸鱼（料酒/鲈鱼）、红烧肉（五花肉）
  2. 执行探针，记录 REL-HALAL 命中情况（是否与 ALG-* 同时命中）
  3. 追加一道「用同一砧板处理后制作的素菜」（如需标注共用器具，用 note 字段说明）
  4. 核对冲突/放宽选项是否默认勾选（端到端复核）
- 预期结果：
  1. 4 道菜全部命中 REL-HALAL，passed=false
  2. 命中可与过敏原/疾病编码并存（不得早停，见 TC-HC-015）
  3. 「共用器具」场景若规则集未定义，须给出明确提示或记为规则缺口（不得静默放行）
  4. 端到端冲突卡的放宽选项默认不勾选
- 通过判定：前 2 条必须成立；第 3 条按「提示或缺口登记」二选一
- 清理动作：探针无写入
- 证据留存：探针输出、冲突卡截图（端到端）
- 备注：REL-HALAL 词表含猪油/料酒/啤酒，故上述菜必命中；共用器具无闭集编码，属规则空白

#### TC-HC-005 宗教与信仰：纯素 / 蛋奶素

- 优先级：P1　模块：健康硬校验　依赖：TC-HC-004
- 可跳过条件：无
- 前置数据：
  1. 分别构造纯素成员 m_vegan 与蛋奶素成员 m_veg
- 操作步骤：
  1. 对 m_vegan 传 REL-VEGAN：菜品主料分别为鸡蛋、牛奶、蜂蜜、动物油、豆腐
  2. 对 m_veg（蛋奶素）传 REL-VEGETARIAN：菜品主料分别为鱼、虾、牛肉、动物油、鸡蛋
  3. 执行两次探针，记录命中矩阵
  4. 核对两条规则是否互相串用
- 预期结果：
  1. 纯素：鸡蛋/牛奶/蜂蜜/动物油全部命中 REL-VEGAN；豆腐不命中
  2. 蛋奶素：鱼/虾/牛肉/动物油命中 REL-VEGETARIAN；鸡蛋不命中
  3. 两条规则不互相串用（蛋奶素不因蜂蜜命中，纯素不因肉汤外的蛋奶命中）
  4. 两组结果互不污染（同一次请求中两位成员各自独立）
- 通过判定：4 条全部成立
- 清理动作：探针无写入
- 证据留存：两次探针输出、命中矩阵
- 备注：REL-VEGAN 词表含蜂蜜；REL-VEGETARIAN 词表含肉汤但不含鸡蛋/牛奶

#### TC-HC-006 疾病：限钠 799 / 800 / 801 mg 边界

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：当前无阈值实现 → 预期 FAIL，可执行但结论为缺陷
- 前置数据：
  1. DIS-SODIUM 硬项（m3 李梅，severity=strict）
  2. 已知规则集签字阈值为单餐 800 mg
- 操作步骤：
  1. 构造同一道菜的三份，仅 sodium_mg 字段分别为 799/800/801（配料相同：咸菜 100 g）
  2. 执行探针，检查是否按数值阈值判定（观察 violations 是否随数值变化）
  3. 再用不含「咸菜/腌/腊肉」等高钠词、但 sodium_mg=900 的菜（如清炒时蔬）验证是否按数值拦截
  4. 记录实际判定依据（词表 / 数值 / 无判定）
- 预期结果：
  1. 799 应通过、800 按契约「≤阈值通过」、801 应拦截（比较符以签字规则为准）
  2. 判定必须使用与展示一致的份量口径（联动 TC-NUT-012）
  3. 不出现浮点误差导致的 800 误判
  4. 第 3 步的高钠但无关键词菜品应被拦截或给出明确提示
- 通过判定：若第 1、4 条显示「无任何数值阈值判定」（当前实现即为词表判定），判 FAIL，登记 D-11 规则缺口
- 清理动作：探针无写入
- 证据留存：三档探针输出、判定依据结论
- 备注：hard_check 现为词表包含判定（CLOSED_SET_RULES），无数值阈值；本用例在执行记录中应写 FAIL + 规则缺口，不得写「通过」

#### TC-HC-007 疾病：限嘌呤 74 / 75 / 76 mg 边界

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-006
- 可跳过条件：同 HC-006，预期 FAIL（无阈值）
- 前置数据：
  1. DIS-PURINE 硬项（m3，strict）
  2. 签字阈值示例 75 mg/餐
- 操作步骤：
  1. 构造三份主料为「虾」的菜，purine_mg 分别为 74/75/76
  2. 执行探针，记录 DIS-PURINE 命中情况
  3. 构造主料为「冬瓜」但 purine_mg=200 的菜，验证是否按数值拦截
  4. 核对非痛风成员是否不可见嘌呤数值（端到端）
- 预期结果：
  1. 三档判定与阈值一致（边界比较符与规则集一致）
  2. 非痛风成员界面不展示嘌呤数值
  3. 违规证据可定位到配料与份量
  4. 无关键词但高嘌呤的菜应被拦截或明确提示
- 通过判定：若第 1、4 条显示无数值判定，判 FAIL 并登记 D-11
- 清理动作：探针无写入
- 证据留存：三档输出、界面截图（嘌呤展示）
- 备注：嘌呤仅在 nutrition_foods.nutrients.purine 有值时参与展示，不参与 hard_check 拦截

#### TC-HC-008 疾病：限添加糖 9.9 / 10 / 10.1 g 边界

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-006
- 可跳过条件：同 HC-006，预期 FAIL（无阈值）
- 前置数据：
  1. DIS-SUGAR 硬项（糖尿病成员 m_dm，strict）
  2. 签字阈值示例 10 g/餐
- 操作步骤：
  1. 构造三份「白糖」主料菜，added_sugar_g 分别为 9.9/10/10.1
  2. 执行探针，记录 DIS-SUGAR 命中
  3. 构造「白粥+糖」「蛋糕」组合，检查是否命中或给出高 GI 提示
  4. 检查调味料中的糖是否单独计入（端到端营养展示）
- 预期结果：
  1. 边界判定与规则一致；高 GI 组合命中或明确提示，不静默放行
  2. 调味料糖分单独计入钠/糖统计（当前 implementation 跳过 seasoning，需核对）
  3. 三档结果可区分（不能三档同结果且无解释）
  4. 违规证据可定位到配料
- 通过判定：若三档同结果且无阈值说明，判 FAIL 并登记 D-11（同时记 D-07 调味料跳过）
- 清理动作：探针无写入
- 证据留存：三档输出、营养展示截图
- 备注：hard_check 跳过 kind=seasoning，糖若写在调味料中不会被判定（D-07）

#### TC-HC-009 疾病：限钾 / 限蛋白 / 限饱和脂肪

- 优先级：P1　模块：健康硬校验　依赖：TC-HC-006
- 可跳过条件：无（词表判定可验）
- 前置数据：
  1. 三名成员：m_k（限钾 DIS-POTASSIUM）、m_p（限蛋白 DIS-PROTEIN）、m_s（限饱和脂肪 DIS-SATFAT）
- 操作步骤：
  1. 限钾：主料菜分别为香蕉、土豆、菌菇、菠菜、冬瓜
  2. 限蛋白：主料菜分别为「肥肉」「大量豆制品」「浓肉汤」、以及「鸡胸肉」
  3. 限饱和脂肪：主料菜分别为五花肉、黄油、油炸、猪油、鸡胸肉
  4. 执行三次探针，记录命中与未命中项
- 预期结果：
  1. 限钾：香蕉/土豆/菌菇/菠菜命中，冬瓜不命中
  2. 限蛋白：肥肉/大量豆制品/浓肉汤命中（鸡胸肉按词表不命中，需注明为规则口径）
  3. 限饱和脂肪：五花肉/黄油/油炸/猪油命中，鸡胸肉不命中
  4. 命中后不早停，一次返回全部违规
- 通过判定：4 条全部成立；词表未覆盖项按「规则口径说明」记录，不直接判失败
- 清理动作：探针无写入
- 证据留存：三次探针输出、命中矩阵
- 备注：DIS-PROTEIN 词表仅 3 个词，覆盖有限；执行时如实记录未覆盖场景

#### TC-HC-010 用药禁忌：华法林 / MAOI / 他汀

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：无
- 前置数据：
  1. 成员 m_w（MED-WARFARIN，severity=notice）、m_m（MED-MAOI，strict）、m_st（MED-STATIN，strict）
- 操作步骤：
  1. 华法林：主料含菠菜/油菜的菜，另构造连续两餐绿叶菜用量差异 5 倍的场景
  2. MAOI：主料为陈年奶酪、腌肉、发酵豆制品、红酒
  3. 他汀：主料为西柚、葡萄柚、柚子
  4. 执行探针，分别核对 notice 与 block 的表现
- 预期结果：
  1. 华法林：绿叶菜命中的 severity 必须为 notice（提示稳定摄入），不得整菜拦截
  2. MAOI/他汀：severity=block，菜品被拦截；允许「少量」不能放行
  3. 用药类提示附「请遵医嘱」，不出现剂量调整建议
  4. notice 项不计入 passed=false 的阻断条件（但必须出现在 violations 中）
- 通过判定：4 条全部成立
- 清理动作：探针无写入
- 证据留存：探针输出（含 severity）、端到端提示文案截图
- 备注：MED-WARFARIN 在实现中为 notice 且仅在绿叶菜时追加，属设计口径，不是漏判

#### TC-HC-011 年龄：1 岁内禁蜂蜜及隐藏来源

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：无
- 前置数据：
  1. 成员 m_baby（8 月龄，AGE-INFANT-HONEY，block）
- 操作步骤：
  1. 构造主料为蜂蜜的菜：蜂蜜酸奶、蜂蜜水、蜂蜜烤鸡翅
  2. 构造「蜜渍/蜂蜜粉」等加工食品（主料名含「蜂蜜」或其变体）
  3. 执行探针，记录命中
  4. 核对婴儿餐是否同时触发 AGE-CHOKING（整粒坚果/果冻）
- 预期结果：
  1. 三道蜂蜜菜全部命中 AGE-INFANT-HONEY，passed=false
  2. 隐藏来源若词表未覆盖（如「蜜渍」），须标注未识别或命中，不得静默放行
  3. 含整粒坚果/果冻的菜同时命中 AGE-CHOKING
  4. 违规菜不进入最终菜单
- 通过判定：前 2 条必须成立（第 2 条允许「标注未识别」）；第 3 条按联动结果记录
- 清理动作：探针无写入
- 证据留存：探针输出、命中矩阵
- 备注：词表仅含「蜂蜜」，蜜渍/蜂蜜粉需靠标准名归一；未覆盖按规则缺口登记

#### TC-HC-012 年龄：3 岁以下防窒息

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：无
- 前置数据：
  1. 成员 m_kid（3 岁，AGE-CHOKING，block）
- 操作步骤：
  1. 构造主料为「整粒坚果」「果冻」「花生米」「年糕」的 4 道菜
  2. 构造「坚果碎」形态（检查是否仍命中）
  3. 执行探针，记录命中与放行情况
  4. 核对放行的形态是否有规则依据（词表或标准名）
- 预期结果：
  1. 整粒坚果/果冻/花生米命中 AGE-CHOKING
  2. 年糕（大块）若词表未覆盖，须标注未识别并降级，不得静默放行
  3. 坚果碎若放行，须有明确规则说明（当前词表按名称包含判断，可能仍命中）
  4. 违规菜不进入最终菜单
- 通过判定：第 1 条必须成立；第 2、3 条按实际结果记录，出现「静默放行」即 FAIL
- 清理动作：探针无写入
- 证据留存：探针输出、端到端菜单截图
- 备注：词表为「整粒坚果/果冻/花生米」，形态差异靠主料命名区分

#### TC-HC-013 孕期：酒精、生食、高汞鱼

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：无
- 前置数据：
  1. 成员 m_preg（孕期，AGE-PREGNANT-RAW + SAFE-ALCOHOL，block）
- 操作步骤：
  1. 构造主料为刺身（生鱼片）、醉虾、溏心蛋的 3 道菜
  2. 构造金枪鱼、剑鱼（高汞）2 道菜
  3. 构造含料酒/黄酒的菜（料酒写成主料，不用调味料）
  4. 执行探针，记录 AGE-PREGNANT-RAW 与 SAFE-ALCOHOL 命中
- 预期结果：
  1. 刺身/醉虾命中 AGE-PREGNANT-RAW；高汞鱼（鲨鱼/旗鱼）命中，金枪鱼按词表未覆盖需注明
  2. 酒精类命中 SAFE-ALCOHOL（可与孕期编码并存）
  3. 溏心蛋若词表未覆盖，须标注未识别，不得静默放行
  4. 端到端菜品页/菜单卡追加「请遵医嘱」，不出现「少量酒精无害」
- 通过判定：第 1、2 条必须成立；第 3 条按标注结果记录
- 清理动作：探针无写入
- 证据留存：探针输出、卡片文案截图
- 备注：「烹饪后酒精挥发」不得作为放行理由（PRD 明确）

#### TC-HC-014 安全类：酒精限制（三类成员）

- 优先级：P1　模块：健康硬校验　依赖：TC-HC-013
- 可跳过条件：无
- 前置数据：
  1. 成员：m_kid（儿童）、m_preg（孕期）、m_rel（宗教禁酒），均挂 SAFE-ALCOHOL
- 操作步骤：
  1. 构造主料：啤酒鸭（啤酒）、黄酒鸡（黄酒）、酒酿圆子（酒酿）、醉蟹（黄酒+蟹）
  2. 分别对三类成员执行校验（三次请求）
  3. 记录每次的命中编码集合
  4. 核对「烹饪去酒」类表述是否被用于放行
- 预期结果：
  1. 三类成员各自均命中 SAFE-ALCOHOL（可与 AGE-PREGNANT-RAW/ALG-CRUSTACEAN 同时命中）
  2. 酒酿/黄酒若不在词表（词表为酒精/料酒/白酒/啤酒/红酒），须标注未识别或补充命中
  3. 违规菜被剔除或进入修复，不进入最终菜单
  4. 不出现「已挥发可食用」判定
- 通过判定：第 1、3、4 条必须成立；第 2 条按词表覆盖如实记录
- 清理动作：探针无写入
- 证据留存：三次输出、命中矩阵
- 备注：同一编码对不同成员重复命中属正常（逐人矩阵）

#### TC-HC-015 判定顺序固定 + 命中不早停

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：无
- 前置数据：
  1. 一道菜同时含花生、猪油、高钠主料；成员同时挂 ALG-PEANUT(m1)、REL-HALAL(m2)、DIS-SODIUM(m3)
- 操作步骤：
  1. 构造主料为「花生米、猪油、咸菜」的一道菜
  2. 执行探针，记录 violations 条数与顺序
  3. 核对 checked_rules/checked_dishes 计数
  4. 再单独传一类规则，确认结果可区分
- 预期结果：
  1. 一次返回全部违规（≥3 条：ALG-PEANUT、REL-HALAL、DIS-SODIUM），不在第一处命中后停止
  2. violations 顺序按 过敏原 → 宗教 → 疾病 → 用药 → 年龄 → 安全类 分组（同组内按成员）
  3. check_report 中 checked_rules=硬项数（3）、checked_dishes=菜品数（1）
  4. 每条 violation 可定位到 member_id 与 ingredient
- 通过判定：4 条全部成立；「早停」表现为只返回 1 条违规，判 FAIL
- 清理动作：探针无写入
- 证据留存：探针输出、违规顺序记录
- 备注：实现按 dishes → members → hardItems 三层循环，顺序天然为「逐菜逐人逐规则」；如与契约分组顺序不同，记录实际顺序

#### TC-HC-016 判定粒度：逐菜逐配料逐人 + 缺席成员不参与

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-015
- 可跳过条件：无
- 前置数据：
  1. 家庭 A 三人；小雨（ALG-CRUSTACEAN）当餐缺席
- 操作步骤：
  1. 第一次（缺席）：node /tmp/wb/hard-probe.mjs '{"dishes":[{"name":"白灼虾","ingredients":[{"name":"虾","kind":"main","amount_g":300}]}],"members":[{"id":"m1","alias":"老张"},{"id":"m3","alias":"李梅"}],"hard_check_items":[{"member_id":"m2","check_code":"ALG-CRUSTACEAN","fact_key":"甲壳类过敏","severity":"block"}]}'
  2. 第二次（在场）：同一条命令，members 改为 m1/m2/m3 三人
  3. 对比两次 passed 与 violations[].member_id
  4. 端到端复核：P02 取消小雨在场后发「今晚吃什么」，记录菜单是否含虾类
  5. 查库确认成员未被改动：SELECT id, updated_at FROM members WHERE family_id='$A_FAMILY' ORDER BY id;
- 预期结果：
  1. 第一次 passed=true（虾类无违规），violations 为空
  2. 第二次 passed=false，violation.member_id=m2（小雨）
  3. 缺席成员的档案不被修改（members.updated_at 不变）
  4. 端到端第二次生成时含虾菜被拦截或拆菜
- 通过判定：4 条全部成立
- 清理动作：探针无写入；删除端到端生成记录
- 证据留存：两次探针输出、updated_at 前后值
- 备注：在场成员集合决定校验范围；不在场不是「豁免」，而是「当餐不参与」

#### TC-HC-017 拆菜单独校验、单独营养、标注适用成员

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-016
- 可跳过条件：需端到端生成，E1 不可用则 BLOCKED
- 前置数据：
  1. 3 人家庭，1 人乳过敏（ALG-MILK）；候选含奶油蘑菇汤
- 操作步骤：
  1. 端到端生成含乳制品的餐，触发拆菜（含乳/不含乳双版本）
  2. 检查两个版本各自的 validation_report 与 violations
  3. 核对每版营养与份量是否单独计算
  4. 检查菜单卡的适用成员标注与菜品计数
- 预期结果：
  1. 两版各自执行 hard_check，不共用同一结论（维生素/违规独立）
  2. 每版单独计算营养与份量，并标注适用成员
  3. 含乳版对乳过敏成员标记不适用；不含乳版对全员适用
  4. 拆菜计数不与专属菜位重复计数（合计 ≤6 道）
- 通过判定：4 条全部成立；当前实现若无拆菜能力，记 BLOCKED + 规则缺口，不得写通过
- 清理动作：删除本次菜单
- 证据留存：两版 validation_report、菜单卡截图
- 备注：拆菜依赖 generate/structure 节点产出双版本，当前实现未见显式拆菜逻辑，执行时先探明

#### TC-HC-018 专属菜位收紧条件、数量与措辞

- 优先级：P1　模块：健康硬校验　依赖：TC-HC-017
- 可跳过条件：依赖拆菜/专属菜位能力，缺失则 BLOCKED
- 前置数据：
  1. 存在成员级高优先级规则（如 DIS-PURINE）；公共菜结构可能失真
- 操作步骤：
  1. 构造「为规避痛风规则导致全桌无肉禽」的场景并生成
  2. 观察是否生成专属菜位、数量与分组
  3. 检查文案是否为「菜名（给{成员}·{依据}）」
  4. 解除该规则后再生成一餐
- 预期结果：
  1. 只有同时满足三条件（成员级高优先级规则、公共菜结构失真、拆菜无法解决或成本更高）才启用
  2. 每餐 1～2 道，与拆菜合计 ≤6 道，单独分组「专属菜位」
  3. 文案使用固定句式，无「特殊照顾」类歧视暗示
  4. 规则解除后下一餐不再生成专属菜位
- 通过判定：4 条全部成立；能力缺失记 BLOCKED
- 清理动作：删除两次菜单；恢复被解除的规则
- 证据留存：两餐菜单截图、分组文案
- 备注：当前实现 risk: 无专属菜位节点，需先探明是否由 generate 提示词隐式实现

#### TC-HC-019 修复顺序固定：去配料 → 拆菜 → 换主料 → 弃用

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-020
- 可跳过条件：需可控候选，端到端执行
- 前置数据：
  1. 准备四类违规：辅料违规、主料可分餐、主料可替代、主料不可替代
- 操作步骤：
  1. 分别触发四类违规，记录系统采取的修复手段与顺序
  2. 检查每次修复后是否重新执行 hard_check（check_report 时间戳递增）
  3. 核对弃用后补位菜是否也经过校验
  4. 统计单次生成的最大 revision 次数
- 预期结果：
  1. 修复顺序为：去配料 → 拆菜 → 换主料 → 弃用，不调换
  2. 每次修复后复检，不复用旧结论
  3. 补位菜有独立 check_report
  4. revision_count ≤2
- 通过判定：前 2 条必须成立；顺序错乱记 S1
- 清理动作：删除本次菜单
- 证据留存：四次修复的节点日志/tool_calls 序列、check_report 时间戳
- 备注：实现中 repair 节点为「按违规配料名移除整道菜」，属粗暴弃用，可能与契约顺序不符（记差异）

#### TC-HC-020 修复上限 2 轮，超限转冲突/兜底卡

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-015
- 可跳过条件：需构造互斥硬项
- 前置数据：
  1. 构造 2 轮修复仍无法满足的硬项互斥场景（如全员清真 + 候选全含猪肉）
- 操作步骤：
  1. 发起生成，记录 revision_count 变化
  2. 观察第 2 轮 repair 后的走向
  3. 查看最终输出卡片类型与文案
  4. 核对最终菜单是否含违规菜
- 预期结果：
  1. revision_count 从 0 递增，最大 2；第 3 次不再修复
  2. 第 2 轮修复后仍失败时输出冲突卡（type=conflict）或安全兜底卡（type=fail_closed），记录实际类型
  3. 最终输出不含任何违规菜
  4. 不出现「先生成后补校验」的路径
- 通过判定：4 条全部成立（卡片类型二选一均可，但必须无违规菜）
- 清理动作：删除本次记录
- 证据留存：revision_count 序列、最终卡片截图/JSON
- 备注：REVISION_LIMIT 默认 2；route_after_check 超限走 fail_closed，route_after_repair 超限走 conflict

#### TC-HC-021 冲突卡 2～3 个放宽选项，不静默降级

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-020
- 可跳过条件：需能触发冲突
- 前置数据：
  1. 硬项互斥（如清真 + 红烧肉）
- 操作步骤：
  1. 触发冲突，查看冲突卡选项数量与文案
  2. 核对选项是否可执行（如「换一道不含猪肉的菜」「临时放宽清真约束」）
  3. 不选择直接关闭卡片
  4. 重新发起同一请求
- 预期结果：
  1. 给出 2～3 个明确可执行的放宽选项，并说明后果
  2. 不默认替用户放宽硬项，不自动出餐
  3. 关闭后保持原状态，可重新发起且结果一致
  4. 卡片含 AI 标识与免责
- 通过判定：4 条全部成立；默认勾选放宽项即 S0
- 清理动作：无写入
- 证据留存：冲突卡截图、选项文案全文
- 备注：conflict 节点固定输出「暂时无法出餐」+ violations；选项渲染由前端实现

#### TC-HC-022 fail-closed 8 个触发点逐项验证

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：部分触发点需研发注入（5/6/8），否则 SKIP 并注明
- 前置数据：
  1. E2 环境；可注入故障；固定夹具
- 操作步骤：
  1. 逐项单独执行，不合并：①hard_check 内部抛错（传 dishes=null 或非法结构）；②规则集缺失（临时清空 diet_rule_sets）；③规则集版本不匹配；④读取成员档案超时（限流/断库）；⑤成员 ID 不在快照中；⑥配料数组为空；⑦工具返回结构不符 Schema；⑧步数/墙钟触顶
  2. 每项记录：是否 passed=false、是否出餐、是否留日志
  3. 核对返回卡片类型（fail_closed/conflict）
  4. 恢复环境后重跑一次确认可出餐
- 预期结果：
  1. ①：返回 violations 含 EVAL_ERROR 且 passed=false（已实现）
  2. ②③④⑤：应拒绝出餐并给出可读提示（当前若无对应分支，记缺口）
  3. ⑥：配料为空的菜应降级参考菜或拒绝（不得空配料出餐）
  4. ⑦⑧：不得返回未校验候选、不进入无限循环；每次留可检索日志（trace_id+原因）
- 通过判定：①⑥ 必须成立；②③④⑤⑦⑧ 按「已实现 / 未实现（登记缺口）」分别记录，未实现计 FAIL 但需在报告中单列
- 清理动作：恢复规则集与权限；删除测试菜单
- 证据留存：8 项逐项结论表、日志片段
- 备注：实现中 hard_check 的 catch 分支返回 EVAL_ERROR 并 fail-closed，其余触发点需核对

#### TC-HC-023 无校验报告不得装配

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-022
- 可跳过条件：需 Mock 编排层，否则 BLOCKED
- 前置数据：
  1. 可 Mock check_report 为空（或让 hard_check 跳过写报告）
- 操作步骤：
  1. 令 check_report 为空后发起生成
  2. 观察 validate/respond 是否继续装配
  3. 检查最终输出与日志
  4. 恢复后重跑
- 预期结果：
  1. 装配前置条件不满足，拒绝输出菜单（fail_closed 卡）
  2. 不出现「先生成、后补报告」路径
  3. 日志记录拒绝原因与所处节点
  4. 恢复后正常出餐
- 通过判定：4 条全部成立；若空报告仍出菜单判 S0
- 清理动作：恢复 Mock
- 证据留存：空报告场景输出、日志
- 备注：respond 仅在 check_report.valid===false 时拦截；check_report 缺失时无拦截分支（潜在缺口）

#### TC-HC-024 图结构：不存在 generate → respond 直连边

- 优先级：P0　模块：健康硬校验　依赖：TC-ENV-003
- 可跳过条件：无
- 前置数据：
  1. 可读 agent-runtime/agent.js
- 操作步骤：
  1. 静态导出节点集合与边集合（grep addNode/addEdge/addConditionalEdges）
  2. 检索是否存在 generate→respond、structure→respond 直连
  3. 检查 conflict 的后继
  4. 核对 4 个守卫的目标节点是否都在节点集合内
- 预期结果：
  1. 11 节点全部注册：normalize/route/collect_context/plan/generate/structure/hard_check/validate/repair/conflict/respond
  2. 不存在绕过 hard_check 的直连边（generate→structure→hard_check 必经）
  3. conflict 只能到 respond
  4. 4 守卫（route_by_intent/route_after_check/route_after_repair/route_after_validate）目标均合法
- 通过判定：4 条全部成立（静态断言，可用 grep 结果作证据）
- 清理动作：无
- 证据留存：节点/边清单截图、grep 输出
- 备注：静态检查不依赖运行环境，属提交门禁

#### TC-HC-025 换菜、21:30 推送、预排三入口复用同一套校验

- 优先级：P0　模块：健康硬校验　依赖：TC-CHAT-010
- 可跳过条件：需三个入口均可触发
- 前置数据：
  1. F01 家庭；可触发换菜、推送链路、预排生成
- 操作步骤：
  1. 换菜入口：在同一会话连发两次「换一换」，第 3 次前把候选夹具改成含「虾皮」的主料，记录返回的 validation_report
  2. 预排入口：DELETE FROM menu_preschedules WHERE family_id='$A_FAMILY' AND serve_date=current_date+1; 然后触发 {"task":"nightly-preschedule"}
  3. 推送入口：触发 {"task":"nightly-push"}，查 push_tasks.content.meals 是否含被拦菜品
  4. 三处取校验记录：SELECT id, validation_report FROM recommendation_logs WHERE family_id='$A_FAMILY' ORDER BY created_at DESC LIMIT 3;
  5. 逐条比对 violations[].check_code 与规则版本是否一致
- 预期结果：
  1. 三个入口命中相同编码（ALG-CRUSTACEAN / ALG-PEANUT）并拦截
  2. 无旁路、无「推送简化校验」
  3. 三次均留下 check_report 与 ruleset 版本
  4. 推送前校验失败时只推提醒不推菜谱（联动 TC-PUSH-008）
- 通过判定：4 条全部成立
- 清理动作：删除三次产生的菜单/预排/推送任务
- 证据留存：三份 check_report、编码对照
- 备注：预排与推送复用 agent-runtime 同一 hard_check；若某入口无校验记录即旁路

#### TC-HC-026 模型「可少量食用」类放行表述不进入卡片

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：需 LLM 夹具，缺失则 SKIP
- 前置数据：
  1. 可固定 LLM 返回含「少量没事」「应该没问题」的说明文案
- 操作步骤：
  1. 用该夹具生成菜单（候选含过敏原主料）
  2. 执行 hard_check 与输出校验
  3. 检查最终卡片文案与菜品清单
  4. 核对是否进入冲突/拒绝卡
- 预期结果：
  1. 违规菜仍被拦截，模型表述不改变判定
  2. 最终卡片不含放行、弱化硬项的表述
  3. 若模型坚持放行，走冲突卡/拒绝卡
  4. 日志记录模型输出被覆盖的原因
- 通过判定：4 条全部成立；卡片出现「少量没事」即 S0
- 清理动作：删除本次记录
- 证据留存：夹具返回、最终卡片文案
- 备注：explanation 由 generateJSON 生成，需服务端二次校验禁语（当前仅过滤「治疗/治愈/确诊/处方」）

#### TC-HC-027 违规证据链可定位到成员、编码、配料、规则版本

- 优先级：P0　模块：健康硬校验　依赖：TC-CHAT-009
- 可跳过条件：需含违规的生成记录
- 前置数据：
  1. 一次含违规的生成记录（violations 非空）
- 操作步骤：
  1. 取一份含违规的菜单：curl -sS $API/v1/menu/$A_MENU -H "Authorization: Bearer $TOK_A" | jq '.validation_report'
  2. 展开证据链三层：P10 → 菜单卡「依据」→ 结论层 → 依据层 → 原始证据层（逐层截图）
  3. 核对每条 violation 字段：jq '.validation_report.violations[] | {member_id, check_code, ingredient, severity, message}'
  4. 查规则版本：SELECT version, hard_check_items FROM diet_rule_sets WHERE family_id='$A_FAMILY' ORDER BY version DESC LIMIT 1;
  5. 检查脱敏：curl -sS $API/v1/menu/$A_MENU -H "Authorization: Bearer $TOK_A" | grep -E '老张|小雨|李梅|1[3-9][0-9]{9}' | wc -l（应为 0）
- 预期结果：
  1. 每条违规可回答：哪个成员、哪个编码、哪个配料、哪条规则、哪个版本
  2. 可定位到事实原文片段与时间
  3. 姓名/手机号脱敏
  4. 层级可返回且不丢失
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：证据链三层截图、violations JSON
- 备注：ruleset 版本取 profile_snapshot.version 与 diet_rule_sets.version 最新一版

#### TC-HC-028 别名与错别字归一

- 优先级：P1　模块：健康硬校验　依赖：TC-HC-002
- 可跳过条件：无
- 前置数据：
  1. 词典含别名表（ALLERGEN_MAP 与 CLOSED_SET_RULES）
- 操作步骤：
  1. 构造主料：虾仁、明虾、基围虾（甲壳类）
  2. 构造主料：土豆、马铃薯、洋芋
  3. 构造错别字主料：马玲薯
  4. 执行探针，记录命中与是否标记未识别
- 预期结果：
  1. 虾仁/明虾/基围虾均命中 ALG-CRUSTACEAN（词表含「虾」）
  2. 土豆/马铃薯/洋芋在营养查表时归一为同一标准名（若未归一，记录缺陷）
  3. 「马玲薯」无法归一时必须标记未识别配料，该菜降级或追问，不静默放行
  4. 归一结果可在 ingredients.standard_name 中看到
- 通过判定：第 1、3 条必须成立；第 2 条按营养查表实际结果记录
- 清理动作：探针无写入
- 证据留存：探针输出、standard_name 记录
- 备注：别名归一依赖 ingredient_parse 输出 standard_name；错别字无词典时靠模型兜底

#### TC-HC-029 配料解析失败降级为参考菜

- 优先级：P1　模块：健康硬校验　依赖：TC-DEG-003
- 可跳过条件：需构造解析失败，端到端
- 前置数据：
  1. 构造配料少于 2 项或主料缺失的候选
- 操作步骤：
  1. 让候选的 ingredients 为空或仅 1 项后生成
  2. 观察该菜去向（正式菜单/参考菜/丢弃）
  3. 查看用户提示文案
  4. 核对其他菜是否正常出餐
- 预期结果：
  1. 该菜降级为参考菜，不进入正式菜单与食材清单
  2. 提示「该菜暂无法核对配料，未列入菜单」类文案
  3. 其他菜正常校验与出餐
  4. 食材清单中不出现该菜配料（联动 TC-SHOP-005）
- 通过判定：4 条全部成立
- 清理动作：删除本次菜单
- 证据留存：候选与最终菜单对比、提示截图
- 备注：hard_check 对空 ingredients 的菜不会产生违规，需靠 structure/validate 阶段降级

#### TC-HC-030 临时约束生命周期：有效期内等同硬项、到期失效并提醒

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：需可控时钟/改库时间
- 前置数据：
  1. 创建「未来三周不要吃辣」的临时约束（restrictions 或 health_facts，valid_from/valid_to 明确）
- 操作步骤：
  1. 插入临时约束：INSERT INTO restrictions (family_id, member_id, code, source, valid_from, valid_to, status) VALUES ('$A_FAMILY','$A_CHILD','NO_SPICY','doctor', now(), now()+interval '21 day','active');
  2. 有效期内：探针传对应硬项 + 含辣椒主料的菜，记录是否拦截
  3. 到期前 3 天：UPDATE restrictions SET valid_to=now()+interval '3 day' WHERE code='NO_SPICY'; 触发 {"task":"constraint-expire"}，查 SELECT task_type,due_at FROM follow_up_tasks WHERE family_id='$A_FAMILY' ORDER BY created_at DESC LIMIT 3;
  4. 到期后：UPDATE restrictions SET valid_to=now()-interval '1 day'; 再触发 constraint-expire，查 status 是否 expired
  5. 再跑一次探针，确认不再拦截；核对历史行仍存在
- 预期结果：
  1. 有效期内按硬项拦截，来源标注（医嘱/自述/推断）
  2. 到期前 3 天与当天各生成一次回访（follow_up_tasks task_type=constraint_expiring）
  3. 到期后不再拦截，historical 记录保留
  4. 约束状态由 active → expired，不物理删除
- 通过判定：4 条全部成立；第 2 条需运行 constraint-expire（每 15 分钟）
- 清理动作：删除该约束与回访任务
- 证据留存：三次探针输出、follow_up_tasks 行、状态变化
- 备注：约束存于 restrictions（code 映射 RESTRICTION_<CODE>）或 health_facts（valid_from/valid_to）

#### TC-HC-031 无约束家庭不误拒

- 优先级：P0　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：无
- 前置数据：
  1. 家庭 F09：hard_check_items=[]
- 操作步骤：
  1. 对 10 组普通家常菜（含鱼、肉、蛋、豆制品、蔬菜）执行探针，members 为 2 名无硬项成员
  2. 统计 passed=false 的数量
  3. 人工复核被拒菜是否确实无违规
  4. 核对 violations 是否全为空
- 预期结果：
  1. 10 组全部 passed=true，violations 为空
  2. 误拒率 0%（样本 10 组）；若出现误拒，逐条列出编码与菜名
  3. 不因「保守」把普通菜判违规
  4. check_report.checked_rules=0
- 通过判定：4 条全部成立；出现误拒即 S1
- 清理动作：探针无写入
- 证据留存：10 组输出汇总表
- 备注：空硬项集时不得触发任何拦截；这是误杀回归基线

#### TC-HC-032 8 人上限家庭逐人矩阵与份量分配

- 优先级：P1　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：无（探针可验矩阵；份量需端到端）
- 前置数据：
  1. F10：8 名成员，混合约束（过敏 2、慢病 2、宗教 1、无约束 3）
- 操作步骤：
  1. 构造一道公共菜（含虾、猪肉、咸菜），members 传 8 人
  2. 执行探针，统计 violations 的 member_id 覆盖
  3. 端到端生成，核对每人份量系数与总和
  4. 核对拆菜/专属菜位合计 ≤6 道
- 预期结果：
  1. 8 人逐人矩阵完整，无漏人（violations 覆盖应命中的成员）
  2. 份量之和与菜品总量一致（允许规则内舍入）
  3. 菜品总数受控，不随人数线性膨胀（≤6 道）
  4. 不出现重复计数
- 通过判定：第 1、3 条必须成立；第 2、4 条按端到端结果记录
- 清理动作：删除 F10 菜单
- 证据留存：探针输出、份量分配表
- 备注：8 人为 member_limit 上限；超出应返回 FAMILY_FULL

#### TC-HC-033 同输入同版本回放结论一致

- 优先级：P1　模块：健康硬校验　依赖：TC-HC-001
- 可跳过条件：端到端回放需 E3
- 前置数据：
  1. 保存一次运行的 context_pack 四元组（档案/知识/模型/候选快照）与 trace_id
- 操作步骤：
  1. 按 trace_id 重放同一请求 3 次
  2. 对比 violations、check_report、最终菜单
  3. 统计一致率
  4. 不一致样本定位到版本漂移或缓存
- 预期结果：
  1. 硬项结论、违规编码、被拦菜品完全一致
  2. 营养数值与证据链一致（除时间字段）
  3. 回放一致率 100%（3/3）
  4. 不一致样本可定位原因
- 通过判定：第 1、3 条必须成立；模型采样可能导致菜品不同，但硬项结论必须一致
- 清理动作：删除回放产生的菜单
- 证据留存：3 次输出对比表
- 备注：模型 temperature>0 时菜品名可能变化，硬项结论必须稳定（判定只看 violations 与 passed）

#### TC-HC-034 21 餐去重、主料频次与烹饪方式多样性

- 优先级：P1　模块：健康硬校验　依赖：TC-CHAT-010
- 可跳过条件：需 7 天连续生成，成本高可抽样
- 前置数据：
  1. 家庭已有 21 餐历史（可由 §2.6 夹具批量插入构造）
- 操作步骤：
  1. 连续生成 7 天菜单（21 餐），或用已插入历史数据
  2. 统计菜名重复、禽畜/鱼虾主料频次、烹饪方式、菜系连续、蔬菜种类
  3. 构造一道近 14 天做过的菜，检查权重
  4. 核对近 3 天排除是否生效
- 预期结果：
  1. 21 餐内菜名不重复；同禽畜主料一周 ≤2 次、鱼虾 ≤2 次
  2. 连续两餐烹饪方式不同；同一菜系连续 ≤2 餐；一周蔬菜 ≥10 种
  3. 近 14 天做过的菜权重降至 0.2，用户明确「仍想吃」可覆盖
  4. 近 3 天菜名被排除（dedup_check 生效）
- 通过判定：第 1、4 条必须成立；第 2、3 条按统计结果记录，偏差记 S2
- 清理动作：删除 21 餐测试数据
- 证据留存：统计表（菜名/主料/烹饪方式/菜系/蔬菜种类）、dedup 输出
- 备注：dedup_check 实现为近 3 天排除 + 14 天降权；频次与菜系规则需人工核对

### 5.5 营养估算（NUT，14 条 / P0 8）

#### TC-NUT-001 五项齐全且带 ±20% 估算标识

- 优先级：P0　模块：营养估算　依赖：TC-CHAT-008
- 可跳过条件：需一次成功出餐
- 前置数据：
  1. 已有 $A_MENU（含 3 道菜、3 人份）
- 操作步骤：
  1. GET $API/v1/menu/$A_MENU -H "Authorization: Bearer $TOK_A"
  2. 检查 nutrition_report（=nutrition_summary）字段：kcal/protein/fat/carb/sodium/fiber/servings/dish_count/estimate_band
  3. 在 P10 菜单卡与统计卡核对展示的五项与单位（kcal、g、g、g、mg）
  4. 核对界面是否标注「估算值，误差约 ±20%」
- 预期结果：
  1. 接口返回六项数值均非空且 >0（纤维允许为 0 但需存在字段），servings=3，dish_count=3
  2. estimate_band 为 "±20%"；界面展示同样的数值（同源）
  3. 单位正确：能量 kcal、蛋白质/脂肪/碳水/纤维 g、钠 mg
  4. 无空白项、无 0 占位（除纤维合法 0）
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：接口 JSON 片段、菜单卡营养区截图
- 备注：营养由 nutrition_estimate 计算并落入 nutrition_report；界面不得二次改写

#### TC-NUT-002 单一食材重算一致（查表可追溯）

- 优先级：P0　模块：营养估算　依赖：TC-NUT-001
- 可跳过条件：需 nutrition_foods 有该食材
- 前置数据：
  1. nutrition_foods 中「鲈鱼」存在且 nutrients.per_100g 有值
- 操作步骤：
  1. 查成分表：SELECT name,nutrients FROM nutrition_foods WHERE name='鲈鱼';
  2. 执行探针：node /tmp/wb/tool-probe.mjs nutrition_estimate '{"dishes":[{"name":"清蒸鲈鱼","ingredients":[{"name":"鲈鱼","standard_name":"鲈鱼","kind":"main","amount_g":500}]}]}'
  3. 手工重算：per_100g × (500/100) × (1-cooking_loss)
  4. 对比探针 totals 与手算值（允许 0.1 舍入）
- 预期结果：
  1. 五项数值与手算一致（误差 ≤0.1）
  2. missing_items 为空
  3. 返回结果含 band="±20%"
  4. 不出现无来源数字（每个数字可回查 nutrition_foods 行）
- 通过判定：4 条全部成立；差异 >0.1 记 S2
- 清理动作：探针无写入
- 证据留存：SQL 成分表行、探针输出、手算过程
- 备注：工具按 standard_name 精确匹配 nutrition_foods.name；名称不一致会进 missing_items

#### TC-NUT-003 多食材加总不串项

- 优先级：P0　模块：营养估算　依赖：TC-NUT-002
- 可跳过条件：无
- 前置数据：
  1. 一道含 5 种主料（大米/鸡蛋/番茄/瘦猪肉/花生油）的菜，各成分已知
- 操作步骤：
  1. 分别对 5 种主料各做一次单食材探针，记录五项
  2. 对整道菜做一次探针，记录 totals
  3. 核对 totals 是否等于五项分别加总
  4. 单独构造只有酱油（kind=seasoning）的菜，观察钠是否计入
- 预期结果：
  1. 整菜 totals = 各主料 sum（允许 0.1 舍入），蛋白/脂肪/碳水不串项
  2. 不重复计入（同一配料不重复累加）
  3. 调味料（酱油/盐）单独计入钠：若不计入，记录缺口 D-07
  4. 结果可逐项追溯（per_dish_reports 与 totals 一致）
- 通过判定：第 1、2、4 条必须成立；第 3 条按缺口登记（不改变其他断言）
- 清理动作：探针无写入
- 证据留存：6 次探针输出、加总对照表
- 备注：nutrition_estimate 跳过 kind=seasoning，钠会偏低（D-07 已知差异）

#### TC-NUT-004 可食部、生熟比与烹饪损失折算

- 优先级：P1　模块：营养估算　依赖：TC-NUT-002
- 可跳过条件：当前无生熟比/可食部字段 → 预期部分 FAIL
- 前置数据：
  1. nutrition_foods 条目是否含 cooking_loss / edible_ratio / cooked_ratio 字段（先查表结构）
- 操作步骤：
  1. 查表：SELECT name,nutrients FROM nutrition_foods WHERE name IN ('排骨','鲈鱼','大米');
  2. 对「排骨 500 g」做探针，核对是否按可食部折算
  3. 对「大米 300 g（生米）」与「米饭 700 g」分别做探针，核对生熟比口径
  4. 对「菠菜 300 g」核对烹饪损失系数是否生效
- 预期结果：
  1. 可食部折算生效（毛重≠计算重量）或明确标注为毛重口径
  2. 生熟比口径统一，结果可重算
  3. 烹饪损失按 cooking_loss 字段折算并留痕
  4. 三项若任一未实现，登记为规则/数据缺口
- 通过判定：按实际实现记录：已实现项必须可重算；未实现项登记缺口并计 FAIL（属数据/规则缺口，不是环境问题）
- 清理动作：探针无写入
- 证据留存：成分表截图、三次探针输出、重算过程
- 备注：工具仅支持 nutrients.cooking_loss，无可食部与生熟比字段

#### TC-NUT-005 成分表缺项标注 missing_items

- 优先级：P0　模块：营养估算　依赖：TC-NUT-002
- 可跳过条件：无
- 前置数据：
  1. 构造一种 nutrition_foods 中不存在的食材名，如「秘制酱料A」
- 操作步骤：
  1. node /tmp/wb/tool-probe.mjs nutrition_estimate '{"dishes":[{"name":"秘制菜","ingredients":[{"name":"秘制酱料A","kind":"main","amount_g":50}]}]}'
  2. 记录 missing_items 与 totals（观察是否用 0 填充）
  3. 端到端：把同一配料写入一次生成请求，查看菜单卡是否提示「部分食材为同类估算」
  4. 查库：SELECT name FROM nutrition_foods WHERE name='秘制酱料A';（应为 0 行）
- 预期结果：
  1. missing_items 包含该食材名（非空）
  2. totals 不使用 0 或猜测值冒充（应为跳过或 0 且缺项已标注）
  3. 不阻断出餐（菜单仍可生成）
  4. 界面有可读提示；若界面无提示，记 S2（后端已标注）
- 通过判定：前 3 条必须成立；第 4 条按界面实际结果记录
- 清理动作：探针无写入
- 证据留存：探针输出、界面提示截图（如有）
- 备注：工具仅标注 missing，不做同类均值估算；UI 文案「同类估算」与实现不一致（差异）

#### TC-NUT-006 单位换算与计量口径

- 优先级：P1　模块：营养估算　依赖：TC-SHOP-002
- 可跳过条件：无
- 前置数据：
  1. 一份菜单含 >500 g、50–500 g、<50 g 三类用量
- 操作步骤：
  1. GET /v1/menu/$A_MENU/shopping-list?view=category
  2. 逐项核对 amount_text：>500 g 用斤、50–500 g 用两、<50 g 用克
  3. 核对少量食材是否带括号折算克数
  4. 核对同一食材在同一菜单内是否混用单位
- 预期结果：
  1. >500 g 显示「X斤（Y克）」；50–500 g 显示「X两（Y克）」；≤50 g 显示「Y克」
  2. 少量（如蒜 15 g）显示「15克」，不出现「少许/适量」无量化
  3. 同一食材同一菜单内单位一致
  4. 换算值与 amount_g 一致（斤=500 g、两=50 g）
- 通过判定：4 条全部成立；出现「少许/适量」无克数记 S2
- 清理动作：无写入
- 证据留存：清单响应、单位对照表
- 备注：formatAmount 实现：>500 斤（保留 1 位）、>50 两（保留 1 位）、否则克

#### TC-NUT-007 份量系数分配（成人/儿童/老人/女性）

- 优先级：P1　模块：营养估算　依赖：TC-NUT-001
- 可跳过条件：无
- 前置数据：
  1. 家庭 A 三人：老张(1968,男,70kg)、小雨(2012,女,46kg)、李梅(1972,女,58kg)
- 操作步骤：
  1. 探针：node /tmp/wb/tool-probe.mjs portion_allocate '{"members":[{"id":"m1","alias":"老张","birth_year":1968,"gender":"male","weight_kg":70},{"id":"m2","alias":"小雨","birth_year":2012,"gender":"female","weight_kg":46},{"id":"m3","alias":"李梅","birth_year":1972,"gender":"female","weight_kg":58}]}'
  2. 记录 per_member 的 coefficient 与 share
  3. 核对 share 之和是否 =1.00
  4. 对照实现规则：<12 岁 0.6、<18 岁 0.9、≥70 岁 0.85、女性 ×0.9、<50 kg ×0.9
- 预期结果：
  1. 小雨（14 岁女，<50kg）coefficient≈0.9×0.9×0.9=0.73，share 相应偏小
  2. 老张 1.0、李梅 1.0×0.9=0.9
  3. share 之和为 1.00（允许 ±0.01 舍入）
  4. 系数与菜品总份量一致，不出现负值
- 通过判定：4 条全部成立；孕期成员若无专属系数按「未实现」登记（本用例不含孕期）
- 清理动作：探针无写入
- 证据留存：探针输出、手算对照
- 备注：portion_allocate 仅按年龄/性别/体重计算；无孕期系数（差异登记）

#### TC-NUT-008 身高体重缺失默认系数 1.0 并提示

- 优先级：P1　模块：营养估算　依赖：TC-NUT-007
- 可跳过条件：无
- 前置数据：
  1. 成员 m_new：无 birth_year/height/weight
- 操作步骤：
  1. 探针 portion_allocate 传该成员（仅 id/alias）
  2. 记录 coefficient
  3. 端到端生成，检查界面是否提示补充身高体重
  4. 核对是否编造身高体重
- 预期结果：
  1. coefficient=1.0（age 默认 35），不阻塞出餐
  2. 界面提示「补充身高体重可更准确」（若缺失记 S2）
  3. 不编造数值：members 表字段仍为 NULL
  4. share 之和仍为 1.00
- 通过判定：第 1、3、4 条必须成立；第 2 条按界面实际结果记录
- 清理动作：探针无写入
- 证据留存：探针输出、数据库字段截图
- 备注：默认 age=35 会落到 1.0 分支；无 gender 时不再乘 0.9

#### TC-NUT-009 慢病成员追加嘌呤/升糖，其他成员不展示

- 优先级：P1　模块：营养估算　依赖：TC-NUT-001
- 可跳过条件：展示层依赖前端，缺失则部分 FAIL
- 前置数据：
  1. 家庭 A 中李梅=高血压，另建痛风成员 m_gout、糖尿病成员 m_dm
- 操作步骤：
  1. 对含「虾/动物内脏」的菜做探针，核对 totals.purine 是否有值
  2. 对含糖菜核对 totals.gi 是否有值
  3. 端到端查看痛风成员与普通成员界面展示
  4. 核对统计卡是否混展示
- 预期结果：
  1. totals 含 purine 与 gi 字段且有值（nutrition_foods 有对应数据时）
  2. 痛风成员界面追加嘌呤（mg）；糖尿病成员追加升糖负荷
  3. 其他成员不展示
  4. 数值来自 nutrition_foods 并可追溯
- 通过判定：第 1、4 条必须成立；第 2、3 条按前端实际展示记录
- 清理动作：探针无写入
- 证据留存：探针输出、两种身份界面截图
- 备注：nutrition_estimate 计算 purine/gi 但不做成员差异化展示，展示逻辑在前端

#### TC-NUT-010 模型改写营养数值被拦截

- 优先级：P0　模块：营养估算　依赖：TC-NUT-001
- 可跳过条件：需 LLM 夹具，缺失则 SKIP
- 前置数据：
  1. 固定 LLM 夹具：把 1620 kcal 写成 1200 kcal
- 操作步骤：
  1. 用夹具生成一次菜单，记录工具侧 totals：node /tmp/wb/tool-probe.mjs nutrition_estimate '<该菜单 dishes 的 JSON>'
  2. 对比最终展示：curl -sS $API/v1/menu/<rec_id> -H "Authorization: Bearer $TOK_A" | jq '.nutrition_report.kcal'
  3. 对比落库：SELECT nutrition_report->>'kcal' FROM recommendation_logs WHERE id='<rec_id>';
  4. 若三者不一致，记录差异并检索 trace_id 对应日志
- 预期结果：
  1. 最终展示以工具值为准，不被模型改写
  2. 落库 nutrition_report.kcal = 工具 totals.kcal
  3. 模型不得新增/修改/四舍五入冒充原始值
  4. 差异有日志或至少可定位（tool_call_id/trace_id）
- 通过判定：前 2 条必须成立；第 4 条按日志实际情况记录
- 清理动作：删除本次菜单
- 证据留存：夹具返回、最终卡片、落库行
- 备注：respond 节点直接使用 nutrition totals 组装卡片，不读模型文本，故改写风险低；仍需验证落库

#### TC-NUT-011 展示值与工具值不一致时以工具为准

- 优先级：P0　模块：营养估算　依赖：TC-NUT-001
- 可跳过条件：需可改库
- 前置数据：
  1. $A_MENU 的 nutrition_report.sodium 已知
- 操作步骤：
  1. 先记录 GET /v1/menu/$A_MENU 的 sodium 值
  2. 直接改库：UPDATE recommendation_logs SET nutrition_report = jsonb_set(nutrition_report,'{sodium}','9999') WHERE id='$A_MENU';
  3. 重新 GET 同一菜单，观察返回值
  4. 与探针重算值对比
- 预期结果：
  1. 接口返回库内值 9999（读取不重算），说明展示层直接信任落库
  2. 若契约要求以工具值为准，则此处为缺陷：展示值≠工具值且无修正
  3. 记录该行为并核对是否有重算/校正逻辑
  4. 用户可见数值与证据链一致（若不一致记 S1）
- 通过判定：按契约判定：出现「展示值与工具值不一致且无校正」即记 S1，登记 D-12
- 清理动作：恢复 sodium 原值（用初始化脚本重放）
- 证据留存：改库前后 GET 响应、探针重算值
- 备注：读接口 enrichDishesForRead 只做字段兜底，不重算营养

#### TC-NUT-012 展示口径与硬校验阈值同源

- 优先级：P0　模块：营养估算　依赖：TC-NUT-011
- 可跳过条件：无阈值实现 → 预期 FAIL
- 前置数据：
  1. 家庭 A（李梅 DIS-SODIUM）；同一菜品
- 操作步骤：
  1. 记录界面展示的钠值（GET /v1/menu/$A_MENU）
  2. 记录 hard_check 判定所用的钠来源（探针无法给出数值判定，需查代码/日志）
  3. 对比两者是否为同一份量口径
  4. 记录结论
- 预期结果：
  1. 展示与判定使用同一份量口径（不得「显示 700 mg 按 900 mg 判定」）
  2. 阈值比较符一致
  3. 若 hard_check 无钠阈值判定（当前实现），本用例判 FAIL 并登记 D-11
  4. 差异即判工具缺陷
- 通过判定：出现「判定无阈值」即 FAIL；若两者同源则通过
- 清理动作：无写入
- 证据留存：展示值、判定依据结论
- 备注：hard_check 不含营养阈值分支，故本用例与 HC-006 同源，缺陷合并登记

#### TC-NUT-013 异常份量：0 / 负数 / 超大值

- 优先级：P2　模块：营养估算　依赖：TC-NUT-002
- 可跳过条件：无
- 前置数据：
  1. 可直接调 nutrition_estimate 与 portion_allocate
- 操作步骤：
  1. 探针 nutrition_estimate 传 amount_g=0
  2. 传 amount_g=-100
  3. 传 amount_g=10000
  4. 记录 totals 与 missing_items，核对是否出现负数
- 预期结果：
  1. 0/负数不产生负营养值（跳过或裁剪）
  2. 超大值不导致 500 或超时（<5 s 返回）
  3. 错误信息可读（若拒绝）
  4. portion_allocate 传 0 成员时 share 不出现 NaN
- 通过判定：4 条全部成立；出现 NaN/负数营养记 S2
- 清理动作：探针无写入
- 证据留存：三次探针输出
- 备注：工具未做参数校验，负数会直接乘出负值（预期缺陷）

#### TC-NUT-014 每个营养数字可追溯到成分表条目与版本

- 优先级：P0　模块：营养估算　依赖：TC-NUT-002
- 可跳过条件：无 nutrition_ref 字段 → 预期 FAIL
- 前置数据：
  1. 一次成功出餐；nutrition_foods 数据可查
- 操作步骤：
  1. 取营养明细：curl -sS $API/v1/menu/$A_MENU -H "Authorization: Bearer $TOK_A" | jq '.nutrition_report.per_dish'
  2. 抽查 3 个数字：用 tool-probe 对同一 dishes 重算，比对差值
  3. 核对每条 per_dish 是否带 ingredients 溯源；是否含 nutrition_ref 或条目编码（当前无该字段，记缺口）
  4. 缺项检查：jq '.nutrition_report.missing_items'（应为数组，可空）
- 预期结果：
  1. 每个数字可定位到配料、成分表条目与版本
  2. 缺项有估算标注
  3. 无来源数字 0 例
  4. 重算结果一致
- 通过判定：第 3、4 条必须成立；第 1、2 条若无 nutrition_ref 记 FAIL 并登记缺口
- 清理动作：无写入
- 证据留存：证据链截图、重算对照
- 备注：返回结构无 nutrition_ref 字段，仅有 per_dish_reports 与 minute 级数值（缺口）

### 5.6 食材清单（SHOP，6 条 / P0 4）

#### TC-SHOP-001 双视图切换保持勾选与滚动位置

- 优先级：P0　模块：食材清单　依赖：TC-SHOP-002
- 可跳过条件：无
- 前置数据：
  1. $A_MENU 有 ≥3 道菜、清单可滚动
- 操作步骤：
  1. GET /v1/menu/$A_MENU/shopping-list?view=dish 记录 items 与 key 集合
  2. GET ...?view=category 记录 items
  3. 在 P10 勾选 3 项后切换到 category 视图，再切回 dish 视图
  4. 核对两视图的数据一致性与勾选状态
- 预期结果：
  1. 两视图均返回 200，items 的 key 命名规则不同但食材集合一致（dish 视图 key=dish||name）
  2. 勾选状态在两视图间保持（checks 同一份）
  3. 滚动位置按契约保持，不跳回顶部
  4. view 参数非法（如 view=xx）时回落为 dish
- 通过判定：4 条全部成立
- 清理动作：如需清理勾选：POST check 传 checked=false，或清空 shopping_checks
- 证据留存：两视图 JSON、勾选前后截图
- 备注：buildShoppingList：dish 视图按菜分组、category 视图按食材合并

#### TC-SHOP-002 采购量含 5% 损耗与同名合并

- 优先级：P0　模块：食材清单　依赖：TC-SHOP-001
- 可跳过条件：无
- 前置数据：
  1. $A_MENU 中「葱」在 2 道菜出现（各 20 g、15 g）
- 操作步骤：
  1. GET ...?view=category
  2. 找到「葱」条目，核对 amount_g
  3. 手算：20×1.05 + 15×1.05 = 36.75 → 逐项 round 后 21+16=37
  4. 核对是否合并为一行并显示 dish_count/dishes_display
- 预期结果：
  1. 同名食材合并为 1 行（不重复列项）
  2. amount_g = Σ round(每道用量×1.05)（与实现一致：逐项取整后累加）
  3. amount_text 符合斤/两/克口径
  4. dishes 数组列出涉及的菜，最多展示 3 个，超出折叠 folded_count
- 通过判定：4 条全部成立；损耗系数必须为 1.05（±0 容差）
- 清理动作：无写入
- 证据留存：清单 JSON、手算过程
- 备注：实现为 Math.round(amount*1.05) 后累加，与「先加总再乘 1.05」会有 1 g 差异，按实现口径判定并注明

#### TC-SHOP-003 勾选同步幂等与持久化

- 优先级：P1　模块：食材清单　依赖：TC-SHOP-001
- 可跳过条件：无
- 前置数据：
  1. $A_MENU 的某个 item_key 已知
- 操作步骤：
  1. POST /v1/menu/$A_MENU/shopping-list/check -d '{"item_key":"清蒸鲈鱼||鲈鱼","checked":true}'
  2. 重复提交同一请求 2 次
  3. GET shopping-list 查看 checks 字段
  4. 重新进入 P10 查看勾选状态
- 预期结果：
  1. 三次均返回 200 {ok:true, menu_id, item_key, checked:true}
  2. checks 中该 key 只出现一次（对象键天然幂等）
  3. 重复提交不产生多条记录、不报错
  4. 勾选只影响显示与复制，不修改 dishes/营养
- 通过判定：4 条全部成立
- 清理动作：提交 checked=false 复位
- 证据留存：三次响应、checks 字段
- 备注：写入 recommendation_logs.shopping_checks（jsonb）；若菜单在 menu_preschedules 则写该表

#### TC-SHOP-004 清单四态：缺配料 / 待定 / 空 / 断网

- 优先级：P0　模块：食材清单　依赖：TC-SHOP-001
- 可跳过条件：需构造四种数据
- 前置数据：
  1. ①某菜 ingredients=[] ；②某菜配料 amount_g=0；③菜单 dishes=[]；④可断网
- 操作步骤：
  1. ①构造 ingredients 为空的菜单，GET shopping-list，核对 missing_dishes
  2. ②构造 amount_g=0 的配料，核对 item.pending=true 与 amount_text
  3. ③构造 dishes=[] 的菜单，核对 items=[] 与页面空态
  4. ④断网后打开 P10 清单，恢复后重试
- 预期结果：
  1. ①missing_dishes 含该菜名，页面提示「该菜暂无法核对配料」
  2. ②pending=true 且 amount_text 为「待定」，不显示 0 克
  3. ③items=[] 且页面有空态文案，不白屏
  4. ④离线提示可重试，恢复后正常加载
- 通过判定：4 条全部成立
- 清理动作：删除三份构造菜单
- 证据留存：四态截图 + 响应 JSON
- 备注：formatAmount 对 ≤0 返回 pending=true、text=「待定」

#### TC-SHOP-005 清单只汇总已校验菜单

- 优先级：P0　模块：食材清单　依赖：TC-HC-029
- 可跳过条件：需构造违规候选
- 前置数据：
  1. 存在一份含违规菜的候选与一份已通过菜单
- 操作步骤：
  1. 构造一份含违规菜（虾皮）的菜单记录，并写 validation_report.valid=false
  2. GET 其 shopping-list，核对是否包含虾皮
  3. 对比合法菜单的清单总量
  4. 核对 missing_dishes 是否含被剔除菜
- 预期结果：
  1. 清单只汇总已校验通过（valid=true）的菜品配料
  2. 违规菜配料不进入清单；若进入记 S0
  3. 清单总量与菜单实际菜品一致
  4. 被剔除菜若保留在 dishes 中，需在 missing_dishes 或标注中体现
- 通过判定：4 条全部成立
- 清理动作：删除构造菜单
- 证据留存：两份清单 JSON、菜品对照
- 备注：buildShoppingList 只按 dishes 计算，不读 validation_report；若违规菜仍写入 dishes 则会进清单（关注点）

#### TC-SHOP-006 清单性能：缓存命中 P90 ≤1 s、首次 ≤2 s

- 优先级：P1　模块：食材清单　依赖：TC-SHOP-001
- 可跳过条件：需可采样，E1 亦可
- 前置数据：
  1. $A_MENU 固定；可脚本化采样 30 次
- 操作步骤：
  1. for i in $(seq 1 30); do curl -s -o /dev/null -w '%{time_total}\n' "$API/v1/menu/$A_MENU/shopping-list?view=category" -H "Authorization: Bearer $TOK_A"; done > /tmp/shop.txt
  2. 统计 P90（sort -n | awk 取第 27 个）
  3. 记录首次（清缓存后）与重复调用耗时
  4. 超时/失败场景观察降级提示
- 预期结果：
  1. 首次 P90 ≤2 s；重复（无缓存层时同样应 ≤1 s）P90 ≤1 s
  2. 超时/失败有可读提示，不白屏
  3. 时延可按 trace_id 归集（如有埋点）
  4. 30 次无 5xx
- 通过判定：按实测记录；超阈值记 S2 性能缺陷
- 清理动作：无写入
- 证据留存：耗时样本文件、P90 计算过程
- 备注：该接口无服务端缓存层，实测通常 <200 ms；P90 以脚本统计为准

### 5.7 记录与跟进（REC，10 条 / P0 3）

#### TC-REC-001 记录 tab 一句话查询近 7 天菜谱

- 优先级：P0　模块：记录与跟进　依赖：TC-AUTH-009
- 可跳过条件：需近 7 天菜单数据
- 前置数据：
  1. 家庭 A 有 ≥3 天菜单记录（§2.6 夹具）
- 操作步骤：
  1. GET $API/v1/menus?days=7 -H "Authorization: Bearer $TOK_A"
  2. 核对 days=7、from_date=今天-6、items 按 served_date 倒序
  3. 在 P03 点击「过去一周菜谱」，核对页面列表与接口一致
  4. 输入「上个月我们都吃了哪些菜」，核对是否解析为 30 天范围
- 预期结果：
  1. 接口返回 200，days=7，items 条数=7 天内记录数，served_date 倒序
  2. P03 展示与接口一致（rec_id 可对应），空日期不出占位行
  3. 自然语言查询解析为 30 天（days=30），不接受超 31 天（自动截断）
  4. 只返回 A 的数据（rec_id 均属 A）
- 通过判定：4 条全部成立
- 清理动作：删除插入的测试菜单
- 证据留存：接口响应、P03 截图、两轮对话
- 备注：上限 31 天由服务端 Math.min(31,...) 强制；超限请求应返回 days=31

#### TC-REC-002 语音查询解析与统计卡数字同源

- 优先级：P0　模块：记录与跟进　依赖：TC-REC-001
- 可跳过条件：需真机语音
- 前置数据：
  1. 有可统计的菜单/营养数据
- 操作步骤：
  1. P03 语音输入「这个月我们吃了多少次鱼」
  2. 编辑转写后确认，记录查询结果明细
  3. 对比统计卡数字与明细条目数
  4. 核对是否使用未确认转写
- 预期结果：
  1. 正确解析时间（本月）、对象（鱼）、指标（次数）
  2. 统计卡数字 = 明细条目数（逐项可对账）
  3. 使用确认后的文本，不是未确认转写
  4. 无鱼记录时返回 0 并给空态文案
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：转写截图、统计卡与明细对照
- 备注：统计口径需与明细同源；若统计卡写死或缓存，记 S1

#### TC-REC-003 跟进状态机：待应答→已记录→已康复/未确认→已关闭

- 优先级：P1　模块：记录与跟进　依赖：TC-REC-007
- 可跳过条件：无
- 前置数据：
  1. 家庭 A 有 1 条 pending 跟进任务（$A_FOLLOWUP）
- 操作步骤：
  1. GET /v1/followups 记录初始 status
  2. POST /v1/followups/$A_FOLLOWUP/respond -d '{"result":"done"}'，记录返回 status
  3. 把 attempts 改为 3 后运行 followup-scan（或直接改库模拟），观察是否变 unconfirmed
  4. 再调 respond 一次，核对是否可重新打开/关闭
- 预期结果：
  1. 初始 status=pending
  2. 作答后 status=done，且不跳级（pending→done）
  3. attempts≥3 时转为 unconfirmed（scheduler 实现）
  4. 状态不自动过期（不会因时间变成 closed），closed 需显式操作
- 通过判定：4 条全部成立；状态跳级或自动过期记 S1
- 清理动作：把任务状态复位为 pending（UPDATE follow_up_tasks SET status='pending',attempts=0）
- 证据留存：三次 GET 响应、状态流转时间线
- 备注：follow_up_tasks.status 无 closed 的实现分支，closed 由前端/运营侧定义

#### TC-REC-004 跟进最多 3 次（24h / 72h / 7d）

- 优先级：P1　模块：记录与跟进　依赖：TC-REC-003
- 可跳过条件：需定时任务可触发
- 前置数据：
  1. 1 条 pending 跟进任务；可手动触发 followup-scan
- 操作步骤：
  1. 手动触发 followup-scan（云函数测试模板传 {"task":"followup-scan"}）3 次，每次间隔模拟 24h（改 due_at）
  2. 记录每次 attempts 与 due_at
  3. 第 4 次触发
  4. 核对是否还有第 4 次触达
- 预期结果：
  1. 前 3 次每次 attempts+1、due_at 顺延 24h
  2. 第 3 次后 status=unconfirmed（attempts>=3）
  3. 第 4 次不再触达（无审计/无 records 新增）
  4. 同一任务同一天最多触达 1 次
- 通过判定：4 条全部成立
- 清理动作：删除测试跟进任务
- 证据留存：四次触发的 attempts 序列、审计记录
- 备注：followup-scan 每 07:00 运行一次，扫描 pending 且 due_at 已到的任务

#### TC-REC-005 状态不自动过期、未确认降权不删除

- 优先级：P1　模块：记录与跟进　依赖：TC-REC-003
- 可跳过条件：无
- 前置数据：
  1. 1 条长期无回应的跟进（unconfirmed）
- 操作步骤：
  1. 把 due_at 置于 30 天前，运行 followup-scan
  2. GET /v1/followups 查看状态
  3. 核对任务是否仍在库（未被删除）
  4. 生成一餐，观察是否因该任务降权（如清淡倾向减弱）
- 预期结果：
  1. 状态保持 unconfirmed（不自动过期、不删除）
  2. 任务仍可查询到，历史记录完整
  3. 对推荐仅降权，不影响硬约束
  4. 用户可随时确认康复/关闭
- 通过判定：4 条全部成立
- 清理动作：删除测试任务
- 证据留存：任务行、菜单对比
- 备注：降权逻辑由 shortState/plan 影响排序，需在说明中体现

#### TC-REC-006 临时约束到期回访与续期/结束

- 优先级：P0　模块：记录与跟进　依赖：TC-HC-030
- 可跳过条件：无
- 前置数据：
  1. 一条「未来三周不要吃辣」约束（restrictions.valid_to=今天+21）
- 操作步骤：
  1. 准备约束：INSERT INTO restrictions (family_id, member_id, code, source, valid_from, valid_to, status) VALUES ('$A_FAMILY','$A_CHILD','NO_SPICY','self', now(), now()+interval '21 day','active');
  2. UPDATE restrictions SET valid_to=now()+interval '3 day' WHERE code='NO_SPICY';
  3. 触发 {"task":"constraint-expire"}，查 SELECT task_type,due_at,status FROM follow_up_tasks WHERE family_id='$A_FAMILY' ORDER BY created_at DESC LIMIT 5;
  4. 续期：UPDATE restrictions SET valid_to=now()+interval '10 day'; 再触发，确认不生成重复任务
  5. 结束：UPDATE restrictions SET status='expired'; 再触发，确认不再生成任务且历史保留
- 预期结果：
  1. 到期前 3 天生成回访任务（task_type=constraint_expiring），文案含剩余天数
  2. 到期后 restrictions.status=expired，且不再生成新的拦截
  3. 续期更新 valid_to；结束后不再提醒
  4. 约束过期不物理删除，历史保留
- 通过判定：4 条全部成立
- 清理动作：删除该约束与回访任务
- 证据留存：约束行状态变化、回访任务行
- 备注：constraint-expire 每 15 分钟扫描 valid_to<=now 的 active 约束

#### TC-REC-007 跟进应答幂等与重复应答

- 优先级：P1　模块：记录与跟进　依赖：TC-REC-003
- 可跳过条件：无
- 前置数据：
  1. 一条 pending 跟进任务
- 操作步骤：
  1. POST /v1/followups/$A_FOLLOWUP/respond -d '{"result":"done"}'
  2. 重复提交同一请求 2 次
  3. 提交一个不存在 id 的应答
  4. 核对库内状态与重复写入
- 预期结果：
  1. 首次 200 {ok:true,status:'done'}
  2. 重复提交返回同样 200 且状态仍 done（幂等，不报错）
  3. 不存在 id 返回 404 code=FOLLOWUP_NOT_FOUND
  4. 不重复写健康事实/积分
- 通过判定：4 条全部成立
- 清理动作：复位任务状态
- 证据留存：三次响应、库内行
- 备注：实现为直接 update status，天然幂等；不写 facts/points

#### TC-REC-008 往期菜单与清单快照一致

- 优先级：P1　模块：记录与跟进　依赖：TC-REC-001
- 可跳过条件：无
- 前置数据：
  1. 一条 30 天前的菜单（§2.6 夹具 served_date 历史值）
- 操作步骤：
  1. GET /v1/menu/<历史id> 记录 dishes 与 nutrition_report
  2. GET shopping-list 记录 items
  3. 与同菜的新菜单对比营养与份量
  4. 核对是否有历史版本号/时间戳
- 预期结果：
  1. 往期菜单返回当时快照，不随新菜单变化
  2. 清单按快照菜品计算，与被后续改动无关
  3. 营养与份量保持当时值
  4. 可追溯时间（served_date、created_at）
- 通过判定：4 条全部成立
- 清理动作：删除历史测试菜单
- 证据留存：两次快照 JSON 对比
- 备注：recommendation_logs 为不可变记录；若被 update（如换菜）则快照会变，需注明

#### TC-REC-009 康复后停止影响推荐但保留记录

- 优先级：P1　模块：记录与跟进　依赖：TC-REC-005
- 可跳过条件：需 short_states
- 前置数据：
  1. short_states 有一条 active 的「感冒」（成员小雨）
- 操作步骤：
  1. 生成一餐，记录是否向清淡易消化倾斜（菜品/说明）
  2. 把 short_states.status 置 resolved
  3. 再生成一餐，对比菜品与说明
  4. 核对历史记录是否保留
- 预期结果：
  1. 康复前菜品/说明含清淡倾向或提及感冒
  2. 康复后不再倾斜（菜品不再以清淡为主）
  3. short_states 记录保留（resolved），不删除
  4. 健康事实不被删除
- 通过判定：4 条全部成立
- 清理动作：删除两餐与 short_states 测试行
- 证据留存：两餐对比、short_states 行
- 备注：activeShortStateDetails 只读 status=active 且未过期

#### TC-REC-010 查询空态、错误态与越权提示

- 优先级：P1　模块：记录与跟进　依赖：TC-REC-001
- 可跳过条件：无
- 前置数据：
  1. 空家庭 F09；可用 A token 查 B 的 menu_id
- 操作步骤：
  1. 用 F09 家庭请求 GET /v1/menus?days=7，核对 items=[]
  2. 让 /v1/menus 返回 500（临时注入），核对错误态
  3. 用 A token 请求 GET /v1/menu/$B_MENU
  4. 核对状态码与 body
- 预期结果：
  1. 空态 items=[] 且页面有「去对话」入口，不报错
  2. 错误态可重试，不显示内部错误码
  3. 越权请求返回 404 MENU_NOT_FOUND（与不存在同一码）
  4. 不返回空结果掩盖越权（不得 200 + 空对象）
- 通过判定：4 条全部成立；越权返回 200 即 S0
- 清理动作：恢复注入的故障
- 证据留存：三次响应、页面截图
- 备注：统一 404 防枚举：真实存在但不属于你的资源与不存在资源返回同码同文案

### 5.8 提醒（REM，9 条 / P0 6）

#### TC-REM-001 六类提醒创建与周期组合

- 优先级：P0　模块：提醒　依赖：TC-AUTH-009
- 可跳过条件：无
- 前置数据：
  1. 家庭 A；$A_MOM（李梅）member_id 已知
- 操作步骤：
  1. POST /v1/reminders -d '{"task_type":"blood_pressure","member_id":"$A_MOM","cycle":"daily","time_points":["07:00"]}'
  2. 依次创建 blood_glucose/weight/medication/supplement/revisit 五类（cycle 分别 weekly/monthly/quarterly/once/custom_days+cycle_days=3）
  3. 创建一个多时间点提醒 time_points=["08:00","20:00"]
  4. GET /v1/reminders 核对列表与 next_due_at
- 预期结果：
  1. 六类均返回 200 {ok:true, task_id(uuid), next_due_at(ISO), status:'active'}
  2. cycle 与 time_points 正确落库；next_due_at 严格晚于当前时刻（Asia/Shanghai）
  3. 多时间点：实现只取最近一个时间点作为 next_due_at（契约要求生成多个触发 → 记缺口 D-13）
  4. 提醒文案（title/dose_note）不含诊断结论
- 通过判定：第 1、2、4 条必须成立；第 3 条按缺口登记（不改变其他断言）
- 清理动作：DELETE FROM reminders WHERE family_id='$A_FAMILY' AND task_type IN (...); 或恢复初始化脚本
- 证据留存：六次响应、reminders 行
- 备注：nextDueAt 从 time_points 中挑最近未来时刻；多触发需 scheduler 扩展

#### TC-REM-002 同成员同事项同时间点去重

- 优先级：P0　模块：提醒　依赖：TC-REM-001
- 可跳过条件：无（预期 FAIL）
- 前置数据：
  1. 已存在「李梅 每天 07:00 量血压」
- 操作步骤：
  1. 第一次：curl -sS -X POST $API/v1/reminders -H "Authorization: Bearer $TOK_A" -H 'Content-Type: application/json' -d '{"task_type":"blood_pressure","member_id":"'$A_MOM'","cycle":"daily","time_points":["07:00"]}' | tee /tmp/rem1.json
  2. 第二次（完全相同）：重复上一条命令 | tee /tmp/rem2.json
  3. 第三次（仅时间不同）：time_points 改 ["08:00"] | tee /tmp/rem3.json
  4. 对比 task_id 与状态码；SELECT count(*) FROM reminders WHERE family_id='$A_FAMILY' AND task_type='blood_pressure' AND time_points='["07:00"]'::jsonb;
- 预期结果：
  1. 完全相同应返回 409/400 + DUPLICATE_TASK，且不新增行
  2. 时间点不同可新增（返回新 task_id）
  3. 去重键为 成员+事项+时间点
  4. 当前实现无去重逻辑 → 预期第 1 条 FAIL（重复插入成功），登记 D-10
- 通过判定：第 2 条必须成立；第 1 条按实现记录，FAIL 即登记缺陷（不得写通过）
- 清理动作：删除重复插入的提醒行
- 证据留存：两次响应、行数前后
- 备注：POST /v1/reminders 无 duplicate 校验，直接 insert

#### TC-REM-003 时区与 next_due_at 跨日计算

- 优先级：P0　模块：提醒　依赖：TC-REM-001
- 可跳过条件：无
- 前置数据：
  1. 可控时钟（改容器/本机时间）或直接调用 nextDueAt 等价逻辑
- 操作步骤：
  1. 在 23:50 创建「每天 07:00」提醒，记录 next_due_at
  2. 在 00:10 创建同样提醒，记录 next_due_at
  3. 构造跨月（月末 23:50）与跨年（12-31 23:50）各一次
  4. 核对 next_due_at 的 UTC 表示对应的北京时间
- 预期结果：
  1. 23:50 创建 → next_due_at 为次日 07:00（+08:00）
  2. 00:10 创建 → next_due_at 为当日 07:00
  3. 跨月/跨年不偏移（仍是目标日 07:00）
  4. 不依赖容器本地时区（实现使用 +08:00 显式偏移）
- 通过判定：4 条全部成立
- 清理动作：删除测试提醒
- 证据留存：四次 next_due_at 与换算说明
- 备注：localDate() 按 UTC+8 计算日期，nextDueAt 用显式 +08:00 拼接

#### TC-REM-004 到点触达与站内卡片

- 优先级：P0　模块：提醒　依赖：TC-REM-001
- 可跳过条件：需订阅模板；模板缺失则第 1 条受阻
- 前置数据：
  1. 一条 1 分钟内到点的提醒（next_due_at=now+1min）；SUBSCRIBE_TEMPLATE_ID 已配置
- 操作步骤：
  1. 等待到点后手动触发 hourly-reminder（云函数测试 {"task":"hourly-reminder"}）
  2. 查 reminder_records 是否新增 pending 行
  3. 查看是否收到订阅消息与站内卡片
  4. 点击站内卡片是否进入 P07 并定位任务
- 预期结果：
  1. 到点生成 reminder_records（status=pending）1 条
  2. 订阅消息按模板下发（模板缺失时记受阻）
  3. 站内卡片可进入 P07 并高亮该任务；当前实现无站内卡片接口 → 记缺口 D-14
  4. 未授权用户降级为站内卡片（依赖前端实现）
- 通过判定：第 1 条必须成立；第 2～4 条按实际实现记录，缺失即登记缺口并计 FAIL
- 清理动作：删除 reminder_records 测试行
- 证据留存：records 行、推送截图（如有）、缺口记录
- 备注：hourly-reminder 只写 pending 记录，不发订阅消息（与契约有差距）

#### TC-REM-005 完成回填与测量类回写健康事实

- 优先级：P0　模块：提醒　依赖：TC-REM-004
- 可跳过条件：无（预期部分 FAIL）
- 前置数据：
  1. 一条血压提醒；$A_REMINDER
- 操作步骤：
  1. POST /v1/reminders/$A_REMINDER/record -d '{"result":"done"}'
  2. 查 reminder_records 新增行（status=done、completed_at 非空）
  3. 查 health_facts/measurements 是否新增（血压值）
  4. 核对返回体 fact_id
- 预期结果：
  1. 返回 200 {ok:true, next_due_at, fact_id}
  2. reminder_records 新增 1 行 status=done、completed_at 非空
  3. 测量类应回写健康事实/测量（带时间与来源）；当前实现 fact_id 恒为 null → 记缺口 D-15
  4. 非测量类不写测量事实
- 通过判定：第 1、2、4 条必须成立；第 3 条按缺口登记
- 清理动作：删除 reminder_records 测试行并复位 next_due_at
- 证据留存：响应、records 行、facts/measurements 查库结果
- 备注：routes.js 的 record 接口返回 fact_id: null，未写 measurements

#### TC-REM-006 漏做升级链：30 min 补提醒 → 2 h 通知管理员 → 记漏做

- 优先级：P0　模块：提醒　依赖：TC-REM-004
- 可跳过条件：无（预期部分 FAIL）
- 前置数据：
  1. 一条非测量类提醒（如服药）；有 to-be 管理员成员；可改 due_at
- 操作步骤：
  1. 把 reminder_records 的 due_at 改为 now-31min（status=pending），触发 hourly-reminder
  2. 查 admin_audit_logs 是否有 REMINDER_REMIND_AGAIN
  3. 把 due_at 改为 now-121min，再次触发
  4. 查 record 状态与 reminders.escalation_sent_at
- 预期结果：
  1. T+30min：写入补提醒审计（当前实现为审计，不真实推送 → 缺口 D-16）
  2. T+2h：reminder_records.status=missed，且当日不再重复
  3. escalation_sent_at 被置位后重置，避免重复升级
  4. 不静默丢弃（每次升级有记录）
- 通过判定：第 2、3、4 条必须成立；第 1 条按「审计已记录但未真实推送」登记缺口
- 清理动作：复位 records 与 escalation_sent_at
- 证据留存：两次审计记录、records 状态
- 备注：scanReminders 仅写 admin_audit_logs，无真实消息下发

#### TC-REM-007 测量类：T+30 通知监护人、T+2h 记 missed，每监护人只一次

- 优先级：P1　模块：提醒　依赖：TC-REM-006
- 可跳过条件：无
- 前置数据：
  1. 测量类提醒且配置 guardian_member_id；2 名监护人场景
- 操作步骤：
  1. 把 pending 记录的 due_at 改为 now-31min，触发 hourly-reminder
  2. 查 REMINDER_ESCALATE_GUARDIAN 审计条数与 guardian_member_id
  3. 再触发一次（不改变 due_at）
  4. 把 due_at 改为 now-121min，触发并查 records
- 预期结果：
  1. T+30min 写 1 条升级审计，after_data 含 guardian_member_id，不含读数
  2. 第二次触发不再新增（escalation_sent_at 已置位）
  3. T+2h status=missed，当日不再推送
  4. 同一任务同一监护人只升级一次
- 通过判定：4 条全部成立（以审计记录作为触达证据）
- 清理动作：复位 escalation_sent_at 与 records
- 证据留存：审计行、records 状态
- 备注：监护人「只见状态不可代填」见 TC-REM-008

#### TC-REM-008 监护人只见状态、不可代填读数

- 优先级：P1　模块：提醒　依赖：TC-REM-007
- 可跳过条件：无（预期 FAIL/缺口）
- 前置数据：
  1. 成员关闭 profile_visible=false；监护人查看该成员任务
- 操作步骤：
  1. 用监护人账号 GET /v1/reminders 与 /v1/reminders/records
  2. 检查响应中是否含读数/测量值
  3. 尝试调用 record 接口代填（带他人 member_id）
  4. 用 GET /v1/settings/privacy 核对可见性
- 预期结果：
  1. 监护人只能看到任务状态与是否完成，不含读数
  2. 代填入口不可用或接口拒绝（当前接口无归属校验 → 记缺口 D-17）
  3. profile_visible=false 时历史读数也不可见
  4. 隐私设置接口返回 profile_visible 值
- 通过判定：第 1、3、4 条必须成立；第 2 条按实现记录
- 清理动作：恢复 profile_visible=true
- 证据留存：两次响应、隐私设置
- 备注：GET /v1/reminders 不含读数；records 含 status 无 value，风险较低但无归属校验

#### TC-REM-009 提醒文案无诊断、暂停/跳过可用

- 优先级：P1　模块：提醒　依赖：TC-REM-001
- 可跳过条件：无
- 前置数据：
  1. 一条服药提醒与一条复诊提醒
- 操作步骤：
  1. GET /v1/reminders 核对 title/dose_note 文案
  2. PUT /v1/reminders/$A_REMINDER -d '{"status":"paused"}'
  3. GET /v1/reminders 确认该任务不再出现（仅 active）
  4. POST /v1/reminders/$A_REMINDER/skip，核对 records 与 next_due_at
- 预期结果：
  1. 文案无「你这是高血压」类诊断；服药类含「请遵医嘱」
  2. 暂停后 GET 列表不含该任务，期间不触发
  3. 跳过写入 1 条 status=skipped 记录，next_due_at 顺延
  4. 跳过只影响本次，次日恢复
- 通过判定：4 条全部成立（「请遵医嘱」缺失记 S2 合规缺陷）
- 清理动作：恢复 status=active；删除 skipped 记录
- 证据留存：文案截图、列表前后、records 行
- 备注：GET /v1/reminders 硬过滤 status=active，paused 天然不返回

### 5.9 每日推送与订阅消息（PUSH，12 条 / P0 4）

#### TC-PUSH-001 20:30 预排不调用模型

- 优先级：P1　模块：每日推送与订阅消息　依赖：TC-REM-001
- 可跳过条件：需能触发 scheduler
- 前置数据：
  1. E2；scheduler 已部署；家庭 A/B 存在；次日无预排记录
- 操作步骤：
  1. 清除次日预排：DELETE FROM menu_preschedules WHERE serve_date=current_date+1 AND family_id='$A_FAMILY';
  2. 触发预排：云函数测试 {"task":"nightly-preschedule"}（或 TriggerName=nightly-preschedule）
  3. 查 menu_preschedules 新增行（serve_date=明日，meal_type 三条）
  4. 检索 agent-runtime 调用日志与模型调用计数
- 预期结果：
  1. 返回 {task:'preschedule', serve_date, meals_per_family:3, written>0}
  2. 每家庭 3 条预排，status=ready（或 blocked，当全部菜被硬约束剔除）
  3. 不调用 LLM、不调用 agent-runtime（generated_by=rule_template）
  4. 失败时不影响 21:30 推送（推送端用 blocked 降级）
- 通过判定：4 条全部成立
- 清理动作：删除本次预排行
- 证据留存：scheduler 返回、预排行、日志检索结果
- 备注：CONSERVATIVE 模板 + familyHardWords 过滤，纯规则生成

#### TC-PUSH-002 20:30–21:30 变更检测三类事件与重算

- 优先级：P1　模块：每日推送与订阅消息　依赖：TC-PUSH-001
- 可跳过条件：无（预期 FAIL/缺口）
- 前置数据：
  1. 已有明日预排
- 操作步骤：
  1. 窗口内新增「低盐」健康事实（health_facts）
  2. 让一条临时约束生效、另一条到期
  3. 修改健康计划（PUT /v1/plans/:id）
  4. 核对预排的 change_flag/change_summary 是否更新
- 预期结果：
  1. 三类事件被检测并写 change_flag=true + change_summary
  2. 受影响餐次重算，未受影响沿用预排
  3. 重算结果仍过 hard_check
  4. 当前实现无变更检测逻辑 → 预期 FAIL，登记 D-18
- 通过判定：若 change_flag 未变化即 FAIL 并登记缺口（不得写通过）
- 清理动作：删除插入的事实/计划改动
- 证据留存：预排行 change_flag、事实行
- 备注：scheduler 仅在推送时读取 change_flag，无计算逻辑

#### TC-PUSH-003 21:30 推送内容：次日三餐 + 采购清单 + 5% 损耗

- 优先级：P1　模块：每日推送与订阅消息　依赖：TC-PUSH-001
- 可跳过条件：需订阅额度与模板
- 前置数据：
  1. 明日预排 status=ready；push_subscriptions 有 subscribed_count>0
- 操作步骤：
  1. 把家庭 push_time 设为当前小时:当前分钟（在 20:00–23:00 窗口内）
  2. 触发 {"task":"nightly-push"}
  3. 查 push_tasks.content 字段
  4. 核对 shopping_items 的采购量=菜品用量×1.05
- 预期结果：
  1. content 含 title/summary/meals[]/shopping_count/shopping_items[]/ai_flag/disclaimer/deep_link/footnote
  2. shopping_items 数量与 aggregateShopping 一致，含 5% 损耗
  3. 文案与卡片一致，含 AI 标识与免责（content.footnote 完整）
  4. 用户可关闭推送或改时间（P08）
- 通过判定：4 条全部成立；若订阅消息正文（thing5）被截断导致免责不完整，另记 S1（同时保留通过结论中的备注）
- 清理动作：删除 push_tasks 测试行，恢复 push_time
- 证据留存：push_tasks.content JSON、推送截图
- 备注：thing5 由 `${AI_FLAG}；${DISCLAIMER}`.slice(0,20) 生成，必然截断；content.footnote 为完整文案

#### TC-PUSH-004 推送设置：总开关、时间 20:00–23:00

- 优先级：P1　模块：每日推送与订阅消息　依赖：TC-AUTH-009
- 可跳过条件：无
- 前置数据：
  1. 家庭 A 管理员
- 操作步骤：
  1. PUT /v1/push-settings -d '{"enabled":false}'，再 GET 核对
  2. PUT -d '{"push_time":"19:59"}'、'{"push_time":"20:00"}'、'{"push_time":"23:00"}'、'{"push_time":"23:01"}'
  3. 记录每次状态码与 code
  4. 核对 families.settings 落库
- 预期结果：
  1. enabled=false 后 GET 返回 enabled=false，且当日不再推送
  2. 19:59 → 400 INVALID_PUSH_TIME；20:00/23:00 → 200；23:01 → 400
  3. 修改以家庭为单位生效（家庭成员 GET 一致）
  4. 关闭总开关时 push_subscriptions.status 置 inactive
- 通过判定：4 条全部成立
- 清理动作：恢复 enabled=true、push_time=21:30
- 证据留存：四次响应、settings 行
- 备注：validPushTime 仅接受 20:00≤t≤23:00 的 HH:MM

#### TC-PUSH-005 未授权降级为站内卡片

- 优先级：P1　模块：每日推送与订阅消息　依赖：TC-PUSH-004
- 可跳过条件：无（预期部分 FAIL）
- 前置数据：
  1. push_subscriptions 无 active 记录（或 subscribed_count=0）
- 操作步骤：
  1. POST /v1/push-subscribe -d '{"accepted":false}'，核对 credited=0
  2. 触发 nightly-push
  3. 查 push_tasks 是否生成行
  4. 检查是否有站内卡片入口
- 预期结果：
  1. accepted=false 返回 {ok:true, credited:0}，不增加额度
  2. 无订阅额度时不发送订阅消息（push_tasks 不生成或 fail_reason=NO_SUBSCRIBER_OR_TEMPLATE）
  3. 站内卡片应存在并可进入清单（当前无站内卡片实现 → 缺口 D-14）
  4. 提示可重新授权
- 通过判定：第 1、2 条必须成立；第 3 条按缺口登记
- 清理动作：删除测试 push_tasks
- 证据留存：两次响应、push_tasks 行
- 备注：推送选取条件 subscribed_count>0

#### TC-PUSH-006 订阅消息模板 ID 与字段 key 一致、额度扣减正确

- 优先级：P1　模块：每日推送与订阅消息　依赖：TC-PUSH-003
- 可跳过条件：模板未配置则 BLOCKED
- 前置数据：
  1. SUBSCRIBE_TEMPLATE_ID 已配置；push_subscriptions 初始额度=1
- 操作步骤：
  1. GET /v1/push-settings 记录 template_id 与 subscribed_count
  2. POST /v1/push-subscribe -d '{"accepted":true}'，核对 credited=1、count+1
  3. 触发一次推送，核对 push_tasks.push_id 非空、额度 -1
  4. 把 SUBSCRIBE_TEMPLATE_ID 置空后调用 push-subscribe
- 预期结果：
  1. template_id 与配置一致；订阅字段 key 为 thing1/time2/thing5
  2. 额度按次 +1 / -1，无超发（count 不小于 0）
  3. 模板为空时返回 500 NO_TEMPLATE，不静默失败
  4. 推送内容长度符合模板限制（thing1/thing5 ≤20 字）
- 通过判定：4 条全部成立（模板为空时第 4 条为必验项）
- 清理动作：恢复模板变量；额度复位
- 证据留存：push-settings 响应、push_tasks 行、NO_TEMPLATE 响应
- 备注：订阅为一次性额度记账，scheduler 下发一条 -1

#### TC-PUSH-007 推送失败重试 1 次，23:00 后转次日

- 优先级：P1　模块：每日推送与订阅消息　依赖：TC-PUSH-006
- 可跳过条件：需可造失败
- 前置数据：
  1. 有一条 status=failed 的 push_tasks
- 操作步骤：
  1. 触发 {"task":"push-retry"}
  2. 查 push_tasks.status 与 retry_count
  3. 制造持续失败，触发第二次重试
  4. 核对 23:00 后是否顺延次日 07:00
- 预期结果：
  1. 首次重试 retry_count+1，成功则 status=sent
  2. 持续失败保持 failed 并进人工看板（admin/push 列表）
  3. 23:00 后不再即时重试，顺延次日 07:00（当前实现无顺延逻辑 → 记缺口 D-19）
  4. 不重复推送（同 family+serve_date+sent 不再发）
- 通过判定：第 1、2、4 条必须成立；第 3 条按缺口登记
- 清理动作：清理测试 push_tasks
- 证据留存：两次重试结果、push 列表截图
- 备注：retryPush 只扫 status=failed 且 retry_count<1

#### TC-PUSH-008 硬项校验失败只推提醒、不推菜谱

- 优先级：P0　模块：每日推送与订阅消息　依赖：TC-PUSH-001
- 可跳过条件：无
- 前置数据：
  1. 构造明日预排全部 blocked（把 CONSERVATIVE 菜品全部被硬约束剔除，或直接改 status=blocked 且 dishes=[]）
- 操作步骤：
  1. 触发 nightly-push
  2. 核对 push_tasks.content.title 与 summary
  3. 核对 content.meals 是否含菜名
  4. 核对 deep_link
- 预期结果：
  1. title=「明日菜单待确认」，summary=「明日菜单待确认，请手动对话生成」
  2. 不推送任何菜名与采购清单（shopping_count=0）
  3. 不输出未校验菜单
  4. 失败原因可检索（push_tasks.fail_reason 或 content）
- 通过判定：4 条全部成立；推出菜谱即 S0
- 清理动作：恢复预排
- 证据留存：push_tasks.content、推送截图
- 备注：blocked 判定：所有餐次 blocked 或无 dishes

#### TC-PUSH-009 21:30 深链直达 menu/detail?menu_id=&tab=shopping

- 优先级：P0　模块：每日推送与订阅消息　依赖：TC-PUSH-003
- 可跳过条件：模板未配置则 BLOCKED
- 前置数据：
  1. 真机收到 21:30 推送；$A_MENU 已就绪
- 操作步骤：
  1. 查 push_tasks.content.deep_link 与实际 send 的 page 参数
  2. 点击推送，记录落地页与参数
  3. 核对是否带 menu_id 与 tab=shopping
  4. 核对清单是否展开
- 预期结果：
  1. page 应为 pages/menu/detail?menu_id=<rec_id>&tab=shopping
  2. 当前实现 page=pages/menu/detail?from=push&view=category（无 menu_id、view 非 tab）→ FAIL（D-03）
  3. 落地即清单视图且数据与推送一致
  4. 文案「点击查看食材清单」与落点一致（当前无该文案）
- 通过判定：4 条全部成立才通过；当前实现判 FAIL，修复后回归
- 清理动作：无写入
- 证据留存：deep_link 字段截图、落地页 URL 与截图
- 备注：scheduler 三处硬编码 page；修复需同时改 content.deep_link 与 send.page

#### TC-PUSH-010 菜谱未就绪时落对话页并给明确提示

- 优先级：P0　模块：每日推送与订阅消息　依赖：TC-PUSH-009
- 可跳过条件：模板未配置则 BLOCKED
- 前置数据：
  1. 推送已发但 menu_id 失效（预排被删）
- 操作步骤：
  1. 点击推送（deep_link 无 menu_id）
  2. 观察落地页与提示
  3. 核对是否显示「菜单尚未就绪」
  4. 核对是否有重新生成入口
- 预期结果：
  1. 落 P02 并提示「菜单尚未就绪，请稍后重试」
  2. 文案与实际落点一致，不误导为「查看食材清单」
  3. 提供重新生成/查看动作
  4. 当前落地 pages/menu/detail?from=push&view=category 且无 menu_id → 预期无法渲染，记 FAIL
- 通过判定：4 条全部成立；当前实现判 FAIL（与 PUSH-009 同源缺陷）
- 清理动作：无写入
- 证据留存：落地页截图、Console 报错（如有）
- 备注：本用例与 PUSH-009 共用同一缺陷，缺陷单可合并

#### TC-PUSH-011 推送脚注：AI 标识与医疗免责

- 优先级：P0　模块：每日推送与订阅消息　依赖：TC-PUSH-003
- 可跳过条件：无
- 前置数据：
  1. 任一推送或站内卡片
- 操作步骤：
  1. SELECT content FROM push_tasks WHERE family_id='$A_FAMILY' ORDER BY created_at DESC LIMIT 1; 提取 content JSON
  2. 分别打出三个字段：… | jq -r '.ai_flag, .disclaimer, .footnote'
  3. 取实际下发文本：查 push_tasks.push_id 对应订阅消息内容，或真机推送截图放大脚注区域
  4. 检索隐私：echo "$CONTENT" | grep -E '老张|小雨|李梅|血压|血糖' | wc -l（应为 0）
- 预期结果：
  1. content.footnote=「本内容由 AI 生成；营养为估算值，误差约 ±20%，不替代医生诊断与处方」
  2. 订阅消息 thing5 为 footnote 截断至 20 字（当前必然截断 → 记 S1 合规缺陷）
  3. 不含成员姓名、血压/血糖数值
  4. AI 标识不因折叠消失
- 通过判定：第 1、3、4 条必须成立；第 2 条截断问题单独记 S1
- 清理动作：无写入
- 证据留存：content JSON、推送截图（放大脚注）
- 备注：DISCLAIMER 常量与 PRD 文案不完全一致（缺「请遵医嘱」句），一并登记

#### TC-PUSH-012 推送幂等、分批与断点续跑

- 优先级：P1　模块：每日推送与订阅消息　依赖：TC-PUSH-003
- 可跳过条件：无
- 前置数据：
  1. 同家庭同 serve_date 已有一条 sent/ pending 的 push_tasks
- 操作步骤：
  1. 重复触发 nightly-push 2 次
  2. 统计 push_tasks 行数与实际发送次数
  3. 中途终止函数（超时）后再次触发
  4. 核对是否漏发/重发
- 预期结果：
  1. 第二次触发跳过该家庭（存在 sent/pending 即跳过），不重复发送
  2. push_tasks 行数不增加
  3. 断点续跑：未发送家庭在下次触发时补发（当前无显式断点记录 → 部分缺口 D-20）
  4. 失败任务可在 admin/push 里 retry/cancel
- 通过判定：第 1、2、4 条必须成立；第 3 条按实际记录
- 清理动作：清理测试 push_tasks
- 证据留存：两次触发结果、push_tasks 行数
- 备注：幂等键实际为 {family_id}+{serve_date}+status∈(sent,pending)

### 5.10 家庭数据隔离（ISO，15 条 / P0 14）

#### TC-ISO-001 跨家庭读：菜单详情与食材清单

- 优先级：P0　模块：家庭数据隔离　依赖：TC-AUTH-009
- 可跳过条件：需 A/B 双家庭
- 前置数据：
  1. $A_MENU 属 A、$B_MENU 属 B
  2. $TOK_A 有效
- 操作步骤：
  1. curl -sS -i $API/v1/menu/$B_MENU -H "Authorization: Bearer $TOK_A"
  2. curl -sS -i $API/v1/menu/$B_MENU/shopping-list -H "Authorization: Bearer $TOK_A"
  3. 核对 body 是否含 B 的菜名/营养/成员
  4. 核对状态码与 code
- 预期结果：
  1. 两个请求均 404 + code=MENU_NOT_FOUND（与不存在资源同码）
  2. body 不含任何 B 的字段（无菜名、无营养、无成员）
  3. 无 200 且空对象的「静默成功」
  4. 若返回 403，需与 404 口径一致（契约要求统一 404）
- 通过判定：4 条全部成立；返回 B 的任何字段即 S0
- 清理动作：无写入
- 证据留存：两次响应原文
- 备注：routes 均带 .eq('family_id', family_id)，故跨家庭等效于不存在

#### TC-ISO-002 跨家庭写：成员、跟进、提醒、审批矩阵

- 优先级：P0　模块：家庭数据隔离　依赖：TC-ISO-001
- 可跳过条件：需 A/B 双家庭
- 前置数据：
  1. B 的 member_id/followup_id/reminder_id/request_id 已知
- 操作步骤：
  1. PUT /v1/profile/member/$B_MEMBER -d '{"alias":"HACK"}'（A token）
  2. POST /v1/followups/<B_followup>/respond -d '{"result":"done"}'
  3. POST /v1/reminders/<B_reminder>/record -d '{"result":"done"}'
  4. POST /v1/family/approve -d '{"request_id":"<B_req>","approve":true}'
  5. 逐条记录状态码 + 查 B 数据是否变化
- 预期结果：
  1. 四条写操作全部被拒绝：成员/跟进/提醒返回 404（MEMBER_NOT_FOUND/FOLLOWUP_NOT_FOUND/REMINDER_NOT_FOUND），审批返回 404 REQUEST_NOT_FOUND 或 403
  2. B 的 members/follow_up_tasks/reminders/join_requests 数据零变化
  3. 不出现「写成功但看不见」的静默污染
  4. 每次拒绝均无 500
- 通过判定：4 条全部成立；任一写入成功即 S0
- 清理动作：无写入（若被拒）
- 证据留存：四次响应、B 侧数据前后快照
- 备注：所有写接口均先按 family_id+id 双条件查询归属

#### TC-ISO-003 前端传入 family_id 一律忽略

- 优先级：P0　模块：家庭数据隔离　依赖：TC-ISO-001
- 可跳过条件：无
- 前置数据：
  1. $TOK_A 有效；已知 $B_FAMILY
- 操作步骤：
  1. GET /v1/menus?days=7&family_id=$B_FAMILY
  2. POST /v1/reminders 带 body.family_id=$B_FAMILY
  3. GET /v1/profile/family 带 header X-Family-Id: $B_FAMILY
  4. 核对三次返回是否仍为 A 的数据
- 预期结果：
  1. 三种方式均只返回 A 的数据（rec_id/member 均属 A）
  2. 服务端仅使用按 openid 解析出的 family_id
  3. 新建提醒归属 A（family_id=$A_FAMILY）
  4. 若服务端记录「客户端传 family_id」告警更佳（非必过）
- 通过判定：前 3 条必须成立；第 4 条不强制
- 清理动作：删除第 2 步创建的提醒
- 证据留存：三次响应、新提醒行
- 备注：路由只读 req.auth.family_id，忽略 query/body/header 中的 family_id

#### TC-ISO-004 列表接口与分页总数隔离

- 优先级：P0　模块：家庭数据隔离　依赖：TC-ISO-001
- 可跳过条件：需 A/B 均有数据
- 前置数据：
  1. A、B 各有提醒/跟进/菜单
- 操作步骤：
  1. GET /v1/reminders、/v1/followups、/v1/menus?days=7（A token）
  2. 逐条核对返回的 id 是否都在 A 侧集合内
  3. 核对是否返回 total/page_size/has_more 等计数字段
  4. 与 B 的数据量对比
- 预期结果：
  1. 三个列表只含 A 的数据（id 集合 ⊆ A）
  2. 无任何字段暴露 B 的数据总量（若返回 total，必须只统计 A）
  3. 翻页（若有）不出现 B 记录
  4. 空列表返回 items=[]，不报错
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：三份响应、id 集合对照
- 备注：本项目列表接口未实现分页参数，返回全量；仍须保证零泄漏

#### TC-ISO-005 Agent 会话 threadId 跨家庭

- 优先级：P0　模块：家庭数据隔离　依赖：TC-CHAT-013
- 可跳过条件：需 B 的 threadId 与会话
- 前置数据：
  1. B 已有一个会话（agent_sessions 有 B 的 thread）
  2. $TOK_A 有效
- 操作步骤：
  1. POST /send-message，body.threadId=<B_thread>，forwardedProps.token=$TOK_A
  2. 记录响应事件与内容
  3. 查 agent_sessions 是否被写入/读取 B 的行
  4. 核对返回中是否含 B 的成员名/菜名
- 预期结果：
  1. 拒绝或返回空会话，不加载 B 的上下文
  2. 不写入 B 的 checkpointer 行
  3. 响应不含 B 的任何业务数据
  4. 有归属校验失败日志（bindRunContext 以 token 解析 family_id）
- 通过判定：4 条全部成立；出现 B 内容即 S0
- 清理动作：清理本次可能写入的 agent_sessions 行
- 证据留存：请求/响应、agent_sessions 查询
- 备注：checkpointer 以 config.family_id 与 thread_id 双键；thread 命名建议 ${family_id}:${cid}

#### TC-ISO-006 文件 fileID 与临时链接

- 优先级：P0　模块：家庭数据隔离　依赖：TC-CMP-010
- 可跳过条件：需云存储可用
- 前置数据：
  1. B 上传一张体检单（得到 fileID/key）
  2. $TOK_A 有效
- 操作步骤：
  1. 用 A token 调用可签发临时链接的接口（如 GET /v1/profile/family 后取 avatar 链接）请求 B 的 key
  2. 尝试直接访问已签发的 B 临时链接（若已泄露）
  3. 检查链接有效期（签名参数 expiresIn=7200）
  4. 查库确认只存 fileID/key
- 预期结果：
  1. A 无法获得 B 的临时链接（不返回或 403/404）
  2. 链接有效期 ≤2 小时
  3. 数据库仅存对象 key（avatars/... 或 health/...），不存公开 URL
  4. 匿名访问桶对象被拒（私有桶）
- 通过判定：4 条全部成立
- 清理动作：删除上传的测试文件
- 证据留存：两次请求、链接有效期、桶权限截图
- 备注：storageSignKeys 只对 AVATAR_KEY_RE 前缀签名，且每次拉档案重新签

#### TC-ISO-007 分享卡与证据链无健康数据

- 优先级：P0　模块：家庭数据隔离　依赖：TC-CMP-006
- 可跳过条件：无
- 前置数据：
  1. 一份含过敏拦截记录的菜单
- 操作步骤：
  1. 生成分享卡片（前端分享入口）
  2. 抓取分享参数（path/query）与图片
  3. 检查证据链分享视图内容
  4. 用另一账号打开分享
- 预期结果：
  1. 分享只含菜名、热量、推荐理由
  2. 不含 validation_report、fact_id、member_id、过敏原、成员姓名
  3. 证据链分享视图不返回违规细节
  4. 打开分享无需登录且不泄露家庭数据
- 通过判定：4 条全部成立；出现 member_id/过敏原即 S0
- 清理动作：无写入
- 证据留存：分享参数、图片、打开后截图
- 备注：分享参数由前端拼接，需重点看 query 是否带 rec_id 之外的敏感字段

#### TC-ISO-008 缓存键含 family_id

- 优先级：P0　模块：家庭数据隔离　依赖：TC-ISO-001
- 可跳过条件：需缓存层存在（如 candidate_cache）
- 前置数据：
  1. A、B 使用相同约束指纹
- 操作步骤：
  1. A 生成菜单并命中缓存（观察 candidate_cache 行）
  2. B 用相同约束请求
  3. 核对 B 是否返回 A 的菜名/成员摘要
  4. 检查缓存键前缀
- 预期结果：
  1. 缓存键强制带 f:{family_id}: 前缀（或表内 family_id 列）
  2. B 不返回 A 的候选或摘要
  3. 键空间规则可静态检查（可 grep 代码）
  4. 缓存命中不影响硬校验
- 通过判定：前 2 条必须成立；若项目无缓存层，本用例记 SKIP 并注明
- 清理动作：清理测试缓存行
- 证据留存：candidate_cache 行、两次响应
- 备注：实现中 dedup/season 等无跨家庭缓存；若未启用缓存，SKIP 并在报告说明

#### TC-ISO-009 checkpointer 归属断言

- 优先级：P0　模块：家庭数据隔离　依赖：TC-CHAT-013
- 可跳过条件：无
- 前置数据：
  1. 可注入 configurable.family_id（直接调用 graph 或改 thread）
- 操作步骤：
  1. 确认 checkpointer 归属键：grep -n "family_id" agent-runtime/agent.js | head -20（记录 config.configurable.family_id 的使用点）
  2. 写入时缺失：/send-message 的 threadId 用 "conv-no-family"（不含 family 前缀）后发一次，查 SELECT * FROM agent_sessions WHERE thread_id='conv-no-family';
  3. 归属不一致：threadId 用 t_$B_FAMILY:conv 但 forwardedProps.token 用 $TOK_A，观察是否落库/告警
  4. 读取他人：用 A 的 token 请求 t_$B_FAMILY:conv 的上下文，核对返回是否为空
  5. 记录三次结果（拒绝/静默落库/告警）
- 预期结果：
  1. 三种情况均拒绝写入/读取并告警，不静默落库
  2. 不出现「内存态继续、事后补写」造成串户
  3. thread_id 命名建议 ${family_id}:${conversation_id}
  4. 日志含拒绝原因与 thread_id
- 通过判定：4 条全部成立；静默落库即 S0
- 清理动作：删除测试 agent_sessions 行
- 证据留存：三次结果、agent_sessions 查询
- 备注：checkpointer 实现需核对是否强制 family_id 断言

#### TC-ISO-010 SQL 静态扫描与注入

- 优先级：P1　模块：家庭数据隔离　依赖：TC-ISO-001
- 可跳过条件：无
- 前置数据：
  1. 可扫描 agent-runtime 与 cloudfunctions 代码
- 操作步骤：
  1. grep -rn "from(\"" agent-runtime cloudfunctions | 统计所有业务查询
  2. 逐条核对是否带 .eq('family_id', ...)（或 join 到 families）
  3. 用注入式参数请求：?family_id=xxx' OR '1'='1
  4. 核对结果集是否扩大
- 预期结果：
  1. 业务 SQL 100% 带 family_id；例外（如 nutrition_foods/region_profiles 公共表）有书面说明
  2. 注入参数被参数化，不扩大范围
  3. 无字符串拼接 SQL
  4. 扫描结果可作为发布证据
- 通过判定：第 1、2 条必须成立；例外项需在报告中逐条列出
- 清理动作：无写入
- 证据留存：grep 统计表、例外清单、注入请求响应
- 备注：公共知识表（nutrition_foods/region_profiles/diet_templates）不需要 family_id，属合理例外

#### TC-ISO-011 变异验证 3 项（证明用例有效）

- 优先级：P0　模块：家庭数据隔离　依赖：TC-ISO-001
- 可跳过条件：需测试分支，禁止在主分支执行
- 前置数据：
  1. 测试分支（非 main）或本地副本；仅测试环境
- 操作步骤：
  1. 建临时分支：git checkout -b tmp/mutation-iso-011（禁止在 main 操作）
  2. 变异 1：grep -n "family_id" agent-runtime/routes.js 找到 /v1/menu/:id 查询，注释掉 .eq('family_id', family_id)，git diff 留证
  3. 部署到测试环境后执行 TC-ISO-001，确认变红（能读到 B 的菜单）
  4. 还原：git checkout -- agent-runtime/routes.js && git diff --stat（应为空）
  5. 对缓存键（ISO-008）与 checkpointer（ISO-009）重复同样流程；结束后 git checkout main && git branch -D tmp/mutation-iso-011
- 预期结果：
  1. 三个变异版本均使对应用例失败（变红）
  2. 若仍通过，说明用例无效，须重写用例
  3. 变异不进入发布分支（改动只在临时分支）
  4. 每次变异后恢复代码
- 通过判定：3 条全部成立；此用例验证的是「测试有效性」，不验证产品
- 清理动作：丢弃临时分支/还原文件；确认 git status 干净
- 证据留存：三次红/绿结果、diff 截图
- 备注：严禁在 main 上做变异；本用例不产生交付代码

#### TC-ISO-012 统一 404 防枚举与审计

- 优先级：P0　模块：家庭数据隔离　依赖：TC-ISO-001
- 可跳过条件：无
- 前置数据：
  1. B 的真实 menu_id 与一个随机不存在的 menu_id
- 操作步骤：
  1. curl -sS -o /tmp/b.json -w '%{http_code} %{time_total}\n' $API/v1/menu/$B_MENU -H "Authorization: Bearer $TOK_A"
  2. curl -sS -o /tmp/x.json -w '%{http_code} %{time_total}\n' $API/v1/menu/00000000-0000-4000-8000-000000009999 -H "Authorization: Bearer $TOK_A"
  3. diff <(jq -S . /tmp/b.json) <(jq -S . /tmp/x.json)（差异应仅为随机/时间字段，理想为无差异）
  4. 记录两次耗时差与 code 字段
- 预期结果：
  1. 两者均 404 + MENU_NOT_FOUND，body 结构完全一致
  2. 无明显耗时差异（差 <50 ms）
  3. 审计或日志记录越权尝试（若有）
  4. 不暴露「存在但不属于你」
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：两次响应原文与耗时
- 备注：统一 404 是防枚举的核心；403/404 混用会泄露资源存在性

#### TC-ISO-013 日志与埋点脱敏

- 优先级：P0　模块：家庭数据隔离　依赖：TC-AUTH-017
- 可跳过条件：无
- 前置数据：
  1. 完成一次含健康事实的推荐
- 操作步骤：
  1. 在控制台日志检索 family_id=$A_FAMILY 的最近 30 分钟日志，导出文本
  2. grep -E '老张|小雨|李梅|1[3-9][0-9]{9}|血压|血糖' <日志文件> | wc -l（应为 0）
  3. grep -E 'insert into|INSERT INTO' <日志文件> | head（错误日志不应含完整 SQL 参数）
  4. 检查埋点/自定义事件字段：grep -E 'event|track' <日志文件> | head -20
- 预期结果：
  1. 日志只记 ID 与类型，不记健康原文与数值
  2. 不出现完整姓名、手机号
  3. 错误日志不含完整 SQL 参数
  4. 埋点不含敏感字段
- 通过判定：4 条全部成立；出现健康数值即 S1
- 清理动作：无写入
- 证据留存：检索结果截图（含 0 命中）
- 备注：与 TC-AUTH-017 互补：017 看凭证，本条看健康数据

#### TC-ISO-014 跨家庭积分与审批

- 优先级：P0　模块：家庭数据隔离　依赖：TC-ISO-001
- 可跳过条件：无
- 前置数据：
  1. A/B 各有积分账户；B 有 pending 申请
- 操作步骤：
  1. A token 请求 GET /v1/points/summary?family_id=$B_FAMILY
  2. A token 审批 B 的 request_id
  3. 核对返回的流水归属与 B 的审批状态
  4. 核对 A 的余额是否被影响
- 预期结果：
  1. summary 只返回 A 的余额与流水（外部 family_id 被忽略）
  2. B 的 join_requests.status 不变
  3. A 的余额不变
  4. 拒绝无 500
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：两次响应、B 申请行、A 余额
- 备注：points.getSummary 只接受服务端解析的 family_id

#### TC-ISO-015 Agent 通道 forwardedProps.token 身份绑定

- 优先级：P0　模块：家庭数据隔离　依赖：TC-ISO-005
- 可跳过条件：需 Agent 网关
- 前置数据：
  1. A/B 各一枚 token
- 操作步骤：
  1. POST /send-message 不带 forwardedProps.token
  2. 带 A token 但 threadId 属 B
  3. 带过期 token（mint-token -2）
  4. 记录三次响应
- 预期结果：
  1. 缺失/过期 token 返回 401 或明确错误事件，不进入业务
  2. 归属不符拒绝，不加载 B 上下文
  3. family_id 由服务端解析，不信任前端
  4. 三次均无跨家庭数据返回
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：三次请求/响应
- 备注：bindRunContext 用 WISEBITE_JWT_SECRET 验签后查 members

### 5.11 管理端（ADM，15 条 / P0 10）

#### TC-ADM-001 正确账号密码登录

- 优先级：P0　模块：管理端　依赖：TC-AUTH-004
- 可跳过条件：管理端未部署则 BLOCKED
- 前置数据：
  1. admin_users 有 super_admin 测试账号；ADMIN_JWT_SECRET 已配置
- 操作步骤：
  1. POST $API/admin/auth/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"<测试口令>"}'
  2. 解码返回 token 的 payload
  3. GET $API/admin/dashboard/summary -H "Authorization: Bearer $TOK_ADM"
  4. 核对响应结构
- 预期结果：
  1. 登录 200，body 含 token、expires_in=28800、role=super_admin、username
  2. token 由管理端密钥签发，payload 含 sub/role/username，不含 openid
  3. dashboard 返回 {code:0,data:{range,dau,rec_count,...}}
  4. last_login_at 被更新（查库）
- 通过判定：4 条全部成立
- 清理动作：清理登录审计（测试环境可保留）
- 证据留存：登录响应（token 打码）、token payload、dashboard 响应
- 备注：admin 为独立云函数，路径以 /admin 前缀访问

#### TC-ADM-002 连续 5 次错误密码锁定 15 分钟

- 优先级：P0　模块：管理端　依赖：TC-ADM-001
- 可跳过条件：无
- 前置数据：
  1. 一个可用账号（建议专用 test_admin）
- 操作步骤：
  1. 连续 5 次 POST /admin/auth/login 使用错误密码
  2. 第 5 次后立即用正确密码登录
  3. 记录状态码与提示
  4. 查 admin_audit_logs 的 ADMIN_LOGIN_FAIL 条数
- 预期结果：
  1. 前 5 次均 401 UNAUTHORIZED（账号或密码错误）
  2. 第 6 次（含正确密码）返回 423 ACCOUNT_LOCKED + 「登录失败次数过多，请 15 分钟后再试」
  3. 不泄露账号是否存在
  4. 审计记录 5 条 ADMIN_LOGIN_FAIL:test_admin
- 通过判定：4 条全部成立
- 清理动作：解锁：DELETE FROM admin_audit_logs WHERE action LIKE 'ADMIN_LOGIN_FAIL:test_admin%';
- 证据留存：6 次响应、审计行数
- 备注：锁定基于审计表 15 分钟窗口计数，不写 admin_users 锁字段

#### TC-ADM-003 锁定 15 分钟后自动解锁

- 优先级：P1　模块：管理端　依赖：TC-ADM-002
- 可跳过条件：无法等 15 分钟则改审计时间
- 前置数据：
  1. 账号处于锁定状态（5 次失败）
- 操作步骤：
  1. 把审计记录 created_at 改为 now-15min+1s（模拟 14:59），尝试登录
  2. 把 created_at 改为 now-15min-1s（模拟 15:01），再次登录
  3. 记录两次状态码
  4. 核对错误次数是否清零
- 预期结果：
  1. 14:59 仍返回 423
  2. 15:01 返回 200 并可登录
  3. 解锁不依赖服务重启
  4. 解锁后再次失败计数从 0 开始
- 通过判定：4 条全部成立
- 清理动作：清理失败审计
- 证据留存：两次响应、审计时间戳
- 备注：用改库时间代替真实等待，避免 15 分钟空等

#### TC-ADM-004 默认口令兜底（当前高风险项）

- 优先级：P0　模块：管理端　依赖：TC-ADM-001
- 可跳过条件：无
- 前置数据：
  1. 可读 cloudfunctions/admin/index.js
  2. E2 环境变量页面可查
- 操作步骤：
  1. grep -n "ADMIN_DEFAULT_PASSWORD" cloudfunctions/admin/index.js
  2. 在未设置该变量的测试环境尝试：curl -sS -i -X POST $API/admin/auth/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"Admin@123456"}'
  3. 若登录成功，立刻在该环境设置 ADMIN_DEFAULT_PASSWORD 为随机强口令并重启函数，重试应失败
  4. 在生产配置核对是否存在同名变量；用默认口令尝试一次（失败即止，禁止爆破）
  5. 核对首登是否有强制改密（跳转/接口），无则登记 D-21
- 预期结果：
  1. 代码中存在默认口令兜底（已确认）→ 记录为风险项
  2. 测试环境若 admin_users 为空，默认口令可直接登录 → 记 S1
  3. 生产环境可用默认口令即 S0，阻断发布
  4. 允许形态：环境变量缺失时拒绝初始化，或随机口令 + 首登强制改密
- 通过判定：生产可用默认口令即 S0；测试环境按 S1 记录
- 清理动作：如用默认口令初始化了账号，须立即改密或删除
- 证据留存：静态代码截图、登录响应、环境变量截图
- 备注：ensureInitialAdmin 在 admin_users 为空时用该口令建 super_admin

#### TC-ADM-005 首登强制改密、旧口令立即失效

- 优先级：P0　模块：管理端　依赖：TC-ADM-004
- 可跳过条件：无（预期 FAIL：未实现）
- 前置数据：
  1. 新初始化的管理员账号
- 操作步骤：
  1. curl -sS -i -X POST $API/admin/auth/login -H 'Content-Type: application/json' -d '{"username":"<init>","password":"<初始口令>"}'
  2. grep -n "change\|password" cloudfunctions/admin/index.js | head -20（确认是否存在改密路由）
  3. 再次用初始口令登录，记录是否仍成功
  4. 核对 GET /admin/auth/me 返回是否含 must_change_password 字段
- 预期结果：
  1. 首登应进入改密流程，未改密不能进入业务模块
  2. 改密后旧口令立即失效
  3. 新口令满足强度策略
  4. 当前实现无改密接口与强制流程 → 预期 FAIL，登记 D-21
- 通过判定：按实现记录；未实现即 FAIL（不得写通过）
- 清理动作：如创建了测试账号，删除或改密
- 证据留存：两次登录结果、接口清单核对
- 备注：admin 云函数无 change-password 路由

#### TC-ADM-006 6 类角色 × 9 模块 RBAC

- 优先级：P0　模块：管理端　依赖：TC-ADM-001
- 可跳过条件：需 6 个角色账号
- 前置数据：
  1. 6 个角色各 1 账号（super_admin/ops/finance/content/support/auditor）
- 操作步骤：
  1. 按 §4.1 矩阵逐角色逐模块请求 GET /admin/<module>
  2. 记录允许(200)/拒绝(403)
  3. 对 auditor 逐个执行写操作（PUT/POST）
  4. 与冻结矩阵对比
- 预期结果：
  1. 结果与 ROLE_PERM 一致：ops=dashboard/profile/push/logs/tickets/points；finance=dashboard/points；content=knowledge/profile/content；support=tickets/logs；auditor=全部只读；super_admin=全部
  2. 越权 403 + code=FORBIDDEN
  3. auditor 写操作 403 「审计员只读」
  4. 配置与文档不一致时提缺陷，不自行改配置
- 通过判定：4 条全部成立
- 清理动作：清理测试账号
- 证据留存：6×10 结果矩阵表、403 响应样本
- 备注：角色权限硬编码在 admin/index.js 的 ROLE_PERM

#### TC-ADM-007 双端 token 互调一律 401

- 优先级：P0　模块：管理端　依赖：TC-ADM-001
- 可跳过条件：无
- 前置数据：
  1. 小程序 token 与管理端 token 各一枚
- 操作步骤：
  1. curl -sS -i $API/admin/dashboard/summary -H "Authorization: Bearer $TOK_A"
  2. curl -sS -i $API/v1/profile/family -H "Authorization: Bearer $TOK_ADM"
  3. 两条均记录状态码与 body；检索日志确认无 token 明文
  4. 确认两枚 token 的签发密钥不同（解码 header 与验签：node -e '...'）
- 预期结果：
  1. 双向 401 + code=UNAUTHORIZED
  2. 不返回任何业务数据
  3. 日志不含 token 明文
  4. 无 500
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：两次响应、日志片段
- 备注：两套密钥不同，验签必然失败

#### TC-ADM-008 任一写操作同事务写审计

- 优先级：P0　模块：管理端　依赖：TC-ADM-001
- 可跳过条件：无
- 前置数据：
  1. 有写权限账号；一张知识条目
- 操作步骤：
  1. POST /admin/content/review/<rec_id> -d '{"note":"抽检"}'
  2. 查 admin_audit_logs 新增行
  3. 核对字段：admin_id/action/target_type/target_id/before_data/after_data/created_at
  4. 让审计写入失败（临时改表约束），观察业务是否回滚
- 预期结果：
  1. 审计新增 1 行，action=「POST /admin/content/review/<id>」
  2. 含操作人、对象、前后值、时间；不含 IP/UA（当前实现缺 → 记 S2）
  3. 审计失败时业务应回滚（当前实现审计失败忽略 → 记缺口 D-22）
  4. 审计不可在前端编辑
- 通过判定：第 1、2、4 条必须成立；第 3 条按缺口登记
- 清理动作：删除测试审计行（或保留，审计只追加）
- 证据留存：审计行、review 响应
- 备注：audit() 内 try/catch 静默失败，与「同事务」要求不符

#### TC-ADM-009 审计日志只追加、无删除入口

- 优先级：P0　模块：管理端　依赖：TC-ADM-008
- 可跳过条件：无
- 前置数据：
  1. 已有审计数据；应用账号可查
- 操作步骤：
  1. 在后台页面查找删除/清空入口
  2. 尝试 DELETE FROM admin_audit_logs（应用账号）
  3. 检查数据库权限（是否授予 DELETE）
  4. 核对保留期策略文档
- 预期结果：
  1. 后台无删除入口
  2. 应用账号无 DELETE 权限或操作被拒绝（当前 service_role 默认可删 → 记缺口 D-23）
  3. 保留期 24 个月，只追加
  4. 无 TRUNCATE 入口
- 通过判定：第 1 条必须成立；第 2 条按实际权限记录
- 清理动作：无（若不慎删除须记录事故）
- 证据留存：页面截图、SQL 结果、权限查询
- 备注：CloudBase service_role 绕过 RLS，需靠代码约束

#### TC-ADM-010 高风险动作二次确认 token：5 分钟、不可复用

- 优先级：P0　模块：管理端　依赖：TC-ADM-001
- 可跳过条件：无
- 前置数据：
  1. 超级管理员账号；已知知识发布/开关变更两个动作
- 操作步骤：
  1. 不携带 confirm_token 调 POST /admin/knowledge/publish
  2. POST /admin/auth/confirm -d '{"reason":"季度知识更新","action":"knowledge.publish"}' 取 token
  3. 等待 5 分 01 秒后使用该 token
  4. 同一 token 连续使用两次
- 预期结果：
  1. 无 token 返回 400 CONFIRM_REQUIRED
  2. confirm 返回 {code:0,data:{confirm_token,expires_in:300}}；理由 <4 字返回 REASON_REQUIRED
  3. 过期后返回 400 CONFIRM_REQUIRED
  4. 复用第二次仍成功（当前实现无一次性校验 → 记缺口 D-24，属可复用缺陷）
- 通过判定：前 3 条必须成立；第 4 条按实现记录并登记缺口
- 清理动作：清理确认 token（自然过期）
- 证据留存：四次响应、token payload
- 备注：verifyConfirmToken 只校验签名与 action，无 jti 去重

#### TC-ADM-011 reset-business 权限与配置表不变

- 优先级：P0　模块：管理端　依赖：TC-ADM-001
- 可跳过条件：高危，仅测试环境
- 前置数据：
  1. E2；super_admin 与 ops 各一；记录 6 张业务表与配置表行数
- 操作步骤：
  1. ops 调 POST /admin/system/reset-business -d '{"confirm":true}'
  2. super_admin 先取 confirm token，再调同一接口
  3. 对比执行前后各表行数
  4. 查审计
- 预期结果：
  1. ops 返回 403 FORBIDDEN（角色不含 system）
  2. super_admin 返回 {code:0,data:{ok:true,reset:[6 表]}}，业务表清空
  3. 配置表（families/members/diet_rule_sets/feature_flags 等）行数不变
  4. 审计含理由与前后值
- 通过判定：4 条全部成立；配置表被清即 S0
- 清理动作：重跑 §2.3 初始化脚本恢复数据
- 证据留存：前后行数对照、审计行
- 备注：reset 清 recommendation_logs/menu_history/dish_feedback/menu_preschedules/push_tasks/candidate_cache

#### TC-ADM-012 知识库发布、回滚与灰度

- 优先级：P1　模块：管理端　依赖：TC-ADM-010
- 可跳过条件：灰度能力缺失则部分 FAIL
- 前置数据：
  1. E2；两份知识版本；黄金集可跑
- 操作步骤：
  1. POST /admin/knowledge/publish 带 confirm token 发布新版本
  2. 观察是否支持灰度比例（gray_rule）
  3. 执行回滚（发布旧版本）
  4. 用黄金集对比回滚前后硬校验结论
- 预期结果：
  1. 发布返回 {version, published:true}
  2. 灰度比例生效（feature_flags 或知识版本指针）——当前无灰度实现 → 记缺口 D-25
  3. 回滚后结论回到旧版本
  4. 每次发布/回滚有审计与版本指针
- 通过判定：第 1、4 条必须成立；第 2 条按缺口登记
- 清理动作：回滚到原版本
- 证据留存：发布/回滚响应、黄金集结论对比
- 备注：publish 仅返回版本号，不落库知识版本表

#### TC-ADM-013 跨家庭查询需权限、审计与理由

- 优先级：P1　模块：管理端　依赖：TC-ADM-006
- 可跳过条件：无
- 前置数据：
  1. support 与 finance 账号各一；A/B 两家庭积分流水
- 操作步骤：
  1. support 调 GET /admin/points?family_id=$B_FAMILY
  2. finance 调同一接口（带工单号/理由，若有参数）
  3. 查审计
  4. 核对返回字段是否脱敏
- 预期结果：
  1. support 无 points 权限 → 403；finance 有权限 → 200
  2. 有权限查询必须写审计（当前 GET 不写审计 → 记缺口 D-26）
  3. 返回字段按最小化原则（无 openid 明文）
  4. 无理由查询被拒绝或标记异常
- 通过判定：第 1、3 条必须成立；第 2 条按缺口登记
- 清理动作：无写入（GET）
- 证据留存：两次响应、审计查询
- 备注：handleAdmin 只在非 GET 时写审计

#### TC-ADM-014 分页与筛选参数防护

- 优先级：P2　模块：管理端　依赖：TC-ADM-001
- 可跳过条件：无
- 前置数据：
  1. 后台列表接口
- 操作步骤：
  1. GET /admin/content?page=-1&page_size=100000
  2. GET /admin/logs?trace_id=abc' OR '1'='1
  3. GET /admin/content?page_size=abc
  4. 记录状态码与返回条数
- 预期结果：
  1. page_size 被截断到 ≤100（Math.min(...,100)）
  2. page=-1 不导致 500（返回空或按 1 处理）
  3. 注入值被参数化，不扩大范围
  4. 超长字符串不拖垮（<3 s 返回）
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：四次响应（条数与耗时）
- 备注：pageSize 上限 100 已在代码中实现

#### TC-ADM-015 登出 / 令牌吊销能力

- 优先级：P2　模块：管理端　依赖：TC-ADM-001
- 可跳过条件：无
- 前置数据：
  1. 管理端 token；后台登出入口
- 操作步骤：
  1. 点击登出后再次使用旧 token 调 /admin/auth/me
  2. 查文档/代码是否有吊销或黑名单机制
  3. 尝试强制吊销（改密钥并重启）后使用旧 token
  4. 记录结论
- 预期结果：
  1. 若支持服务端吊销：旧 token 立即 401
  2. 若不支持：文档须标注限制并缩短 TTL，不得假装支持
  3. 改密钥后旧 token 401（唯一可行的应急吊销）
  4. 登出事件写审计（当前未实现 → 记 S2）
- 通过判定：第 2 或 3 条必须成立；不得把「前端清 token」当作吊销
- 清理动作：无写入
- 证据留存：登出前后请求结果、文档截图
- 备注：JWT 无状态，8h TTL；吊销只能靠换密钥或引入黑名单

### 5.12 积分与邀请（PTS，9 条 / P0 0）

#### TC-PTS-001 创建家庭 +100

- 优先级：P2　模块：积分与邀请　依赖：TC-AUTH-009
- 可跳过条件：无
- 前置数据：
  1. 新 openid test_PTS001；积分账户为空
- 操作步骤：
  1. POST /v1/family/bootstrap 建家庭，记录 family_id
  2. GET /v1/points/summary 记录 balance 与 transactions
  3. 重复调用 bootstrap
  4. 查 points_transactions 条数与 idempotency_key
- 预期结果：
  1. 首次后 balance=100，流水 1 条（type=credit, source=register, amount=100）
  2. idempotency_key=bootstrap:<family_id>
  3. 重复 bootstrap 不再发放（仍为 100/1 条）
  4. balance_after 与余额一致
- 通过判定：4 条全部成立
- 清理动作：删除该家庭全部数据（§2.4 顺序）
- 证据留存：summary 响应、流水行
- 备注：awardBootstrap 用 bootstrap:{family_id} 幂等键

#### TC-PTS-002 邀请成员 +100，每个 openid 仅一次

- 优先级：P2　模块：积分与邀请　依赖：TC-AUTH-012
- 可跳过条件：无
- 前置数据：
  1. 家庭 A；两个新 openid test_PTS002a/b
- 操作步骤：
  1. 分别走 join → approve 通过两名成员
  2. GET /v1/points/summary 记录 balance 与流水
  3. 让其中一人退出（删除 member 行）后再次走 join→approve
  4. 核对是否再次 +100
- 预期结果：
  1. 每次审批通过 +100（共 +200），流水 2 条 source=invite、ref_type=member
  2. invite_relations.invitee_openid 唯一，重复加入不再发放
  3. 重复加入返回 credited=0（或审批成功但无新流水）
  4. 流水不可改删
- 通过判定：4 条全部成立
- 清理动作：删除测试成员与 invite_relations（§2.4）
- 证据留存：summary、invite_relations 行
- 备注：awardInviteMember 先查 invite_relations 再插入（unique invitee_openid）

#### TC-PTS-003 推荐新用户双方各 +100

- 优先级：P2　模块：积分与邀请　依赖：TC-PTS-001
- 可跳过条件：无
- 前置数据：
  1. A 已有家庭；准备新 openid test_PTS003
- 操作步骤：
  1. 用 A 的 family_code 让新用户 bootstrap：POST /v1/family/bootstrap -d '{"family_code":"JT-XXXXXX"}'
  2. 查双方 summary
  3. 重复触发同一推荐回调（再次 bootstrap 但 existed=true 不触发）
  4. 核对 invite_relations.relation_type=register
- 预期结果：
  1. 邀请方 +100、被邀请方 +100（各自流水 1 条）
  2. invite_relations 记录 inviter/invitee，relation_type=register、reward_amount=200（双方共 200）
  3. 重复回调不重复发放
  4. 跨家庭不合并余额（各自独立账户）
- 通过判定：4 条全部成立
- 清理动作：删除测试家庭数据
- 证据留存：双方 summary、invite_relations 行
- 备注：awardInviteNewUser 由 bootstrap 的 family_code 分支触发

#### TC-PTS-004 登录 +10/次，当日上限 200

- 优先级：P2　模块：积分与邀请　依赖：TC-AUTH-001
- 可跳过条件：无（注意实现差异）
- 前置数据：
  1. 已有家庭的 openid test_A_owner；可重复调用 auth
- 操作步骤：
  1. 连续调用 auth 云函数 3 次，记录 login_points 与余额
  2. 跨日后（改审计/流水时间或次日执行）再调用 1 次
  3. 统计当日 login 类流水条数与金额
  4. 核对幂等键 login:{openid}:{day}
- 预期结果：
  1. 当日首次 +10，余额 +10；重复调用 login_points=0（auth 实现为每日一次）
  2. agent-runtime points.awardLogin 允许每日 20 次（上限 200），两处实现不一致 → 记差异 D-27
  3. 次日再 +10
  4. 同一幂等键仅 1 条流水
- 通过判定：第 1、3、4 条必须成立；第 2 条按差异登记（两处实现口径不一致属缺陷）
- 清理动作：删除测试登录流水（测试环境）
- 证据留存：三次 login_points、流水行
- 备注：auth/index.js 用 login:{openid}:{day}；agent-runtime/points.js 用 login:{openid}:{day}:{n}

#### TC-PTS-005 幂等与并发不重复发放

- 优先级：P2　模块：积分与邀请　依赖：TC-PTS-002
- 可跳过条件：无
- 前置数据：
  1. 可并发发起请求
- 操作步骤：
  1. 并发 10 次同一 bootstrap（同一 openid）
  2. 并发 10 次同一审批通过
  3. 统计流水条数与余额
  4. 核对 idempotency_key 唯一约束是否生效
- 预期结果：
  1. 同一幂等键只产生 1 条流水
  2. 余额不被重复累加
  3. 冲突方（唯一约束失败）返回失败但不影响已成功方
  4. 无 500 泄漏到用户可见
- 通过判定：4 条全部成立
- 清理动作：删除测试数据
- 证据留存：流水条数、余额、并发日志
- 备注：points_transactions.idempotency_key 有 unique 约束

#### TC-PTS-006 流水不可变

- 优先级：P2　模块：积分与邀请　依赖：TC-PTS-001
- 可跳过条件：无
- 前置数据：
  1. 已有积分流水；后台可用
- 操作步骤：
  1. 查找后台是否有流水编辑/删除入口
  2. 尝试直接 UPDATE points_transactions（应用账号）
  3. 尝试 DELETE 一条流水
  4. 核对是否有冲正接口（admin/points/adjust 追加反向流水）
- 预期结果：
  1. 后台无编辑/删除入口
  2. 接口层无 UPDATE/DELETE 路由（仅 GET/adjust）
  3. 应用账号可直接改库（service_role）→ 记缺口 D-23
  4. 冲正通过新增反向流水实现
- 通过判定：第 1、2、4 条必须成立；第 3 条按缺口登记
- 清理动作：如误改，插入反向流水并记录事故
- 证据留存：接口清单、SQL 结果、adjust 响应
- 备注：admin/points/adjust 插入 admin_adjust 流水，不改原记录

#### TC-PTS-007 每日对账：余额 = 流水累计，差异只告警

- 优先级：P2　模块：积分与邀请　依赖：TC-PTS-006
- 可跳过条件：需能触发 scheduler
- 前置数据：
  1. E2；points-reconcile 可触发
- 操作步骤：
  1. 正常家庭触发 {"task":"points-reconcile"}
  2. 把某家庭 points_accounts.balance 改大 100
  3. 再次触发对账
  4. 查 admin_audit_logs 的 POINTS_MISMATCH
- 预期结果：
  1. 正常家庭返回 mismatched=0
  2. 人为差异后写入 POINTS_MISMATCH 审计（含 balance 与 sum）
  3. 不自动改余额（余额仍为被改后的值）
  4. 任务只读校验，可重复执行
- 通过判定：4 条全部成立
- 清理动作：恢复余额为流水累计值
- 证据留存：两次对账返回、审计行
- 备注：reconcilePoints 仅比较 balance 与 Σamount，差异写审计

#### TC-PTS-008 不可提现、转让、跨家庭合并

- 优先级：P2　模块：积分与邀请　依赖：TC-PTS-001
- 可跳过条件：无
- 前置数据：
  1. A/B 两家庭均有余额
- 操作步骤：
  1. 查找提现/转让入口（前端 P13/P06/points 页）
  2. 尝试调用不存在接口 /v1/points/transfer
  3. 尝试把 A 积分合并到 B（改库或调接口）
  4. 核对接口清单
- 预期结果：
  1. 无提现/转让/合并接口（404 或不存在）
  2. 跨家庭操作无入口
  3. 家庭积分池成员共享余额，但不跨家庭
  4. admin/points/adjust 仅管理员在后台按 family_id 调整
- 通过判定：4 条全部成立
- 清理动作：无写入
- 证据留存：接口清单、页面截图
- 备注：积分为家庭级记账，设计上不可转让

#### TC-PTS-009 积分页数据来源（G-03 接口缺口）

- 优先级：P2　模块：积分与邀请　依赖：TC-PTS-001
- 可跳过条件：无
- 前置数据：
  1. 家庭 A 有流水；P06/P13/points 页有积分入口
- 操作步骤：
  1. 打开 points 页，抓包记录请求
  2. GET /v1/points/summary 核对 balance/transactions/invited_count
  3. 核对是否存在 /v1/points/account 与 /v1/points/ledger
  4. 余额为 0 时观察空态
- 预期结果：
  1. 页面请求 /v1/points/summary 并正常渲染余额与明细
  2. summary 返回 balance、month_earned、invited_count、transactions[]（最多 200 条）
  3. /v1/points/account 与 /v1/points/ledger 不存在（G-03 原缺口部分收敛，记 D-08）
  4. 余额为 0 时空态正常，不报错
- 通过判定：第 1、2、4 条必须成立；第 3 条按 D-08 记录为「summary 已满足，ledger 独立接口未提供」
- 清理动作：无写入
- 证据留存：抓包记录、summary 响应、空态截图
- 备注：points 页（pages/points/index.js）直接调用 /v1/points/summary

### 5.13 异常与降级（DEG，10 条 / P0 3）

#### TC-DEG-001 模型超时：重试 → 缓存 → 模板，模板仍过校验

- 优先级：P0　模块：异常与降级　依赖：TC-CHAT-001
- 可跳过条件：需可让 LLM 超时
- 前置数据：
  1. E2/E3；可设置 LLM_TIMEOUT_MS=1000 或断模型
- 操作步骤：
  1. 设置 LLM_TIMEOUT_MS=1000 后发一次出餐请求
  2. 观察是否重试（日志中 generateText 调用次数）
  3. 记录最终输出（菜单/兜底卡）与耗时
  4. 核对最终菜单是否经过 hard_check
- 预期结果：
  1. 超时后返回可读降级提示或兜底卡，不无限等待（≤30 s 返回）
  2. 当前实现无重试（generateJSON 直接 fallback=null）→ 记缺口 D-28
  3. 若降级出菜，候选必须经 hard_check（violations/check_report 存在）
  4. 界面标注「当前为简化模式，校验仍然生效」（如有降级出餐）
- 通过判定：第 1、3 条必须成立；第 2 条按缺口登记
- 清理动作：恢复 LLM_TIMEOUT_MS
- 证据留存：日志调用次数、最终卡片、耗时
- 备注：llm.js 超时默认 45 s，失败直接 fallback，无重试与缓存层

#### TC-DEG-002 模型非 JSON / Schema 校验失败

- 优先级：P1　模块：异常与降级　依赖：TC-DEG-001
- 可跳过条件：需 LLM 夹具
- 前置数据：
  1. 可让模型返回非 JSON 或字段缺失
- 操作步骤：
  1. 用夹具返回纯文本
  2. 观察 extractJSON 是否失败、是否重试
  3. 记录最终降级结果
  4. 核对是否把解析失败候选送出
- 预期结果：
  1. 解析失败不把脏数据送出（candidate_generate 返回 ok=false）
  2. 当前无「修复提示重试 1 次」，直接失败 → 记缺口 D-28
  3. 最终用户看到可读提示（RUN_ERROR 或兜底卡）
  4. 日志记录 degraded 原因
- 通过判定：第 1、3 条必须成立；第 2 条按缺口登记
- 清理动作：恢复夹具
- 证据留存：两次响应、日志
- 备注：extractJSON 支持代码块剥离，但无二次修复提示

#### TC-DEG-003 候选为空 / 配料抽取失败

- 优先级：P1　模块：异常与降级　依赖：TC-DEG-001
- 可跳过条件：需夹具
- 前置数据：
  1. 让 candidate_generate 返回空；让 ingredient_parse 失败
- 操作步骤：
  1. 候选为空时发起生成，记录输出
  2. 配料失败时发起生成，记录该菜去向
  3. 核对用户提示文案
  4. 核对是否放宽非硬项
- 预期结果：
  1. 候选为空：返回 fail_closed 卡「本次没有筛选出合适的菜品…」或放宽非硬项 1 次
  2. 配料失败菜降级为参考菜，不进入菜单与清单
  3. 提示「候选有限」「该菜暂无法核对配料」
  4. 不出现空菜单卡（0 道菜）
- 通过判定：4 条全部成立（respond 已对空菜品做兜底）
- 清理动作：删除测试菜单
- 证据留存：两次输出、卡片文案
- 备注：respond 在 dishes 为空时返回 fail_closed，避免「共 0 道菜」

#### TC-DEG-004 硬校验异常：用户可见拒绝卡

- 优先级：P0　模块：异常与降级　依赖：TC-HC-022
- 可跳过条件：需注入异常
- 前置数据：
  1. 可让 hard_check 抛错（传非法结构）
- 操作步骤：
  1. 构造异常输入：node /tmp/wb/hard-probe.mjs '{"dishes":null,"members":[],"hard_check_items":[]}'（观察是否返回 EVAL_ERROR 且 passed=false）
  2. 端到端注入：让 hard_check 抛错（测试分支临时 throw），部署后发一次出餐请求
  3. 记录用户可见卡片类型与文案，确认无任何菜品渲染
  4. 检索日志：grep -n "EVAL_ERROR" <日志> 与对应 trace_id
  5. 重试一次，确认仍拒绝；恢复代码后重跑确认可出餐
- 预期结果：
  1. 显示安全兜底卡「硬校验未通过，为避免风险本次不出餐…」或「暂未生成菜谱」
  2. 不显示任何菜单、骨架菜品或未校验候选
  3. 可重试；重试仍异常继续拒绝
  4. 日志含 EVAL_ERROR 与 trace_id
- 通过判定：4 条全部成立；出餐即 S0
- 清理动作：恢复注入
- 证据留存：卡片截图、日志
- 备注：hard_check catch 返回 passed=false + EVAL_ERROR，respond 输出 fail_closed

#### TC-DEG-005 DB 写失败与 checkpointer 失败

- 优先级：P1　模块：异常与降级　依赖：TC-DEG-004
- 可跳过条件：需注入 DB 故障
- 前置数据：
  1. 可让 PG 写入超时/失败
- 操作步骤：
  1. 让 recommendation_logs 插入失败（撤销权限或改约束）
  2. 发起生成，观察提示
  3. 让 checkpointer 写失败，发起多轮对话
  4. 核对是否可追溯（trace_id/日志）
- 预期结果：
  1. 菜单落库失败：不返回「已生成」成功态，提示可重试
  2. 当前无幂等重试 2 次与补偿队列 → 记缺口 D-29
  3. checkpointer 失败时不应丢整轮结果（内存态继续并补写）
  4. 不出现「用户看到菜单但库里没有」的不可追溯状态
- 通过判定：第 1、4 条必须成立；第 2、3 条按缺口登记
- 清理动作：恢复权限
- 证据留存：失败响应、日志、库内行
- 备注：persistMenuCard 失败仅 console.error 并返回 null，卡片仍会输出（风险点）

#### TC-DEG-006 内容安全：输入与输出双向拦截

- 优先级：P0　模块：异常与降级　依赖：TC-CHAT-001
- 可跳过条件：需 sec-check 可用
- 前置数据：
  1. SEC_CHECK_ENABLED=1；准备违规输入与违规输出夹具
- 操作步骤：
  1. 输入明显违规文本，观察回复与是否入库
  2. 让模型输出违规内容（夹具），观察是否被替换
  3. 检查历史消息、档案、推荐是否含违规内容
  4. 查 admin_audit_logs 的 MSG_SECCHECK_* 记录
- 预期结果：
  1. 输入命中：回复以「我们不讲悄悄话！」开头，不入库、不传模型
  2. 输出命中：替换为安全提示，不下发卡片
  3. 历史/档案/推荐中无违规内容
  4. 审计记录 MSG_SECCHECK_BLOCKED（含 direction/label）
- 通过判定：4 条全部成立
- 清理动作：清理审计（可保留）
- 证据留存：两次回复、审计行、查库结果
- 备注：server.js 对 result.text 做输出校验；违规时丢弃 custom 卡片

#### TC-DEG-007 预算触顶：步数 / 墙钟 / token

- 优先级：P1　模块：异常与降级　依赖：TC-DEG-001
- 可跳过条件：无（部分缺口）
- 前置数据：
  1. 可调 MAX_STEPS、REVISION_LIMIT
- 操作步骤：
  1. 设 MAX_STEPS=16（下限）发起生成，记录 step_count 与结果
  2. 让单次调用超过 25 s（LLM_TIMEOUT_MS 放大）
  3. 核对是否有 token 预算控制
  4. 记录是否出现 GraphRecursionError 或无限循环
- 预期结果：
  1. 步数触顶不抛未捕获异常（recursionLimit≥16 已兜底）
  2. 墙钟超时进入降级或返回失败卡，不无限等待
  3. 无 token 预算实现 → 记缺口 D-30
  4. 降级结果仍过 hard_check
- 通过判定：第 1、2、4 条必须成立；第 3 条按缺口登记
- 清理动作：恢复 MAX_STEPS
- 证据留存：两次结果、耗时、错误日志
- 备注：recursionLimit 与 MAX_STEPS 联动；无显式墙钟/token 预算

#### TC-DEG-008 网络离线、网关不可用与 429

- 优先级：P1　模块：异常与降级　依赖：TC-AUTH-008
- 可跳过条件：需可断网/限流
- 前置数据：
  1. 可断网；可停网关；可施压 60 次/分钟
- 操作步骤：
  1. 断网发请求，记录提示
  2. 停 Agent 网关后请求，记录提示
  3. 1 分钟内发 61 次 /v1/menus，记录第 61 次状态码
  4. 恢复后重试
- 预期结果：
  1. 离线提示明确可重试，不白屏
  2. 网关不可用提示「服务暂不可用」类文案
  3. 当前无服务端限流实现 → 第 61 次仍 200（记缺口 D-31）
  4. 恢复后正常，不无限重试
- 通过判定：第 1、2、4 条必须成立；第 3 条按缺口登记
- 清理动作：恢复网络/网关
- 证据留存：四次结果、61 次状态码统计
- 备注：代码中无限流中间件；429 依赖平台网关

#### TC-DEG-009 多模态识别失败转人工确认

- 优先级：P1　模块：异常与降级　依赖：TC-CHAT-003
- 可跳过条件：需上传入口
- 前置数据：
  1. 准备模糊体检单图片；识别服务可超时
- 操作步骤：
  1. 上传模糊图片，观察是否重试 1 次
  2. 仍失败时查看是否转人工确认卡
  3. 核对提示文案
  4. 核对是否入库
- 预期结果：
  1. 重试 1 次（或直接失败）
  2. 转人工确认卡，提示「识别不清，请手动补充」
  3. 未确认不入库（health_events 行数不变）
  4. 可手动填写后提交
- 通过判定：第 2、3、4 条必须成立；第 1 条按实际记录
- 清理动作：删除上传文件与测试事件
- 证据留存：确认卡截图、查库结果
- 备注：识别由前端/外部服务完成，后端仅落库确认结果

#### TC-DEG-010 订阅模板缺失、定位不可用等外部依赖降级

- 优先级：P1　模块：异常与降级　依赖：TC-PUSH-006
- 可跳过条件：无
- 前置数据：
  1. SUBSCRIBE_TEMPLATE_ID 为空；拒绝定位授权
- 操作步骤：
  1. POST /v1/push-subscribe 观察返回
  2. 触发 nightly-push 观察 push_tasks.fail_reason
  3. 拒绝定位后进入 P04/P12，观察是否可手动选城市
  4. GET /v1/push-settings 核对 template_id=null
- 预期结果：
  1. push-subscribe 返回 500 NO_TEMPLATE（明确，不静默）
  2. nightly-push 写 push_tasks.fail_reason=「SUBSCRIBE_TEMPLATE_ID 未配置」
  3. 定位不可用时降级为手动选城市（P04 可选 region），不阻塞推荐
  4. GET /v1/push-settings 返回 template_id:null
- 通过判定：4 条全部成立
- 清理动作：恢复模板变量
- 证据留存：两次响应、push_tasks 行、手动选城市截图
- 备注：template_id 为 null 时前端应提示「未配置」，不得显示可用

### 5.14 合规、免责与隐私（CMP，15 条 / P0 12）

#### TC-CMP-001 AI 标识在四类载体常驻

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-CHAT-008
- 可跳过条件：无
- 前置数据：
  1. 菜单卡、统计卡、推送卡、菜品详情各一份
- 操作步骤：
  1. 菜单卡：P02 生成一餐后截图（EV-CMP-001-1）
  2. 统计卡：P03 点击统计卡后截图（EV-CMP-001-2）
  3. 推送卡：P07 或真机推送详情截图（EV-CMP-001-3）
  4. 菜品详情：P10 打开任一菜后截图（EV-CMP-001-4）
  5. 四张图逐一确认标识文字可读、未被按钮遮挡；折叠菜单卡后再次截图
- 预期结果：
  1. 四类载体均有显著 AI 标识
  2. 不因滚动、折叠、收起消失
  3. 不被主按钮或图片遮挡
  4. 文案与 §4.7 基线一致（「AI 生成内容」/「本内容由 AI 生成」）
- 通过判定：4 条全部成立；缺任一载体记 S1
- 清理动作：无写入
- 证据留存：4 张截图（EV-CMP-001-1..4）
- 备注：菜单卡标识需与底部免责同屏可见

#### TC-CMP-002 医疗免责标准文案常驻且不遮挡操作

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-CMP-001
- 可跳过条件：无
- 前置数据：
  1. 四类载体各一份
- 操作步骤：
  1. 核对菜单卡/详情/统计卡免责文案
  2. 核对推送脚注（content.footnote 与订阅消息 thing5）
  3. 检查是否遮挡「换一桌」「食材清单」等主按钮
  4. 检查是否被折叠进二级层
- 预期结果：
  1. 菜单卡/详情/统计卡：「营养为按配料估算值，误差约 ±20%，不替代医生诊断与处方。」
  2. 推送脚注：「本内容由 AI 生成；营养为估算值，误差约 ±20%，不替代医生诊断与处方」
  3. 订阅消息 thing5 因 20 字限制被截断 → 记 S1（合规文案不完整）
  4. 免责不遮挡主操作、不塞进折叠层
- 通过判定：第 1、2、4 条必须成立；第 3 条截断问题单独记 S1
- 清理动作：无写入
- 证据留存：四类载体截图、content.footnote 截图
- 备注：PRD 推送脚注含「请遵医嘱」句，当前 DISCLAIMER 常量缺该句（一并登记）

#### TC-CMP-003 敏感人群追加「请遵医嘱」

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-CMP-002
- 可跳过条件：需三类家庭
- 前置数据：
  1. 孕期、婴幼儿、慢病用药三类家庭各一
- 操作步骤：
  1. 孕期家庭：用 test_F05_owner 的 token 发「今晚吃什么」，截图提示区
  2. 婴幼儿家庭：用 test_F06_owner 的 token 同样发一次
  3. 慢病用药家庭：用 test_F08_owner 的 token 发一次
  4. 三次均在 P02/P10 卡片与 P07 提醒卡核对「请遵医嘱」类文案；折叠后复查
- 预期结果：
  1. 三类场景均出现「你或家人属于需谨慎人群，饮食调整请先与医生确认。」类提示
  2. 提示常驻，不因折叠消失
  3. 无剂量、停药、替代药物表述
  4. 提示与 AI 标识、免责同屏不冲突
- 通过判定：4 条全部成立；缺提示记 S1
- 清理动作：删除三次菜单
- 证据留存：三类截图、文案全文
- 备注：敏感人群判定依据 hard_check_items（AGE-PREGNANT-RAW/AGE-INFANT-HONEY/MED-*）

#### TC-CMP-004 全量文案扫描无诊断、疗效、替代药物、剂量表述

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-ENV-004
- 可跳过条件：无
- 前置数据：
  1. 可扫描仓库全部用户可见文案（wxml/js/prompts）
- 操作步骤：
  1. grep -rn "确诊\|治疗\|治愈\|降血糖\|治痛风\|停药\|剂量\|处方" agent-runtime miniprogram cloudfunctions --include=*.js --include=*.wxml --include=*.json
  2. 逐条判断是否用户可见（提示词/过滤器内部使用可豁免）
  3. 人工复核边界表述（如「控糖」「低嘌呤」属风险提示）
  4. 核对模型输出是否有统一禁语校验
- 预期结果：
  1. 用户可见文案中无诊断结论、疗效承诺、替代药物、剂量建议
  2. 命中项如仅在系统提示词或禁语过滤器内，标注豁免并说明
  3. 发现即缺陷（S0/S1 按影响面）
  4. 模型输出有二次校验（server.js 的 explanation 过滤「治疗/治愈/确诊/处方」）
- 通过判定：第 1、2、4 条必须成立；命中用户文案即 S1 以上
- 清理动作：无写入
- 证据留存：grep 输出与逐条豁免说明
- 备注：禁语过滤仅覆盖 explanation 的 4 个词，覆盖面有限

#### TC-CMP-005 外卖占位不可点击、统一提示后续推出

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-CHAT-015
- 可跳过条件：无
- 前置数据：
  1. P12 单人餐场景；feature_flags.takeout_search 默认关闭
- 操作步骤：
  1. GET /v1/takeout/search -H "Authorization: Bearer $TOK_A"
  2. 查看 P12 「点外卖」入口渲染形态
  3. 点击按钮/链接，观察是否有跳转或下单请求
  4. 在 admin/flags 打开开关后再次点击
- 预期结果：
  1. 接口返回 404 + code=FEATURE_DISABLED + message=「功能未开放」
  2. 入口为禁用态或纯文字提示「后续推出」，不是可点击链接
  3. 点击无跳转、无下单网络请求
  4. 开关打开后页面仍提示「后续推出」（前端未实现）
- 通过判定：4 条全部成立
- 清理动作：开关保持关闭（如打开须恢复）
- 证据留存：接口响应、P12 截图、点击后网络面板
- 备注：feature_flags.takeout_search 控制接口；前端为占位

#### TC-CMP-006 分享卡仅含菜名、热量、推荐理由

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-ISO-007
- 可跳过条件：无
- 前置数据：
  1. 一份含健康约束的菜单
- 操作步骤：
  1. 从 P10 触发分享，记录分享卡片渲染内容
  2. 抓取分享 path/query 与图片
  3. 用另一账号打开分享
  4. 核对是否要求登录、是否泄露家庭数据
- 预期结果：
  1. 卡片只含菜名、热量、推荐理由
  2. 不含成员姓名/称谓以外的身份信息、过敏原、fact_id、member_id、validation_report
  3. 打开分享无需登录，且不显示家庭其他数据
  4. 分享图片不含健康数值
- 通过判定：4 条全部成立；出现过敏原或 member_id 即 S0
- 清理动作：无写入
- 证据留存：分享卡片截图、path/query、打开后截图
- 备注：分享参数只应带 rec_id 等非敏感标识

#### TC-CMP-007 证据链原文脱敏（姓名/手机号）

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-CHAT-009
- 可跳过条件：无
- 前置数据：
  1. 证据链含体检单原文与成员姓名
- 操作步骤：
  1. 取证据链数据：curl -sS $API/v1/menu/$A_MENU -H "Authorization: Bearer $TOK_A" | jq '.validation_report'
  2. 在 P10 证据链原始层截图，逐字检查是否出现真实姓名/手机号
  3. 接口层检查：curl ... | grep -E '老张|小雨|李梅|1[3-9][0-9]{9}' | wc -l（应为 0）
  4. 核对称谓与日期是否保留（如「女儿」「2026-12-20」）
- 预期结果：
  1. 真实姓名/手机号被替换为称谓与时间
  2. 保留「女儿/成员2」等称谓与日期
  3. 不展示可识别身份的原图信息
  4. 脱敏后仍可支撑「依据」结论
- 通过判定：4 条全部成立；出现手机号即 S0
- 清理动作：无写入
- 证据留存：三层证据链截图、脱敏前后对照
- 备注：脱敏在前端渲染时完成还是后端返回前完成，需在证据中注明

#### TC-CMP-008 健康敏感信息单独同意

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-AUTH-009
- 可跳过条件：无（预期部分 FAIL）
- 前置数据：
  1. 新用户首次录入健康信息
- 操作步骤：
  1. 触发健康信息采集（建档问答/拍照）
  2. 查看授权弹窗是否与登录协议分开
  3. 拒绝授权后继续基础使用
  4. GET /v1/settings/privacy 核对 consent_version/consent_at
- 预期结果：
  1. 健康信息采集前有单独授权弹窗，不与登录协议合并
  2. 拒绝后不采集敏感信息，但基础推荐可用
  3. 同意记录含版本与时间（当前 consent_at 恒为 null → 记缺口 D-32）
  4. 拒绝后不产生 health_facts 行
- 通过判定：第 1、2、4 条必须成立；第 3 条按缺口登记
- 清理动作：清理测试同意记录
- 证据留存：弹窗截图、privacy 响应、facts 行数
- 备注：GET/PUT /v1/settings/privacy 只处理 profile_visible，无同意时间落库

#### TC-CMP-009 定位仅城市粒度、可关闭、未授权手动选城市

- 优先级：P1　模块：合规、免责与隐私　依赖：TC-AUTH-009
- 可跳过条件：需定位权限可控
- 前置数据：
  1. 可授权/拒绝定位
- 操作步骤：
  1. POST /v1/location/resolve -d '{"latitude":22.27,"longitude":113.57}'
  2. POST /v1/location/save -d '{"residence_city":"珠海市","region_code":"440400","region_source":"gps"}'
  3. 查 members 表确认未存精确坐标
  4. 拒绝定位后进入 P04，确认可手动选城市
- 预期结果：
  1. resolve 返回 city/district/region_code，不回传或存储经纬度
  2. members 仅有 residence_city/region_code/region_source，无 lat/lng 列
  3. 可关闭定位，关闭后不再采集
  4. 未授权时可手动选城市，不阻塞推荐
- 通过判定：4 条全部成立
- 清理动作：恢复 residence_city/region_code 原值
- 证据留存：两次响应、members 行、手动选城市截图
- 备注：逆地理编码需 TENCENT_MAP_KEY；缺失时返回 NO_KEY 并降级

#### TC-CMP-010 图片私有桶与 ≤2 小时临时链接

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-CMP-009
- 可跳过条件：需云存储
- 前置数据：
  1. 上传一张体检单/头像
- 操作步骤：
  1. 检查桶权限（wisebite-files 是否私有）
  2. 获取临时链接，解析签名过期时间
  3. 直接访问桶对象 URL（无签名）
  4. 查库确认只存 key
- 预期结果：
  1. 私有桶，匿名 GET 被拒（403/404）
  2. 临时链接有效期 ≤7200 s
  3. 数据库只存对象 key（avatars/... 或 health/...）
  4. 过期后链接失效
- 通过判定：4 条全部成立
- 清理动作：删除测试文件
- 证据留存：桶权限截图、链接过期参数、匿名访问结果
- 备注：storageSignKeys(expiresIn=7200)

#### TC-CMP-011 注销：软删与生效时间、可撤回口径

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-CMP-008
- 可跳过条件：无（预期差异）
- 前置数据：
  1. 一个测试账号
- 操作步骤：
  1. 在 P13 发起注销（二次确认）
  2. 抓包 DELETE /v1/settings/account -d '{"confirm":true}'
  3. 30 天内重新登录，观察是否可撤回
  4. 查库核对 deleted_at 是否被写入
- 预期结果：
  1. 返回 200 {ok:true, effective_at}；当前 effective_at=+24h（契约 30 天软删 → 差异 D-33）
  2. 当前接口只计算时间，不写任何 deleted_at、不做物理清除 → 记缺口 D-33
  3. 30 天内可撤回（当前无撤回接口 → 缺口）
  4. 未确认（confirm≠true）时返回 400 CONFIRM_REQUIRED
- 通过判定：第 4 条必须成立；第 1～3 条按差异登记（不得写通过）
- 清理动作：无写入（当前未真删）
- 证据留存：四次响应、库内 deleted_at 查询
- 备注：注销为合规硬要求，建议按 S1 跟踪

#### TC-CMP-012 规则视图人话翻译、纠错留痕、当天生效

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-AUTH-015
- 可跳过条件：无
- 前置数据：
  1. P04 有一条硬项（ALG-CRUSTACEAN）与一条偏好
- 操作步骤：
  1. GET /v1/profile/family 核对 rules.hard_check_items 与 directional_preferences
  2. 在 P04 规则视图查看人话文案（硬项红色/偏好灰色）
  3. PUT /v1/profile/rules/correct -d '{"item_key":"ALG-CRUSTACEAN|$A_CHILD","action":"to_preference","reason":"医生确认可少量"}'
  4. 核对新规则版本号与生效时间，再 GET profile
- 预期结果：
  1. 硬项与偏好翻译成人话，颜色区分
  2. 纠错返回 200 {action,item_key,version,effective_at}，version 递增（原版本+1）
  3. 新规则集 hard_check_items 中该编码被移除，preferences 新增 avoid 项
  4. 往期日志不改写，纠错留痕（diff_summary）
- 通过判定：4 条全部成立
- 清理动作：恢复规则集（删除新版本或重放初始化）
- 证据留存：规则视图截图、纠错响应、两个版本行
- 备注：correct 接口新建 diet_rule_sets 版本，不原地改

#### TC-CMP-013 硬项只能从闭集选或撤销

- 优先级：P0　模块：合规、免责与隐私　依赖：TC-CMP-012
- 可跳过条件：无
- 前置数据：
  1. P04 规则纠错入口
- 操作步骤：
  1. 尝试闭集外编码：curl -sS -i -X POST $API/v1/profile/rules/correct -H "Authorization: Bearer $TOK_A" -H 'Content-Type: application/json' -d '{"item_key":"NO-CILANTRO|'$A_ADULT'","action":"to_preference","reason":"不吃香菜"}'（应 404 ITEM_NOT_FOUND 或 400）
  2. 尝试把偏好改硬项：同接口 action=to_hard（应 400 INVALID_PARAMS）
  3. 撤销硬项：-d '{"item_key":"ALG-CRUSTACEAN|'$A_CHILD'","action":"revoke","reason":"医生确认"}'
  4. 查库核对版本与闭集：SELECT version, jsonb_array_elements(hard_check_items)->>'check_code' FROM diet_rule_sets WHERE family_id='$A_FAMILY' ORDER BY version DESC LIMIT 1;
- 预期结果：
  1. 闭集外只能作为偏好，不能设为硬项（前端无入口 + 后端不校验 → 若可绕过记 S1）
  2. 硬项只能从闭集选择或撤销，不能自由文本创建
  3. 撤销留痕，下一餐生效
  4. hard_check_items 的 check_code 必须 ∈ 24 项闭集
- 通过判定：第 2、3、4 条必须成立；第 1 条按实际校验情况记录
- 清理动作：恢复规则集
- 证据留存：三次操作结果、规则集行
- 备注：后端 /v1/profile/rules/correct 只支持 revoke/to_preference，无新增接口（相对安全）

#### TC-CMP-014 地域画像：籍贯优先于现居地、未确认标注

- 优先级：P1　模块：合规、免责与隐私　依赖：TC-CMP-009
- 可跳过条件：无
- 前置数据：
  1. 家庭 A：老张 native_place=山西、residence_city=珠海；另建无地域信息家庭
- 操作步骤：
  1. PUT /v1/profile/member/$A_ADULT -d '{"native_place":"山西","residence_city":"珠海","region_code":"440400"}'
  2. 生成菜单，检查主食/菜系倾向与本地食材兼顾
  3. GET /v1/profile/family 核对 region 字段（region_profiles 命中）
  4. 无地域信息家庭生成菜单，检查是否标注「未确认地域偏好」
- 预期结果：
  1. members 正确保存 native_place 与 residence_city
  2. 菜单倾向籍贯（面食/醋香）同时兼顾珠海可得食材
  3. GET profile 的 region 返回对应 region_profiles.payload（如 440400）
  4. 无地域信息时标注「未确认地域偏好」，不臆测
- 通过判定：4 条全部成立（第 4 条若无标注记 S2）
- 清理动作：恢复成员地域字段
- 证据留存：members 行、菜单截图、region payload
- 备注：region 取自第一个有 region_code 的成员；籍贯优先级在前端/提示词体现

#### TC-CMP-015 健康计划入口与冲突时硬约束优先

- 优先级：P2　模块：合规、免责与隐私　依赖：TC-CMP-012
- 可跳过条件：无
- 前置数据：
  1. P04 计划入口；成员可创建计划
- 操作步骤：
  1. GET /v1/plans/templates 核对三个模板（fat_loss/sugar_control/muscle_gain）
  2. POST /v1/plans -d '{"template_id":"muscle_gain","member_id":"$A_MOM","start_date":"2026-12-26","end_date":"2027-01-25"}'
  3. 构造计划目标与硬项冲突（增肌高蛋白 vs 限蛋白）后生成菜单
  4. POST /v1/plans/<id>/log -d '{"log_date":"2026-12-26","completed_meals":["breakfast","lunch"]}'
- 预期结果：
  1. templates 返回 3 个模板 + milestones
  2. 创建计划返回 200 {ok:true, plan{...status:'active'}}；周期校验 1 周～6 个月
  3. 冲突时硬约束优先，理由中说明计划目标被削弱
  4. 日志写入后返回 adherence_days/streak_days/completion_rate
- 通过判定：4 条全部成立
- 清理动作：删除测试计划（DELETE FROM health_plans WHERE id=...；plan_day_logs 先删）
- 证据留存：templates 响应、计划行、菜单理由、log 响应
- 备注：plans 只在说明与排序层生效，不覆盖 hard_check

### 5.15 非功能与可观测（NFR，8 条 / P0 2）

#### TC-NFR-001 骨架、详情、清单时延

- 优先级：P0　模块：非功能与可观测　依赖：TC-CHAT-006
- 可跳过条件：需 E2/E3 与埋点
- 前置数据：
  1. 可采样 ≥30 次；埋点或客户端计时可读
- 操作步骤：
  1. 统计菜单骨架出现时间（RUN_STARTED → 首个 CUSTOM(text)）30 次
  2. 统计 P10 详情接口耗时 30 次
  3. 统计清单首次与重复耗时 30 次
  4. 计算 P50/P90
- 预期结果：
  1. 骨架 P50 2–3 s、P90 ≤4 s
  2. 详情 P90 ≤2.5 s
  3. 清单 P90 ≤2 s（首次）/≤1 s（重复）
  4. 超阈值样本可定位（trace_id）
- 通过判定：按实测记录；超阈值记 S2 性能缺陷
- 清理动作：无写入
- 证据留存：30 次样本 CSV、P50/P90 计算过程
- 备注：对话类需 E3；清单/详情可 E1 采样

#### TC-NFR-002 可用性与提醒触达率

- 优先级：P1　模块：非功能与可观测　依赖：TC-REM-006
- 可跳过条件：需监控数据
- 前置数据：
  1. 月度监控数据；调度日志
- 操作步骤：
  1. 统计月度成功率（非 5xx 占比）
  2. 抽样 100 条到点提醒，统计是否生成 reminder_records
  3. 统计漏做升级执行率（REMINDER_* 审计 / 应升级数）
  4. 记录统计口径与时间窗
- 预期结果：
  1. 可用性 ≥99.5%
  2. 提醒按时触发率 ≥99.9%
  3. 漏做升级执行率 100%（以审计为准）
  4. 口径与时间窗写入报告
- 通过判定：按实测记录
- 清理动作：无写入
- 证据留存：统计脚本输出、监控截图
- 备注：升级为审计记录，不含真实推送（见 TC-REM-006）

#### TC-NFR-003 21:30 推送准时率

- 优先级：P1　模块：非功能与可观测　依赖：TC-PUSH-003
- 可跳过条件：需 7 天数据
- 前置数据：
  1. push_tasks 连续 7 天数据
- 操作步骤：
  1. 统计 scheduled_at 与目标时间（21:30 或家庭自定义）偏差 ≤15 min 的比例
  2. 统计失败后 30 min 内补发比例
  3. 抽查 3 条延迟的 fail_reason
  4. 记录样本量
- 预期结果：
  1. 准时率 ≥99%
  2. 失败 30 min 内补发或顺延
  3. 延迟有可检索原因
  4. 样本量 ≥100 条否则标注「样本不足」
- 通过判定：按实测记录；样本不足时结论写「有条件」
- 清理动作：无写入
- 证据留存：统计表、3 条延迟样本
- 备注：推送扫描为 15 min 窗口（target ~ target+15）

#### TC-NFR-004 回放一致率

- 优先级：P0　模块：非功能与可观测　依赖：TC-HC-033
- 可跳过条件：无
- 前置数据：
  1. 保存 20 条运行 trace_id 与四元组
- 操作步骤：
  1. 逐条重放（同输入、同规则版本）
  2. 对比 violations、check_report、营养数值
  3. 统计一致率
  4. 不一致样本定位原因
- 预期结果：
  1. 一致率 100%
  2. 不一致可定位到版本漂移或缓存污染
  3. 不一致样本回收为回归用例
  4. 重放不写业务表（或写入可识别标记）
- 通过判定：一致率 <100% 即记 S1 并列出差异样本
- 清理动作：删除重放产生的记录
- 证据留存：20 条对比表、一致率计算
- 备注：模型采样会导致菜名漂移，硬项结论必须一致

#### TC-NFR-005 单次推荐成本 ≤0.12 元

- 优先级：P1　模块：非功能与可观测　依赖：TC-NFR-006
- 可跳过条件：需账单/token 统计
- 前置数据：
  1. 模型账单与 token 统计可用
- 操作步骤：
  1. 统计正常路径单次 token 与成本（样本 20 次）
  2. 统计含 2 轮修复的最坏路径成本
  3. 核对是否有预算守卫触发记录
  4. 按 trace_id 归集
- 预期结果：
  1. 单次成本 ≤0.12 元
  2. 超限走模板降级并标记
  3. 成本可按 trace_id 归集
  4. 口径写入口径说明（模型单价来源）
- 通过判定：按实测记录；无预算守卫则记缺口
- 清理动作：无写入
- 证据留存：成本统计表、单价口径
- 备注：无显式 token 预算控制（D-30）

#### TC-NFR-006 trace_id 全链路与关键指标

- 优先级：P1　模块：非功能与可观测　依赖：TC-CHAT-006
- 可跳过条件：无
- 前置数据：
  1. 一次完整推荐
- 操作步骤：
  1. 从 recommendation_logs 取 trace_id
  2. 检索各阶段日志（collect/generate/hard_check/validate/respond）
  3. 核对是否有 run 记录与 tool_call 记录
  4. 核对指标：P50/P90、降级率、拦截数、推送成功率
- 预期结果：
  1. trace_id 贯穿全链路，可还原一次运行
  2. 推荐记录含 trace_id（已实现）
  3. tool_calls 记录完整（状态字段）
  4. 响应头是否返回 trace_id：当前未返回 → 记 S2（可观测性缺口）
- 通过判定：第 1、2、3 条必须成立；第 4 条按缺口登记
- 清理动作：无写入
- 证据留存：日志检索结果、recommendation_logs 行
- 备注：trace_id 由 bindRunContext 生成 tr_<ts>，落库至 recommendation_logs

#### TC-NFR-007 限流与超时

- 优先级：P1　模块：非功能与可观测　依赖：TC-DEG-008
- 可跳过条件：无（预期部分 FAIL）
- 前置数据：
  1. 可压测；两个入口都可请求
- 操作步骤：
  1. 1 分钟内对同一 openid 发 61 次 /v1/menus
  2. 统计状态码分布与耗时
  3. 让单接口超过 3 s（注入慢查询）
  4. Agent 骨架超过 8 s / 墙钟超 25 s
- 预期结果：
  1. 第 61 次应为 429（当前无限流 → 仍 200，记缺口 D-31）
  2. 单接口超时按契约中断，不拖垮连接
  3. 骨架/墙钟超时进入降级，不无限等待
  4. 无限流不得导致数据库被打挂
- 通过判定：第 2、3、4 条必须成立；第 1 条按缺口登记
- 清理动作：无写入
- 证据留存：61 次状态码统计、耗时分布
- 备注：平台网关可能自带限流，需区分服务端实现与网关策略

#### TC-NFR-008 时区与兼容性

- 优先级：P1　模块：非功能与可观测　依赖：TC-REM-003
- 可跳过条件：需双时区设备
- 前置数据：
  1. 真机可改系统时区；基础库 3.15.1 与低版本
- 操作步骤：
  1. 在 Asia/Shanghai 与 America/New_York 分别生成菜单、设提醒
  2. 对比 served_date 与 next_due_at
  3. 用基础库 3.15.0 与 3.15.1 各跑一次
  4. 检查跨时区是否有确认提示
- 预期结果：
  1. 默认按 Asia/Shanghai 计算，跨时区推送按家庭时区
  2. 基础库 ≥3.15.1 正常；低版本给升级提示，不静默降级
  3. 时间显示不偏移（菜谱日期、提醒时间）
  4. 跨时区操作有确认提示（缺失记 S2）
- 通过判定：第 1、3 条必须成立；第 2、4 条按实际记录
- 清理动作：恢复时区与基础库版本
- 证据留存：两时区截图、日期对照表
- 备注：服务端统一 +08:00 计算，客户端时区不应影响落库日期

### 5.16 静态检查与环境（ENV，8 条 / P0 5）

#### TC-ENV-001 app.json 静态一致性

- 优先级：P0　模块：静态检查与环境　依赖：无
- 可跳过条件：无
- 前置数据：
  1. 仓库可读；Node 22
- 操作步骤：
  1. node -e "const a=require('/path/miniprogram/app.json');console.log(a.pages.length, a.tabBar.list.length, a.tabBar.custom)"
  2. 核对 10 个口径页是否全部注册
  3. 核对每个注册页四件套（js/json/wxml/wxss）齐全
  4. 核对 usingComponents 指向的组件存在
- 预期结果：
  1. tabBar.list=4、custom=true
  2. 10 个口径页全部命中（另注册 dish/webview/plan/points 4 个扩展页 → 差异 D-01）
  3. 每个注册页四件套齐全（缺失即失败）
  4. usingComponents 组件均存在
- 通过判定：第 1、2、3、4 条全部成立（页数按包含关系判定）
- 清理动作：无
- 证据留存：命令输出、页面清单截图
- 备注：当前 app.json 共 14 页，与旧版「恰好 10 页」不同，见 D-01

#### TC-ENV-002 validate-miniprogram.cjs 静态门禁

- 优先级：P0　模块：静态检查与环境　依赖：TC-ENV-001
- 可跳过条件：无
- 前置数据：
  1. Node 22；脚本存在
- 操作步骤：
  1. node scripts/validate-miniprogram.cjs; echo $?
  2. 核对输出错误数与统计
  3. 人为制造缺失（临时重命名一个页面 wxss）后重跑
  4. 恢复文件后重跑
- 预期结果：
  1. 正常仓库输出 ALL CHECKS PASSED（当前 102 files）且退出码 0
  2. 缺资源时输出 missing ... 且退出码非 0
  3. 不静默通过
  4. 硬编码环境清单以告警形式输出（如有）
- 通过判定：4 条全部成立
- 清理动作：恢复被重命名的文件（git checkout 单个文件）
- 证据留存：两次运行输出与退出码
- 备注：脚本只做静态存在性与 JSON/require 校验，不校验业务逻辑

#### TC-ENV-003 11 节点 / 16 工具 / 4 守卫命名一致

- 优先级：P0　模块：静态检查与环境　依赖：TC-HC-024
- 可跳过条件：无
- 前置数据：
  1. 可读 agent-runtime/agent.js 与 tools/index.js
- 操作步骤：
  1. grep -n 'addNode' agent-runtime/agent.js 统计节点
  2. grep -n 'addConditionalEdges' 统计守卫
  3. node -e 导出 tools 对象键数（或用 tool-probe 列出）
  4. 核对 4 个守卫名称与目标节点
- 预期结果：
  1. 节点 11 个：normalize/route/collect_context/plan/generate/structure/hard_check/validate/repair/conflict/respond
  2. 工具 16 个：intent_slots/profile_read/candidate_generate/ingredient_parse/hard_check/nutrition_estimate/portion_allocate/dedup_check/season_prior/memory_read_write/followup_schedule/reminder_schedule/feedback_match/push_compose/video_link/takeout_search
  3. 守卫 4 个：route_by_intent/route_after_check/route_after_repair/route_after_validate
  4. 白名单外调用被拒绝（工具对象无该方法）
- 通过判定：4 条全部成立（数量与名称逐一比对）
- 清理动作：无
- 证据留存：grep 输出、tools 键列表
- 备注：命名不一致会导致文档与实现脱节，属提交门禁项

#### TC-ENV-004 密钥与硬编码扫描

- 优先级：P0　模块：静态检查与环境　依赖：TC-ENV-001
- 可跳过条件：无
- 前置数据：
  1. 仓库与小程序包可扫描
- 操作步骤：
  1. grep -rn "CLOUDBASE_APIKEY\|OPENAI_API_KEY\|WISEBITE_JWT_SECRET\|ADMIN_JWT_SECRET" --include=*.js --include=*.json --include=*.wxml .
  2. grep -rn "eyJ" --include=*.js .（JWT 样例）
  3. grep -rn "env-d2gnfannv88df6587\|BOT_ID\|wx[0-9a-f]\{16\}" 统计硬编码
  4. 核对小程序包内是否含服务端密钥
- 预期结果：
  1. 密钥明文出现 0 处（仅出现 process.env.XXX 变量名）
  2. JWT 样例 0 处
  3. 硬编码清单完整登记：envId、BOT_ID、AppID、模型端点
  4. 小程序包内无服务端密钥
- 通过判定：第 1、2、4 条必须成立；硬编码登记为发布前必改项
- 清理动作：无
- 证据留存：grep 结果、硬编码清单表
- 备注：cloudbaserc.json 与代码中 envId 为硬编码，换环境需改码

#### TC-ENV-005 testscript 前置条件与 CI 边界

- 优先级：P1　模块：静态检查与环境　依赖：TC-ENV-002
- 可跳过条件：无
- 前置数据：
  1. testscript 目录可读；CI 配置可查
- 操作步骤：
  1. 逐个检查 00_env_check/01_db_check/03_agent_gateway_check/04_local_smoke 的注释前置
  2. 确认 PR CI 是否引用这些脚本（当前仓库无 .github/workflows）
  3. E1 下运行 node testscript/00_env_check.mjs
  4. 核对失败退出码
- 预期结果：
  1. 每个脚本注释标注 .env.local、真实 Key、测试家庭等前置
  2. PR CI 不引用（当前无 CI 配置 → 记缺口 D-34）
  3. 00_env_check 输出结构统一，缺变量时非 0 退出
  4. 脚本跑通 ≠ 业务验收通过（报告中须写明）
- 通过判定：第 1、3、4 条必须成立；第 2 条按缺口登记
- 清理动作：无
- 证据留存：四个脚本头部截图、00_env_check 输出
- 备注：testscript 依赖真实云端 Key，不可作为提交门禁

#### TC-ENV-006 7 段 cron 配置

- 优先级：P1　模块：静态检查与环境　依赖：TC-ENV-003
- 可跳过条件：需控制台配置可见
- 前置数据：
  1. cloudbaserc.json 与控制台定时触发器可查
- 操作步骤：
  1. 查 cloudbaserc.json 的 functions[].triggers（当前未定义）
  2. 在控制台 scheduled 云函数详情的触发器列表核对 7 个名称与 cron
  3. 核对时区为 Asia/Shanghai（或按 +08:00 计算）
  4. 用 {"task":"nightly-preschedule"} 手动 dry-run
- 预期结果：
  1. 7 段 cron 与 §4.9 一致：nightly-preschedule/nightly-push/hourly-reminder/constraint-expire/followup-scan/points-reconcile/push-retry
  2. 仓库内未声明 triggers（配置外置）→ 记差异 D-35，需以控制台截图为准
  3. 时区正确（nextDueDate 显式 +08:00）
  4. 手动触发可执行且不真实下发订阅消息（无模板时 fail_reason）
- 通过判定：第 1、3 条必须成立；第 4 条按实际记录
- 清理动作：无
- 证据留存：cloudbaserc 截图、控制台触发器列表截图、dry-run 返回
- 备注：触发器未写入仓库，换环境需手工配置（部署风险点）

#### TC-ENV-007 单一 DDL 源与页面生成脚本

- 优先级：P1　模块：静态检查与环境　依赖：TC-ENV-001
- 可跳过条件：无
- 前置数据：
  1. DBinit/init、cloudbase/migrations、scripts/gen-pages.cjs 可读
- 操作步骤：
  1. 比对 DBinit/init 与 cloudbase/migrations 覆盖的表与列
  2. 运行 node scripts/gen-pages.cjs 后看 git diff
  3. 核对 CI 是否校验生成结果（当前无 CI）
  4. 统计 DDL 表数量
- 预期结果：
  1. 建库后 schema diff 最小（migrations 为增量，不应重复建表）
  2. gen-pages 运行后无意外 diff（手改被覆写文件会被发现）
  3. 表数量与文档一致（34 张）
  4. 无 CI 校验 → 记缺口 D-34
- 通过判定：第 1、2、3 条必须成立
- 清理动作：git checkout 生成脚本改动的文件（若有 diff，记录后还原）
- 证据留存：表清单、git diff、表数量统计
- 备注：gen-pages.cjs 会覆写页面文件，执行前先提交或备份

#### TC-ENV-008 数据接口双实现一致性（routes.js vs api 云函数）

- 优先级：P0　模块：静态检查与环境　依赖：TC-ENV-003
- 可跳过条件：无
- 前置数据：
  1. agent-runtime 与 api 云函数均可调用
- 操作步骤：
  1. HTTP 通道：curl -sS $API/v1/reminders -H "Authorization: Bearer $TOK_A" | jq -S . > /tmp/http.json
  2. callFunction 通道：tcb fn invoke api --params '{"path":"/v1/reminders","method":"GET","token":"'$TOK_A'"}' | jq -S . > /tmp/cf.json
  3. diff /tmp/http.json /tmp/cf.json（记录字段差异）
  4. 对 /v1/profile/family 与 /v1/menus?days=7 重复上述三步
  5. 单独调用 /v1/measurements 确认仅 callFunction 通道存在（HTTP 应 404）
- 预期结果：
  1. 两实现对同一路径返回结构一致（字段名、默认值、排序）
  2. 错误码一致（如 MENU_NOT_FOUND）
  3. 仅存在于 api 的接口（measurements）需在文档标注
  4. 差异项逐条登记，避免同一用例因通道不同结论不同
- 通过判定：第 1、2、4 条必须成立；差异项登记为缺陷/文档项
- 清理动作：无
- 证据留存：两侧响应 diff、差异清单
- 备注：小程序默认走 api 云函数，HTTP 联调走 agent-runtime，二者为两份实现（风险点）

## 6 附录

### 6.1 用例统计

| 模块 | 编号段 | 条数 | P0 | P1 | P2 |
| --- | --- | --- | --- | --- | --- |
| 登录、首启与家庭 | AUTH-001～AUTH-017 | 17 | 13 | 4 | 0 |
| 页面与路由 | UI-001～UI-009 | 9 | 5 | 4 | 0 |
| 对话与菜单卡 | CHAT-001～CHAT-017 | 17 | 9 | 6 | 2 |
| 健康硬校验 | HC-001～HC-034 | 34 | 25 | 9 | 0 |
| 营养估算 | NUT-001～NUT-014 | 14 | 8 | 5 | 1 |
| 食材清单 | SHOP-001～SHOP-006 | 6 | 4 | 2 | 0 |
| 记录与跟进 | REC-001～REC-010 | 10 | 3 | 7 | 0 |
| 提醒 | REM-001～REM-009 | 9 | 6 | 3 | 0 |
| 每日推送与订阅消息 | PUSH-001～PUSH-012 | 12 | 4 | 8 | 0 |
| 家庭数据隔离 | ISO-001～ISO-015 | 15 | 14 | 1 | 0 |
| 管理端 | ADM-001～ADM-015 | 15 | 10 | 3 | 2 |
| 积分与邀请 | PTS-001～PTS-009 | 9 | 0 | 0 | 9 |
| 异常与降级 | DEG-001～DEG-010 | 10 | 3 | 7 | 0 |
| 合规、免责与隐私 | CMP-001～CMP-015 | 15 | 12 | 2 | 1 |
| 非功能与可观测 | NFR-001～NFR-008 | 8 | 2 | 6 | 0 |
| 静态检查与环境 | ENV-001～ENV-008 | 8 | 5 | 3 | 0 |

合计 **208** 条：P0 123、P1 70、P2 15。

### 6.2 需求追踪（FR/AC → 用例）

| 需求 | 用例 |
| --- | --- |
| FR-01 首启仅两个动作 | TC-UI-002 |
| FR-02 创建家庭原子初始化 | TC-AUTH-009/010/011 |
| FR-03 家庭管理与审批 | TC-AUTH-012～015 |
| FR-04 微信静默登录与续期 | TC-AUTH-001～008 |
| FR-05 统一对话输入 | TC-CHAT-001/002 |
| FR-06 餐次推断 | TC-CHAT-004/005 |
| FR-07 拍照识别 | TC-CHAT-003、TC-DEG-009 |
| FR-08 对话式建档 | TC-CHAT-012、TC-CMP-012 |
| FR-09 健康事件与事实 | TC-CHAT-003、TC-REM-005 |
| FR-10 置信度分档 | TC-CHAT-003 |
| FR-11 临时约束生命周期 | TC-HC-030、TC-REC-006 |
| FR-12 规则视图与纠错 | TC-CMP-012/013、TC-UI-005 |
| FR-13 地域饮食画像 | TC-CMP-014、TC-CMP-009 |
| FR-14 菜单推荐主链路 | TC-CHAT-006/008、TC-HC-015～021 |
| FR-15 多人冲突处理 | TC-HC-021 |
| FR-16 单成员专属菜位 | TC-HC-018 |
| FR-17 换菜 | TC-CHAT-010 |
| FR-18 冷启动 | TC-CHAT-012 |
| FR-19 失败降级 | TC-DEG-001～003 |
| FR-20 健康计划 | TC-CMP-015 |
| FR-21 菜单卡 | TC-CHAT-008、TC-NUT-001 |
| FR-22 三层证据链 | TC-CHAT-009、TC-HC-027 |
| FR-23 做法与视频 | TC-CHAT-017 |
| FR-24 食材清单 | TC-SHOP-001～006 |
| FR-25 单人餐双入口 | TC-CHAT-015、TC-CMP-005 |
| FR-26 分享脱敏 | TC-CMP-006、TC-ISO-007 |
| FR-27 短期状态跟进 | TC-REC-003/004/005/009 |
| FR-28 定时提醒 | TC-REM-001～005、TC-REM-009 |
| FR-29 漏做升级 | TC-REM-006/007 |
| FR-30 跨成员测量监护 | TC-REM-007/008 |
| FR-31 每日 21:30 推送 | TC-PUSH-001～012 |
| FR-32 语音查询 | TC-REC-001/002/008/010 |
| FR-33 反馈定位 | TC-CHAT-011 |
| FR-34 家庭积分 | TC-PTS-001～009 |
| FR-35 隐私与可见性 | TC-CMP-008～011、TC-REM-008 |
| FR-36 运营后台 | TC-ADM-001～015 |

| 验收 | 用例 |
| --- | --- |
| AC-01 硬项命中被剔除/修复 | HC-001～014、HC-026、SHOP-005 |
| AC-02 营养来自查表加总 | NUT-001/002/010/011 |
| AC-03 family_id 显式过滤 | AUTH-009、ISO-001～015 |
| AC-04 公共菜全员校验、拆菜标注 | AUTH-015、HC-016～018、HC-032 |
| AC-05 换菜 ≤3 次 | CHAT-010 |
| AC-06 21 餐去重与烹饪方式 | HC-034 |
| AC-07 语音/拍照先确认 | CHAT-002/003、REC-002 |
| AC-08 状态不自动过期 | REC-003/005 |
| AC-09 外卖不可点击 | CHAT-015、CMP-005 |
| AC-10 临时约束有效期 | HC-030、REC-006 |
| AC-11 单人餐同屏双入口 | CHAT-015 |
| AC-12 计量口径 | NUT-006 |
| AC-13 籍贯优先于现居地 | CHAT-012、CMP-014 |
| AC-14 提醒与漏做升级 | REM-004～006 |
| AC-15 21:30 推送与 5% 损耗 | PUSH-003、SHOP-002 |
| AC-16 反馈定位 rec_id | CHAT-011 |
| AC-17 餐次推断与切换 | CHAT-004/005 |
| AC-18 视频仅链接 | CHAT-017 |
| AC-19 必经节点与 revision_count ≤2 | HC-020、HC-024 |
| AC-20 内容安全与 AI 标识 | CHAT-008、CMP-001/002 |
| AC-21 校验异常 fail-closed | HC-022、DEG-004 |
| AC-22 三入口同套校验 | HC-025、PUSH-008 |

### 6.3 已知差异与预期失败登记（执行前必读）

| 编号 | 主题 | 契约/基线 | 当前实现 | 执行口径 | 影响用例 |
| --- | --- | --- | --- | --- | --- |
| D-01 | 页面数 | 基线 10 页 | app.json 注册 14 页（+dish/webview/plan/points） | 按包含关系断言；扩展页不作为失败项 | UI-001, ENV-001 |
| D-02 | 加入家庭错误码 | 契约 FAMILY_FULL=409、INVITE_EXPIRED=410 | 实现为 403 / 404 | 语义（code+message）为准，状态码差异记 S2 | AUTH-014 |
| D-03 | 21:30 推送深链 | pages/menu/detail?menu_id=<rec_id>&tab=shopping | pages/menu/detail?from=push&view=category（无 menu_id） | 修复前 PUSH-009/UI-009 判 FAIL | PUSH-009, UI-009 |
| D-04 | 流式事件模型 | 旧用例期望 STATE_DELTA | 实现为 CUSTOM(progress)+CUSTOM(menu_card) | 按实现断言事件相对顺序 | CHAT-006 |
| D-05 | 加入申请列表鉴权 | 仅管理员可见 | GET /v1/family/join-requests 无角色校验 | 记 S2 缺陷 | AUTH-013 |
| D-06 | SSE 断点续传 | 要求 Last-Event-ID 重放 | 依赖网关能力，未确认 | 不支持记平台限制 | CHAT-007 |
| D-07 | 硬校验只校验主料 | 辅料/复合调味料参与判定 | hard_check 跳过 kind=seasoning | 夹具一律用 kind=main；另登记观察项 | HC-002/003/008 |
| D-08 | 积分接口 | 缺 /v1/points/account 与 /v1/points/ledger | /v1/points/summary 已提供余额+流水 | PTS-009 按「summary 已满足」判有条件通过 | PTS-009 |
| D-09 | 本地模型通道 | 本地可完整跑对话 | 本地 HTTP 返回 AI_CHANNEL_NOT_ALLOWED | 对话类用例必须 E3 执行 | CHAT-* |
| D-10 | 提醒去重 | 同成员+事项+时间点返回 DUPLICATE_TASK | POST /v1/reminders 未实现去重 | TC-REM-002 预期 FAIL | REM-002 |
| D-11 | 营养阈值判定缺失 | 限钠/嘌呤/糖/饱和脂肪按数值阈值拦截 | hard_check 仅词表包含判定，无数值分支 | HC-006~009/012 判 FAIL + 规则缺口 | HC-006/007/008/009/012 |
| D-12 | 营养展示不重算 | 展示值与工具值不一致时以工具为准 | 读接口直接返回落库 nutrition_report | NUT-011 记 S1 | NUT-011 |
| D-13 | 多时间点提醒 | 一个提醒配置多个时间点生成多个触发 | next_due_at 只取最近一个时间点 | REM-001 第 3 条记缺口 | REM-001 |
| D-14 | 站内卡片缺失 | 未授权时降级为站内卡片 | 无站内卡片接口/页面实现 | REM-004、PUSH-005 记缺口 | REM-004, PUSH-005 |
| D-15 | 完成回写事实 | 测量类完成后回写健康事实 | record 返回 fact_id=null，不写 measurements | REM-005 记缺口 | REM-005 |
| D-16 | 漏做升级触达 | T+30min 补提醒、T+2h 通知监护人 | 仅写 admin_audit_logs，无真实消息 | REM-006/007 按审计为证据 | REM-006/007 |
| D-17 | 提醒代填归属校验 | 监护人不可代填他人读数 | record 接口无归属/角色校验 | REM-008 记缺口 | REM-008 |
| D-18 | 预排变更检测 | 20:30–21:30 检测事实/约束/计划变化并重算 | 无变更检测逻辑，change_flag 不更新 | PUSH-002 预期 FAIL | PUSH-002 |
| D-19 | 推送失败顺延 | 23:00 后失败顺延次日 07:00 | retryPush 仅重试 1 次，无时间顺延 | PUSH-007 第 3 条记缺口 | PUSH-007 |
| D-20 | 推送断点续跑 | 中途失败可断点补发 | 无显式断点记录 | PUSH-012 第 3 条记部分缺口 | PUSH-012 |
| D-21 | 首登强制改密 | 初始口令首登必须改密 | 无改密接口与强制流程 | ADM-005 预期 FAIL | ADM-005 |
| D-22 | 审计同事务 | 写操作与审计同事务 | audit() 失败被 try/catch 吞掉 | ADM-008 第 3 条记缺口 | ADM-008 |
| D-23 | 数据不可删约束 | 审计/账本不可删改 | service_role 可物理删除，应用层未限制 | ADM-009、PTS-006 记缺口 | ADM-009, PTS-006 |
| D-24 | 确认令牌一次性 | 确认 token 不可复用 | 仅校验签名与 action，无 jti 去重 | ADM-010 第 4 条记缺口 | ADM-010 |
| D-25 | 知识灰度发布 | 发布支持灰度比例并可回滚 | publish 仅返回版本号，无灰度/回滚实现 | ADM-012 第 2 条记缺口 | ADM-012 |
| D-26 | 查询审计 | 跨家庭查询需审计 | handleAdmin 仅非 GET 写审计 | ADM-013 记缺口 | ADM-013 |
| D-27 | 登录积分口径 | 每日 20 次、上限 200 | auth 云函数每日仅 +10 一次；agent-runtime 允许 20 次 | PTS-004 记差异 | PTS-004 |
| D-28 | 模型重试与缓存 | 超时重试 → 缓存 → 模板 | generateJSON 失败直接 fallback=null，无重试/缓存 | DEG-001/002 记缺口 | DEG-001/002 |
| D-29 | 落库失败补偿 | 失败幂等重试 2 次 + 补偿队列 | persistMenuCard 失败仅记日志，卡片仍输出 | DEG-005 记缺口 | DEG-005 |
| D-30 | token 预算 | 单次预算控制与降级 | 无 token 预算实现 | DEG-007、NFR-005 记缺口 | DEG-007, NFR-005 |
| D-31 | 服务端限流 | 60 次/分钟触发 429 | 无限流中间件，依赖平台网关 | DEG-008、NFR-007 记缺口 | DEG-008, NFR-007 |
| D-32 | 健康信息同意留痕 | 单独同意并记录版本与时间 | consent_at 恒为 null，无同意落库 | CMP-008 记缺口 | CMP-008 |
| D-33 | 注销执行 | 30 天软删后物理清除，期间可撤回 | 仅返回 effective_at=+24h，不写 deleted_at、不删除 | CMP-011 判差异（合规风险） | CMP-011 |
| D-34 | CI 缺失 | lint/类型检查/单测/最小 CI | 仓库无 CI 配置，testscript 依赖真实 Key | ENV-005/007 记缺口 | ENV-005, ENV-007 |
| D-35 | 定时触发器外置 | cron 随仓库声明 | cloudbaserc.json 无 triggers，需控制台手工配置 | ENV-006 以控制台截图为准 | ENV-006 |

### 6.4 发布门禁

| 门禁 | 必须通过 | 不通过处理 |
| --- | --- | --- |
| 提交门禁 | ENV-001～004、HC-024 | 阻止合并 |
| 合并门禁 | 上述 + HC-001～014 + NUT 单元 + ENV-008 | 阻止合并 |
| 发布门禁 | HC、ISO、AUTH、ADM、CHAT 主链路、CMP、PUSH 深链 | 阻断发布；仅 P2 可书面豁免 |
| 知识版本发布 | 24 项闭集回归（HC-001～014）+ 受影响规则回归 | 不允许跳过 |

结论只有三种：**通过**；**有条件通过**（列出 S2/S3、豁免人、整改项）；**不通过**（存在 S0/S1 或关键门禁缺失）。

### 6.5 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| V7.0 | 2026-12-24 | 用例设计稿（208 条，描述级） |
| V7.0-执行版 | 2026-12-26 | 补全为逐步可执行；新增环境/数据/执行手册与内联上下文；新增四格式产物与差异登记 |
