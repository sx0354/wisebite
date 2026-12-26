// hard_check 判定结构与边界（TC-HC-015 / TC-HC-022 的可自动化子集）
import test from 'node:test';
import assert from 'node:assert/strict';
import { importRepo } from '../support/paths.mjs';

const { tools, nodes } = await importRepo('agent-runtime/tools/index.js');

const dish = (name, ingredients) => ({
  name,
  ingredients: ingredients.map((standard_name) => ({ standard_name, amount_g: 100 }))
});
const item = (factKey, extra = {}) => ({
  member_id: 'm1',
  fact_key: factKey,
  check_code: `CHK_${factKey}`,
  severity: 'block',
  ...extra
});

test('空菜单不产生违规，报告结构完整', async () => {
  const result = await tools.hard_check({ dishes: [], members: [{ id: 'm1', alias: '爸爸' }], hard_check_items: [] });
  assert.equal(result.ok, true);
  assert.equal(result.data.passed, true);
  assert.deepEqual(result.data.violations, []);
  assert.equal(result.data.check_report.valid, true);
  assert.equal(result.data.check_report.checked_dishes, 0);
  assert.equal(result.data.check_report.checked_rules, 0);
  assert.ok(result.data.check_report.at);
});

test('strict 严重级别同样阻断', async () => {
  const result = await tools.hard_check({
    dishes: [dish('花生米拌菜', ['花生米'])],
    members: [{ id: 'm1', alias: '爸爸' }],
    hard_check_items: [item('peanut', { severity: 'strict' })]
  });
  assert.equal(result.data.passed, false);
});

test('fact_key 为空时回退 check_code 识别', async () => {
  const result = await tools.hard_check({
    dishes: [dish('花生米拌菜', ['花生米'])],
    members: [{ id: 'm1', alias: '爸爸' }],
    hard_check_items: [{ member_id: 'm1', fact_key: '', check_code: 'ALG-PEANUT', severity: 'block' }]
  });
  assert.equal(result.data.passed, false);
  assert.equal(result.data.violations[0].check_code, 'ALG-PEANUT');
});

test('成员无别名时提示文案不出现 undefined', async () => {
  const result = await tools.hard_check({
    dishes: [dish('花生米拌菜', ['花生米'])],
    members: [{ id: 'm1' }],
    hard_check_items: [item('peanut')]
  });
  const violation = result.data.violations[0];
  assert.match(violation.message, /成员/);
  assert.ok(!violation.message.includes('undefined'));
});

test('多道菜分别校验，违规逐条可定位到菜与食材', async () => {
  const result = await tools.hard_check({
    dishes: [dish('花生米拌菜', ['花生米']), dish('清炒西兰花', ['西兰花']), dish('虾仁滑蛋', ['虾仁'])],
    members: [{ id: 'm1', alias: '爸爸' }],
    hard_check_items: [item('peanut'), item('shrimp')]
  });
  assert.equal(result.data.passed, false);
  assert.equal(result.data.check_report.checked_dishes, 3);
  const pairs = result.data.violations.map((v) => `${v.ingredient}:${v.check_code}`).sort();
  assert.deepEqual(pairs, ['花生米:CHK_peanut', '虾仁:CHK_shrimp']);
});

test('TC-HC-022 校验异常一律 fail-closed', async () => {
  const result = await tools.hard_check({
    dishes: [dish('任意菜', ['任意食材'])],
    members: [{ id: 'm1', alias: '爸爸' }],
    hard_check_items: [{ member_id: 'm1', fact_key: { toString() { throw new Error('boom'); } }, check_code: 'X', severity: 'block' }]
  });
  assert.equal(result.data.passed, false);
  assert.equal(result.data.check_report.fail_closed, true);
});

test('hard_check 节点把违规写入 state，供路由条件边判断', async () => {
  const state = {
    ingredients: [dish('花生米拌菜', ['花生米'])],
    member_basic: [{ id: 'm1', alias: '爸爸' }],
    hard_check_items: [item('peanut')],
    step_count: 5,
    tool_calls: ['normalize', 'plan']
  };
  const next = await nodes.hard_check(state);
  assert.equal(next.check_report.valid, false);
  assert.equal(next.violations.length, 1);
  assert.equal(next.last_node, 'hard_check');
  assert.equal(next.step_count, 6);
  assert.ok(next.tool_calls.includes('hard_check'));
});
