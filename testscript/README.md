# WiseBite V3.1 本地验证脚本

本目录存放「吃什么-知食AI管家」部署过程中的临时验证脚本。所有脚本只读或只发测试请求，不修改业务数据。

## 目录定位（项目总目录规则）

`D:\TigPrograms\WiseBite` 是本项目唯一总目录，所有属于项目的代码级文件都放在该目录下：

- `DBinit\`：数据库初始化脚本（`init\*.sql`）与数据文件（`seeds\*.sql`）。
- `testscript\`（本目录）：系统部署、程序调整过程中生成的测试/检验脚本。**这些是临时文件，不属于代码的一部分，仅作辅助测试与验证使用。**

## 执行前提

1. 项目根目录：`D:\TigPrograms\WiseBite`
2. 已完成 `D:\TigPrograms\WiseBite\.env.local` 配置，尤其是：
   - `WISEBITE_ENV_ID=env-d2gnfannv88df6587`
   - `CLOUDBASE_APIKEY=<服务端 API Key>`
   - `OPENAI_API_KEY=<与 CLOUDBASE_APIKEY 相同的Key>`
3. Node.js 22 已安装。

## 脚本清单

| 文件 | 验证内容 | 命令 |
| --- | --- | --- |
| `00_env_check.mjs` | Node版本、env.local、必填变量、网关/模型地址 | `node 00_env_check.mjs` |
| `01_db_check.mjs` | 服务端 Key、SDK/网关、关键业务表 | `node 01_db_check.mjs` |
| `02_storage_policy_check.md` | 私有桶与临时链接策略人工核验 | 按文档逐项核对 |
| `03_agent_gateway_check.mjs` | 云端 Agent 网关地址与返回 | `node 03_agent_gateway_check.mjs` |
| `04_local_smoke.mjs` | 本地 /healthz 与 /send-message | `node 04_local_smoke.mjs` |
| `05_icp_precheck.md` | 生产域名/ICP/固定IP前置条件核验 | 按截图逐项核对 |
| `run_all.mjs` | 顺序执行自动脚本 | `node run_all.mjs` |

## 注意

- PowerShell 临时设置变量写法：`$env:CLOUDBASE_APIKEY="xxx"`；CMD 才是 `set CLOUDBASE_APIKEY=xxx`。
- 推荐做法：把 Key 写入 `.env.local`，脚本会自动读取，不必在窗口里设置环境变量。
- `.env.local` 不得提交版本库，不得打印 Key 明文。
