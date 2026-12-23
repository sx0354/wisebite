// 04_local_smoke.mjs —— 本地 Agent 进程最小冒烟
// 用法：先按部署方案 7.2 启动本地服务，再执行：
//   $env:SMOKE_PORT="18080"; node testscript/04_local_smoke.mjs
// 注意：模型调用仅允许小程序 SDK / 云开发 SDK 发起，本地 HTTP 直连会返回
// AI_CHANNEL_NOT_ALLOWED，这是平台限制，不代表服务未启动。
const PORT = process.env.SMOKE_PORT || 8080;
const BASE = process.env.SMOKE_BASE || `http://127.0.0.1:${PORT}`;
let failed = 0;

async function probe(label, url, options, accept) {
  try {
    const res = await fetch(url, options);
    const text = await res.text();
    const ok = accept ? accept(res, text) : res.ok;
    console.log(`[${ok ? '通过' : '失败'}] ${label} HTTP ${res.status}`);
    if (!ok) failed++;
    return text;
  } catch (e) {
    failed++;
    console.error(`[失败] ${label}: ${e?.message || e}`);
    return '';
  }
}

await probe('健康探针', BASE + '/healthz', undefined, (res, text) => res.ok && text.includes('"ok":true'));

const body = await probe(
  '对话接口协议校验（本地只校验协议，不校验模型通道）',
  BASE + '/send-message',
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({
      threadId: 't_local_smoke',
      runId: 'r_local_smoke',
      messages: [{ id: 'm1', role: 'user', content: '用一句话说明你能做什么' }],
      tools: [],
      context: [],
      state: {},
      forwardedProps: {}
    })
  },
  (res, text) => res.ok && (text.includes('RUN_STARTED') || text.includes('RUN_ERROR') || text.includes('TEXT_MESSAGE'))
);
if (body.includes('AI_CHANNEL_NOT_ALLOWED')) {
  console.log('[说明] 返回 AI_CHANNEL_NOT_ALLOWED：服务已正常接收请求，模型需在小程序内调用，属预期。');
}

console.log('\n结论: ' + (failed === 0 ? '本地最小冒烟通过' : `有 ${failed} 项失败`));
process.exitCode = failed === 0 ? 0 : 1;
