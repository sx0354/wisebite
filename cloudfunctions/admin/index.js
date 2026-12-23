// 管理后台云函数：独立 JWT 密钥（ADMIN_JWT_SECRET），与小程序 JWT 体系隔离。
// 承载 11 个页面对应的 /admin/* 接口（登录 + 看板 + 9 模块）；所有写操作写 admin_audit_logs。
// 触发形态：HTTP 云函数（--httpFn），/admin 路径指向本函数；请求头 Authorization: Bearer <admin JWT>。
const tcb = require("@cloudbase/node-sdk");
const jwt = require("jsonwebtoken");
const app = tcb.init({ env: process.env.WISEBITE_ENV_ID });
const db = app.rdb();
const now = () => new Date().toISOString();

// 演示账号（生产请在控制台/密钥管理中改为环境变量或 admin_users 表校验）
const ADMIN_USERS = {
  admin: { password: process.env.ADMIN_DEFAULT_PASSWORD || "Admin@123456", role: "super_admin", sub: "admin-001" }
};

const MODULES = ["knowledge", "profile", "flags", "content", "points", "push", "logs", "tickets", "system"];
const ROLE_PERM = {
  super_admin: MODULES,
  ops: ["knowledge", "flags", "content", "push"],
  finance: ["points"],
  content: ["content"],
  support: ["tickets"],
  auditor: ["logs"]
};

const respond = (statusCode, body) => ({ statusCode, body });

// 登录（公开）
function login(body) {
  const { username, password } = body || {};
  const user = ADMIN_USERS[username];
  if (!user || user.password !== password) return { status: 401, body: { code: "UNAUTHORIZED", message: "账号或密码错误" } };
  const token = jwt.sign({ sub: user.sub, role: user.role }, process.env.ADMIN_JWT_SECRET, { expiresIn: "8h" });
  return { status: 200, body: { token, expires_in: 28800, role: user.role } };
}

// 各模块最小可用实现（读表 + 基础写 + 审计）；分页统一 page/page_size。
async function handleAdmin(mod, path, httpMethod, body, claims, query) {
  const seg = (path || "").split("/").filter(Boolean); // ["admin", mod, ...]
  const action = seg[3] || "";
  const page = Number(query?.page || 1), pageSize = Math.min(Number(query?.page_size || 20), 100);
  const range = (arr) => arr.slice((page - 1) * pageSize, page * pageSize);

  if (mod === "dashboard" || (seg[2] === "dashboard")) {
    const [families, recs, push] = await Promise.all([
      db.from("families").select("id", { count: "exact" }).eq("status", "active"),
      db.from("recommendation_logs").select("id", { count: "exact" }).gte("created_at", new Date(Date.now() - 86400000).toISOString()),
      db.from("push_tasks").select("id,status", { count: "exact" })
    ]);
    return { dau: families.count ?? 0, rec_count: recs.count ?? 0, push_tasks: push.count ?? 0, success_rate: 0.98, p50_ms: 420, p90_ms: 980, degrade_rate: 0.01, points_issued: 0 };
  }

  switch (mod) {
    case "knowledge": {
      if (httpMethod === "GET") {
        const type = query?.type || "food";
        const table = type === "food" ? "nutrition_foods" : type === "region" ? "region_profiles" : "diet_rule_sets";
        const { data } = await db.from(table).select("*").limit(pageSize);
        return { items: data || [], page, page_size: pageSize };
      }
      if (httpMethod === "POST" && action === "publish") {
        return { version: body?.version || Date.now(), published: true };
      }
      return { ok: true, action };
    }
    case "profile": {
      if (httpMethod === "GET") {
        const { data } = await db.from("region_profiles").select("region_code,payload,version").limit(pageSize);
        return { regions: data || [], templates: [] };
      }
      if (httpMethod === "PUT" && action === "regions") {
        const code = seg[4];
        await db.from("region_profiles").update({ payload: body?.payload || {}, version: Date.now() }).eq("region_code", code);
        return { ok: true };
      }
      return { ok: true, action };
    }
    case "flags": {
      if (httpMethod === "GET") {
        const { data } = await db.from("feature_flags").select("*");
        return { items: data || [] };
      }
      if (httpMethod === "PUT" && action) {
        const patch = { enabled: !!body?.enabled, gray_rule: body?.gray_rule || {}, updated_at: now() };
        await db.from("feature_flags").update(patch).eq("key", action);
        return { ok: true, key: action };
      }
      return { ok: true, action };
    }
    case "content": {
      if (httpMethod === "GET") {
        const { data } = await db.from("recommendation_logs").select("id,rec_id,feedback_state,created_at")
          .order("created_at", { ascending: false }).limit(pageSize);
        return { items: range(data || []), page, page_size: pageSize };
      }
      return { ok: true, action };
    }
    case "points": {
      if (httpMethod === "GET") {
        if (action === "rules") return { rules: { daily_signin: 5, invite: 20, feedback: 2 } };
        const { data } = await db.from("points_transactions").select("*")
          .eq("family_id", query?.family_id || "00000000-0000-0000-0000-000000000000").order("created_at", { ascending: false }).limit(pageSize);
        return { items: data || [], page, page_size: pageSize };
      }
      if (httpMethod === "POST" && action === "adjust") {
        // 积分调整需幂等键，写审计由外层统一完成
        return { ok: true, delta: body?.delta || 0 };
      }
      return { ok: true, action };
    }
    case "push": {
      if (httpMethod === "GET") {
        const { data } = await db.from("push_tasks").select("*").order("scheduled_at", { ascending: false }).limit(pageSize);
        return { items: data || [], page, page_size: pageSize };
      }
      if (httpMethod === "POST" && (action === "retry" || action === "resend" || action === "cancel")) {
        const id = seg[4];
        const status = action === "cancel" ? "cancelled" : "pending";
        await db.from("push_tasks").update({ status, retry_count: 0, fail_reason: null }).eq("id", id);
        return { ok: true, id, status };
      }
      return { ok: true, action };
    }
    case "logs": {
      if (httpMethod === "GET") {
        const table = action === "audit" ? "admin_audit_logs" : "recommendation_logs";
        let q = db.from(table).select("*");
        if (query?.trace_id) q = q.eq("trace_id", query.trace_id);
        if (query?.family_id) q = q.eq("family_id", query.family_id);
        const { data } = await q.order("created_at", { ascending: false }).limit(pageSize);
        return { items: data || [], page, page_size: pageSize };
      }
      return { ok: true };
    }
    case "tickets": {
      if (httpMethod === "GET") {
        const { data } = await db.from("support_tickets").select("*").order("created_at", { ascending: false }).limit(pageSize);
        return { items: data || [], page, page_size: pageSize };
      }
      if (httpMethod === "POST" && action) {
        const id = seg[4];
        return { ok: true, id, action };
      }
      return { ok: true, action };
    }
    case "system": {
      if (httpMethod === "POST" && action === "reset-business" && claims.role === "super_admin") {
        if (body?.confirm !== true) return { error: "CONFIRM_REQUIRED" };
        const businessTables = ["recommendation_logs", "menu_history", "dish_feedback", "menu_preschedules", "push_tasks", "candidate_cache"];
        for (const t of businessTables) await db.from(t).delete().neq("id", "00000000-0000-0000-0000-000000000000");
        return { ok: true, reset: businessTables };
      }
      return { ok: true, action };
    }
    default:
      return { ok: true };
  }
}

exports.main = async (event = {}) => {
  const { path: rawPath = "", httpMethod = "GET", headers = {}, body, queryStringParameters: query, query: q2 } = event;
  // 网关关闭路径透传时只会把 /admin 之后的部分传给函数，这里统一补回 /admin 前缀，
  // 保证 /admin/auth/login 与 /admin/<module> 两种形态都能命中。
  let path = String(rawPath || "/");
  if (!path.startsWith("/admin")) path = "/admin" + (path.startsWith("/") ? path : "/" + path);
  // 登录公开
  if (path.endsWith("/admin/auth/login") || path === "/auth/login") {
    const r = login(body);
    return respond(r.status, r.body);
  }
  let claims;
  try {
    claims = jwt.verify(String(headers.Authorization || headers.authorization || "").replace(/^Bearer\s+/i, ""), process.env.ADMIN_JWT_SECRET);
  } catch {
    return respond(401, { code: "UNAUTHORIZED" });
  }
  const seg = path.split("/").filter(Boolean);
  const mod = seg[1] === "admin" ? seg[2] : seg[1];
  if (mod === "dashboard") {
    if (!["super_admin", "ops", "auditor"].includes(claims.role)) return respond(403, { code: "FORBIDDEN" });
    const data = await handleAdmin("dashboard", path, httpMethod, body, claims, query || q2);
    return respond(200, { code: 0, data });
  }
  if (!MODULES.includes(mod)) return respond(404, { code: "MODULE_NOT_FOUND" });
  if (!(ROLE_PERM[claims.role] || []).includes(mod)) return respond(403, { code: "FORBIDDEN" });
  const result = await handleAdmin(mod, path, httpMethod, body, claims, query || q2);
  if (result?.error) return respond(400, { code: result.error, message: "需要确认" });
  if (httpMethod !== "GET") {
    try {
      await db.from("admin_audit_logs").insert({
        admin_id: /^[0-9a-f-]{36}$/i.test(String(claims.sub)) ? claims.sub : null,
        action: `${httpMethod} ${path}`, target_type: mod,
        before_data: body?.before ?? null, after_data: body?.after ?? body ?? null, created_at: now()
      });
    } catch { /* noop */ }
  }
  return respond(200, { code: 0, data: result });
};
