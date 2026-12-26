// 管理端鉴权契约（TC-ADM-001/002/007/008，默认口令检查默认关闭）
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../support/paths.mjs';
import { request } from '../support/http.mjs';

const LOGIN_PATH = '/admin/auth/login';
const DASHBOARD_PATH = '/admin/dashboard/summary';

test('ADM 未带 token 访问看板 → 401', async () => {
  const res = await request(CONFIG.adminBaseUrl, DASHBOARD_PATH);
  assert.equal(res.status, 401);
  assert.equal(res.json?.code, 'UNAUTHORIZED');
});

test('ADM 错误口令 → 401，且不返回 token', async () => {
  const res = await request(CONFIG.adminBaseUrl, LOGIN_PATH, {
    method: 'POST',
    body: { username: 'admin', password: `wrong-${Date.now()}` }
  });
  assert.equal(res.status, 401);
  assert.equal(res.json?.code, 'UNAUTHORIZED');
  assert.equal(res.json?.token, undefined);
});

test('ADM 正确口令登录后可访问看板', async (t) => {
  if (!CONFIG.adminUser || !CONFIG.adminPassword) {
    t.skip('未配置 ADMIN_USERNAME / ADMIN_PASSWORD');
    return;
  }
  const login = await request(CONFIG.adminBaseUrl, LOGIN_PATH, {
    method: 'POST',
    body: { username: CONFIG.adminUser, password: CONFIG.adminPassword }
  });
  assert.equal(login.status, 200, login.text.slice(0, 200));
  assert.ok(login.json?.token, '应返回 token');
  assert.equal(login.json?.expires_in, 28800);

  const dashboard = await request(CONFIG.adminBaseUrl, DASHBOARD_PATH, { token: login.json.token });
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.json?.code, 0);
  assert.ok(dashboard.json?.data, '看板应有 data');
});

test('R-03 默认口令必须被禁用（默认不执行）', { skip: CONFIG.checkDefaultPassword ? false : '设置 ADMIN_CHECK_DEFAULT_PASSWORD=1 后才检查；默认关闭避免误跑' }, async () => {
  const res = await request(CONFIG.adminBaseUrl, LOGIN_PATH, {
    method: 'POST',
    body: { username: 'admin', password: 'Admin@123456' }
  });
  assert.notEqual(res.status, 200, '默认口令可用属于 S0：必须改为环境变量或 admin_users 表校验');
});

test('ADM 权限矩阵：非本模块角色应 403', async (t) => {
  if (!CONFIG.adminUser || !CONFIG.adminPassword) {
    t.skip('未配置管理员账号');
    return;
  }
  const login = await request(CONFIG.adminBaseUrl, LOGIN_PATH, {
    method: 'POST',
    body: { username: CONFIG.adminUser, password: CONFIG.adminPassword }
  });
  const role = login.json?.role;
  if (role !== 'finance') {
    t.skip(`当前测试账号角色为 ${role}，无权验证 finance 越界（需专用只读账号）`);
    return;
  }
  const res = await request(CONFIG.adminBaseUrl, '/admin/tickets', { token: login.json.token });
  assert.equal(res.status, 403);
});
