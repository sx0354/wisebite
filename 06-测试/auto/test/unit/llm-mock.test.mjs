// LLM 可切换 mock（默认 mock，禁止真实调用）
// 验证：llm.js 的 JSON 抽取、candidate_generate 的模型违规过滤、intent_slots 的降级。
import test from 'node:test';
import assert from 'node:assert/strict';
import { importRepo } from '../support/paths.mjs';
import { llmMock } from '../support/llm.mjs';
import { resetDb, seed } from '../support/db.mjs';

const { tools } = await importRepo('agent-runtime/tools/index.js');
const llm = await importRepo('agent-runtime/llm.js');

test.beforeEach(() => {
  llmMock.reset();
  resetDb({ nutrition_foods: [] });
});

test('LLM_MODE 只能是 mock / offline', () => {
  assert.ok(['mock', 'offline'].includes(llmMock.mode()));
  assert.throws(() => llmMock.setMode('real'));
});

test('extractJSON 支持纯 JSON / ```json 围栏 / 前后夹带文本', () => {
  assert.deepEqual(llm.extractJSON('{"a":1}'), { a: 1 });
  assert.deepEqual(llm.extractJSON('```json\n{"a":2}\n```'), { a: 2 });
  assert.deepEqual(llm.extractJSON('说明文字 {"a":3} 结束'), { a: 3 });
  assert.deepEqual(llm.extractJSON('前缀 [1,2,3] 后缀'), [1, 2, 3]);
  assert.equal(llm.extractJSON('完全不是 JSON'), null);
  assert.equal(llm.extractJSON(''), null);
});

test('candidate_generate 使用 mock 返回值，并过滤模型给出的违规菜', async () => {
  llmMock.push([
    {
      name: '花生炖猪蹄',
      role: 'meat',
      ingredients: [{ standard_name: '花生米', amount_g: 100 }],
      steps: []
    },
    {
      name: '清炒西兰花',
      role: 'vegetable',
      ingredients: [{ standard_name: '西兰花', amount_g: 300 }],
      steps: []
    }
  ]);

  const result = await tools.candidate_generate({
    constraint: { hard_exclude: ['peanut'] },
    meal_context: { meal_type: 'dinner' },
    limit: 8
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.data.candidates.map((d) => d.name), ['清炒西兰花']);
  assert.equal(llmMock.calls().length, 1, '应只调用一次 mock 模型');
  assert.equal(llmMock.pending(), 0, '夹具应被消费');
});

test('candidate_generate 全部候选违规时返回 CONSTRAINT_EMPTY', async () => {
  llmMock.push([
    {
      name: '花生酥',
      role: 'side',
      ingredients: [{ standard_name: '花生米', amount_g: 50 }],
      steps: []
    }
  ]);
  const result = await tools.candidate_generate({ constraint: { hard_exclude: ['peanut'] }, limit: 8 });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'CONSTRAINT_EMPTY');
});

test('模型不可用时 candidate_generate 降级到模板候选，且不触及被排除食材', async () => {
  llmMock.offline();
  const result = await tools.candidate_generate({ constraint: { hard_exclude: ['peanut'] }, limit: 8 });
  assert.equal(result.ok, true);
  assert.ok(result.data.candidates.length > 0);
  const names = result.data.candidates.flatMap((d) => d.ingredients.map((i) => i.standard_name));
  assert.ok(!names.includes('花生米'), '模板降级也必须过滤硬排除项');
});

test('intent_slots：模型缺失 meal_type 时按本地时钟补齐', async () => {
  llmMock.push({
    intent: { meal: true },
    slots: {
      meal_type: null,
      present_members: null,
      goal: null,
      budget: null,
      specified_ingredient: null,
      state_hint: 'normal'
    },
    meal_inferred: true,
    meal_basis: 'clock',
    confidence: 0.4
  });
  const result = await tools.intent_slots({ text: '随便来点' });
  assert.ok(['breakfast', 'lunch', 'dinner'].includes(result.data.slots.meal_type));
  assert.equal(result.data.meal_basis, 'clock');
  assert.equal(result.data.meal_inferred, true);
});

test('intent_slots：模型返回非法 JSON 时关键词兜底识别餐次', async () => {
  llmMock.push('这不是 JSON');
  const dinner = await tools.intent_slots({ text: '今晚想吃清淡点' });
  assert.equal(dinner.data.slots.meal_type, 'dinner');
  assert.equal(dinner.data.meal_basis, 'user');

  llmMock.push({ 没有: 'slots' });
  const breakfast = await tools.intent_slots({ text: '早饭吃什么' });
  assert.equal(breakfast.data.slots.meal_type, 'breakfast');

  llmMock.push('still not json');
  const goal = await tools.intent_slots({ text: '想减脂的午餐' });
  assert.equal(goal.data.slots.goal, '减脂');
  assert.equal(goal.data.slots.meal_type, 'lunch');
});

test('TC-DEG-001 已知缺口：模型抛错时 intent_slots 未兜底', async (t) => {
  await t.test('[KNOWN-GAP] 模型调用异常应降级', { skip: '已知缺口：intent_slots 未 try/catch generateJSON，模型异常会直接抛到节点，关键词兜底只在“返回非法 JSON”时生效' }, () => {});
});

test('mock 调用可观测：记录 message 与模型配置，用于证明未走真实端点', async () => {
  llmMock.push({ ok: true });
  await tools.intent_slots({ text: '午饭' });
  const [call] = llmMock.calls();
  assert.ok(Array.isArray(call.messages));
  assert.equal(call.messages[0][0], 'system');
  assert.ok(call.baseURL, '应保留配置中的端点，便于人工核对仍是测试桩');
});
