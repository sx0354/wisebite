# 知食AI管家 自动化测试工程（auto）

基于《知食AI管家_测试用例_V7.0》P0 中**适合自动化**的部分搭建，Node 22 + 内置 `node:test` / `fetch`，**零第三方依赖**，不需要 `npm install`。

- 被测对象：`wisebite` 仓库（`agent-runtime/`、`cloudfunctions/`、`miniprogram/`、`DBinit/`）
- 设计原则：先证明“可测”，再追求覆盖；未实现的能力一律登记为 `KNOWN-GAP` 跳过，不写成“通过”
- 默认只读：除显式开启外，不产生任何业务数据变更；单元层不连云端、不调用模型
- 正本目录：`/home/trae/知食AI管家/06-测试/auto/`；交付副本：`/workspace/知食AI管家/06-测试/auto/` 与仓库内 `06-测试/auto/`

## 1 快速开始

```bash
# 1) 无凭证框架自检（只跑 static + unit，不连真实环境、不产生费用）
node run.mjs --dry-run

# 2) 复制配置并填写（见《自动化测试准备清单.md》）
cp .env.test.example .env.test

# 3) 检查配置完整性
node run.mjs --check-config

# 4) 分层执行
node run.mjs --layer unit,static
node run.mjs --layer contract
node run.mjs --layer integration

# 5) 全部分层 + 指定报告格式
node run.mjs --format md,json --out reports
```

退出码：`0` 通过；`1` 有断言失败；`2` 配置/框架错误或零用例执行。

## 2 目录结构

```
auto/
├── run.mjs                     # runner：分层调度、整文件跳过、TAP 聚合、报告生成
├── .env.test.example           # 配置样例（只含占位符，不含任何真实密钥）
├── config/env.mjs              # 配置加载 / 占位符识别 / 脱敏
├── lib/
│   ├── manifest.mjs            # 测试文件清单与分层执行门槛
│   ├── tap.mjs                 # node:test TAP 输出解析
│   └── report.mjs              # Markdown / JSON 报告渲染
├── test/
│   ├── support/                # 测试侧公共能力
│   │   ├── paths.mjs           # 定位被测仓库、动态导入产品源码
│   │   ├── jwt.mjs             # 零依赖 HS256 签发/校验（仅测试密钥）
│   │   ├── http.mjs            # fetch 封装、Bearer、超时
│   │   ├── db.mjs / llm.mjs    # 打桩控制面
│   │   ├── known-gap.mjs       # KNOWN-GAP 跳过登记
│   │   └── stubs/              # 拦截 @cloudbase/node-sdk、@langchain/openai、express、jsonwebtoken
│   ├── unit/                   # 纯逻辑 / 可打桩
│   ├── contract/               # HTTP 契约与鉴权
│   ├── integration/            # 家庭隔离、主链路（默认 skip）
│   └── static/                 # 仓库静态基线、密钥扫描
├── templates/测试报告模板.md
└── reports/                    # latest.md / latest.json + 时间戳副本
```

## 3 分层与覆盖

| 层级 | 是否需要凭证 | 覆盖内容 | 对应用例（V7.0） |
| --- | --- | --- | --- |
| static | 否 | `app.json` 10 页/4 tab、11 节点/16 工具/4 条件边、34 张表、免责口径、密钥扫描 | TC-ENV-001/002/003/004/005/007 |
| unit | 否 | hard_check、过敏原匹配、营养换算、份量系数、去重、状态机、LLM mock、路由 family_id 隔离 | TC-HC-001/002/015/022、TC-NUT-002/003/005/007/008/013、TC-ISO-001/002/003/012、TC-SHOP-002/003 |
| contract | 是 | `/healthz`、401/403、过期 token、密钥隔离、`/v1` 只读契约、错误结构、admin 登录 | TC-AUTH-002～006、TC-ISO-001/012、TC-PUSH-001、REC/REM、TC-ADM-001/002 |
| integration | 是 | 跨家庭读、外部 family_id 忽略、跨家庭写（需显式开启）、主链路冒烟（需显式允许真实模型） | TC-ISO-001/002/003/005/015 |

### 3.1 单元层如何跑真实业务代码

没有 `node_modules` 也能加载仓库源码：runner 为每个测试进程加 `--import test/support/register-stubs.mjs`，用 ESM loader 把四个裸导入重定向到本地打桩：

- `@cloudbase/node-sdk` → 内存版链式查询（支持 `from/select/eq/is/gte/order/limit/insert/update/delete/rpc`，并记录查询日志）
- `@langchain/openai` → 可编排的 mock 模型（默认返回测试夹具，**不发网络请求**）
- `express` → 只记录路由注册，供测试直接调用 handler
- `jsonwebtoken` → 复用测试侧 HS256 实现

因此 `hard_check`、`nutrition_estimate`、`nodes/guards`、`routes.js` 都是**仓库真实实现**，不是复制逻辑。

### 3.2 LLM 一律走 mock

- `LLM_MODE=mock`（默认）：返回测试编排的 JSON 夹具
- `LLM_MODE=offline`：模型调用直接抛错，用于验证降级分支
- `real` 会被 runner 拒绝，避免误跑产生费用
- contract / integration 默认不触发模型；只有 `ALLOW_REAL_LLM=1` 才执行 `integration/main-flow`

## 4 配置

所有配置集中在 `.env.test`（模板 `.env.test.example`），**不写任何真实密钥**。进程环境变量优先于文件。

关键项：

| 配置 | 用途 | 不填的影响 |
| --- | --- | --- |
| `REPO_ROOT` | 定位被测仓库 | 自动向上查找 / 回退 `/workspace/wisebite-witu3xax` |
| `BASE_URL` | agent-runtime HTTP 地址 | contract 整层跳过 |
| `TEST_JWT_SECRET` + `TEST_OPENID` | 自签 15 分钟测试 token | 鉴权/契约用例跳过 |
| `TEST_TOKEN` | 现成 token（15 分钟有效） | 建议留空，用自签更稳 |
| `TEST_FAMILY_ID` | 隔离基准 | 家庭归属断言降级为结构断言 |
| `ADMIN_BASE_URL` | 管理端 HTTP 地址 | admin 契约跳过 |
| `SECOND_*` | 测试家庭 B | integration 隔离跳过 |
| `ALLOW_WRITE_TESTS=1` | 允许真实写 | 默认只读，写用例 skip |
| `INTEGRATION_ENABLED=1` | 开启 integration | integration 整层跳过 |
| `ALLOW_REAL_LLM=1` | 允许主链路真实调用 | 主链路 skip（费用保护） |

作业步骤见《自动化测试准备清单.md》。

## 5 报告

每次执行自动写：

- `reports/latest.md` / `reports/latest.json`
- `reports/autotest-<时间戳>.md` / `.json`

报告字段对齐《测试用例 V7.0》18.4：执行时间、提交号、环境、范围、统计、失败明细、跳过（含 KNOWN-GAP）、配置状态、结论、已知限制、下次回归建议。**密钥只显示脱敏值。**

## 6 安全与数据边界

1. 默认只读：写接口只验证入参校验分支，不构造成功写请求。
2. 真实写操作必须 `ALLOW_WRITE_TESTS=1`，且只允许指向**测试家庭**；禁止对生产 family_id 执行。
3. `TEST_JWT_SECRET` / `ADMIN_JWT_SECRET` 必须是测试环境密钥；测试只自签 token，不调用 `auth` 云函数拿真实 openid。
4. 单元层 DB 是内存桩，不会连接 CloudBase PostgreSQL。
5. 报告与日志不写明文密钥、不写健康原文。

## 7 已知缺口（会自动以 KNOWN-GAP 跳过）

| 缺口 | 影响用例 | 现状 |
| --- | --- | --- |
| hard_check 仅实现过敏原子集 | TC-HC-004～014 | 宗教/疾病/用药/年龄/安全类 16 项未实现 |
| 判定顺序与“命中不早停”结构 | TC-HC-015 | 仅过敏原双层循环，无 6 类固定顺序 |
| 复合调味料子配料展开 | TC-HC-003 | `ingredient_parse` 未展开海鲜酱/火锅底料等 |
| 蚝油、鱼腥草等词典误判/漏判 | TC-HC-002 | 朴素子串匹配，需词典与排除词 |
| 跨家庭写未按契约拒绝 | TC-ISO-002 | 更新 0 行仍返回 200（未改数据，但无拒绝审计） |
| `intent_slots` 模型抛错未降级 | TC-DEG-001 | 仅“返回非法 JSON”会走关键词兜底 |
| 管理端默认口令兜底 | TC-ADM-004/005 | 源码仍为 `ADMIN_DEFAULT_PASSWORD \|\| "Admin@123456"` |
| 推送深链仍指向对话页 | TC-PUSH-009 | scheduler 仍为 `pages/chat/index?from=push` |
| `validate-miniprogram.cjs` 失败不改退出码 | TC-ENV-002 | 只打印 ERRORS，CI 无法拦截 |

## 8 不覆盖范围

- 真机 UI / 页面交互 / 自定义 tabBar 视觉与返回栈
- 订阅消息真实到达、21:30 定时任务实际触发
- 管理端 9 个模块的完整增删改查
- 并发、性能、长时间稳定性（NFR）
- 医学生成内容正确性（需产品/医学签字基线）

以上仍需按《测试用例 V7.0》在 E2/E3 环境人工执行。

## 9 常见问题

**Q：`--dry-run` 为什么 contract 全跳过？**
A：dry-run 不读取真实凭证，只验证框架与离线用例；填好 `.env.test` 后去掉 `--dry-run` 再跑。

**Q：`TEST_TOKEN` 刚生成就 401？**
A：JWT 只有 15 分钟；建议留空 `TEST_TOKEN`，改用 `TEST_JWT_SECRET + TEST_OPENID` 由测试现场自签。

**Q：能对生产环境跑吗？**
A：不建议。`ALLOW_WRITE_TESTS=1` 会写测试数据；即使只读，也应使用测试环境的 `JWT_SECRET`。

**Q：报告里的“通过”等于可以发布吗？**
A：不等于。报告结论只覆盖本次自动断言范围，发布门禁仍需结合 UI、真机、推送与缺陷状态判定。
