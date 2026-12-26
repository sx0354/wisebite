// 统一大模型网关调用：改用 CloudBase Node SDK 的 AI 接口（app.ai().createModel）。
// 原因：2026-12 起"小程序成长计划"AI 资源包收紧调用来源，直接 HTTP + API Key 调模型网关会返回
//       AI_CHANNEL_NOT_ALLOWED；只有经小程序基础库 / 小程序发起的云函数（@cloudbase/node-sdk、wx-server-sdk）
//       等允许来源调用才放行。云函数还必须以「小程序用户身份」调用：
//       tcb.init({ env, user: { headers } })，headers 取网关请求携带的 x-cloudbase-context；
//       不传 user 会被判为管理员来源，同样 403 AI_CHANNEL_NOT_ALLOWED。
// 模型组固定为 cloudbase，具体模型取环境变量 OPENAI_MODEL（默认 deepseek-v4.1-flash）。
// 只做文本/结构化输出，工具结果仍由 tools 层确定性计算；模型失败时由上层降级。
import tcb from "@cloudbase/node-sdk";
import { currentLlmHeaders } from "./llmContext.js";

const ENV_ID = process.env.WISEBITE_ENV_ID || "env-d2gnfannv88df6587";
const MODEL_GROUP = "cloudbase";

// 按请求头里的 x-cloudbase-context 缓存用户身份 AI 实例（token 过期后自动失效，缓存上限 32 个）
const userAiCache = new Map();
let adminAi = null;
const loggedErrors = new Set();

function headerValue(headers, name) {
  if (!headers) return "";
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (String(k).toLowerCase() === target) {
      const v = headers[k];
      if (typeof v === "string") return v;
      if (Array.isArray(v) && typeof v[0] === "string") return v[0];
    }
  }
  return "";
}

function getAI() {
  const headers = currentLlmHeaders();
  const ctxHeader = headerValue(headers, "x-cloudbase-context");
  if (ctxHeader) {
    const cached = userAiCache.get(ctxHeader);
    if (cached) return cached;
    try {
      const ai = tcb.init({ env: ENV_ID, user: { headers } }).ai();
      if (userAiCache.size >= 32) userAiCache.delete(userAiCache.keys().next().value);
      userAiCache.set(ctxHeader, ai);
      return ai;
    } catch (e) {
      logOnce(`init-user-ai: ${e?.message || e}`);
    }
  }
  // 兜底：管理员身份（在小程序成长计划资源包下会返回 403，仅作为本地/非受限环境兼容）
  if (!adminAi) adminAi = tcb.init({ env: ENV_ID }).ai();
  return adminAi;
}

function getModelName() {
  return process.env.OPENAI_MODEL || "deepseek-v4.1-flash";
}

function logOnce(msg) {
  const key = String(msg).slice(0, 180);
  if (loggedErrors.has(key)) return;
  loggedErrors.add(key);
  console.warn("[llm] " + key);
}

// 兼容工具层传入的 ["system"|"human"|"ai", content] 元组与 LangChain 风格消息对象
const ROLE_MAP = { human: "user", ai: "assistant", system: "system", tool: "tool" };
function toChatMessages(messages) {
  return (messages || []).map((m) => {
    if (Array.isArray(m)) {
      const [role, content] = m;
      return { role: ROLE_MAP[role] || role || "user", content: typeof content === "string" ? content : JSON.stringify(content) };
    }
    if (m && typeof m === "object") {
      const rawRole = m.role || (typeof m._getType === "function" ? m._getType() : "");
      const content = m.content !== undefined ? m.content : m.text;
      return { role: ROLE_MAP[rawRole] || rawRole || "user", content: typeof content === "string" ? content : JSON.stringify(content ?? "") };
    }
    return { role: "user", content: String(m) };
  });
}

// 调用模型拿纯文本。失败抛错，由调用方决定是否降级。
export async function generateText(messages, { temperature, timeout } = {}) {
  const mocked = await __mockIfConfigured(messages, { temperature, timeout });
  if (mocked != null) return mocked;
  const model = getAI().createModel(MODEL_GROUP);
  const input = { model: getModelName(), messages: toChatMessages(messages) };
  if (temperature !== undefined) input.temperature = temperature;
  // DeepSeek V4.1 Flash 默认开启 high 深度思考，单次出餐会生成 5000+ reasoning tokens、
  // 耗时 44~62 秒并触发 SDK 超时。默认关闭深度思考；需要时可用 LLM_REASONING_EFFORT 调档（low/high/max）。
  const effort = (process.env.LLM_REASONING_EFFORT || "none").toLowerCase();
  if (effort === "none") {
    input.thinking = { type: "disabled" };
    input.reasoning_effort = "none";
  } else if (effort && effort !== "auto") {
    input.reasoning_effort = effort;
  }
  const res = await model.generateText(input, { timeout: Number(timeout || process.env.LLM_TIMEOUT_MS || 45000) });
  if (res && res.error) throw res.error instanceof Error ? res.error : new Error(String(res.error));
  return res && res.text ? res.text : "";
}

// 调用模型拿严格 JSON：先取文本，再抽取 ```json ... ``` 或首个 {}/[] 片段。
// 模型不可用（并发/限流/超时）时返回 fallback，由调用方决定是否降级或提示重试。
export async function generateJSON(messages, { temperature = 0.1, fallback = null, timeout } = {}) {
  try {
    const text = await generateText(messages, { temperature, timeout });
    return extractJSON(text) ?? fallback;
  } catch (e) {
    const raw = e && (e.response?.data?.code || e.code || e.message) ? `${e.response?.data?.code || e.code || ""} ${e.message || ""}` : String(e);
    // 每次失败都记录，便于区分超时/限流/网关拒收（原先 logOnce 会掩盖后续重试的真实错误）
    console.warn("[llm] " + raw.slice(0, 300));
    return fallback;
  }
}

export function extractJSON(text) {
  if (!text) return null;
  let s = String(text).trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  try { return JSON.parse(s); } catch { /* continue */ }
  const firstObj = s.indexOf("{");
  const firstArr = s.indexOf("[");
  let start = -1, open, close;
  if (firstObj >= 0 && (firstArr < 0 || firstObj < firstArr)) { start = firstObj; open = "{"; close = "}"; }
  else if (firstArr >= 0) { start = firstArr; open = "["; close = "]"; }
  if (start >= 0) {
    const end = s.lastIndexOf(close);
    if (end > start) {
      try { return JSON.parse(s.slice(start, end + 1)); } catch { /* noop */ }
    }
  }
  return null;
}

export function systemMessage(content) { return ["system", content]; }
export function userMessage(content) { return ["human", content]; }

// 仅本地验证用：设置 WISEBITE_LLM_MOCK 指向一个 mock 模块（默认导出 (messages, opts) => string），不发起真实模型请求。
export async function __mockIfConfigured(messages, opts) {
  const p = process.env.WISEBITE_LLM_MOCK;
  if (!p) return null;
  const mod = await import("file:///" + p.replace(/\\/g, "/"));
  const fn = mod.default || mod.mock;
  return await fn(messages, opts);
}
