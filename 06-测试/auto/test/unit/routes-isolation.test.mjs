// 路由层 family_id 隔离（TC-ISO-001/002/003/012 的可自动化子集）
// 做法：用 express 打桩拿到 routes.js 注册的真实 handler，直接注入 req.auth + 内存 DB，
// 断言每个查询都显式带 family_id，并验证跨家庭读不到数据。
import test from 'node:test';
import assert from 'node:assert/strict';
import { importRepo } from '../support/paths.mjs';
import { resetDb, seed, rowsOf, dbLog, assertFamilyScoped } from '../support/db.mjs';
import { knownGap } from '../support/known-gap.mjs';

const router = (await importRepo('agent-runtime/routes.js')).default;

const AUTH_A = { openid: 'openid_a', family_id: 'FAM-A' };

function handlerFor(method, path) {
  const route = router._routes.find((item) => item.method === method && item.path === path);
  assert.ok(route, `routes.js 未注册 ${method} ${path}`);
  return route.handler;
}

function makeRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; }
  };
}

async function callRoute(method, path, { auth = AUTH_A, params = {}, query = {}, body = {} } = {}) {
  const res = makeRes();
  const req = { method, path, auth, params, query, body, headers: {} };
  await handlerFor(method, path)(req, res);
  return res;
}

const menuRow = (familyId, recId = 'rec-1') => ({
  id: `id-${familyId}-${recId}`,
  family_id: familyId,
  rec_id: recId,
  served_date: '2026-12-25',
  meal_type: 'dinner',
  dishes: [
    {
      name: '清蒸鲈鱼',
      ingredients: [
        { standard_name: '鲈鱼', amount_g: 500, category: 'meat' },
        { standard_name: '姜', amount_g: 10, category: 'other' }
      ]
    },
    {
      name: '蒜蓉青菜',
      ingredients: [{ standard_name: '青菜', amount_g: 400, category: 'vegetable' }]
    }
  ],
  nutrition_summary: { kcal: 500 },
  validation_report: { valid: true },
  shopping_checks: {},
  created_at: '2026-12-25T10:00:00.000Z'
});

test.beforeEach(() => {
  resetDb();
});

test('TC-ISO-001 菜单详情只按 JWT 的 family_id 查询', async () => {
  seed('recommendation_logs', [menuRow('FAM-A', 'rec-1')]);
  const res = await callRoute('GET', '/v1/menu/:menu_id', { params: { menu_id: 'rec-1' } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.rec_id, 'rec-1');
  assert.equal(res.body.family_id, undefined, '响应不应回传 family_id');
  assertFamilyScoped(assert, 'recommendation_logs', 'FAM-A');
});

test('TC-ISO-001 跨家庭菜单返回统一 404，且不返回任何字段', async () => {
  seed('recommendation_logs', [menuRow('FAM-B', 'rec-b')]);
  const res = await callRoute('GET', '/v1/menu/:menu_id', { params: { menu_id: 'rec-b' } });
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.code, 'MENU_NOT_FOUND');
  assert.equal(res.body.dishes, undefined);
  assert.equal(res.body.nutrition_summary, undefined);
  assert.ok(!JSON.stringify(res.body).includes('清蒸鲈鱼'));
});

test('TC-ISO-001 食材清单跨家庭同样 404', async () => {
  seed('recommendation_logs', [menuRow('FAM-B', 'rec-b')]);
  const res = await callRoute('GET', '/v1/menu/:menu_id/shopping-list', {
    params: { menu_id: 'rec-b' },
    query: { view: 'category' }
  });
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.code, 'MENU_NOT_FOUND');
  assertFamilyScoped(assert, 'recommendation_logs', 'FAM-A');
});

test('TC-SHOP-002 食材清单双视图：按分类合并并计入 5% 损耗', async () => {
  seed('recommendation_logs', [menuRow('FAM-A', 'rec-1')]);
  const byCategory = await callRoute('GET', '/v1/menu/:menu_id/shopping-list', {
    params: { menu_id: 'rec-1' },
    query: { view: 'category' }
  });
  assert.equal(byCategory.statusCode, 200);
  const meat = byCategory.body.items.find((item) => item.name === 'meat');
  const vegetable = byCategory.body.items.find((item) => item.name === 'vegetable');
  assert.equal(meat.amount_g, 525, '500g × 1.05');
  assert.deepEqual(meat.dishes, ['清蒸鲈鱼']);
  assert.equal(vegetable.amount_g, 420, '400g × 1.05');
  assert.equal(byCategory.body.version, '1.0');

  const byDish = await callRoute('GET', '/v1/menu/:menu_id/shopping-list', {
    params: { menu_id: 'rec-1' },
    query: { view: 'dish' }
  });
  assert.deepEqual(byDish.body.items.map((item) => item.name).sort(), ['清蒸鲈鱼', '蒜蓉青菜']);
});

test('TC-ISO-003 客户端传入 family_id 一律忽略（query / body）', async () => {
  seed('menu_preschedules', [
    { id: 'plan-a', family_id: 'FAM-A', serve_date: '2026-12-27', meal_type: 'dinner', dishes: [], status: 'confirmed' },
    { id: 'plan-b', family_id: 'FAM-B', serve_date: '2026-12-27', meal_type: 'dinner', dishes: [], status: 'confirmed' }
  ]);
  const res = await callRoute('GET', '/v1/plan/tomorrow', {
    query: { date: '2026-12-27', family_id: 'FAM-B' },
    body: { family_id: 'FAM-B' }
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.menus.map((item) => item.id), ['plan-a']);
  assertFamilyScoped(assert, 'menu_preschedules', 'FAM-A');
});

test('TC-ISO-002 跨家庭写不改变他人数据', async () => {
  seed('members', [{ id: 'member-b', family_id: 'FAM-B', alias: '原值', profile_visible: true }]);
  const res = await callRoute('PUT', '/v1/profile/member/:member_id', {
    params: { member_id: 'member-b' },
    body: { alias: '被越权改写' }
  });
  assert.equal(rowsOf('members')[0].alias, '原值', 'B 家庭数据不得被 A 的请求改写');
  assertFamilyScoped(assert, 'members', 'FAM-A');
  assert.equal(res.statusCode, 200);
});

test('TC-ISO-002 已知缺口：跨家庭写未按契约拒绝', async (t) => {
  knownGap(
    t,
    'TC-ISO-002',
    '跨家庭 PUT 返回 200',
    '更新 0 行但仍返回 200/{profile_version}；虽未造成数据变化，但未按 404/403 契约拒绝，也缺少拒绝审计'
  );
});

test('TC-SHOP-003 勾选同步缺少 item_key 时 400，不写库', async () => {
  const before = dbLog().length;
  const res = await callRoute('POST', '/v1/menu/:menu_id/shopping-list/check', {
    params: { menu_id: 'rec-1' },
    body: {}
  });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'INVALID_ITEM_KEY');
  assert.equal(dbLog().length, before, '参数校验失败不应触达数据库');
});

test('TC-ISO-012 跨家庭勾选不命中 B 的菜单', async () => {
  seed('recommendation_logs', [menuRow('FAM-B', 'rec-b')]);
  const res = await callRoute('POST', '/v1/menu/:menu_id/shopping-list/check', {
    params: { menu_id: 'rec-b' },
    body: { item_key: '鲈鱼', checked: true }
  });
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.code, 'MENU_NOT_FOUND');
});

test('外卖开关关闭时返回 FEATURE_DISABLED', async () => {
  seed('feature_flags', [{ key: 'takeout_search', enabled: false }]);
  const res = await callRoute('GET', '/v1/takeout/search');
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.code, 'FEATURE_DISABLED');
});

test('提醒创建缺少 member_id 时 400，不写库', async () => {
  const res = await callRoute('POST', '/v1/reminders', { body: { task_type: 'med' } });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'INVALID_PARAMS');
  assert.equal(rowsOf('reminders').length, 0);
});

test('账号删除缺少 confirm 时 400，不执行删除', async () => {
  const res = await callRoute('DELETE', '/v1/settings/account', { body: {} });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'CONFIRM_REQUIRED');
});

test('订阅模板未配置时 push-subscribe 返回 500 NO_TEMPLATE', async () => {
  const original = process.env.SUBSCRIBE_TEMPLATE_ID;
  delete process.env.SUBSCRIBE_TEMPLATE_ID;
  try {
    const res = await callRoute('POST', '/v1/push-subscribe', { body: { accepted: true } });
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.code, 'NO_TEMPLATE');
  } finally {
    if (original === undefined) delete process.env.SUBSCRIBE_TEMPLATE_ID;
    else process.env.SUBSCRIBE_TEMPLATE_ID = original;
  }
});

test('隐私设置读写按 family_id 过滤', async () => {
  seed('members', [
    { id: 'm-a', family_id: 'FAM-A', profile_visible: true },
    { id: 'm-b', family_id: 'FAM-B', profile_visible: true }
  ]);
  const res = await callRoute('PUT', '/v1/settings/privacy', { body: { profile_visible: false } });
  assert.equal(res.statusCode, 200);
  const members = rowsOf('members');
  assert.equal(members.find((m) => m.family_id === 'FAM-A').profile_visible, false);
  assert.equal(members.find((m) => m.family_id === 'FAM-B').profile_visible, true);
  assertFamilyScoped(assert, 'members', 'FAM-A');
});
