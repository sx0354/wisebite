// 共享数据库访问层：CloudBase PostgreSQL (app.rdb()，Supabase 风格链式查询)
// 环境微型规格不提供连接地址，唯一访问身份是服务端 API Key（由 SDK 网关自动注入）。
// 本模块被 routes.js / tools/index.js / checkpointer.js 复用，避免多处 tcb.init。
import tcb from "@cloudbase/node-sdk";

const ENV_ID = process.env.WISEBITE_ENV_ID || "env-d2gnfannv88df6587";
export const cloud = tcb.init({ env: ENV_ID });
export const db = cloud.rdb();

export const now = () => new Date().toISOString();
export const today = () => now().slice(0, 10);
export const localDate = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000 - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
};
export const uuid = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
};
export const genCode = (n = 6) => Math.random().toString(36).slice(2, 2 + n).toUpperCase();

// 统一把 PostgREST 风格结果 { data, error } 规范为 [{ok,data}] 或抛业务错误
export function unwrap(result, label = "DB") {
  if (result?.error) {
    const err = new Error(`${label}: ${result.error.message || result.error}`);
    err.code = result.error.code || "DB_ERROR";
    throw err;
  }
  return result?.data;
}

export default db;
