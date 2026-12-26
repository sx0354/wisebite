// 过敏原匹配（TC-HC-001 / TC-HC-002 的可自动化子集）
// 被测代码：agent-runtime/tools/index.js 中 ALLERGEN_MAP / normalizeAllergenKey / hard_check。
// 说明：只断言"是否命中、命中哪个 check_code、命中哪个食材"，不替产品裁决阈值。
import test from 'node:test';
import assert from 'node:assert/strict';
import { importRepo } from '../support/paths.mjs';
import { knownGap } from '../support/known-gap.mjs';

const { tools } = await importRepo('agent-runtime/tools/index.js');

const member = (id = 'm1', alias = '爸爸') => ({ id, alias });
const hardItem = (factKey, extra = {}) => ({
  member_id: 'm1',
  fact_key: factKey,
  check_code: `CHK_${factKey}`,
  severity: 'block',
  ...extra
});
const dish = (name, ingredients) => ({
  name,
  ingredients: ingredients.map((itemName) => ({ standard_name: itemName, amount_g: 100 }))
});

async function checkOne(factKey, ingredient, extra = {}) {
  const result = await tools.hard_check({
    dishes: [dish('测试菜', [ingredient])],
    members: [member()],
    hard_check_items: [hardItem(factKey, extra)]
  });
  return {
    result,
    hit: (result.data?.violations || []).some((v) => v.ingredient === ingredient)
  };
}

test('TC-HC-001 过敏原 8 类逐项命中', async (t) => {
  const cases = [
    ['gluten', '小麦粉'],
    ['shrimp', '虾仁'],
    ['fish', '鲈鱼'],
    ['egg', '鸡蛋'],
    ['peanut', '花生米'],
    ['soy', '豆腐'],
    ['milk', '牛奶'],
    ['tree_nut', '核桃']
  ];

  for (const [key, ingredient] of cases) {
    await t.test(`${key} ← ${ingredient}`, async () => {
      const { result, hit } = await checkOne(key, ingredient);
      assert.equal(result.ok, true);
      assert.equal(result.data.passed, false, `${key} 应拦截 ${ingredient}`);
      assert.equal(hit, true);
      const violation = result.data.violations[0];
      assert.equal(violation.member_id, 'm1');
      assert.equal(violation.check_code, `CHK_${key}`);
      assert.equal(violation.severity, 'block');
      assert.match(violation.message, new RegExp(ingredient));
      assert.equal(result.data.check_report.valid, false);
    });
  }
});

test('TC-HC-002 过敏原衍生品命中（名称不含主料也拦截）', async (t) => {
  const cases = [
    ['peanut', '花生油'],
    ['shrimp', '虾皮'],
    ['shrimp', '虾酱'],
    ['fish', '鱼露'],
    ['fish', '鲣鱼粉'],
    ['fish', '鱼丸'],
    ['milk', '乳清粉'],
    ['sesame', '芝麻酱'],
    ['soy', '酱油'],
    ['tree_nut', '核桃碎']
  ];

  for (const [key, ingredient] of cases) {
    await t.test(`${key} ← ${ingredient}`, async () => {
      const { result, hit } = await checkOne(key, ingredient);
      assert.equal(hit, true, `${ingredient} 应命中 ${key}`);
      assert.equal(result.data.passed, false);
    });
  }
});

test('TC-HC-001 无禁忌食材时通过', async () => {
  const result = await tools.hard_check({
    dishes: [dish('清炒西兰花', ['西兰花', '蒜'])],
    members: [member()],
    hard_check_items: [hardItem('peanut')]
  });
  assert.equal(result.data.passed, true);
  assert.deepEqual(result.data.violations, []);
  assert.equal(result.data.check_report.checked_dishes, 1);
  assert.equal(result.data.check_report.checked_rules, 1);
  assert.ok(result.data.check_report.at);
});

test('TC-HC-015 同一个菜命中多个禁忌时全部返回（不早停）', async () => {
  const result = await tools.hard_check({
    dishes: [dish('花生豆腐煲', ['花生米', '豆腐'])],
    members: [member()],
    hard_check_items: [hardItem('peanut'), hardItem('soy')]
  });
  assert.equal(result.data.passed, false);
  const ingredients = result.data.violations.map((v) => v.ingredient).sort();
  assert.deepEqual(ingredients, ['花生米', '豆腐']);
});

test('违规只归属到指定成员（member_id 过滤生效）', async () => {
  const result = await tools.hard_check({
    dishes: [dish('花生米拌菜', ['花生米'])],
    members: [member('m1', '爸爸'), member('m2', '妈妈')],
    hard_check_items: [hardItem('peanut', { member_id: 'm1' })]
  });
  assert.equal(result.data.violations.length, 1);
  assert.equal(result.data.violations[0].member_id, 'm1');
  assert.equal(result.data.violations[0].member_alias, '爸爸');
});

test('非 block/strict 的严重级别不参与拦截', async () => {
  for (const severity of ['info', 'warn', 'preference']) {
    const result = await tools.hard_check({
      dishes: [dish('花生米拌菜', ['花生米'])],
      members: [member()],
      hard_check_items: [hardItem('peanut', { severity })]
    });
    assert.equal(result.data.passed, true, `severity=${severity} 不应拦截`);
  }
});

test('fact_key 大小写与中文别名都能归一', async (t) => {
  const cases = [
    ['Peanut', '花生米'],
    ['花生过敏', '花生米'],
    ['坚果', '核桃'],
    ['海鲜', '扇贝'],
    ['乳糖不耐', '牛奶'],
    ['小麦', '面条'],
    ['咖啡因', '咖啡因饮料']
  ];
  for (const [key, ingredient] of cases) {
    await t.test(`${key} ← ${ingredient}`, async () => {
      const { hit } = await checkOne(key, ingredient);
      assert.equal(hit, true);
    });
  }
});

test('TC-HC-022 内部异常时 fail-closed（不出餐）', async () => {
  const poisoned = {
    get toString() {
      throw new Error('injected failure');
    }
  };
  const result = await tools.hard_check({
    dishes: [dish('任意菜', ['任意食材'])],
    members: [member()],
    hard_check_items: [{ member_id: 'm1', fact_key: poisoned, check_code: 'CHK_X', severity: 'block' }]
  });
  assert.equal(result.ok, true, '仍应返回结构体而不是抛错到上层');
  assert.equal(result.data.passed, false, '异常必须判为不通过');
  assert.equal(result.data.violations[0].check_code, 'EVAL_ERROR');
  assert.equal(result.data.check_report.fail_closed, true);
});

test('TC-HC-002 已知缺口登记', async (t) => {
  await knownGap(
    t,
    'TC-HC-002',
    '蚝油未命中甲壳类',
    'ALLERGEN_MAP.shellfish 只含「生蚝/牡蛎」等词，「蚝油」不会被识别，需词典补充'
  );
  await knownGap(
    t,
    'TC-HC-002',
    '鱼腥草等含「鱼」字食材会误报鱼类',
    '当前为朴素子串匹配，鱼腥草 / 鱼香茄子等非鱼类名称会命中 ALG-FISH，需词典与排除词'
  );
  await knownGap(
    t,
    'TC-HC-003',
    '复合调味料子配料未展开',
    'ingredient_parse 未实现「海鲜酱/火锅底料/豆瓣酱」子配料展开，无法保证衍生过敏原覆盖'
  );
});
