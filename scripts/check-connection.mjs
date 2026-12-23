// scripts/check-connection.mjs —— 本地环境变量自检（不访问网络）
// 用法：在 agent-runtime 目录执行 pnpm run check（node ../scripts/check-connection.mjs）
// 完整连通性检查见 testscript/00_env_check.mjs（需 README 中说明的依赖）。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const envFile = path.join(root, ".env.local");
if (!fs.existsSync(envFile)) {
  console.error("缺少 .env.local：请按部署方案 5.5 在项目根目录创建（含开头的点）");
  process.exit(1);
}

const env = {};
for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (m) env[m[1]] = m[2];
}
const required = [
  "WISEBITE_ENV_ID", "CLOUDBASE_APIKEY", "OPENAI_BASE_URL",
  "OPENAI_MODEL", "OPENAI_API_KEY", "WISEBITE_JWT_SECRET"
];
const missing = required.filter((k) => !env[k] || /^<.*>$/.test(env[k]));
if (missing.length) {
  console.error("缺少必填环境变量或仍为占位符:", missing.join(", "));
  process.exit(1);
}
if (env.OPENAI_MODEL === "deepseek-v4-pro") {
  console.error("OPENAI_MODEL 不能为 deepseek-v4-pro（不支持图片输入）");
  process.exit(1);
}
console.log("check-connection OK:", env.WISEBITE_ENV_ID, env.OPENAI_MODEL);
