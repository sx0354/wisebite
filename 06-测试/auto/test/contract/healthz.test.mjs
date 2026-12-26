// 健康探针契约（公开、无鉴权）
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../support/paths.mjs';
import { request } from '../support/http.mjs';

test('GET /healthz 返回 ok / service / 可解析时间', async () => {
  const res = await request(CONFIG.baseUrl, '/healthz');
  assert.equal(res.status, 200);
  assert.ok(res.json, '响应必须是 JSON');
  assert.equal(res.json.ok, true);
  assert.equal(res.json.service, 'agent-runtime');
  assert.ok(!Number.isNaN(Date.parse(res.json.at)), `at 不是合法时间：${res.json.at}`);
  assert.match(String(res.headers['content-type'] || ''), /application\/json/);
});

test('/healthz 不依赖 Authorization 头', async () => {
  const noAuth = await request(CONFIG.baseUrl, '/healthz');
  const withBadAuth = await request(CONFIG.baseUrl, '/healthz', { token: 'not-a-real-token' });
  assert.equal(noAuth.status, 200);
  assert.equal(withBadAuth.status, 200);
});

test('未注册路径返回 404，不返回 500', async () => {
  const res = await request(CONFIG.baseUrl, '/__autotest_not_exist__');
  assert.equal(res.status, 404);
});
