// run_all.mjs —— 顺序执行所有自动验证脚本
import { spawnSync } from 'node:child_process';

const scripts = [
  '00_env_check.mjs',
  '01_db_check.mjs',
  '03_agent_gateway_check.mjs',
  '04_local_smoke.mjs',
];

let failed = 0;
for (const s of scripts) {
  console.log('\n========== ' + s + ' ==========');
  const r = spawnSync(process.execPath, [s], { stdio: 'inherit' });
  if (r.status !== 0) failed++;
}

console.log('\n========== 汇总 ==========');
console.log(failed === 0 ? '全部自动脚本通过' : `有 ${failed} 个脚本未通过`);
process.exitCode = failed === 0 ? 0 : 1;
