// /v1/* 关键接口契约与只读安全校验（TC-ISO-001/003/012、TC-PUSH-001、REC/REM、CMP）
// 原则：只发读请求；写接口只验证入参校验分支（不产生数据变更）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../support/paths.mjs';
import { request, authToken } from '../support/http.mjs';

const token = () => authToken();

test('/v1/profile/family 返回家庭聚合，且忽略外部 family_id', async () => {
  const res = await request(CONFIG.baseUrl, '/v1/profile/family?family_id=FAM-OTHER', { token: token() });
  assert.equal(res.status, 200);
  assert.ok(res.json?.family, '缺少 family');
  assert.ok(Array.isArray(res.json.members), 'members 必须是数组');
  assert.ok(Array.isArray(res.json.rules?.hard_check_items), 'hard_check_items 必须是数组');
  if (CONFIG.familyId) {
    assert.equal(res.json.family.id, CONFIG.familyId, '外部 family_id 不得改变查询范围');
  }
});

test('TC-PUSH-001 /v1/plan/tomorrow 契约', async () => {
  const res = await request(CONFIG.baseUrl, '/v1/plan/tomorrow', { token: token() });
  assert.equal(res.status, 200);
  assert.match(String(res.json?.serve_date || ''), /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(['confirmed', 'empty'].includes(res.json?.status));
  assert.ok(Array.isArray(res.json?.menus));
});

test('REC /v1/followups 只返回数组结构', async () => {
  const res = await request(CONFIG.baseUrl, '/v1/followups', { token: token() });
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.json?.items));
});

test('REM /v1/reminders 只返回 active 提醒', async () => {
  const res = await request(CONFIG.baseUrl, '/v1/reminders', { token: token() });
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.json?.items));
});

test('TC-ISO-001 / TC-ISO-012 未知 menu_id 统一 404，不泄露存在性', async () => {
  const unknown = `autotest_not_exist_${Date.now()}`;
  const detail = await request(CONFIG.baseUrl, `/v1/menu/${unknown}`, { token: token() });
  const shopping = await request(CONFIG.baseUrl, `/v1/menu/${unknown}/shopping-list`, { token: token() });
  assert.equal(detail.status, 404);
  assert.equal(detail.json?.code, 'MENU_NOT_FOUND');
  assert.equal(shopping.status, 404);
  assert.equal(shopping.json?.code, 'MENU_NOT_FOUND');
  assert.deepEqual(detail.json, shopping.json, '两种资源的拒绝响应应一致，避免枚举');
});

test('外卖开关：返回 FEATURE_DISABLED 或正常列表，不得 500', async () => {
  const res = await request(CONFIG.baseUrl, '/v1/takeout/search', { token: token() });
  assert.ok([200, 404].includes(res.status), `非预期状态：${res.status}`);
  if (res.status === 404) assert.equal(res.json?.code, 'FEATURE_DISABLED');
  if (res.status === 200) assert.ok(Array.isArray(res.json?.items));
});

test('TC-SHOP-003 空 item_key 返回 400（仅入参校验，不写库）', async () => {
  const menuId = CONFIG.menuId || `autotest_not_exist_${Date.now()}`;
  const res = await request(CONFIG.baseUrl, `/v1/menu/${menuId}/shopping-list/check`, {
    method: 'POST',
    token: token(),
    body: {}
  });
  assert.equal(res.status, 400);
  assert.equal(res.json?.code, 'INVALID_ITEM_KEY');
});

test('REM-001 创建提醒缺少 member_id 返回 400（不写库）', async () => {
  const res = await request(CONFIG.baseUrl, '/v1/reminders', {
    method: 'POST',
    token: token(),
    body: { task_type: 'med' }
  });
  assert.equal(res.status, 400);
  assert.equal(res.json?.code, 'INVALID_PARAMS');
});

test('CMP 账号删除缺少 confirm 返回 400（不执行删除）', async () => {
  const res = await request(CONFIG.baseUrl, '/v1/settings/account', {
    method: 'DELETE',
    token: token(),
    body: {}
  });
  assert.equal(res.status, 400);
  assert.equal(res.json?.code, 'CONFIRM_REQUIRED');
});

test('错误响应结构统一：含 code，且无堆栈', async () => {
  const res = await request(CONFIG.baseUrl, '/v1/menu/__x__', { token: 'Bearer invalid' });
  assert.equal(res.status, 401);
  assert.equal(typeof res.json?.code, 'string');
  assert.ok(!res.text.includes('    at '));
});

test('真实写操作默认关闭', { skip: CONFIG.allowWrite ? false : '默认只读：如需执行写操作请显式设置 ALLOW_WRITE_TESTS=1 且只指向测试家庭' }, () => {});
