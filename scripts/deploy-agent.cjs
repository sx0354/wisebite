#!/usr/bin/env node
/**
 * 一键同步 Agent 代码到 agt-wisebite-4gu4sxi3bd11afd1（小程序 AI 对话实际执行函数）。
 *
 * 背景：wisebite-agent 是 SCF 云函数模式 Agent，生成独立函数 agt-wisebite-4gu4sxi3bd11afd1；
 * 它与 agent-runtime 之间没有关联关系，云端不会自动同步代码。
 *
 * 用法：
 *   npm run deploy:agent                # 源码有变化才上传，自动轮询 Active 并校验 Agent 就绪
 *   npm run deploy:agent -- --dry-run   # 只检查源码差异，不上传、不改动云端
 *   npm run deploy:agent -- --force     # 忽略哈希比对，强制上传
 *   npm run deploy:agent -- --sync-only # 只把源码同步到本地 .agent-deploy 目录，不上传
 *
 * 说明：只更新代码，不清空环境变量、不改动 1024MB / WS / Session-Based 等函数配置。
 * 打包方式：仅打包 .agent-deploy/agt-wisebite-4gu4sxi3bd11afd1 目录（已对齐源码并自带 node_modules），不再打包 agent-runtime。
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const srcDir = path.join(root, "agent-runtime");
const deployDir = path.join(root, ".agent-deploy", "agt-wisebite-4gu4sxi3bd11afd1");
const hashFile = path.join(deployDir, ".sync-hash.json");
const AGENT_FN = "agt-wisebite-4gu4sxi3bd11afd1";
const EXCLUDE_DIRS = new Set(["node_modules", ".cache", ".git"]);
const EXCLUDE_FILES = new Set(["pnpm-lock.yaml", ".modules.yaml", ".pnpm-workspace-state-v1.json", ".sync-hash.json"]);

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const force = args.has("--force");
const syncOnly = args.has("--sync-only");

function log(msg) { console.log(`[deploy-agent] ${msg}`); }
function fail(msg) { console.error(`[deploy-agent] ${msg}`); process.exit(1); }

function quote(p) { return /\s/.test(p) ? `"${p}"` : p; }

function run(cmd, cmdArgs) {
  const r = spawnSync(cmd, cmdArgs, {
    cwd: root,
    shell: true,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024
  });
  return { status: r.status, stdout: r.stdout || "", stderr: r.stderr || "" };
}

function parseJsonLoose(text) {
  const s = text || "";
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

function collectSource(base) {
  const files = {};
  function walk(dir, relPrefix) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (EXCLUDE_DIRS.has(entry.name)) continue;
        walk(path.join(dir, entry.name), rel);
      } else if (entry.isFile()) {
        if (EXCLUDE_FILES.has(entry.name)) continue;
        const abs = path.join(dir, entry.name);
        files[rel] = crypto.createHash("md5").update(fs.readFileSync(abs)).digest("hex");
      }
    }
  }
  walk(base, "");
  return files;
}

function fingerprint(files) {
  const lines = Object.keys(files).sort().map(k => `${k}:${files[k]}`);
  return crypto.createHash("sha256").update(lines.join("\n")).digest("hex");
}

const current = collectSource(srcDir);
const currentHash = fingerprint(current);
let previous = null;
if (fs.existsSync(hashFile)) {
  try { previous = JSON.parse(fs.readFileSync(hashFile, "utf8")); } catch { previous = null; }
}

const changed = force || !previous || previous.sourceHash !== currentHash;
if (!changed) {
  log(`源码无变化（${currentHash.slice(0, 12)}），上次成功同步：${previous.syncedAt}，跳过上传。`);
  log("如需强制重传，追加 --force；只检查差异用 --dry-run。");
  process.exit(0);
}

const changedFiles = previous && previous.files
  ? Object.keys(current).filter(k => current[k] !== previous.files[k])
    .concat(Object.keys(previous.files).filter(k => !(k in current)))
  : Object.keys(current);
log(`检测到源码变化：${currentHash.slice(0, 12)}，涉及 ${changedFiles.length} 个文件`);
if (changedFiles.length) log(`  ${changedFiles.slice(0, 20).join(", ")}${changedFiles.length > 20 ? " ..." : ""}`);

if (dryRun) {
  log("--dry-run：仅检查差异，未同步本地目录、未上传云端。");
  process.exit(0);
}

// 同步源码到本地 .agent-deploy 目录（保留其 node_modules，不动云端）
fs.mkdirSync(deployDir, { recursive: true });
for (const rel of Object.keys(current)) {
  const dst = path.join(deployDir, ...rel.split("/"));
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(path.join(srcDir, ...rel.split("/")), dst);
}
if (previous && previous.files) {
  for (const rel of Object.keys(previous.files)) {
    if (!(rel in current)) {
      const stale = path.join(deployDir, ...rel.split("/"));
      if (fs.existsSync(stale)) fs.unlinkSync(stale);
    }
  }
}
log(`本地部署包源码已对齐：${deployDir}`);
if (syncOnly) {
  log("--sync-only：未上传云端；哈希未写入，后续运行 npm run deploy:agent 仍会上传。");
  process.exit(0);
}
if (!fs.existsSync(path.join(deployDir, "node_modules"))) {
  fail(`部署目录缺少 node_modules（${deployDir}），无法直接打包上传；请先从 agent-runtime 复制依赖或改用 --dir agent-runtime。`);
}

// 打包上传只使用 agt 部署目录（源码已对齐 + 自带 node_modules），不再打包 agent-runtime
const MAX_TRIES = 3;
let uploaded = false;
for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
  log(`第 ${attempt}/${MAX_TRIES} 次打包上传 ${AGENT_FN}（目录 ${deployDir}，已裁剪 node_modules 约 100MB+，约 4–6 分钟，请耐心等待）...`);
  const r = run("tcb", ["fn", "code", "update", AGENT_FN, "--dir", quote(deployDir), "--json"]);
  if (r.status === 0) {
    const parsed = parseJsonLoose(r.stdout);
    if (!parsed || parsed.code === 0 || parsed.Code === 0 || !parsed.code) {
      log("上传命令返回成功，等待云端状态转为 Active...");
      uploaded = true;
      break;
    }
    log(`上传返回错误：${JSON.stringify(parsed).slice(0, 300)}`);
  } else {
    log(`上传命令失败（exit ${r.status}）：${(r.stderr || r.stdout).slice(-400).trim()}`);
  }
}
if (!uploaded) fail("代码上传失败，请检查 tcb 登录态与网络后重试，或按部署方案 7.4 失败处理改用 MCP updateFunctionCode。");

// 轮询函数状态至 Active（每次真实等待 15 秒；Windows 下不要用 cmd timeout，非交互环境会立即返回）
const MAX_POLLS = 80;
const POLL_INTERVAL_MS = 15000;
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const SESSION_CONFIG = {
  Type: "Session-Based",
  DynamicEnabled: "FALSE",
  MaxConcurrency: 50,
  SessionConfig: {
    SessionSource: "HEADER",
    SessionName: "agent-FVu5GM",
    MaximumConcurrencySessionPerInstance: 1,
    MaximumTTLInSeconds: 21600,
    MaximumIdleTimeInSeconds: 300
  }
};

let active = false;
let lastDetail = {};
for (let i = 1; i <= MAX_POLLS; i++) {
  const r = run("tcb", ["fn", "detail", AGENT_FN, "--json"]);
  const d = (parseJsonLoose(r.stdout) || {}).data || {};
  const status = d.Status || "";
  const reasons = d.StatusReasons || [];
  log(`轮询 ${i}/${MAX_POLLS}：Status=${status}${reasons.length ? " | " + JSON.stringify(reasons) : ""}`);
  if (status === "Active" && (!reasons || reasons.length === 0)) { active = true; lastDetail = d; break; }
  if (status === "UpdateFailed") break;
  if (i < MAX_POLLS) sleepSync(POLL_INTERVAL_MS);
}
if (!active) fail("agt 函数未转为 Active（可能 UpdateFailed），请按部署方案 7.4 失败处理重试。");

// 校验 Agent 就绪
const detail = run("tcb", ["agent", "detail", AGENT_FN]);
if (detail.status !== 0 || !/已就绪，可以调用/.test(detail.stdout)) {
  fail(`Agent 未就绪，请执行 tcb agent detail ${AGENT_FN} 查看原因。`);
}
log("Agent 已就绪，可以调用。");

// 校验会话保持配置（更新代码可能把它清空：表现为 SessionName 为空、MaximumIdleTimeInSeconds=0）
const icc = (lastDetail.InstanceConcurrencyConfig && typeof lastDetail.InstanceConcurrencyConfig === "object")
  ? lastDetail.InstanceConcurrencyConfig : JSON.parse(lastDetail.InstanceConcurrencyConfig || "{}");
const sc = icc.SessionConfig || {};
if (icc.Type !== SESSION_CONFIG.Type || sc.SessionName !== SESSION_CONFIG.SessionConfig.SessionName || Number(sc.MaximumIdleTimeInSeconds) !== 300) {
  log("⚠️ 会话保持配置异常（更新代码可能已清空 SessionConfig）！");
  log("   当前：" + JSON.stringify(icc));
  log("   请用 SCF UpdateFunctionConfiguration 回填（Region=ap-shanghai、Namespace=env-d2gnfannv88df6587、FunctionName=" + AGENT_FN + "）：");
  log("   InstanceConcurrencyConfig=" + JSON.stringify(SESSION_CONFIG));
  log("   回填后复查 Status=Active 且 tcb agent detail 显示「已就绪，可以调用」（详见部署方案 7.4 失败处理与 E.9）。");
} else {
  log("会话保持配置正常：Session-Based / " + sc.SessionName + " / MaximumIdleTimeInSeconds=" + sc.MaximumIdleTimeInSeconds + "。");
}

// 记录成功哈希
fs.writeFileSync(hashFile, JSON.stringify({
  sourceHash: currentHash,
  files: current,
  syncedAt: new Date().toISOString(),
  functionName: AGENT_FN
}, null, 2) + "\n");
log("同步记录已写入 .sync-hash.json。后续源码无变化将自动跳过上传。");
