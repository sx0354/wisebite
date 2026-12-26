// 请求级 LLM 用户身份上下文：云开发 AI 资源包仅允许“小程序发起”的调用来源。
// Agent 网关由小程序 SDK 发起时，会携带 x-cloudbase-context（内含用户 accessToken）；
// 用 AsyncLocalStorage 把它传给 llm.js，每次大模型调用按用户身份鉴权（不传 user 会被判为管理员来源并返回 403）。
import { AsyncLocalStorage } from "node:async_hooks";

export const llmAls = new AsyncLocalStorage();

export function currentLlmHeaders() {
  const store = llmAls.getStore();
  return (store && store.headers) || null;
}

export function runWithLlmHeaders(headers, fn) {
  return llmAls.run({ headers: headers || {} }, fn);
}
