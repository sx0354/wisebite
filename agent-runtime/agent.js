// WiseBite LangGraph 编排骨架（11 节点，与概要设计 3.3 唯一版本对齐）
// 入口：package.json start = node server.js；云端 handler = server.main
// hard_check 为必经节点，不可绕过；有界控制 MAX_STEPS / REVISION_LIMIT。
import { StateGraph, END, Annotation } from "@langchain/langgraph";
import { nodes, guards } from "./tools/index.js";
import { createCloudBaseCheckpointer } from "./checkpointer.js";

// 11 节点共享的显式状态字段；节点函数签名统一为 (state) => Partial<State>
const StateAnnotation = Annotation.Root({
  thread_id: Annotation(), trace_id: Annotation(), family_id: Annotation(), openid: Annotation(),
  member_id: Annotation(), user_text: Annotation(), messages: Annotation(),
  intent: Annotation(), slots: Annotation(), context_pack: Annotation(),
  member_basic: Annotation(), hard_check_items: Annotation(), constraint: Annotation(), season: Annotation(),
  candidates: Annotation(), takeout_candidate: Annotation(), generation_error: Annotation(), swap: Annotation(), swap_count: Annotation(), ingredients: Annotation(), final_dishes: Annotation(),
  violations: Annotation(), check_report: Annotation(), validation_report: Annotation(),
  revision_count: Annotation(), step_count: Annotation(), tool_calls: Annotation(),
  final_payload: Annotation(), degradation: Annotation(), rec_id: Annotation()
});

// 条件边目标集合与节点集合完全一致。
const graph = new StateGraph(StateAnnotation)
  .addNode("normalize", nodes.normalize)
  .addNode("route", nodes.route)
  .addNode("collect_context", nodes.collect_context)
  .addNode("plan", nodes.plan)
  .addNode("generate", nodes.generate)
  .addNode("structure", nodes.structure)
  .addNode("hard_check", nodes.hard_check)
  .addNode("validate", nodes.validate)
  .addNode("repair", nodes.repair)
  .addNode("conflict", nodes.conflict)
  .addNode("respond", nodes.respond);

graph.addEdge("__start__", "normalize");
graph.addEdge("normalize", "route");
graph.addConditionalEdges("route", guards.route_by_intent, {
  collect: "collect_context", plan: "collect_context", query: "respond"
});
graph.addEdge("collect_context", "plan");
graph.addEdge("plan", "generate");
graph.addEdge("generate", "structure");
graph.addEdge("structure", "hard_check");
graph.addConditionalEdges("hard_check", guards.route_after_check, {
  pass: "validate", repair: "repair", fail_closed: "respond"
});
graph.addConditionalEdges("repair", guards.route_after_repair, {
  recheck: "hard_check", conflict: "conflict"
});
graph.addConditionalEdges("validate", guards.route_after_validate, {
  pass: "respond", repair: "repair"
});
graph.addEdge("conflict", "respond");
graph.addEdge("respond", END);

// 正常出餐路径为 9 个节点（normalize→route→collect_context→plan→generate→structure→hard_check→validate→respond），
// 叠加最多 2 次 repair/recheck 后约 13 个节点；LangGraph 的 recursionLimit 按节点步数计数，
// 低于 14 会直接抛 GraphRecursionError。这里设下限，避免环境变量旧值（如 8）导致每次推荐失败。
const RECURSION_LIMIT = Math.max(Number(process.env.MAX_STEPS) || 20, 16);

export const app = graph.compile({
  checkpointer: createCloudBaseCheckpointer(),
  recursionLimit: RECURSION_LIMIT
});

// 供数据接口/网关层调用：runGraph(input, config)
// input 至少含 user_text、trace_id；config.configurable 必含 thread_id、family_id、trace_id。
export async function runGraph(input, config) {
  return app.invoke(input, config);
}
