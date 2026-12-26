# 知食AI管家 自动化测试报告（V7.0-auto-1）

| 项目 | 内容 |
| --- | --- |
| 报告生成时间 | 2026/12/26 12:29:52 |
| 执行模式 | dry-run（无凭证框架自检） |
| 代码提交 | a3c12eac |
| Node 版本 | 22.23.4 |
| 仓库根目录 | /workspace/wisebite-witu3xax |
| 执行人 | 未填写 |
| 总耗时 | 3.8s |

## 1 执行范围

- 执行模式：dry-run（不连接真实环境、不产生费用）
- 已执行层级：static、unit
- 已执行文件：10 个
- 整文件跳过：6 个
  - test/contract/healthz.test.mjs：缺少配置：baseUrl（dry-run 下为预期跳过）
  - test/contract/auth.test.mjs：缺少配置：baseUrl、jwtSecret（dry-run 下为预期跳过）
  - test/contract/v1-interfaces.test.mjs：缺少配置：baseUrl、token 或 jwtSecret+openid（dry-run 下为预期跳过）
  - test/contract/admin.test.mjs：缺少配置：adminBaseUrl（dry-run 下为预期跳过）
  - test/integration/isolation.test.mjs：缺少配置：baseUrl、secondMenuId、token 或 jwtSecret+openid、integrationEnabled=1（dry-run 下为预期跳过）
  - test/integration/main-flow.test.mjs：缺少配置：agentBaseUrl、allowRealLlm=1（dry-run 下为预期跳过）

## 2 结果统计

| 层级 | 文件 | 结果 | 用例 | 通过 | 失败 | 跳过 | 耗时 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| static | test/static/env-baseline.test.mjs | 通过 | 6 | 6 | 0 | 0 | 602ms |
| static | test/static/secrets-scan.test.mjs | 通过 | 3 | 3 | 0 | 0 | 435ms |
| static | test/static/known-risks.test.mjs | 通过 | 9 | 5 | 0 | 4 | 493ms |
| unit | test/unit/allergen.test.mjs | 通过 | 37 | 34 | 0 | 3 | 463ms |
| unit | test/unit/hard-check.test.mjs | 通过 | 7 | 7 | 0 | 0 | 285ms |
| unit | test/unit/nutrition.test.mjs | 通过 | 11 | 11 | 0 | 0 | 287ms |
| unit | test/unit/state-machine.test.mjs | 通过 | 10 | 10 | 0 | 0 | 298ms |
| unit | test/unit/llm-mock.test.mjs | 通过 | 10 | 9 | 0 | 1 | 298ms |
| unit | test/unit/routes-isolation.test.mjs | 通过 | 15 | 14 | 0 | 1 | 308ms |
| unit | test/unit/hard-check-gaps.test.mjs | 通过 | 14 | 2 | 0 | 12 | 295ms |
| contract | test/contract/healthz.test.mjs | 跳过 | 0 | 0 | 0 | 0 | 0s |
| contract | test/contract/auth.test.mjs | 跳过 | 0 | 0 | 0 | 0 | 0s |
| contract | test/contract/v1-interfaces.test.mjs | 跳过 | 0 | 0 | 0 | 0 | 0s |
| contract | test/contract/admin.test.mjs | 跳过 | 0 | 0 | 0 | 0 | 0s |
| integration | test/integration/isolation.test.mjs | 跳过 | 0 | 0 | 0 | 0 | 0s |
| integration | test/integration/main-flow.test.mjs | 跳过 | 0 | 0 | 0 | 0 | 0s |

合计：用例 122，通过 101，失败 0，跳过 21，todo 0。

## 3 结论

通过（框架自检）：仅证明 runner、打桩与离线用例可执行，未连接真实环境，不代表产品验收。

## 4 失败明细

无失败用例。

## 5 跳过明细（含已知缺口）

- `test/static/known-risks.test.mjs` → [KNOWN-GAP] TC-ADM-004 生产默认口令风险：已知缺口：cloudfunctions/admin/index.js 仍为 process.env.ADMIN_DEFAULT_PASSWORD || "Admin@123456"，未配置环境变量时默认口令可用（S0 风险）
- `test/static/known-risks.test.mjs` → [KNOWN-GAP] TC-PUSH-009 推送深链未指向 menu/detail?tab=shopping：已知缺口：scheduler 仍下发 pages/chat/index?from=push，未按 Q-08 修复，修复前该用例应判失败
- `test/static/known-risks.test.mjs` → [KNOWN-GAP] TC-PUSH-006 SUBSCRIBE_TEMPLATE_ID 为空：已知缺口：未配置订阅模板时只能验证入参组装（/v1/push-subscribe 返回 NO_TEMPLATE），真机到达需人工在 E3 执行
- `test/static/known-risks.test.mjs` → [KNOWN-GAP] TC-ENV-002 validate-miniprogram.cjs 失败不改退出码：已知缺口：脚本只打印 ERRORS 但未设置 process.exitCode，CI 无法据此拦截（当前仓库正常时仍返回 0）
- `test/unit/allergen.test.mjs` → [KNOWN-GAP] TC-HC-002 蚝油未命中甲壳类：已知缺口：ALLERGEN_MAP.shellfish 只含「生蚝/牡蛎」等词，「蚝油」不会被识别，需词典补充
- `test/unit/allergen.test.mjs` → [KNOWN-GAP] TC-HC-002 鱼腥草等含「鱼」字食材会误报鱼类：已知缺口：当前为朴素子串匹配，鱼腥草 / 鱼香茄子等非鱼类名称会命中 ALG-FISH，需词典与排除词
- `test/unit/allergen.test.mjs` → [KNOWN-GAP] TC-HC-003 复合调味料子配料未展开：已知缺口：ingredient_parse 未实现「海鲜酱/火锅底料/豆瓣酱」子配料展开，无法保证衍生过敏原覆盖
- `test/unit/llm-mock.test.mjs` → [KNOWN-GAP] 模型调用异常应降级：已知缺口：intent_slots 未 try/catch generateJSON，模型异常会直接抛到节点，关键词兜底只在“返回非法 JSON”时生效
- `test/unit/routes-isolation.test.mjs` → [KNOWN-GAP] TC-ISO-002 跨家庭 PUT 返回 200：已知缺口：更新 0 行但仍返回 200/{profile_version}；虽未造成数据变化，但未按 404/403 契约拒绝，也缺少拒绝审计
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-004 宗教：清真（REL-HALAL）：已知缺口：未实现猪肉/酒精/非清真肉/共用器具规则
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-005 宗教：纯素/蛋奶素（REL-VEGAN/REL-VEGETARIAN）：已知缺口：未实现动物性原料与蜂蜜规则
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-006 疾病：限钠边界（DIS-SODIUM 799/800/801mg）：已知缺口：hard_check 未接入 nutrition_estimate，无阈值比较
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-007 疾病：限嘌呤边界（DIS-PURINE）：已知缺口：未实现嘌呤阈值判定
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-008 疾病：限添加糖/高 GI（DIS-SUGAR）：已知缺口：未实现糖与 GI 规则
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-009 疾病：限钾/限蛋白/限饱和脂肪：已知缺口：未实现 DIS-POTASSIUM / DIS-PROTEIN / DIS-SATFAT
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-010 用药禁忌（MED-WARFARIN/MAOI/STATIN）：已知缺口：未实现用药与食材相互作用规则
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-011 年龄：1 岁内禁蜂蜜（AGE-INFANT-HONEY）：已知缺口：未实现年龄规则，蜂蜜不会被拦截
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-012 年龄：3 岁以下防窒息（AGE-CHOKING）：已知缺口：未实现窒息风险形态规则
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-013 孕期：酒精/生食/高汞鱼（AGE-PREGNANT-RAW）：已知缺口：未实现孕期规则
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-014 安全类：酒精限制（SAFE-ALCOHOL）：已知缺口：未实现酒精工艺与限制规则
- `test/unit/hard-check-gaps.test.mjs` → [KNOWN-GAP] TC-HC-015 判定顺序固定为 6 类且命中不早停：已知缺口：现实现只做过敏原两层循环，无“过敏原→宗教→疾病→用药→年龄→安全”顺序
- `test/contract/healthz.test.mjs`：缺少配置：baseUrl（dry-run 下为预期跳过）
- `test/contract/auth.test.mjs`：缺少配置：baseUrl、jwtSecret（dry-run 下为预期跳过）
- `test/contract/v1-interfaces.test.mjs`：缺少配置：baseUrl、token 或 jwtSecret+openid（dry-run 下为预期跳过）
- `test/contract/admin.test.mjs`：缺少配置：adminBaseUrl（dry-run 下为预期跳过）
- `test/integration/isolation.test.mjs`：缺少配置：baseUrl、secondMenuId、token 或 jwtSecret+openid、integrationEnabled=1（dry-run 下为预期跳过）
- `test/integration/main-flow.test.mjs`：缺少配置：agentBaseUrl、allowRealLlm=1（dry-run 下为预期跳过）

## 6 配置项状态

| 配置项 | 影响层级 | 状态 | 值（脱敏） |
| --- | --- | --- | --- |
| REPO_ROOT | unit / static / contract / integration | 已填 | /workspace/wisebite-witu3xax |
| BASE_URL | contract / integration | 未填 | (空) |
| ADMIN_BASE_URL | contract/admin | 未填 | (空) |
| TEST_JWT_SECRET | contract / integration | 未填 | (空) |
| ADMIN_JWT_SECRET | contract/auth | 未填 | (空) |
| TEST_OPENID | contract / integration | 未填 | (空) |
| TEST_TOKEN | contract / integration | 未填 | (空) |
| TEST_FAMILY_ID | contract / integration | 未填 | (空) |
| TEST_MENU_ID | contract（可选） | 未填 | (空) |
| SECOND_TOKEN | integration/isolation | 未填 | (空) |
| SECOND_FAMILY_ID | integration/isolation | 未填 | (空) |
| SECOND_MENU_ID | integration/isolation | 未填 | (空) |
| SECOND_MEMBER_ID | integration/isolation（可选） | 未填 | (空) |
| LLM_MODE | unit / contract | 已填 | mock |
| ALLOW_WRITE_TESTS | integration（可选） | 未填 | 未开启 |
| INTEGRATION_ENABLED | integration | 未填 | 未开启 |
| ALLOW_REAL_LLM | integration/main-flow | 未填 | 未开启 |
| ADMIN_CHECK_DEFAULT_PASSWORD | contract/admin | 未填 | 未开启 |
| AUTH_LOGIN_URL | contract/auth（可选） | 未填 | (空) |

## 7 已知限制与未覆盖范围

- 本套自动化只覆盖 P0 中可离线或可契约化的部分；真机 UI、订阅消息到达、管理端全部模块不在本层范围。
- unit 层通过 ESM loader 把 `@cloudbase/node-sdk` / `@langchain/openai` / `express` 重定向到本地打桩，业务代码为仓库真实实现。
- 模型调用在 unit 层一律走 mock；contract / integration 默认不发起真实模型调用，`ALLOW_REAL_LLM=1` 才会执行主链路。
- 默认只读：写接口仅做入参校验；真实写操作需 `ALLOW_WRITE_TESTS=1` 且只允许测试家庭。
- 健康硬约束 24 项闭集当前实现仅覆盖过敏原子集，其余以 KNOWN-GAP 跳过登记，未写成通过。
- 结论仅代表本次自动断言范围，不等同发布验收；阻塞项与豁免仍需按《测试用例 V7.0》18.2 门禁口径判定。

## 8 下次回归建议

1. 修复失败项后先跑 `node run.mjs --layer unit,static`，再跑 `--layer contract`。
2. 新增/修改健康规则后，至少回归 `unit/hard-check`、`unit/allergen`、`unit/nutrition`。
3. 涉及家庭数据访问的改动，必须回归 `unit/routes-isolation` 与 `integration/isolation`。
4. 发布前对照《测试用例 V7.0》18.2 门禁，补齐本报告未覆盖的 UI / 真机 / 推送到达项。
