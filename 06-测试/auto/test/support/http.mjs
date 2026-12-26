// HTTP 契约测试辅助：统一超时、JSON 解析与 Bearer 头。
import { CONFIG } from './paths.mjs';
import { signHS256 } from './jwt.mjs';

export async function request(baseUrl, pathname, options = {}) {
  const { method = 'GET', token, body, headers = {}, timeoutMs } = options;
  const base = String(baseUrl || '').replace(/\/+$/, '');
  if (!base) throw new Error('BASE_URL 未配置');
  const url = !pathname ? base : base + (pathname.startsWith('/') ? pathname : `/${pathname}`);
  const finalHeaders = { Accept: 'application/json', ...headers };
  if (token) finalHeaders.Authorization = /^Bearer\s/i.test(token) ? token : `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    finalHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(url, {
    method,
    headers: finalHeaders,
    body: payload,
    signal: AbortSignal.timeout(timeoutMs || CONFIG.timeoutMs)
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* 非 JSON 响应保留原文 */ }
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers.entries()),
    json,
    text,
    url,
    method
  };
}

/** 优先用配置的 token；没有则用测试密钥自签一枚 15 分钟 token */
export function authToken(cfg = CONFIG) {
  if (cfg.token) return cfg.token;
  if (cfg.jwtSecret && cfg.openid) return signHS256({ openid: cfg.openid }, cfg.jwtSecret, { expiresIn: '15m' });
  return '';
}

export function requireBaseUrl(cfg = CONFIG) {
  if (!cfg.baseUrl) throw new Error('BASE_URL 未配置，无法执行契约测试');
  return cfg.baseUrl;
}
