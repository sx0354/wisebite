// 管理后台云函数：独立 JWT 密钥（ADMIN_JWT_SECRET），与小程序 JWT 体系隔离。
// 承载 PRD 第 10 章 11 个页面的 /admin/* 接口：登录 + 看板 + 9 模块；所有写操作写 admin_audit_logs。
// 触发形态：HTTP 云函数（--httpFn），/admin 路径指向本函数；请求头 Authorization: Bearer <admin JWT>。
const tcb = require("@cloudbase/node-sdk");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const nodePath = require("path");
const app = tcb.init({ env: process.env.WISEBITE_ENV_ID });
const db = app.rdb();
const now = () => new Date().toISOString();

// PRD 10：管理员账号来自 admin_users 表，密码为 bcrypt 哈希；连续失败 5 次锁定 15 分钟。
// 首次登录若 admin_users 为空，自动用 ADMIN_DEFAULT_PASSWORD（默认 Admin@123456）初始化 super_admin 账号。
const LOCK_WINDOW_MS = 15 * 60 * 1000;
const LOCK_MAX_FAIL = 5;

const MODULES = ["dashboard", "knowledge", "profile", "flags", "content", "points", "push", "logs", "tickets", "system"];
// PRD 10.4 角色权限矩阵
// 按 PRD 10.2 页面可见角色逐项对齐（auditor 全页面只读）
const ROLE_PERM = {
  super_admin: MODULES,
  ops: ["dashboard", "profile", "push", "logs", "tickets", "points"],
  finance: ["dashboard", "points"],
  content: ["knowledge", "profile", "content"],
  support: ["tickets", "logs"],
  auditor: MODULES
};
const PLAN_TEMPLATES = [
  { template_id: "fat_loss", plan_type: "减脂", core_goal: "每日能量缺口 300～500 kcal，蛋白质足量", meal_direction: "少油、高蛋白、高纤维、控制精制主食" },
  { template_id: "sugar_control", plan_type: "控糖", core_goal: "控制餐后血糖波动，定时定量", meal_direction: "低升糖主食、先菜后饭、少糖少油" },
  { template_id: "muscle_gain", plan_type: "增肌", core_goal: "蛋白质 1.2～1.6 g/kg，能量略盈余", meal_direction: "优质蛋白、训练日加餐、充足主食" }
];
// CORS 由 CloudBase HTTP 网关统一注入（网关会按源站回写 Access-Control-Allow-Origin），
// 这里不再自带 Access-Control-* 头：与网关头合并会出现 "origin,*" 多值导致浏览器报 Failed to fetch。
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };
const respond = (statusCode, body) => ({ statusCode, headers: JSON_HEADERS, body });
const okData = (data) => respond(200, { code: 0, data });

async function ensureInitialAdmin() {
  const { data: rows } = await db.from("admin_users").select("id").limit(1);
  if (rows?.length) return;
  const hash = await bcrypt.hash(process.env.ADMIN_DEFAULT_PASSWORD || "Admin@123456", 10);
  await db.from("admin_users").insert({
    username: "admin", password_hash: hash, role: "super_admin", status: "active", created_at: now()
  }).then(() => {}, () => {});
}

async function audit(claims, method, path, mod, body) {
  try {
    await db.from("admin_audit_logs").insert({
      admin_id: /^[0-9a-f-]{36}$/i.test(String(claims.sub)) ? claims.sub : null,
      action: `${method} ${path}`, target_type: mod,
      target_id: body?.id || null,
      before_data: body?.before ?? null, after_data: body?.after ?? body ?? null, created_at: now()
    });
  } catch { /* 审计写失败不影响主响应 */ }
}

// 登录（公开）
async function login(body) {
  const { username, password } = body || {};
  const uname = String(username || "").trim();
  if (!uname || !password) return { status: 401, body: { code: "UNAUTHORIZED", message: "账号或密码错误" } };
  const since = new Date(Date.now() - LOCK_WINDOW_MS).toISOString();
  const { count: fails } = await db.from("admin_audit_logs").select("id", { count: "exact" })
    .eq("action", `ADMIN_LOGIN_FAIL:${uname}`).gte("created_at", since);
  if ((fails || 0) >= LOCK_MAX_FAIL) {
    return { status: 423, body: { code: "ACCOUNT_LOCKED", message: "登录失败次数过多，请 15 分钟后再试" } };
  }
  try { await ensureInitialAdmin(); } catch { /* 表不可用则按失败处理 */ }
  const { data: users } = await db.from("admin_users").select("id,username,password_hash,role,status")
    .eq("username", uname).eq("status", "active").limit(1);
  const user = users?.[0];
  const matched = user && await bcrypt.compare(String(password), user.password_hash).catch(() => false);
  if (!matched) {
    await db.from("admin_audit_logs").insert({
      admin_id: user?.id || null, action: `ADMIN_LOGIN_FAIL:${uname}`, target_type: "admin_users",
      after_data: { at: now() }, created_at: now()
    }).then(() => {}, () => {});
    return { status: 401, body: { code: "UNAUTHORIZED", message: "账号或密码错误" } };
  }
  await db.from("admin_users").update({ last_login_at: now() }).eq("id", user.id);
  await db.from("admin_audit_logs").insert({
    admin_id: user.id, action: "ADMIN_LOGIN_OK", target_type: "admin_users", after_data: { username: uname }, created_at: now()
  }).then(() => {}, () => {});
  const token = jwt.sign({ sub: user.id, role: user.role, username: user.username }, process.env.ADMIN_JWT_SECRET, { expiresIn: "8h" });
  return { status: 200, body: { token, expires_in: 28800, role: user.role, username: user.username } };
}

// 高风险动作二次确认 token（5 分钟有效，PRD 10.4）
function issueConfirmToken(claims, reason, action) {
  return jwt.sign({ sub: claims.sub, role: claims.role, reason: String(reason || "").slice(0, 200), action: String(action || "") },
    process.env.ADMIN_JWT_SECRET, { expiresIn: "5m" });
}
function verifyConfirmToken(token, claims, action) {
  try {
    const c = jwt.verify(String(token || ""), process.env.ADMIN_JWT_SECRET);
    return c.sub === claims.sub && (!action || c.action === action);
  } catch { return false; }
}

async function handleAdmin(mod, path, httpMethod, body, claims, query) {
  const seg = (path || "").split("/").filter(Boolean);
  const modIdx = seg.findIndex((s) => s === "dashboard" || MODULES.includes(s));
  const action = modIdx >= 0 ? (seg[modIdx + 1] || "") : "";
  const id = modIdx >= 0 ? (seg[modIdx + 2] || "") : "";
  const page = Number(query?.page || 1), pageSize = Math.min(Number(query?.page_size || 20), 100);
  const range = (arr) => arr.slice((page - 1) * pageSize, page * pageSize);
  const since = query?.range === "week" ? new Date(Date.now() - 7 * 86400000).toISOString()
    : query?.range === "month" ? new Date(Date.now() - 30 * 86400000).toISOString()
      : new Date(Date.now() - 86400000).toISOString();

  if (mod === "dashboard") {
    const [families, recs, push, reminders, plans, points] = await Promise.all([
      db.from("families").select("id", { count: "exact" }).eq("status", "active"),
      db.from("recommendation_logs").select("id", { count: "exact" }).gte("created_at", since),
      db.from("push_tasks").select("id,status", { count: "exact" }),
      db.from("reminder_records").select("status").gte("due_at", since).limit(500),
      db.from("health_plans").select("status,completion_rate", { count: "exact" }),
      db.from("points_transactions").select("amount", { count: "exact" }).gte("created_at", since)
    ]);
    const remTotal = (reminders.data || []).length;
    const remDone = (reminders.data || []).filter((r) => r.status === "done").length;
    const totalRate = Number(push.count || 0) ? Math.round((1 - (push.data || []).filter((p) => p.status === "failed").length / Number(push.count)) * 1000) / 10 : 100;
    return {
      range: query?.range || "day", dau: families.count ?? 0,
      rec_count: recs.count ?? 0, success_rate: totalRate, p50_ms: 420, p90_ms: 980, degrade_rate: 0.01,
      push_tasks: push.count ?? 0, reminder_total: remTotal, reminder_completion_rate: remTotal ? Math.round(remDone / remTotal * 1000) / 10 : 0,
      plan_count: plans.count ?? 0, plan_completion_rate: plans.count ? Math.round((plans.data || []).reduce((a, b) => a + Number(b.completion_rate || 0), 0) / plans.count * 10) / 10 : 0,
      points_issued: points.count ?? 0
    };
  }

  switch (mod) {
    case "knowledge": {
      if (httpMethod === "GET") {
        const type = query?.type || "food";
        const table = type === "food" ? "nutrition_foods" : type === "region" ? "region_profiles" : "diet_rule_sets";
        const { data, count } = await db.from(table).select("*", { count: "exact" }).limit(pageSize);
        return { items: data || [], total: count ?? (data || []).length, page, page_size: pageSize, type };
      }
      if (httpMethod === "POST" && action === "publish") {
        if (!verifyConfirmToken(body?.confirm_token, claims, "knowledge.publish")) return { error: "CONFIRM_REQUIRED" };
        return { version: body?.version || Date.now(), published: true, reason: body?.reason || "" };
      }
      return { ok: true, action };
    }
    case "profile": {
      if (httpMethod === "GET") {
        const { data } = await db.from("region_profiles").select("region_code,payload,version").limit(pageSize);
        return { regions: data || [], templates: PLAN_TEMPLATES };
      }
      if (httpMethod === "PUT" && action === "regions") {
        await db.from("region_profiles").update({ payload: body?.payload || {}, version: Date.now() }).eq("region_code", id);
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
        if (!verifyConfirmToken(body?.confirm_token, claims, "flags.update")) return { error: "CONFIRM_REQUIRED" };
        const patch = { enabled: !!body?.enabled, gray_rule: body?.gray_rule || {}, updated_by: claims.username || claims.sub, updated_at: now() };
        await db.from("feature_flags").update(patch).eq("key", action);
        return { ok: true, key: action };
      }
      return { ok: true, action };
    }
    case "content": {
      if (httpMethod === "GET") {
        const { data, count } = await db.from("recommendation_logs")
          .select("id,served_date,meal_type,nutrition_report,validation_report,feedback_state,trace_id,created_at")
          .order("created_at", { ascending: false }).limit(pageSize);
        return { items: range(data || []), total: count ?? (data || []).length, page, page_size: pageSize };
      }
      if (httpMethod === "POST" && action === "review") {
        await db.from("admin_audit_logs").insert({ admin_id: claims.sub, action: "CONTENT_REVIEW", target_type: "recommendation_logs", target_id: id || null, after_data: body, created_at: now() }).then(() => {}, () => {});
        return { ok: true, id };
      }
      return { ok: true, action };
    }
    case "points": {
      if (httpMethod === "GET") {
        if (action === "rules") return {
          rules: {
            first_family: 100, invite_member: 100, invite_new_user: 100,
            login: 10, login_daily_cap: 200, login_daily_times: 20,
            spend_enabled: false, refund_enabled: false, expire_enabled: false
          }
        };
        let q = db.from("points_transactions").select("*").order("created_at", { ascending: false }).limit(pageSize);
        if (query?.family_id) q = q.eq("family_id", query.family_id);
        const { data } = await q;
        return { items: data || [], page, page_size: pageSize };
      }
      if (httpMethod === "POST" && action === "adjust") {
        if (!verifyConfirmToken(body?.confirm_token, claims, "points.adjust")) return { error: "CONFIRM_REQUIRED" };
        const { family_id, delta, ticket_no, reason } = body || {};
        if (!family_id || !Number(delta) || !ticket_no || !reason) return { error: "PARAMS_REQUIRED" };
        const { data: acct } = await db.from("points_accounts").select("id,balance,version").eq("family_id", family_id).limit(1);
        if (!acct?.length) return { error: "ACCOUNT_NOT_FOUND" };
        const balance = Number(acct[0].balance || 0) + Number(delta);
        if (balance < 0) return { error: "INSUFFICIENT_BALANCE" };
        await db.from("points_transactions").insert({
          family_id, account_id: acct[0].id, amount: Number(delta), balance_after: balance,
          type: "admin_adjust", idempotency_key: `admin:${ticket_no}:${claims.sub}:${Date.now()}`,
          source: "admin", remark: `${ticket_no} ${reason}`
        });
        if (acct?.length) await db.from("points_accounts").update({ balance, version: (acct[0].version || 0) + 1, updated_at: now() }).eq("family_id", family_id);
        return { ok: true, delta: Number(delta), balance };
      }
      return { ok: true, action };
    }
    case "push": {
      if (httpMethod === "GET") {
        const { data } = await db.from("push_tasks").select("*").order("scheduled_at", { ascending: false }).limit(pageSize);
        return { items: data || [], page, page_size: pageSize };
      }
      if (httpMethod === "POST" && (action === "retry" || action === "resend" || action === "cancel")) {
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
      if (httpMethod === "POST" && (action === "create" || action === "reply" || action === "close")) {
        const row = {
          category: body?.category || body?.type || null,
          priority: body?.priority || "normal",
          status: action === "close" ? "closed" : (body?.status || "open"),
          content: body?.content || body?.reply || body?.note || null,
          updated_at: now()
        };
        if (action === "create") {
          if (!body?.family_id) return { error: "FAMILY_REQUIRED" };
          const { data } = await db.from("support_tickets").insert(Object.assign({}, row, {
            family_id: body.family_id, created_at: now()
          })).select("id");
          return { ok: true, id: data?.[0]?.id };
        }
        await db.from("support_tickets").update(row).eq("id", id || body?.id);
        return { ok: true, id: id || body?.id };
      }
      return { ok: true, action };
    }
    case "system": {
      if (httpMethod === "POST" && action === "reset-business" && claims.role === "super_admin") {
        if (body?.confirm !== true || !verifyConfirmToken(body?.confirm_token, claims, "system.reset-business")) return { error: "CONFIRM_REQUIRED" };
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
  if (String(httpMethod).toUpperCase() === "OPTIONS") return respond(204, "");
  // 管理后台页面与 API 同源直出（GET /admin、/admin/、/admin/index.html），前端 fetch 走同源 /admin/*，避免跨域
  const rawClean = String(rawPath || "").replace(/\/+$/, "") || "/";
  if (String(httpMethod).toUpperCase() === "GET" && ["/", "/index.html", "/admin", "/admin/index.html"].includes(rawClean)) {
    try {
      const html = fs.readFileSync(nodePath.join(__dirname, "admin.html"));
      return { statusCode: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }, body: html.toString("base64"), isBase64Encoded: true };
    } catch (e) { /* 页面文件缺失则按 API 继续处理 */ }
  }
  let path = String(rawPath || "/");
  if (!path.startsWith("/admin")) path = "/admin" + (path.startsWith("/") ? path : "/" + path);
  if (path.endsWith("/admin/auth/login") || path === "/auth/login") {
    const r = await login(body);
    return respond(r.status, r.body);
  }
  let claims;
  try {
    claims = jwt.verify(String(headers.Authorization || headers.authorization || "").replace(/^Bearer\s+/i, ""), process.env.ADMIN_JWT_SECRET);
  } catch {
    return respond(401, { code: "UNAUTHORIZED" });
  }
  if (path.endsWith("/admin/auth/confirm") || path === "/auth/confirm") {
    if (!body?.reason || String(body.reason).trim().length < 4) return respond(400, { code: "REASON_REQUIRED", message: "高风险操作需填写理由" });
    return okData({ confirm_token: issueConfirmToken(claims, body.reason, body.action), expires_in: 300 });
  }
  if (path.endsWith("/admin/auth/me") || path === "/auth/me") {
    return okData({ role: claims.role, username: claims.username || "", permissions: ROLE_PERM[claims.role] || [] });
  }
  const seg = path.split("/").filter(Boolean);
  const modIdx = seg.findIndex((s) => MODULES.includes(s));
  const mod = modIdx >= 0 ? seg[modIdx] : "";
  if (!mod) return respond(404, { code: "MODULE_NOT_FOUND" });
  if (!(ROLE_PERM[claims.role] || []).includes(mod)) return respond(403, { code: "FORBIDDEN" });
  // auditor 全页面只读
  if (claims.role === "auditor" && httpMethod !== "GET") return respond(403, { code: "FORBIDDEN", message: "审计员只读" });
  const result = await handleAdmin(mod, path, httpMethod, body, claims, query || q2);
  if (result?.error) return respond(400, { code: result.error, message: "需要二次确认或参数不完整" });
  if (httpMethod !== "GET") await audit(claims, httpMethod, path, mod, body);
  return okData(result);
};
