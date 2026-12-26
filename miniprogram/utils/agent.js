// 调用 CloudBase Agent 网关（wx.cloud.extend.AI.bot.sendMessage），解析 AG-UI 事件流。
// 入参结构按官方 AG-UI 协议：sendMessage({ data: { botId, threadId, runId, messages, tools, context, state, forwardedProps } })。
// 服务端无法读取自定义请求头，JWT 通过 forwardedProps.token 传入；服务端按 threadId 解析 openid → family_id。
const { BOT_ID } = require("../config.js");

function parseEvent(raw) {
  if (!raw || raw === "[DONE]") return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function callAgent({ text, conversation_id, token, onProgress }) {
  const bot = wx.cloud.extend && wx.cloud.extend.AI && wx.cloud.extend.AI.bot;
  if (!bot || !bot.sendMessage) {
    throw Object.assign(new Error("AI 网关不可用，请升级基础库至 3.15.1+"), { code: "AGENT_GATEWAY_UNAVAILABLE" });
  }

  const now = Date.now();
  const res = await bot.sendMessage({
    data: {
      botId: BOT_ID,
      threadId: conversation_id,
      runId: "run_" + now,
      messages: [{ id: "msg_" + now, role: "user", content: text }],
      tools: [],
      context: [],
      state: {},
      forwardedProps: { token }
    }
  });

  let textOut = "", menuCard = null, runError = null;
  const stream = res && (res.eventStream || res);
  for await (const event of stream) {
    const ev = parseEvent(event && event.data !== undefined ? event.data : event);
    if (!ev) continue;
    if (ev.type === "RUN_ERROR") runError = ev.code || ev.message || "RUN_ERROR";
    if (ev.type === "TEXT_MESSAGE_CONTENT" || ev.type === "TEXT_MESSAGE_DELTA") textOut += ev.delta || "";
    if (ev.type === "STATE_DELTA" && ev.delta) {
      if (ev.delta.menu_card || ev.delta.final_payload) menuCard = ev.delta.menu_card || ev.delta.final_payload;
    }
    if (ev.type === "CUSTOM" && ev.value) {
      const v = ev.value;
      // 进度提示（仅真正出餐时服务端才下发）：透传给页面展示「正在为您配餐…」
      if (v.type === "progress") {
        if (typeof onProgress === "function") { try { onProgress(v.text || ""); } catch (e) { /* ignore */ } }
        continue;
      }
      if (v.type === "menu_card" || v.type === "conflict" || v.type === "fail_closed") menuCard = v;
    }
  }
  if (runError) throw Object.assign(new Error(runError), { code: runError });
  return { text: textOut, menu_card: menuCard };
}

module.exports = { callAgent };
