// 00_env_check.mjs —— 开发前环境最小自检（只读）
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'D:/TigPrograms/WiseBite';
const ENV_FILE = path.join(ROOT, '.env.local');
const ENV_ID = 'env-d2gnfannv88df6587';
const GATEWAY = 'https://env-d2gnfannv88df6587.api.tcloudbasegateway.com/v1/ai/cloudbase';
const MODEL = 'deepseek-v4.1-flash';

let failed = 0;
function ok(msg) { console.log('[通过] ' + msg); }
function bad(msg) { failed++; console.error('[失败] ' + msg); }

const major = Number(process.versions.node.split('.')[0]);
if (major >= 22) ok(`Node.js ${process.versions.node}`);
else bad(`Node.js 需 22+，当前 ${process.versions.node}`);

if (fs.existsSync(ENV_FILE)) {
  ok('.env.local 已存在: ' + ENV_FILE);
} else {
  bad('.env.local 不存在，请先在 WiseBite 项目根目录创建');
}

const env = {};
if (fs.existsSync(ENV_FILE)) {
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const i = s.indexOf('=');
    if (i < 0) continue;
    const k = s.slice(0, i).trim();
    const v = s.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
    if (k && v) env[k] = v;
  }
}

for (const key of ['WISEBITE_ENV_ID', 'CLOUDBASE_APIKEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_MODEL']) {
  if (env[key] && !env[key].startsWith('<')) ok(`${key} 已填写`);
  else bad(`${key} 未填写或仍为占位符`);
}

if (env.WISEBITE_ENV_ID === ENV_ID) ok('环境 ID 与方案一致');
else bad(`环境 ID 应为 ${ENV_ID}，当前 ${env.WISEBITE_ENV_ID || '(空)'}`);

if (env.OPENAI_BASE_URL === GATEWAY) ok('模型网关地址未改变');
else bad(`模型网关地址应为 ${GATEWAY}`);

if (env.OPENAI_MODEL === MODEL) ok('模型为 deepseek-v4.1-flash');
else bad(`模型应为 ${MODEL}`);

if (env.CLOUDBASE_APIKEY && env.CLOUDBASE_APIKEY === env.OPENAI_API_KEY) {
  ok('CLOUDBASE_APIKEY 与 OPENAI_API_KEY 为同一串 Key');
} else if (env.CLOUDBASE_APIKEY && env.OPENAI_API_KEY) {
  bad('两个 Key 不一致；本期应填同一串平台 Key');
}

console.log('\n结论: ' + (failed === 0 ? '环境自检通过' : `有 ${failed} 项未通过`));
process.exitCode = failed === 0 ? 0 : 1;
