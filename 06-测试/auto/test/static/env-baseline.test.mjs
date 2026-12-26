// 静态基线（TC-ENV-001/002/003/007 的自动化部分）
// 只读仓库文件，不启动服务、不连数据库。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO_ROOT, repoPath, readRepo, importRepo } from '../support/paths.mjs';

const EXPECTED_TOOLS = [
  'intent_slots', 'profile_read', 'candidate_generate', 'ingredient_parse', 'hard_check',
  'nutrition_estimate', 'portion_allocate', 'dedup_check', 'season_prior', 'memory_read_write',
  'followup_schedule', 'reminder_schedule', 'feedback_match', 'push_compose', 'video_link', 'takeout_search'
];
const EXPECTED_NODES = [
  'normalize', 'route', 'collect_context', 'plan', 'generate', 'structure',
  'hard_check', 'validate', 'repair', 'conflict', 'respond'
];
const EXPECTED_GUARDS = [
  'route_by_intent', 'route_after_check', 'route_after_repair', 'route_after_validate'
];

test('TC-ENV-001 app.json：10 页 / 4 tab / custom=true，四件套齐全', () => {
  const app = JSON.parse(readRepo('miniprogram/app.json'));
  assert.equal(app.pages.length, 10, '页面数必须为 10');
  assert.equal(app.tabBar.list.length, 4, 'tab 数必须为 4');
  assert.equal(app.tabBar.custom, true);
  for (const page of app.pages) {
    for (const ext of ['js', 'json', 'wxml', 'wxss']) {
      assert.ok(fs.existsSync(repoPath(`miniprogram/${page}.${ext}`)), `缺少 ${page}.${ext}`);
    }
  }
  for (const tab of app.tabBar.list) {
    assert.ok(app.pages.includes(tab.pagePath), `tab 页面未注册：${tab.pagePath}`);
  }
});

test('TC-ENV-002 validate-miniprogram.cjs 在干净仓库上通过', () => {
  const result = spawnSync(process.execPath, [repoPath('scripts/validate-miniprogram.cjs')], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 60000
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /ALL CHECKS PASSED/);
});

test('TC-ENV-003 工具 / 节点 / 条件边命名与数量一致', async () => {
  const { tools, nodes, guards } = await importRepo('agent-runtime/tools/index.js');
  assert.deepEqual(Object.keys(tools).sort(), [...EXPECTED_TOOLS].sort(), '工具应为 16 个且命名一致');
  assert.deepEqual(Object.keys(nodes).sort(), [...EXPECTED_NODES].sort(), '节点应为 11 个且命名一致');
  assert.deepEqual(Object.keys(guards).sort(), [...EXPECTED_GUARDS].sort(), '条件边应为 4 个');

  const source = readRepo('agent-runtime/agent.js');
  const graphNodes = [...source.matchAll(/\.addNode\("([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(graphNodes.sort(), [...EXPECTED_NODES].sort(), 'agent.js 注册节点与 tools 导出一致');

  // hard_check 必须是必经节点：structure → hard_check，且 hard_check 有出边
  assert.match(source, /addEdge\("structure",\s*"hard_check"\)/);
  assert.match(source, /addConditionalEdges\("hard_check"/);
  assert.ok(!/addEdge\("__start__",\s*"respond"\)/.test(source), '不得绕过前置节点直达 respond');
});

test('TC-ENV-007 DBinit 为单一 DDL 源：34 张业务表', () => {
  const initDir = repoPath('DBinit/init');
  const files = fs.readdirSync(initDir).filter((f) => f.endsWith('.sql'));
  const tables = new Set();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(initDir, file), 'utf8');
    for (const match of sql.matchAll(/create\s+table(?:\s+if\s+not\s+exists)?\s+public\.([a-z_]+)/gi)) {
      tables.add(match[1].toLowerCase());
    }
  }
  assert.equal(tables.size, 34, `应存在 34 张表，实际 ${tables.size}：${[...tables].join(',')}`);
  for (const required of ['families', 'members', 'health_facts', 'recommendation_logs', 'admin_audit_logs']) {
    assert.ok(tables.has(required), `缺少关键表 ${required}`);
  }
});

test('免责口径：小程序常量与后端菜单卡一致', async () => {
  const configSource = readRepo('miniprogram/config.js');
  const disclaimer = configSource.match(/DISCLAIMER\s*=\s*"([^"]+)"/)?.[1];
  assert.ok(disclaimer, 'miniprogram/config.js 未找到 DISCLAIMER');

  const { nodes } = await importRepo('agent-runtime/tools/index.js');
  const next = await nodes.respond({
    check_report: { valid: true },
    slots: { meal_type: 'dinner' },
    final_dishes: [],
    validation_report: { valid: true, nutrition: { per_dish_reports: [] } }
  });
  assert.equal(next.final_payload.disclaimer, disclaimer, '前后端免责文案必须一致');
});

test('TC-ENV-005 testscript 依赖真实 Key 的脚本已标注前置条件', () => {
  const readme = readRepo('testscript/README.md');
  assert.match(readme, /\.env\.local/);
  assert.match(readme, /真实|Key/);
  const smoke = readRepo('testscript/04_local_smoke.mjs');
  assert.match(smoke, /用法|注意/);
  const envCheck = readRepo('testscript/00_env_check.mjs');
  assert.match(envCheck, /\.env\.local/);
});
