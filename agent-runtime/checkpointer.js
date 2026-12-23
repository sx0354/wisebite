// 自建 CloudBaseCheckpointer：经 CloudBase SDK 网关读写 PG，不配置 DATABASE_URL。
// 状态表 agent_sessions（005_agent_sessions.sql 建表），主键 conversation_id = thread_id。
// 依赖 @langchain/langgraph-checkpoint 1.2.3 的 BaseCheckpointSaver 抽象（list 为 AsyncGenerator）。
import { BaseCheckpointSaver, JsonPlusSerializer } from "@langchain/langgraph-checkpoint";
import tcb from "@cloudbase/node-sdk";
import { getRunContext } from "./requestContext.js";

const app = tcb.init({ env: process.env.WISEBITE_ENV_ID });
const TABLE = "agent_sessions";

async function readRow(threadId) {
  const { data } = await app.rdb()
    .from(TABLE)
    .select("id, family_id, trace_id, context_summary, started_at")
    .eq("conversation_id", threadId)
    .limit(1);
  return data?.[0] ?? null;
}

async function saveState(tid, config, state, row) {
  if (row) {
    await app.rdb().from(TABLE).update({ context_summary: state }).eq("conversation_id", tid);
    return;
  }
  const c = config?.configurable ?? {};
  // AG-UI 适配器只传 thread_id，family_id 由 createAgent 工厂按 threadId 存入请求上下文。
  const runCtx = getRunContext(tid) ?? {};
  const family_id = c.family_id ?? runCtx.family_id;
  if (!family_id) throw new Error("checkpointer: family_id 缺失（config 与请求上下文均无）");
  await app.rdb().from(TABLE).insert({
    family_id,                              // 必填：由 token 解析得到的 family_id，不进 JWT
    member_id: c.member_id ?? runCtx.member_id ?? null,
    conversation_id: tid,
    trace_id: c.trace_id ?? runCtx.trace_id ?? tid,
    context_summary: state
  });
}

export class CloudBaseCheckpointer extends BaseCheckpointSaver {
  constructor(serde) {
    super(serde);
  }

  async getTuple(config) {
    const tid = config.configurable.thread_id;
    const row = await readRow(tid);
    const s = row?.context_summary ?? {};
    if (!s.checkpoint) return undefined;
    const pendingWrites = Object.entries(s.writes ?? {}).flatMap(([taskId, list]) =>
      (list ?? []).map(([channel, value]) => [taskId, channel, value])
    );
    return {
      config: { configurable: { thread_id: tid, checkpoint_id: s.checkpoint.id ?? undefined } },
      checkpoint: s.checkpoint,
      metadata: s.metadata ?? {},
      pendingWrites
    };
  }

  async *list(config, options) {
    const tid = config?.configurable?.thread_id;
    let q = app.rdb().from(TABLE).select("conversation_id, context_summary, started_at");
    if (tid) q = q.eq("conversation_id", tid);
    const { data } = await q.order("started_at", { ascending: false }).limit(options?.limit ?? 10);
    for (const r of data ?? []) {
      const s = r.context_summary ?? {};
      if (!s.checkpoint) continue;
      yield {
        config: { configurable: { thread_id: r.conversation_id } },
        checkpoint: s.checkpoint,
        metadata: s.metadata ?? {}
      };
    }
  }

  async put(config, checkpoint, metadata, newVersions) {
    const tid = config.configurable.thread_id;
    const row = await readRow(tid);
    const prev = row?.context_summary ?? {};
    const state = { ...prev, checkpoint, metadata };   // 合并写，保留 writes
    await saveState(tid, config, state, row);
    return { configurable: { thread_id: tid, checkpoint_id: checkpoint.id } };
  }

  async putWrites(config, writes, taskId, taskPath) {
    const tid = config.configurable.thread_id;
    const row = await readRow(tid);
    const prev = row?.context_summary ?? {};
    const state = { ...prev, writes: { ...(prev.writes ?? {}), [taskId]: writes } };  // 分键合并，不覆盖 checkpoint
    await saveState(tid, config, state, row);
  }

  async deleteThread(threadId) {
    await app.rdb().from(TABLE).update({ context_summary: {} }).eq("conversation_id", threadId);
  }
}

export function createCloudBaseCheckpointer() {
  return new CloudBaseCheckpointer(new JsonPlusSerializer());
}
