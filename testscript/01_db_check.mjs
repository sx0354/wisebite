// 01_db_check.mjs —— 用服务端 API Key 经 CloudBase SDK 网关验证 PostgreSQL 建表结果
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = 'D:/TigPrograms/WiseBite';
const ENV_FILE = path.join(ROOT, '.env.local');
const ENV_ID = 'env-d2gnfannv88df6587';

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

const API_KEY = process.env.CLOUDBASE_APIKEY || env.CLOUDBASE_APIKEY;
if (!API_KEY || API_KEY.startsWith('<')) {
  console.error('[失败] 未读到 CLOUDBASE_APIKEY。请在 .env.local 填写完整 Key。');
  process.exit(1);
}

// 解析官方 SDK：依次尝试项目根、agent-runtime、scheduler 的 node_modules（pnpm 分目录安装，依赖不提升到根）
function loadTcb() {
  const bases = [
    path.join(ROOT, 'package.json'),
    path.join(ROOT, 'agent-runtime', 'package.json'),
    path.join(ROOT, 'cloudfunctions', 'scheduler', 'package.json'),
  ];
  for (const base of bases) {
    try {
      return createRequire(base)('@cloudbase/node-sdk');
    } catch (e) {
      if (e.code !== 'MODULE_NOT_FOUND') throw e;
    }
  }
  console.error('[失败] 未找到 @cloudbase/node-sdk。请在 agent-runtime 目录执行 pnpm install 后重试。');
  process.exit(1);
}
const tcb = loadTcb();

const app = tcb.init({ env: process.env.WISEBITE_ENV_ID || env.WISEBITE_ENV_ID || ENV_ID, accessKey: API_KEY });
const db = app.rdb();

const checks = [
  ['families', '核心业务表'],
  ['members', '核心业务表'],
  ['health_events', '核心业务表'],
  ['agent_sessions', '核心业务表'],
  ['nutrition_foods', '种子表'],
  ['region_profiles', '种子表'],
  ['points_accounts', '积分记账表（3张辅助表之一）'],
  ['feature_flags', '运营配置表（4张辅助表之一）'],
];

let failed = 0;
console.log('环境 ID:', process.env.WISEBITE_ENV_ID || env.WISEBITE_ENV_ID || ENV_ID);
for (const [table, label] of checks) {
  try {
    const { data, error } = await db.from(table).select('*').limit(1);
    if (error) throw error;
    console.log(`[通过] ${table}（${label}），样本行数 ${data?.length ?? 0}`);
  } catch (e) {
    failed++;
    const msg = String(e?.message || e);
    if (/schema cache|Could not find the table/i.test(msg)) {
      console.error(`[失败] ${table} 不存在。请先执行 D:\\TigPrograms\\WiseBite\\DBinit\\init\\*.sql 与 seeds\\*.sql`);
    } else {
      console.error(`[失败] ${table}: ${msg}`);
    }
  }
}

console.log('\n结论: ' + (failed === 0 ? '数据库访问与建表验收通过' : `有 ${failed} 项失败`));
process.exitCode = failed === 0 ? 0 : 1;
