// 统一大模型网关调用：OpenAI 兼容端点（CloudBase AI 模型网关）
// 端点：OPENAI_BASE_URL，模型：OPENAI_MODEL，Key：OPENAI_API_KEY（= 服务端 API Key）
// 只做文本/结构化输出，工具结果仍由 tools 层确定性计算；模型失败时由上层降级。
import { ChatOpenAI } from "@langchain/openai";

// 云端环境变量对单个值有长度限制，长 API Key 可拆成两段注入，运行时拼接。
function resolveApiKey() {
  const direct = process.env.OPENAI_API_KEY || process.env.CLOUDBASE_APIKEY || "";
  if (direct && direct !== "test-placeholder") return direct;
  const p1 = process.env.OPENAI_API_KEY_P1 || "";
  const p2 = process.env.OPENAI_API_KEY_P2 || "";
  return p1 + p2;
}

let _model = null;
function getModel() {
  if (!_model) {
    _model = new ChatOpenAI({
      configuration: {
        baseURL: process.env.OPENAI_BASE_URL || "https://env-d2gnfannv88df6587.api.tcloudbasegateway.com/v1/ai/cloudbase",
        apiKey: resolveApiKey()
      },
      model: process.env.OPENAI_MODEL || "deepseek-v4.1-flash",
      temperature: 0.2,
      maxRetries: 1,
      timeout: Number(process.env.LLM_TIMEOUT_MS || 20000)
    });
  }
  return _model;
}

// 调用模型拿纯文本。失败抛错，由调用方决定是否降级。
export async function generateText(messages, { temperature, timeout } = {}) {
  const model = getModel();
  if (temperature !== undefined) model.temperature = temperature;
  const res = await model.invoke(messages);
  return typeof res.content === "string" ? res.content : JSON.stringify(res.content);
}

// 调用模型拿严格 JSON：先取文本，再抽取 ```json ... ``` 或首个 {}/[] 片段。
export async function generateJSON(messages, { temperature = 0.1, fallback = null } = {}) {
  try {
    const text = await generateText(messages, { temperature });
    return extractJSON(text) ?? fallback;
  } catch (e) {
    if (fallback !== null) return fallback;
    throw e;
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
