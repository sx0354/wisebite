// 登录与鉴权契约（TC-AUTH-001/002/003/004/005/006）
// 只发只读请求；token 用测试密钥现场自签，不接触生产账号。
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../support/paths.mjs';
import { request, authToken } from '../support/http.mjs';
import { signHS256, expiredToken, decode } from '../support/jwt.mjs';

const PROFILE = '/v1/profile/family';

function bodyHasSensitive(body) {
  const text = JSON.stringify(body || {});
  return /family_id|member_id|openid|过敏|血压|血糖/.test(text);
}

test('TC-AUTH-005 缺失 / 畸形 Authorization 一律 401', async (t) => {
  const cases = [
    ['不带头', {}],
    ['Bearer 空值', { headers: { Authorization: 'Bearer' } }],
    ['Basic 认证', { headers: { Authorization: 'Basic dXNlcjpwYXNz' } }],
    ['随机 Bearer', { headers: { Authorization: 'Bearer not-a-jwt' } }]
  ];
  for (const [name, options] of cases) {
    await t.test(name, async () => {
      const res = await request(CONFIG.baseUrl, PROFILE, options);
      assert.equal(res.status, 401, `${name} 应返回 401`);
      assert.equal(res.json?.code, 'UNAUTHORIZED');
      assert.equal(bodyHasSensitive(res.json), false, '401 响应不得包含家庭/成员/健康字段');
      assert.ok(!res.text.includes('    at '), '不得返回堆栈');
    });
  }
});

test('TC-AUTH-002 过期 token 返回 401，不返回 500', async () => {
  const token = expiredToken(CONFIG.openid || 'autotest_expired', CONFIG.jwtSecret);
  const res = await request(CONFIG.baseUrl, PROFILE, { token });
  assert.equal(res.status, 401);
  assert.equal(res.json?.code, 'UNAUTHORIZED');
});

test('TC-AUTH-002 有效 token 可访问业务接口', async () => {
  const token = authToken();
  assert.ok(token, '需要 TEST_TOKEN 或 TEST_JWT_SECRET + TEST_OPENID');
  const res = await request(CONFIG.baseUrl, PROFILE, { token });
  assert.equal(res.status, 200);
  assert.ok(res.json?.family, '应返回家庭档案');
});

test('TC-AUTH-003 token 内自带 family_id 声明不被采信', async () => {
  assert.ok(CONFIG.jwtSecret && CONFIG.openid, '需要 TEST_JWT_SECRET + TEST_OPENID');
  const forged = signHS256(
    { openid: CONFIG.openid, family_id: 'FAM-FORGED-BY-CLIENT' },
    CONFIG.jwtSecret,
    { expiresIn: '15m' }
  );
  const res = await request(CONFIG.baseUrl, PROFILE, { token: forged });
  assert.equal(res.status, 200);
  assert.notEqual(res.json?.family?.id, 'FAM-FORGED-BY-CLIENT', '伪造 family_id 不得生效');
  if (CONFIG.familyId) {
    assert.equal(res.json?.family?.id, CONFIG.familyId, '仍应按 openid 解析出真实家庭');
  }
});

test('TC-AUTH-004 管理端密钥签发的 token 不能访问 /v1', async (t) => {
  if (!CONFIG.adminJwtSecret) {
    t.skip('未配置 ADMIN_JWT_SECRET');
    return;
  }
  const adminToken = signHS256({ sub: 'admin-001', role: 'super_admin' }, CONFIG.adminJwtSecret, { expiresIn: '8h' });
  const res = await request(CONFIG.baseUrl, PROFILE, { token: adminToken });
  assert.equal(res.status, 401, '两套密钥必须隔离');
});

test('TC-AUTH-006 有效 token 但无家庭成员记录 → 403', async () => {
  assert.ok(CONFIG.jwtSecret, '需要 TEST_JWT_SECRET');
  const freshOpenid = `autotest_no_member_${Date.now()}`;
  const token = signHS256({ openid: freshOpenid }, CONFIG.jwtSecret, { expiresIn: '15m' });
  const res = await request(CONFIG.baseUrl, PROFILE, { token });
  assert.equal(res.status, 403);
  assert.equal(res.json?.code, 'FORBIDDEN');
  assert.match(String(res.json?.message || ''), /家庭/);
});

test('TC-AUTH-001 登录云函数（可选 HTTP 触发）', async (t) => {
  if (!CONFIG.authLoginUrl) {
    t.skip('未配置 AUTH_LOGIN_URL：auth 为 wx.cloud 云函数，通常无 HTTP 触发，需在小程序端手工验证');
    return;
  }
  const res = await request(CONFIG.authLoginUrl, '');
  assert.equal(res.status, 200);
  const token = res.json?.token;
  assert.ok(token, '应返回 token');
  assert.equal(res.json?.expires_in, 900);
  const payload = decode(token);
  assert.ok(payload.openid, 'payload 必含 openid');
  assert.equal(payload.exp - payload.iat, 900, '有效期必须为 15 分钟');
  assert.equal(payload.family_id, undefined, 'JWT 不得含 family_id');
  assert.equal(payload.role, undefined, 'JWT 不得含 role');
});
