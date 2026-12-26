// 内容安全客户端（PRD 8.1 / 7.9#22）：输入与输出均经微信 msgSecCheck 过滤。
// 通过 CloudBase callFunction 调用独立云函数 sec-check（wx-server-sdk 云调用），
// 避免把 740MB 的 Agent 部署包再引入 wx-server-sdk，也不需要配置 AppSecret。
import tcb from "@cloudbase/node-sdk";

const app = tcb.init({ env: process.env.WISEBITE_ENV_ID });
const db = app.rdb();

async function audit(event, payload) {
  try {
    await db.from("admin_audit_logs").insert({
      admin_id: null, action: event, target_type: "content_security", after_data: payload, created_at: new Date().toISOString()
    });
  } catch { /* 审计写入失败不阻断主流程 */ }
}

/**
 * 检查一段文本的内容安全。
 * @returns {{ passed: boolean, degraded: boolean, label: number|null, message: string }}
 */
export async function checkContentSecurity(content, { openid = null, direction = "input", trace_id = null } = {}) {
  const text = String(content || "");
  if (!text.trim()) return { passed: true, degraded: false, label: null, message: "" };
  if (process.env.SEC_CHECK_ENABLED === "0") {
    return { passed: true, degraded: true, label: null, message: "" };
  }
  let res;
  try {
    const r = await app.callFunction({
      name: process.env.SEC_CHECK_FUNCTION || "sec-check",
      data: { content: text, openid, direction, scene: 2, version: 2 }
    });
    res = r?.result ?? r?.Response?.Result ?? r;
  } catch (e) {
    await audit("MSG_SECCHECK_DEGRADED", { direction, trace_id, reason: e?.message || "CALL_FAILED" });
    return { passed: true, degraded: true, label: null, message: "" };
  }
  if (!res || res.degraded || res.ok === false) {
    await audit("MSG_SECCHECK_DEGRADED", { direction, trace_id, reason: res?.message || "DEGRADED" });
    return { passed: true, degraded: true, label: null, message: "" };
  }
  if (!res.passed) {
    await audit("MSG_SECCHECK_BLOCKED", { direction, trace_id, suggest: res.suggest, label: res.label });
    return {
      passed: false,
      degraded: false,
      label: res.label ?? null,
      message: res.message || "内容含有不适宜表述，请重新表述后再试"
    };
  }
  return { passed: true, degraded: false, label: null, message: "" };
}
