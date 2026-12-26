// 配置加载：优先读本目录 .env.test，缺失时回退 .env.test.example（示例值一律视为未配置）。
// 不依赖 dotenv；进程环境变量优先级最高，便于 CI 覆盖。
// 安全约定：本模块只在内存中保存密钥，打印时统一脱敏；任何报告不得写入明文密钥。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const AUTO_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXAMPLE_FILE = path.join(AUTO_DIR, '.env.test.example');
export const ENV_FILE = path.join(AUTO_DIR, '.env.test');

const PLACEHOLDER_PATTERNS = [
  /^$/,
  /^<.*>$/,
  /<[^>]+>/,
  /^change[-_]?me$/i,
  /^your[-_]/i,
  /^xxx+$/i,
  /^test-placeholder$/i,
  /^todo$/i,
  /^tbd$/i
];

/** 判断一个配置值是否仍是占位符（占位符 = 未配置） */
export function isPlaceholder(value) {
  if (value === undefined || value === null) return true;
  const v = String(value).trim();
  if (!v) return true;
  return PLACEHOLDER_PATTERNS.some((re) => re.test(v));
}

/** 解析 KEY=VALUE 形式的 env 文件，忽略注释与空行 */
export function parseEnvFile(file) {
  const out = {};
  if (!file || !fs.existsSync(file)) return out;
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const normalized = line.startsWith('export ') ? line.slice(7).trim() : line;
    const idx = normalized.indexOf('=');
    if (idx <= 0) continue;
    const key = normalized.slice(0, idx).trim();
    let value = normalized.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key) out[key] = value;
  }
  return out;
}

/**
 * 自动寻找仓库根目录：从 auto 目录逐级向上找 agent-runtime/tools/index.js，
 * 再回退到本团队默认工作区与当前目录。
 */
export function defaultRepoRoot() {
  const candidates = [];
  let dir = AUTO_DIR;
  for (let i = 0; i < 6; i += 1) {
    candidates.push(dir);
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  candidates.push('/workspace/wisebite-witu3xax', process.cwd());
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'agent-runtime', 'tools', 'index.js'))) return candidate;
  }
  return null;
}

const trimSlash = (v) => String(v || '').replace(/\/+$/, '');

/** 读取并归一化配置 */
export function loadConfig(extra = {}) {
  const envFile = fs.existsSync(ENV_FILE) ? ENV_FILE : (fs.existsSync(EXAMPLE_FILE) ? EXAMPLE_FILE : null);
  const fromFile = parseEnvFile(envFile);
  const merged = { ...fromFile, ...process.env, ...extra };

  const pick = (key) => {
    const value = merged[key];
    return isPlaceholder(value) ? '' : String(value).trim();
  };
  const number = (key, fallback) => {
    const n = Number(pick(key));
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  const flag = (key) => pick(key) === '1';

  const cfg = {
    envFile,
    envFileIsExample: envFile === EXAMPLE_FILE,
    repoRoot: pick('REPO_ROOT') || defaultRepoRoot(),
    baseUrl: trimSlash(pick('BASE_URL')),
    agentBaseUrl: trimSlash(pick('AGENT_BASE_URL') || pick('BASE_URL')),
    adminBaseUrl: trimSlash(pick('ADMIN_BASE_URL')),
    authLoginUrl: pick('AUTH_LOGIN_URL'),
    jwtSecret: pick('TEST_JWT_SECRET'),
    adminJwtSecret: pick('ADMIN_JWT_SECRET'),
    openid: pick('TEST_OPENID'),
    token: pick('TEST_TOKEN'),
    familyId: pick('TEST_FAMILY_ID'),
    menuId: pick('TEST_MENU_ID'),
    secondToken: pick('SECOND_TOKEN'),
    secondOpenid: pick('SECOND_OPENID'),
    secondFamilyId: pick('SECOND_FAMILY_ID'),
    secondMenuId: pick('SECOND_MENU_ID'),
    secondMemberId: pick('SECOND_MEMBER_ID'),
    adminUser: pick('ADMIN_USERNAME'),
    adminPassword: pick('ADMIN_PASSWORD'),
    llmMode: (pick('LLM_MODE') || 'mock').toLowerCase(),
    timeoutMs: number('HTTP_TIMEOUT_MS', 8000),
    testTimeoutMs: number('TEST_TIMEOUT_MS', 30000),
    allowWrite: flag('ALLOW_WRITE_TESTS'),
    integrationEnabled: flag('INTEGRATION_ENABLED'),
    allowRealLlm: flag('ALLOW_REAL_LLM'),
    checkDefaultPassword: flag('ADMIN_CHECK_DEFAULT_PASSWORD'),
    dryRun: flag('DRY_RUN'),
    operator: pick('TEST_OPERATOR') || '未填写'
  };
  return cfg;
}

const MASK_RE = /SECRET|TOKEN|PASSWORD/i;

/** 密钥脱敏：仅保留前 4 位与长度，避免报告泄露 */
export function maskValue(value) {
  const v = String(value || '');
  if (!v) return '(空)';
  if (v.length <= 6) return `***（${v.length} 位）`;
  return `${v.slice(0, 4)}***（${v.length} 位）`;
}

const CONFIG_ITEMS = [
  ['repoRoot', 'REPO_ROOT', 'unit / static / contract / integration', '被测仓库根目录'],
  ['baseUrl', 'BASE_URL', 'contract / integration', 'agent-runtime HTTP 根地址'],
  ['adminBaseUrl', 'ADMIN_BASE_URL', 'contract/admin', 'admin 云函数 HTTP 根地址'],
  ['jwtSecret', 'TEST_JWT_SECRET', 'contract / integration', '测试环境 WISEBITE_JWT_SECRET（用于自签 token）'],
  ['adminJwtSecret', 'ADMIN_JWT_SECRET', 'contract/auth', '管理端 JWT 密钥（用于密钥隔离验证）'],
  ['openid', 'TEST_OPENID', 'contract / integration', '测试家庭 A 的 openid'],
  ['token', 'TEST_TOKEN', 'contract / integration', '测试家庭 A 的 JWT（15 分钟，可留空改用自签）'],
  ['familyId', 'TEST_FAMILY_ID', 'contract / integration', '测试家庭 A 的 family_id（隔离基准）'],
  ['menuId', 'TEST_MENU_ID', 'contract（可选）', '测试家庭 A 的一个 rec_id'],
  ['secondToken', 'SECOND_TOKEN', 'integration/isolation', '测试家庭 B 的 JWT'],
  ['secondFamilyId', 'SECOND_FAMILY_ID', 'integration/isolation', '测试家庭 B 的 family_id'],
  ['secondMenuId', 'SECOND_MENU_ID', 'integration/isolation', '测试家庭 B 的 rec_id'],
  ['secondMemberId', 'SECOND_MEMBER_ID', 'integration/isolation（可选）', '测试家庭 B 的 member_id'],
  ['llmMode', 'LLM_MODE', 'unit / contract', 'mock（默认）或 offline，禁止 real'],
  ['allowWrite', 'ALLOW_WRITE_TESTS', 'integration（可选）', '=1 才执行真实写操作，默认只读'],
  ['integrationEnabled', 'INTEGRATION_ENABLED', 'integration', '=1 才执行 integration 层'],
  ['allowRealLlm', 'ALLOW_REAL_LLM', 'integration/main-flow', '=1 才允许真实模型调用（默认禁止，避免费用）'],
  ['checkDefaultPassword', 'ADMIN_CHECK_DEFAULT_PASSWORD', 'contract/admin', '=1 才检查默认口令是否被禁用'],
  ['authLoginUrl', 'AUTH_LOGIN_URL', 'contract/auth（可选）', 'auth 云函数的 HTTP 触发地址']
];

/** 生成配置状态表（值已脱敏） */
export function configStatus(cfg) {
  return CONFIG_ITEMS.map(([key, envKey, layers, desc]) => {
    const raw = cfg[key];
    const filled = typeof raw === 'boolean' ? raw : Boolean(raw);
    let display;
    if (typeof raw === 'boolean') display = raw ? '已开启' : '未开启';
    else if (MASK_RE.test(key)) display = maskValue(raw);
    else display = raw || '(空)';
    return { key, envKey, layers, desc, filled, display };
  });
}

/** 供测试与 runner 共用的单例配置 */
export const CONFIG = loadConfig();
