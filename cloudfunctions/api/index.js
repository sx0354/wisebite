// 数据接口代理云函数：小程序通过 wx.cloud.callFunction('api') 调用 /v1/* 数据接口，
// 无需配置 request 合法域名。鉴权同 agent-runtime：JWT 只含 openid，family_id 服务端解析。
// 这里直接实现核心数据接口（与 agent-runtime/routes.js 同口径），避免跨函数调用链。
const tcb = require("@cloudbase/node-sdk");
const jwt = require("jsonwebtoken");
const app = tcb.init({ env: process.env.WISEBITE_ENV_ID });
const db = app.rdb();
const now = () => new Date().toISOString();
const localDate = (offset = 0) => {
  const d = new Date(Date.now() + offset * 86400000 - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
};
const genCode = (n = 6) => Math.random().toString(36).slice(2, 2 + n).toUpperCase();
const R = (statusCode, body) => ({ statusCode, body });

function auth(token) {
  let claims;
  try { claims = jwt.verify(String(token || "").replace(/^Bearer\s+/i, ""), process.env.WISEBITE_JWT_SECRET); }
  catch { return null; }
  return claims?.openid ? claims : null;
}

const buildShoppingList = (dishes, view) => {
  const map = new Map();
  for (const d of dishes || []) for (const it of d.ingredients || []) {
    const key = view === "category" ? (it.category || "other") : d.name;
    const prev = map.get(key) || { name: key, amount_g: 0, dishes: [] };
    prev.amount_g += Math.round((it.amount_g || 0) * 1.05);
    if (!prev.dishes.includes(d.name)) prev.dishes.push(d.name);
    map.set(key, prev);
  }
  return [...map.values()];
};

async function route(path, method, body, query, openid) {
  const { data: mrow } = await db.from("members").select("family_id,id,role").eq("openid", openid).limit(1);
  const family_id = mrow?.[0]?.family_id;

  // bootstrap 允许家庭尚未初始化（首次登录）；仅由首启页「创建家庭」按钮触发
  if (path === "/v1/family/bootstrap" && method === "POST") {
    const { data: exist } = await db.from("members").select("family_id").eq("openid", openid).limit(1);
    if (exist?.length) {
      const { data: f } = await db.from("families").select("family_code").eq("id", exist[0].family_id).limit(1);
      return { family_id: exist[0].family_id, family_code: f?.[0]?.family_code || null, existed: true };
    }
    const { data: boot, error } = await db.rpc("bootstrap_family", { p_openid: openid, p_family_code: "JT" + genCode(6) });
    if (error) throw Object.assign(new Error(error.message), { code: "BOOTSTRAP_FAILED", status: 500 });
    const fid = boot?.family_id || boot;
    if (!fid) throw Object.assign(new Error("创建家庭失败，请重试"), { code: "BOOTSTRAP_FAILED", status: 500 });
    const { data: nf } = await db.from("families").select("family_code").eq("id", fid).limit(1);
    return { family_id: fid, family_code: nf?.[0]?.family_code || null, existed: false };
  }
  if (!family_id) throw Object.assign(new Error("家庭尚未初始化"), { code: "FORBIDDEN", status: 403 });

  // 菜单详情
  let m = path.match(/^\/v1\/menu\/([^/]+)$/);
  if (m && method === "GET") {
    const { data } = await db.from("recommendation_logs").select("id,rec_id,served_date,meal_type,dishes,nutrition_summary,validation_report,created_at")
      .eq("family_id", family_id).eq("rec_id", m[1]).limit(1);
    if (!data?.length) throw Object.assign(new Error("菜单不存在"), { code: "MENU_NOT_FOUND", status: 404 });
    return data[0];
  }
  // 食材清单
  m = path.match(/^\/v1\/menu\/([^/]+)\/shopping-list$/);
  if (m && method === "GET") {
    const view = query?.view === "category" ? "category" : "dish";
    const { data } = await db.from("recommendation_logs").select("dishes,shopping_checks").eq("family_id", family_id).eq("rec_id", m[1]).limit(1);
    if (!data?.length) throw Object.assign(new Error("菜单不存在"), { code: "MENU_NOT_FOUND", status: 404 });
    return { menu_id: m[1], view, items: buildShoppingList(data[0].dishes, view), checks: data[0].shopping_checks || {}, version: "1.0" };
  }
  // 勾选同步
  m = path.match(/^\/v1\/menu\/([^/]+)\/shopping-list\/check$/);
  if (m && method === "POST") {
    const item_key = String(body?.item_key || ""); const checked = !!body?.checked;
    if (!item_key) throw Object.assign(new Error("item_key 必填"), { code: "INVALID_ITEM_KEY", status: 400 });
    let table = "recommendation_logs", pk = "rec_id", prev = {};
    const live = await db.from("recommendation_logs").select("shopping_checks").eq("family_id", family_id).eq("rec_id", m[1]).limit(1);
    if (live.data?.length) prev = live.data[0].shopping_checks || {};
    else {
      const pre = await db.from("menu_preschedules").select("shopping_checks").eq("family_id", family_id).eq("id", m[1]).limit(1);
      if (!pre.data?.length) throw Object.assign(new Error("菜单不存在"), { code: "MENU_NOT_FOUND", status: 404 });
      table = "menu_preschedules"; pk = "id"; prev = pre.data[0].shopping_checks || {};
    }
    await db.from(table).update({ shopping_checks: { ...prev, [item_key]: checked }, updated_at: now() }).eq("family_id", family_id).eq(pk, m[1]);
    return { ok: true, menu_id: m[1], item_key, checked };
  }
  // 明日计划
  if (path === "/v1/plan/tomorrow" && method === "GET") {
    const serve_date = query?.date || localDate(1);
    const { data } = await db.from("menu_preschedules").select("id,serve_date,meal_type,dishes,status,change_flag")
      .eq("family_id", family_id).eq("serve_date", serve_date).order("meal_type");
    return { serve_date, status: data?.length ? "confirmed" : "empty", menus: data || [] };
  }
  // 外卖占位
  if (path === "/v1/takeout/search" && method === "GET") {
    const { data: flag } = await db.from("feature_flags").select("enabled").eq("key", "takeout_search").limit(1);
    if (!flag?.[0]?.enabled) throw Object.assign(new Error("功能未开放"), { code: "FEATURE_DISABLED", status: 404 });
    const { data } = await db.from("takeout_recommendations").select("items").eq("family_id", family_id).order("created_at", { ascending: false }).limit(1);
    return { items: data?.[0]?.items || [], status: "ok" };
  }
  // 成员档案更新（建档 / 身体信息采集，与 agent-runtime/routes.js 同口径）
  m = path.match(/^\/v1\/profile\/member\/([^/]+)$/);
  if (m && method === "PUT") {
    const allowed = ["alias", "gender", "birth_year", "height_cm", "weight_kg", "native_place", "staple_pref", "profile_visible"];
    const patch = { updated_at: now() };
    for (const k of allowed) if (body && body[k] !== undefined) patch[k] = body[k];
    const { error } = await db.from("members").update(patch).eq("family_id", family_id).eq("id", m[1]);
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return { ok: true, profile_version: Date.now() };
  }
  // 近 N 天菜谱记录（记录页「过去一周的菜谱」直查，默认 7 天）
  if (path === "/v1/menus" && method === "GET") {
    const days = Math.min(31, Math.max(1, parseInt(query?.days, 10) || 7));
    const from = localDate(-(days - 1));
    const { data, error } = await db.from("recommendation_logs")
      .select("rec_id,served_date,meal_type,dishes,nutrition_summary,created_at")
      .eq("family_id", family_id).gte("served_date", from)
      .order("served_date", { ascending: false }).limit(60);
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return { days, from_date: from, items: data || [] };
  }
  // 家庭档案
  if (path === "/v1/profile/family" && method === "GET") {
    const [family, members, rules, regions] = await Promise.all([
      db.from("families").select("id,family_code,family_name,member_limit,settings").eq("id", family_id).limit(1),
      db.from("members").select("id,alias,role,profile_visible,gender,birth_year,height_cm,weight_kg,native_place,staple_pref").eq("family_id", family_id).is("deleted_at", null),
      db.from("diet_rule_sets").select("version,hard_check_items").eq("family_id", family_id).order("version", { ascending: false }).limit(1),
      db.from("region_profiles").select("region_code,payload,version")
    ]);
    const regionCode = members.data?.find((x) => x.region_code)?.region_code;
    return { family: family.data?.[0] || null, members: members.data || [], rules: { version: rules.data?.[0]?.version || 1, hard_check_items: rules.data?.[0]?.hard_check_items || [] }, region: regionCode ? (regions.data || []).find((x) => x.region_code === regionCode) || null : null };
  }
  // 跟进
  if (path === "/v1/followups" && method === "GET") {
    const { data } = await db.from("follow_up_tasks").select("id,task_type,due_at,status,health_fact_id").eq("family_id", family_id).order("due_at");
    return { items: data || [] };
  }
  m = path.match(/^\/v1\/followups\/([^/]+)\/respond$/);
  if (m && method === "POST") {
    const status = body?.result === "skip" ? "skipped" : "done";
    await db.from("follow_up_tasks").update({ status }).eq("family_id", family_id).eq("id", m[1]);
    return { ok: true, status };
  }
  // 提醒
  if (path === "/v1/reminders" && method === "GET") {
    const { data } = await db.from("reminders").select("id,task_type,title,cycle,time_points,next_due_at,status,member_id").eq("family_id", family_id).eq("status", "active").order("next_due_at");
    return { items: data || [] };
  }
  if (path === "/v1/reminders" && method === "POST") {
    const { task_type, member_id, cycle = "daily", time_points = ["08:00"], dose_note } = body || {};
    if (!task_type || !member_id) throw Object.assign(new Error("参数缺失"), { code: "INVALID_PARAMS", status: 400 });
    const [hh, mm] = String(time_points[0] || "08:00").split(":").map(Number);
    const next = new Date(); next.setHours(hh || 8, mm || 0, 0, 0);
    if (next <= new Date()) next.setDate(next.getDate() + 1);
    const { data, error } = await db.from("reminders").insert({ family_id, member_id, task_type, cycle, time_points, dose_note: dose_note || null, next_due_at: next.toISOString(), status: "active" }).select("id,next_due_at");
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return { ok: true, task_id: data?.[0]?.id, next_due_at: data?.[0]?.next_due_at, status: "active" };
  }
  m = path.match(/^\/v1\/reminders\/([^/]+)\/record$/);
  if (m && method === "POST") {
    const result = body?.result === "missed" ? "missed" : "done";
    const row = (await db.from("reminders").select("member_id").eq("family_id", family_id).eq("id", m[1]).limit(1)).data?.[0];
    if (!row) throw Object.assign(new Error("提醒不存在"), { code: "REMINDER_NOT_FOUND", status: 404 });
    await db.from("reminder_records").insert({ family_id, member_id: row.member_id, reminder_id: m[1], due_at: now(), status: result, completed_at: result === "done" ? now() : null });
    return { ok: true, fact_id: null };
  }
  // 推送设置
  if (path === "/v1/push-settings" && method === "GET") {
    const { data } = await db.from("push_subscriptions").select("template_id,subscribed_count,last_subscribed_at,status").eq("family_id", family_id).eq("status", "active").limit(1);
    return { enabled: !!data?.length, push_time: "21:30", items: data || [], template_id: process.env.SUBSCRIBE_TEMPLATE_ID || null };
  }
  // 授权上报：一次性订阅「一次授权=一条额度」。前端每次 wx.requestSubscribeMessage
  // 返回 accept 时调用本接口，把额度 +1 记账到 subscribed_count；scheduler 每下发一条 -1。
  // 这样用户勾选「总是保持以上选择」后，日常点击中静默授权即可持续累积「天天收到」的额度。
  if (path === "/v1/push-subscribe" && method === "POST") {
    const tid = process.env.SUBSCRIBE_TEMPLATE_ID || null;
    const accepted = body?.accepted !== false; // 默认视为 accept
    if (!tid) throw Object.assign(new Error("订阅模板未配置"), { code: "NO_TEMPLATE", status: 500 });
    if (!accepted) return { ok: true, credited: 0, subscribed_count: 0 };
    const { data: exist } = await db.from("push_subscriptions")
      .select("id,subscribed_count").eq("family_id", family_id).eq("openid", openid).eq("template_id", tid).limit(1);
    let count = 1;
    if (exist?.length) {
      count = (exist[0].subscribed_count || 0) + 1;
      await db.from("push_subscriptions").update({ subscribed_count: count, last_subscribed_at: now(), status: "active", updated_at: now() })
        .eq("id", exist[0].id);
    } else {
      await db.from("push_subscriptions").insert({
        family_id, openid, member_id: mrow?.[0]?.id || null, template_id: tid,
        subscribed_count: 1, last_subscribed_at: now(), status: "active", created_at: now(), updated_at: now()
      });
    }
    return { ok: true, credited: 1, subscribed_count: count };
  }
  if (path === "/v1/push-settings" && method === "PUT") {
    if (body?.enabled === false) await db.from("push_subscriptions").update({ status: "inactive", updated_at: now() }).eq("family_id", family_id).eq("openid", openid);
    // 兼容旧前端：若在开关时带 accepted 且授权成功，也一并累加额度（正常路径走 /v1/push-subscribe）
    if (body?.enabled !== false && body?.accepted === true) {
      const tid = process.env.SUBSCRIBE_TEMPLATE_ID || null;
      if (tid) {
        const { data: exist } = await db.from("push_subscriptions")
          .select("id,subscribed_count").eq("family_id", family_id).eq("openid", openid).eq("template_id", tid).limit(1);
        if (exist?.length) await db.from("push_subscriptions").update({ subscribed_count: (exist[0].subscribed_count || 0) + 1, last_subscribed_at: now(), status: "active", updated_at: now() }).eq("id", exist[0].id);
        else await db.from("push_subscriptions").insert({ family_id, openid, member_id: mrow?.[0]?.id || null, template_id: tid, subscribed_count: 1, last_subscribed_at: now(), status: "active", created_at: now(), updated_at: now() });
      }
    }
    return { ok: true, push_time: body?.push_time || "21:30" };
  }
  // 家庭管理
  if (path === "/v1/family/invite" && method === "POST") {
    const qr_token = "QR" + genCode(10); const expire_at = new Date(Date.now() + 7 * 86400000).toISOString();
    await db.from("families").update({ invite_qr_token: qr_token, qr_expire_at: expire_at, updated_at: now() }).eq("id", family_id);
    return { ok: true, qr_token, expire_at };
  }
  if (path === "/v1/family/join" && method === "POST") {
    const { family_code, qr_token } = body || {};
    if (!family_code && !qr_token) throw Object.assign(new Error("参数缺失"), { code: "INVALID_PARAMS", status: 400 });
    let q = db.from("families").select("id,member_limit,status");
    q = family_code ? q.eq("family_code", family_code) : q.eq("invite_qr_token", qr_token);
    const family = (await q.limit(1)).data?.[0];
    if (!family) throw Object.assign(new Error("邀请无效"), { code: "INVITE_EXPIRED", status: 404 });
    const count = (await db.from("members").select("id", { count: "exact" }).eq("family_id", family.id).is("deleted_at", null)).count || 0;
    if (count >= family.member_limit) throw Object.assign(new Error("家庭已满"), { code: "FAMILY_FULL", status: 403 });
    const { data } = await db.from("join_requests").insert({ family_id: family.id, applicant_openid: openid, join_method: qr_token ? "qr" : "code", status: "pending" }).select("id");
    return { ok: true, request_id: data?.[0]?.id, status: "pending" };
  }
  if (path === "/v1/family/approve" && method === "POST") {
    const { request_id, approve } = body || {};
    if (approve) {
      const row = (await db.from("join_requests").select("applicant_openid").eq("family_id", family_id).eq("id", request_id).limit(1)).data?.[0];
      if (row) await db.from("members").insert({ family_id, openid: row.applicant_openid, role: "member", status: "active" });
    }
    await db.from("join_requests").update({ status: approve ? "approved" : "rejected", decided_at: now() }).eq("family_id", family_id).eq("id", request_id);
    return { ok: true };
  }
  // 待审批加入申请（家庭页展示，管理员同意/拒绝）
  if (path === "/v1/family/join-requests" && method === "GET") {
    const { data, error } = await db.from("join_requests")
      .select("id,join_method,status,created_at")
      .eq("family_id", family_id).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(20);
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return { items: data || [] };
  }
  // 隐私设置
  if (path === "/v1/settings/privacy" && method === "GET") {
    const { data } = await db.from("members").select("profile_visible").eq("family_id", family_id).limit(1);
    return { profile_visible: data?.[0]?.profile_visible ?? true, consent_version: "1.0", consent_at: null };
  }
  if (path === "/v1/settings/privacy" && method === "PUT") {
    const patch = { updated_at: now() };
    if (body?.profile_visible !== undefined) patch.profile_visible = body.profile_visible;
    await db.from("members").update(patch).eq("family_id", family_id);
    return { ok: true, consent_version: "1.0" };
  }
  if (path === "/v1/settings/account" && method === "DELETE") {
    if (body?.confirm !== true) throw Object.assign(new Error("需 confirm:true"), { code: "CONFIRM_REQUIRED", status: 400 });
    return { ok: true, effective_at: new Date(Date.now() + 86400000).toISOString() };
  }
  throw Object.assign(new Error("接口不存在"), { code: "NOT_FOUND", status: 404 });
}

exports.main = async (event = {}) => {
  const { path: rawPath = "/", method = "GET", body = {}, query = {}, token } = event;
  const claims = auth(token);
  if (!claims) return R(401, { code: "UNAUTHORIZED", message: "登录已过期，请重新进入小程序" });
  try {
    // 兼容 request() 把查询串拼在 path 后的调用方式：/v1/menus?days=7
    const raw = String(rawPath || "/");
    const qi = raw.indexOf("?");
    const path = qi >= 0 ? raw.slice(0, qi) : raw;
    const mergedQuery = Object.assign({}, query || {});
    if (qi >= 0) {
      for (const kv of raw.slice(qi + 1).split("&")) {
        if (!kv) continue;
        const [k, v = ""] = kv.split("=");
        try { mergedQuery[decodeURIComponent(k)] = decodeURIComponent(v); } catch { mergedQuery[k] = v; }
      }
    }
    const data = await route(path, method, body, mergedQuery, claims.openid);
    return { statusCode: 200, body: data };
  } catch (e) {
    return R(e.status || 500, { code: e.code || "INTERNAL_ERROR", message: e.message });
  }
};
