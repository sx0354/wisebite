// 跨家庭隔离（TC-ISO-001/003/005）：需要两套真实家庭数据，默认只读。
// 配置：INTEGRATION_ENABLED=1、TEST_TOKEN/TEST_JWT_SECRET、SECOND_MENU_ID、SECOND_TOKEN。
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../support/paths.mjs';
import { request, authToken } from '../support/http.mjs';

const tokenA = () => authToken();

test('TC-ISO-001 A 读 B 的菜单详情 → 404 且无业务字段', async () => {
  assert.ok(CONFIG.secondMenuId, '需要 SECOND_MENU_ID');
  const res = await request(CONFIG.baseUrl, `/v1/menu/${CONFIG.secondMenuId}`, { token: tokenA() });
  assert.equal(res.status, 404);
  assert.equal(res.json?.code, 'MENU_NOT_FOUND');
  assert.equal(res.json?.dishes, undefined);
  assert.equal(res.json?.nutrition_summary, undefined);
});

test('TC-ISO-001 A 读 B 的食材清单 → 404', async () => {
  assert.ok(CONFIG.secondMenuId, '需要 SECOND_MENU_ID');
  const res = await request(CONFIG.baseUrl, `/v1/menu/${CONFIG.secondMenuId}/shopping-list?view=category`, {
    token: tokenA()
  });
  assert.equal(res.status, 404);
  assert.equal(res.json?.code, 'MENU_NOT_FOUND');
  assert.equal(res.json?.items, undefined);
});

test('TC-ISO-003 外部传入 B 的 family_id 不改变返回范围', async () => {
  const res = await request(
    CONFIG.baseUrl,
    `/v1/profile/family?family_id=${encodeURIComponent(CONFIG.secondFamilyId || 'FAM-B')}`,
    { token: tokenA() }
  );
  assert.equal(res.status, 200);
  if (CONFIG.familyId) {
    assert.equal(res.json?.family?.id, CONFIG.familyId);
  }
  if (CONFIG.secondFamilyId) {
    assert.notEqual(res.json?.family?.id, CONFIG.secondFamilyId);
  }
});

test('TC-ISO-002 跨家庭写矩阵', { skip: CONFIG.allowWrite ? false : '默认只读：跨家庭写会改变测试数据，需 ALLOW_WRITE_TESTS=1 且人工确认测试家庭' }, async () => {
  assert.ok(CONFIG.secondMemberId, '需要 SECOND_MEMBER_ID');
  const res = await request(CONFIG.baseUrl, `/v1/profile/member/${CONFIG.secondMemberId}`, {
    method: 'PUT',
    token: tokenA(),
    body: { alias: 'autotest-should-not-apply' }
  });
  assert.ok([403, 404].includes(res.status), `跨家庭写必须被拒绝，实际 ${res.status}`);
});

test('TC-ISO-005 Agent threadId 跨家庭', { skip: '会产生真实模型调用费用，且依赖网关行为，默认不自动执行；请在 E2 手工验证' }, () => {});
