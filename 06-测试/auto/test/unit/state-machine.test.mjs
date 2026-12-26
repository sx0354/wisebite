// 11 节点 / 4 条件边状态机（TC-HC-015/021/022、TC-DEG-001 的可自动化子集）
// 只调用确定性节点；不触发模型与数据库，因此可稳定回归。
import test from 'node:test';
import assert from 'node:assert/strict';
import { importRepo } from '../support/paths.mjs';

const { nodes, guards } = await importRepo('agent-runtime/tools/index.js');

const dish = (name, ingredients) => ({
  name,
  ingredients: ingredients.map((standard_name) => ({ standard_name, amount_g: 100 }))
});

test('route_by_intent：query / collect / 默认 plan', () => {
  assert.equal(guards.route_by_intent({ intent: { query: true } }), 'query');
  assert.equal(guards.route_by_intent({ intent: { collect: true } }), 'collect');
  assert.equal(guards.route_by_intent({ intent: { meal: true } }), 'plan');
  assert.equal(guards.route_by_intent({}), 'plan');
});

test('TC-HC-021 hard_check 后：未通过先 repair，达到上限 fail_closed', () => {
  assert.equal(guards.route_after_check({ check_report: { valid: true } }), 'pass');
  assert.equal(guards.route_after_check({ check_report: { valid: false }, revision_count: 0 }), 'repair');
  assert.equal(guards.route_after_check({ check_report: { valid: false }, revision_count: 1 }), 'repair');
  assert.equal(guards.route_after_check({ check_report: { valid: false }, revision_count: 2 }), 'fail_closed');
});

test('route_after_repair：未到上限回到 hard_check，否则进入冲突卡', () => {
  assert.equal(guards.route_after_repair({ revision_count: 1 }), 'recheck');
  assert.equal(guards.route_after_repair({ revision_count: 2 }), 'conflict');
});

test('route_after_validate：营养复核不通过且未到上限时回修', () => {
  assert.equal(guards.route_after_validate({ validation_report: { valid: true } }), 'pass');
  assert.equal(
    guards.route_after_validate({ validation_report: { valid: false }, revision_count: 0 }),
    'repair'
  );
  assert.equal(
    guards.route_after_validate({ validation_report: { valid: false }, revision_count: 2 }),
    'pass'
  );
});

test('REVISION_LIMIT 可配置，且每次调用实时读取', () => {
  const original = process.env.REVISION_LIMIT;
  try {
    process.env.REVISION_LIMIT = '0';
    assert.equal(guards.route_after_check({ check_report: { valid: false }, revision_count: 0 }), 'fail_closed');
    process.env.REVISION_LIMIT = '3';
    assert.equal(guards.route_after_check({ check_report: { valid: false }, revision_count: 2 }), 'repair');
  } finally {
    if (original === undefined) delete process.env.REVISION_LIMIT;
    else process.env.REVISION_LIMIT = original;
  }
});

test('repair 节点：移除命中违规的整道菜并累加 revision_count', async () => {
  const state = {
    ingredients: [
      dish('花生米拌菜', ['花生米', '黄瓜']),
      dish('清炒西兰花', ['西兰花']),
      dish('虾仁滑蛋', ['虾仁', '鸡蛋'])
    ],
    violations: [{ ingredient: '花生米' }],
    revision_count: 0,
    step_count: 0,
    tool_calls: []
  };
  const next = await nodes.repair(state);
  assert.equal(next.revision_count, 1);
  assert.deepEqual(next.ingredients.map((d) => d.name), ['清炒西兰花', '虾仁滑蛋']);
  assert.deepEqual(next.violations, []);
  assert.equal(next.last_node, 'repair');
});

test('conflict 节点：给出不可出餐冲突卡，不静默放行', async () => {
  const next = await nodes.conflict({ violations: [{ ingredient: '花生米' }], step_count: 0 });
  assert.equal(next.final_payload.type, 'conflict');
  assert.match(next.final_payload.message, /硬性禁忌/);
  assert.equal(next.final_payload.violations.length, 1);
});

test('TC-HC-022 respond 节点：硬校验未通过时 fail-closed，不给菜单卡', async () => {
  const next = await nodes.respond({
    check_report: { valid: false },
    violations: [{ ingredient: '花生米' }],
    final_dishes: [dish('花生米拌菜', ['花生米'])]
  });
  assert.equal(next.final_payload.type, 'fail_closed');
  assert.match(next.final_payload.message, /不会出餐|不出餐/);
});

test('respond 节点：通过时输出菜单卡，含营养汇总与免责声明', async () => {
  const next = await nodes.respond({
    check_report: { valid: true },
    slots: { meal_type: 'lunch' },
    final_dishes: [dish('清炒西兰花', ['西兰花'])],
    validation_report: {
      valid: true,
      nutrition: { per_dish_reports: [{ name: '清炒西兰花', per_dish: { kcal: 80 } }] }
    }
  });
  assert.equal(next.final_payload.type, 'menu_card');
  assert.equal(next.final_payload.title, '午餐建议');
  assert.equal(next.final_payload.nutrition_summary.kcal, 80);
  assert.equal(next.final_payload.ai_flag, 'AI 实时生成');
  assert.match(next.final_payload.disclaimer, /不构成医疗诊断/);
});

test('route 节点按步数记账，防止无限循环缺少计数依据', async () => {
  const next = await nodes.route({ step_count: 3, tool_calls: ['normalize'] });
  assert.equal(next.step_count, 4);
  assert.deepEqual(next.tool_calls, ['normalize', 'route']);
});
