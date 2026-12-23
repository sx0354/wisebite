// 03_agent_gateway_check.mjs —— Agent 网关可达性检查
// 说明：Agent 网关只允许小程序 SDK / 云开发 SDK 调用；外部 HTTP 调用不带微信身份会返回
// 401 MISSING_CREDENTIALS（或带 API Key 时返回 AI_CHANNEL_NOT_ALLOWED），这是平台限制。
// 本脚本只验证网关域名、botId 与路由可达，真实对话请在微信开发者工具/真机内验证。
const URL = 'https://env-d2gnfannv88df6587.api.tcloudbasegateway.com/v1/aibot/bots/agt-wisebite-4gu4sxi3bd11afd1/send-message';

try {
  const res = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({
      threadId: 't_gateway_check',
      runId: 'r_gateway_check',
      messages: [{ id: 'm1', role: 'user', content: '用一句话说明你能做什么' }],
      tools: [],
      context: [],
      state: {},
      forwardedProps: {}
    })
  });
  const text = await res.text();
  console.log('HTTP', res.status);
  console.log(text.slice(0, 500));
  const reachable = res.status === 401 || text.includes('AI_CHANNEL_NOT_ALLOWED') || res.ok;
  if (reachable) {
    console.log('\n结论: Agent 网关可达（域名与 botId 有效）。外部 HTTP 不返回业务对话属平台预期，请在小程序内验证。');
  } else {
    console.error('\n结论: Agent 网关不可达或返回异常。检查 Agent 状态、botId、函数状态与日志。');
    process.exitCode = 1;
  }
} catch (e) {
  console.error('[失败] 请求异常:', e?.message || e);
  process.exitCode = 1;
}
