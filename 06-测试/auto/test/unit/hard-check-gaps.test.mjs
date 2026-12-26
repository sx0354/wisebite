// 健康硬校验闭集缺口登记（附录 A 24 项 vs 当前实现）
// 目的：把 P0 未实现部分显式暴露为 KNOWN-GAP，而不是写成“通过”。
import test from 'node:test';
import assert from 'node:assert/strict';
import { importRepo } from '../support/paths.mjs';
import { knownGap } from '../support/known-gap.mjs';

const { tools } = await importRepo('agent-runtime/tools/index.js');

const member = { id: 'm1', alias: '成员A' };
const dishWith = (ingredient) => ({
  name: '测试菜',
  ingredients: [{ standard_name: ingredient, amount_g: 100 }]
});

async function passThrough(factKey, ingredient) {
  const result = await tools.hard_check({
    dishes: [dishWith(ingredient)],
    members: [member],
    hard_check_items: [{ member_id: 'm1', fact_key: factKey, check_code: `CHK_${factKey}`, severity: 'block' }]
  });
  return result.data.passed;
}

test('当前实现真实覆盖范围：仅过敏原子串匹配', async () => {
  // 已实现：8 类过敏原（花生/坚果/虾/蟹/贝类/鱼/蛋/奶/大豆/麸质/芝麻）
  assert.equal(await passThrough('peanut', '花生米'), false);
  assert.equal(await passThrough('milk', '牛奶'), false);
  // 未实现：疾病阈值类关键词不会命中（除非食材名恰好包含该词）
  assert.equal(await passThrough('DIS-SODIUM', '加盐青菜'), true);
  assert.equal(await passThrough('AGE-INFANT-HONEY', '蜂蜜酸奶'), true);
});

test('24 项闭集缺口登记', async (t) => {
  await knownGap(t, 'TC-HC-004', '宗教：清真（REL-HALAL）', '未实现猪肉/酒精/非清真肉/共用器具规则');
  await knownGap(t, 'TC-HC-005', '宗教：纯素/蛋奶素（REL-VEGAN/REL-VEGETARIAN）', '未实现动物性原料与蜂蜜规则');
  await knownGap(t, 'TC-HC-006', '疾病：限钠边界（DIS-SODIUM 799/800/801mg）', 'hard_check 未接入 nutrition_estimate，无阈值比较');
  await knownGap(t, 'TC-HC-007', '疾病：限嘌呤边界（DIS-PURINE）', '未实现嘌呤阈值判定');
  await knownGap(t, 'TC-HC-008', '疾病：限添加糖/高 GI（DIS-SUGAR）', '未实现糖与 GI 规则');
  await knownGap(t, 'TC-HC-009', '疾病：限钾/限蛋白/限饱和脂肪', '未实现 DIS-POTASSIUM / DIS-PROTEIN / DIS-SATFAT');
  await knownGap(t, 'TC-HC-010', '用药禁忌（MED-WARFARIN/MAOI/STATIN）', '未实现用药与食材相互作用规则');
  await knownGap(t, 'TC-HC-011', '年龄：1 岁内禁蜂蜜（AGE-INFANT-HONEY）', '未实现年龄规则，蜂蜜不会被拦截');
  await knownGap(t, 'TC-HC-012', '年龄：3 岁以下防窒息（AGE-CHOKING）', '未实现窒息风险形态规则');
  await knownGap(t, 'TC-HC-013', '孕期：酒精/生食/高汞鱼（AGE-PREGNANT-RAW）', '未实现孕期规则');
  await knownGap(t, 'TC-HC-014', '安全类：酒精限制（SAFE-ALCOHOL）', '未实现酒精工艺与限制规则');
  await knownGap(t, 'TC-HC-015', '判定顺序固定为 6 类且命中不早停', '现实现只做过敏原两层循环，无“过敏原→宗教→疾病→用药→年龄→安全”顺序');
});
