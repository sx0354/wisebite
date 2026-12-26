// 营养换算与份量（TC-NUT-002/003/005/007/013 的可自动化子集）
// 依赖内存 DB 打桩提供 nutrition_foods 夹具，不连云端、不产生模型调用。
import test from 'node:test';
import assert from 'node:assert/strict';
import { importRepo } from '../support/paths.mjs';
import { resetDb, seed, setDbThrow } from '../support/db.mjs';

const { tools } = await importRepo('agent-runtime/tools/index.js');

const FOODS = [
  {
    name: '鲈鱼',
    nutrients: {
      per_100g: { kcal: 105, protein: 18.6, fat: 3.4, carb: 0, sodium: 150, fiber: 0, purine: 150, gi: 0 },
      cooking_loss: 0.1
    }
  },
  {
    name: '番茄',
    nutrients: {
      per_100g: { kcal: 20, protein: 0.9, fat: 0.2, carb: 4, sodium: 5, fiber: 1.2, purine: 4, gi: 15 },
      cooking_loss: 0
    }
  },
  {
    name: '鸡蛋',
    nutrients: {
      per_100g: { kcal: 144, protein: 13.3, fat: 8.8, carb: 2.8, sodium: 131, fiber: 0, purine: 0, gi: 0 },
      cooking_loss: 0.05
    }
  }
];

const dish = (name, ingredients) => ({
  name,
  ingredients: ingredients.map(([standard_name, amount_g]) => ({ standard_name, amount_g }))
});

test.beforeEach(() => {
  resetDb({ nutrition_foods: FOODS });
});

test('TC-NUT-002 单一食材按每 100g × 份量 × 烹饪损失重算', async () => {
  const result = await tools.nutrition_estimate({
    dishes: [dish('清蒸鲈鱼', [['鲈鱼', 500]])]
  });
  const report = result.data.per_dish_reports[0];
  // 500g / 100 * (1 - 0.1) = 4.5 倍
  assert.equal(report.per_dish.kcal, 472.5);
  assert.equal(report.per_dish.protein, 83.7);
  assert.equal(report.per_dish.fat, 15.3);
  assert.equal(report.per_dish.sodium, 675);
  assert.equal(result.data.band, '±20%');
  assert.equal(report.band, '±20%');
  assert.deepEqual(result.data.missing_items, []);
});

test('TC-NUT-003 多食材分项加总不串项', async () => {
  const result = await tools.nutrition_estimate({
    dishes: [dish('番茄蛋汤', [['番茄', 200], ['鸡蛋', 100]])]
  });
  const report = result.data.per_dish_reports[0];
  // 番茄 2 倍 + 鸡蛋 0.95 倍
  assert.equal(report.per_dish.kcal, Math.round((20 * 2 + 144 * 0.95) * 10) / 10);
  assert.equal(report.per_dish.protein, Math.round((0.9 * 2 + 13.3 * 0.95) * 10) / 10);
  assert.equal(report.per_dish.fat, Math.round((0.2 * 2 + 8.8 * 0.95) * 10) / 10);
  assert.equal(report.per_dish.carb, Math.round((4 * 2 + 2.8 * 0.95) * 10) / 10);
  // 钠单独累计，不被蛋白/脂肪覆盖
  assert.equal(report.per_dish.sodium, Math.round((5 * 2 + 131 * 0.95) * 10) / 10);
});

test('TC-NUT-005 成分表缺项进入 missing_items，不用 0 冒充', async () => {
  const result = await tools.nutrition_estimate({
    dishes: [dish('神秘料理', [['未知食材', 100], ['番茄', 100]])]
  });
  assert.deepEqual(result.data.missing_items, ['未知食材']);
  const report = result.data.per_dish_reports[0];
  assert.equal(report.per_dish.kcal, 20, '只累计有成分表的食材');
  assert.equal(report.per_dish.sodium, 5);
});

test('TC-NUT-005 同名缺项只登记一次', async () => {
  const result = await tools.nutrition_estimate({
    dishes: [dish('菜一', [['未知食材', 50]]), dish('菜二', [['未知食材', 80]])]
  });
  assert.deepEqual(result.data.missing_items, ['未知食材']);
});

test('TC-NUT-007 份量系数：儿童 / 女性 / 低体重分别折算', () => {
  const result = tools.portion_allocate({
    members: [
      { id: 'm1', alias: '爸爸', gender: 'male', birth_year: 1990, weight_kg: 70 },
      { id: 'm2', alias: '女儿', gender: 'female', birth_year: 2020, weight_kg: 30 },
      { id: 'm3', alias: '爷爷', gender: 'male', birth_year: 1950, weight_kg: 60 }
    ]
  });
  const [father, child, grandpa] = result.data.per_member;
  assert.equal(father.coefficient, 1);
  assert.equal(child.coefficient, 0.49, '6 岁女性：0.6 × 0.9 × 0.9');
  assert.equal(grandpa.coefficient, 0.85);
  const shareSum = result.data.per_member.reduce((sum, m) => sum + m.share, 0);
  assert.ok(Math.abs(shareSum - 1) <= 0.02, `份额合计应约等于 1，实际 ${shareSum}`);
});

test('TC-NUT-008 缺身高体重时使用默认系数 1.0，不编造', () => {
  const result = tools.portion_allocate({
    members: [{ id: 'm1', alias: '新成员' }]
  });
  assert.equal(result.data.per_member[0].coefficient, 1);
  assert.equal(result.data.per_member[0].share, 1);
});

test('TC-NUT-013 份量 0 不产生负数或 NaN', async () => {
  const result = await tools.nutrition_estimate({
    dishes: [dish('零份量', [['鲈鱼', 0]])]
  });
  const report = result.data.per_dish_reports[0];
  assert.equal(report.per_dish.kcal, 0);
  assert.ok(Number.isFinite(report.per_dish.kcal));
});

test('TC-REM 支持：时令先验只影响排序，不参与硬校验', () => {
  const summer = tools.season_prior({ date: '2026-07-15' });
  const winter = tools.season_prior({ date: '2026-01-15' });
  assert.equal(summer.data.season_name, '夏');
  assert.ok(summer.data.matches.includes('黄瓜'));
  assert.equal(winter.data.season_name, '冬');
  assert.equal(summer.data.bonus, 0.1);
});

test('近 21 餐去重：重复菜被移除并给出原因', async () => {
  seed('menu_history', [
    { id: 'h1', family_id: 'FAM-A', served_at: '2026-12-20', dishes: [{ name: '清蒸鲈鱼' }] }
  ]);
  const result = await tools.dedup_check({
    family_id: 'FAM-A',
    candidates: [{ name: '清蒸鲈鱼' }, { name: '白灼虾' }]
  });
  assert.deepEqual(result.data.accepted.map((d) => d.name), ['白灼虾']);
  assert.equal(result.data.replaced[0].original, '清蒸鲈鱼');
  assert.match(result.data.reason, /重复/);
});

test('历史不可用时候保守保留候选', async () => {
  setDbThrow('history unavailable');
  const result = await tools.dedup_check({
    family_id: 'FAM-A',
    candidates: [{ name: '清蒸鲈鱼' }]
  });
  assert.deepEqual(result.data.accepted.map((d) => d.name), ['清蒸鲈鱼']);
  assert.equal(result.data.replaced.length, 0);
  assert.match(result.data.reason, /保守保留/);
});

test('TC-NUT-001 菜单卡营养汇总来自工具值（respond 节点）', async () => {
  const { nodes } = await importRepo('agent-runtime/tools/index.js');
  const state = {
    slots: { meal_type: 'dinner' },
    final_dishes: [dish('清蒸鲈鱼', [['鲈鱼', 500]])],
    validation_report: {
      valid: true,
      nutrition: { per_dish_reports: [{ name: '清蒸鲈鱼', per_dish: { kcal: 472.5 } }] }
    }
  };
  const next = await nodes.respond(state);
  assert.equal(next.final_payload.type, 'menu_card');
  assert.equal(next.final_payload.title, '晚餐建议');
  assert.equal(next.final_payload.nutrition_summary.kcal, 473);
  assert.equal(next.final_payload.nutrition_summary.estimate_band, '±20%');
  assert.match(next.final_payload.disclaimer, /不构成医疗诊断/);
});
