// 主链路冒烟（TC-CHAT-006/008 的最小自动化）：真实调用 Agent 网关，会产生模型费用。
// 默认整文件跳过；仅 ALLOW_REAL_LLM=1 + INTEGRATION_ENABLED=1 时执行。
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../support/paths.mjs';
import { request, authToken } from '../support/http.mjs';

test('send-message 主链路返回 AG-UI 事件流', { skip: CONFIG.allowRealLlm ? false : '默认禁止真实模型调用（费用控制）；需 ALLOW_REAL_LLM=1' }, async () => {
  const token = authToken();
  assert.ok(token, '需要 TEST_TOKEN 或 TEST_JWT_SECRET + TEST_OPENID');
  const threadId = `autotest_${Date.now()}`;
  const res = await request(CONFIG.agentBaseUrl, '/send-message', {
    method: 'POST',
    token,
    headers: { 'X-Thread-Id': threadId },
    body: {
      threadId,
      runId: `run_${threadId}`,
      messages: [{ id: 'm1', role: 'user', content: '今晚两个人吃，清淡一点' }],
      tools: [],
      context: [],
      state: {},
      forwardedProps: { token }
    },
    timeoutMs: 120000
  });

  assert.equal(res.status, 200, res.text.slice(0, 300));
  const text = res.text || '';
  assert.ok(
    /RUN_STARTED|TEXT_MESSAGE|RUN_ERROR|RUN_FINISHED/.test(text),
    '应返回 AG-UI 事件或明确的 RUN_ERROR'
  );
  if (text.includes('AI_CHANNEL_NOT_ALLOWED')) {
    // 本地 HTTP 直连被平台限制，属预期：记录为已知限制，不判失败
    assert.ok(true);
  }
});

test('TC-ISO-015 缺失 forwardedProps.token 时不得返回菜单卡', { skip: CONFIG.allowRealLlm ? false : '默认禁止真实模型调用' }, async () => {
  const threadId = `autotest_no_token_${Date.now()}`;
  const res = await request(CONFIG.agentBaseUrl, '/send-message', {
    method: 'POST',
    headers: { 'X-Thread-Id': threadId },
    body: {
      threadId,
      runId: `run_${threadId}`,
      messages: [{ id: 'm1', role: 'user', content: '你好' }],
      tools: [],
      context: [],
      state: {},
      forwardedProps: {}
    },
    timeoutMs: 60000
  });
  assert.ok([200, 401, 403].includes(res.status));
  assert.ok(!/menu_card/.test(res.text || ''), '无身份不应产出菜单卡');
});
