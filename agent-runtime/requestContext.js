// 请求级上下文桥：AG-UI 适配器只把 thread_id 传入 LangGraph configurable，
// 而 checkpointer 新建会话行需要 family_id（NOT NULL 外键）。
// 这里在 createAgent(context) 工厂里按 threadId 暂存 { family_id, openid, trace_id }，
// checkpointer.saveState 在 config 缺 family_id 时按 thread_id 回查本表。
// 读写都是单次请求内完成，条目带时间戳，超过 TTL 视为过期，避免无限增长。
const store = new Map();
const TTL_MS = 10 * 60 * 1000;

export function setRunContext(threadId, ctx) {
  if (!threadId) return;
  store.set(String(threadId), { ...ctx, at: Date.now() });
  // 顺手清理过期项
  if (store.size > 500) {
    const cutoff = Date.now() - TTL_MS;
    for (const [k, v] of store) if (v.at < cutoff) store.delete(k);
  }
}

export function getRunContext(threadId) {
  if (!threadId) return null;
  const v = store.get(String(threadId));
  if (!v) return null;
  if (Date.now() - v.at > TTL_MS) { store.delete(String(threadId)); return null; }
  return v;
}

export function clearRunContext(threadId) {
  if (threadId) store.delete(String(threadId));
}
