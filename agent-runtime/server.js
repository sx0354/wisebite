// agent-runtime 入口（本地：LOCAL_DEV=1 node server.js；云端 handler = server.main）
// 一个 Express 应用同时承载：数据接口（/v1/*）与 Agent 网关 AG-UI 路由
// 关键：AG-UI 适配器只把 thread_id 传入 LangGraph，family_id 由这里从 JWT 解析后
//       按 threadId 写入请求上下文，供 checkpointer 新建会话行使用（family_id 不进 JWT）。
// 小程序sidecar约定：sendMessage 时必须带 Authorization: Bearer <token> 与 X-Thread-Id: <threadId>。
import express from "express";
import jwt from "jsonwebtoken";
import tcb from "@cloudbase/node-sdk";
import { createExpressRoutes } from "@cloudbase/agent-server";
import { LanggraphAgent } from "@cloudbase/agent-adapter-langgraph";
import { app as graph } from "./agent.js";
import routes from "./routes.js";
import { setRunContext } from "./requestContext.js";

const db = tcb.init({ env: process.env.WISEBITE_ENV_ID }).rdb();

export const server = express();
server.use(express.json());

// 小程序 wx.cloud.extend.AI.bot.sendMessage 无法自定义请求头，JWT 通过 forwardedProps.token 传入。
// 在 Agent 路由之前拦截并写入请求上下文（threadId → family_id）。
server.use(async (req, _res, next) => {
  try {
    const body = req.body || {};
    const threadId = body.threadId || body?.params?.threadId;
    const token = body?.forwardedProps?.token;
    if (threadId && token) await bindRunContext(threadId, token);
  } catch { /* 上下文解析失败交给后续环节兜底 */ }
  next();
});

// 自定义 healthz（便于云端/本地冒烟），必须在数据路由鉴权中间件之前
server.get("/healthz", (_req, res) => res.json({ ok: true, service: "agent-runtime", at: new Date().toISOString() }));

// 按 threadId + JWT 解析 openid → family_id，写入请求上下文
async function bindRunContext(threadId, rawToken) {
  const raw = String(rawToken || "").replace(/^Bearer\s+/i, "");
  if (!raw || !threadId) return;
  let claims;
  try { claims = jwt.verify(raw, process.env.WISEBITE_JWT_SECRET); } catch { return; }
  if (!claims?.openid) return;
  const { data } = await db.from("members").select("family_id,id").eq("openid", claims.openid).limit(1);
  const member = data?.[0];
  if (!member?.family_id) return;
  setRunContext(threadId, {
    openid: claims.openid,
    family_id: member.family_id,
    member_id: member.id,
    trace_id: `tr_${Date.now()}`
  });
}

// 从 AG-UI 发送体（forwardedProps.token）或请求头解析上下文
async function resolveRunContext(request) {
  const headers = request.headers || {};
  const auth = typeof headers.get === "function" ? headers.get("authorization") : headers.authorization;
  const threadId = typeof headers.get === "function" ? headers.get("x-thread-id") : headers["x-thread-id"];
  if (auth && threadId) await bindRunContext(threadId, auth);
}

// 挂载 Agent 网关路由（send-message / AG-UI / healthz 等）
createExpressRoutes({
  express: server,
  // createAgent 被适配器 await，故此处 async 解析上下文一定在 graph 执行前完成，无竞态。
  createAgent: async (context) => {
    try { await resolveRunContext(context.request); } catch { /* 兜底：checkpointer 按 config 处理 */ }
    return { agent: new LanggraphAgent({ compiledWorkflow: graph }) };
  }
});

// 数据接口放在 Agent 路由之后挂载：/send-message、/agui、/v1/aibot/bots/:agentId/* 由 Agent 网关处理，
// 不会被数据接口的 JWT 中间件拦截。
server.use(routes); // 数据接口：/v1/family/*、/v1/menu/*、/v1/plan/*、/v1/profile/*、/v1/reminders 等（需 JWT）

// 云端 HTTP 云函数入口：直接导出 Express 应用（cloudbaserc handler = server.main）
export const main = server;

// 本地调试才监听端口；云端由平台接管请求，不执行该分支
if (process.env.LOCAL_DEV === "1") {
  server.listen(Number(process.env.PORT || 8080), () => {
    console.log(`agent-runtime listening on ${process.env.PORT || 8080}`);
  });
}
