// 数据类接口路由（Express，覆盖 6 个核心接口 + 16 个页面补充接口）
// 统一鉴权：Authorization: Bearer <JWT>，JWT 只含 openid；family_id 由服务端按 openid 查 members 得到，不进 token。
// 所有读写显式带 family_id 过滤，不依赖数据库 RLS。
import { Router } from "express";
import tcb from "@cloudbase/node-sdk";
import { verifyToken } from "./auth.js";
import db, { genCode, localDate, now, uuid } from "./db.js";

const router = Router();
// 只对数据接口验签；Agent 网关路径（/agui、/send-message、/v1/aibot/*）不在此中间件范围
router.use((req, res, next) => {
  const p = String(req.path || "");
  if (p.startsWith("/v1/aibot/") || p === "/agui" || p.startsWith("/send-message") || p.startsWith("/chat/completions")) return next();
  return verifyToken(req, res, next);
});

const buildShoppingList = (dishes, view) => {
  const map = new Map();
  for (const d of dishes ?? []) {
    for (const it of d.ingredients ?? []) {
      const key = view === "category" ? (it.category ?? "other") : d.name;
      const prev = map.get(key) ?? { name: key, amount_g: 0, dishes: [] };
      prev.amount_g += Math.round((it.amount_g ?? 0) * 1.05); // 5% 损耗
      if (!prev.dishes.includes(d.name)) prev.dishes.push(d.name);
      map.set(key, prev);
    }
  }
  return [...map.values()];
};

const ok = (res, data) => res.json({ ok: true, ...data });
const err = (res, code, message, status = 400) => res.status(status).json({ code, message });

// ============ 6 个核心接口 ============

// 1) 家庭 bootstrap（幂等：靠 members.openid 唯一约束）
router.post("/v1/family/bootstrap", async (req, res) => {
  const { openid } = req.auth;
  const { data } = await db.from("members").select("family_id").eq("openid", openid).limit(1);
  if (data?.length) return ok(res, { family_id: data[0].family_id, existed: true });
  const family_code = "JT" + genCode(6);
  const { data: boot, error } = await db.rpc("bootstrap_family", { p_openid: openid, p_family_code: family_code });
  if (error) return err(res, "BOOTSTRAP_FAILED", error.message, 500);
  const family_id = boot?.family_id || boot;
  if (!family_id) return err(res, "BOOTSTRAP_FAILED", "创建家庭失败，请重试", 500);
  return ok(res, { family_id, existed: false });
});

// 2) 菜单查询
router.get("/v1/menu/:menu_id", async (req, res) => {
  const { family_id } = req.auth;
  const { data, error } = await db.from("recommendation_logs")
    .select("id,rec_id,served_date,meal_type,dishes,nutrition_summary,validation_report,created_at")
    .eq("family_id", family_id).eq("rec_id", req.params.menu_id).limit(1);
  if (error) return err(res, "DB_ERROR", error.message, 500);
  if (!data?.length) return err(res, "MENU_NOT_FOUND", "菜单不存在", 404);
  return res.json(data[0]);
});

// 3) 食材清单双视图
router.get("/v1/menu/:menu_id/shopping-list", async (req, res) => {
  const { family_id } = req.auth;
  const view = req.query.view === "category" ? "category" : "dish";
  const { data } = await db.from("recommendation_logs")
    .select("dishes,shopping_checks").eq("family_id", family_id).eq("rec_id", req.params.menu_id).limit(1);
  if (!data?.length) return err(res, "MENU_NOT_FOUND", "菜单不存在", 404);
  return res.json({
    menu_id: req.params.menu_id, view,
    items: buildShoppingList(data[0].dishes, view),
    checks: data[0].shopping_checks ?? {}, version: "1.0"
  });
});

// 4) 勾选同步（幂等，写 shopping_checks jsonb 字段）
router.post("/v1/menu/:menu_id/shopping-list/check", async (req, res) => {
  const { family_id } = req.auth;
  const item_key = String(req.body.item_key || "");
  const checked = !!req.body.checked;
  if (!item_key) return err(res, "INVALID_ITEM_KEY", "item_key 必填");
  let table = "recommendation_logs", pk = "rec_id", prev = {};
  const live = await db.from("recommendation_logs")
    .select("rec_id,shopping_checks").eq("family_id", family_id).eq("rec_id", req.params.menu_id).limit(1);
  if (live.data?.length) {
    prev = live.data[0].shopping_checks ?? {};
  } else {
    const pre = await db.from("menu_preschedules")
      .select("id,shopping_checks").eq("family_id", family_id).eq("id", req.params.menu_id).limit(1);
    if (!pre.data?.length) return err(res, "MENU_NOT_FOUND", "菜单不存在", 404);
    table = "menu_preschedules"; pk = "id"; prev = pre.data[0].shopping_checks ?? {};
  }
  const merged = { ...prev, [item_key]: checked };
  await db.from(table).update({ shopping_checks: merged, updated_at: now() })
    .eq("family_id", family_id).eq(pk, req.params.menu_id);
  return ok(res, { menu_id: req.params.menu_id, item_key, checked });
});

// 5) 明日计划
router.get("/v1/plan/tomorrow", async (req, res) => {
  const { family_id } = req.auth;
  const serve_date = req.query.date || localDate(1);
  const { data } = await db.from("menu_preschedules")
    .select("id,serve_date,meal_type,dishes,status,change_flag")
    .eq("family_id", family_id).eq("serve_date", serve_date).order("meal_type");
  res.json({ serve_date, status: data?.length ? "confirmed" : "empty", menus: data ?? [] });
});

// 6) 外卖占位（开关默认关闭）
router.get("/v1/takeout/search", async (req, res) => {
  const { family_id } = req.auth;
  const { data: flag } = await db.from("feature_flags").select("enabled").eq("key", "takeout_search").limit(1);
  if (!flag?.[0]?.enabled) return err(res, "FEATURE_DISABLED", "功能未开放", 404);
  const { data } = await db.from("takeout_recommendations")
    .select("items").eq("family_id", family_id).order("created_at", { ascending: false }).limit(1);
  res.json({ items: data?.[0]?.items ?? [], status: "ok" });
});

// ============ 家庭档案 16 个补充接口 ============

// 家庭档案聚合
router.get("/v1/profile/family", async (req, res) => {
  const { family_id } = req.auth;
  const [family, members, rules, regions] = await Promise.all([
    db.from("families").select("id,family_name,member_limit,settings").eq("id", family_id).limit(1),
    db.from("members").select("id,alias,role,profile_visible,gender,birth_year,height_cm,weight_kg,native_place,staple_pref").eq("family_id", family_id).is("deleted_at", null),
    db.from("diet_rule_sets").select("version,hard_check_items").eq("family_id", family_id).order("version", { ascending: false }).limit(1),
    db.from("region_profiles").select("region_code,payload,version")
  ]);
  if (!family.data?.length) return err(res, "PROFILE_NOT_FOUND", "家庭不存在", 404);
  const regionCode = members.data?.find((m) => m.region_code)?.region_code;
  res.json({
    family: family.data[0], members: members.data ?? [],
    rules: { version: rules.data?.[0]?.version ?? 1, hard_check_items: rules.data?.[0]?.hard_check_items ?? [] },
    region: regionCode ? (regions.data ?? []).find((r) => r.region_code === regionCode) || null : null
  });
});

router.put("/v1/profile/member/:member_id", async (req, res) => {
  const { family_id } = req.auth;
  const allowed = ["alias", "gender", "birth_year", "height_cm", "weight_kg", "native_place", "staple_pref", "profile_visible"];
  const patch = {};
  for (const k of allowed) if (req.body[k] !== undefined) patch[k] = req.body[k];
  patch.updated_at = now();
  const { error } = await db.from("members").update(patch).eq("family_id", family_id).eq("id", req.params.member_id);
  if (error) return err(res, "DB_ERROR", error.message, 500);
  ok(res, { profile_version: Date.now() });
});

router.post("/v1/profile/correct", async (req, res) => {
  const { family_id } = req.auth;
  const { fact_id, correction } = req.body || {};
  if (!fact_id) return err(res, "INVALID_FACT", "fact_id 必填");
  await db.from("health_facts").insert({
    family_id, member_id: req.body.member_id || null, fact_type: "correction", fact_key: "correction",
    fact_value: { correction }, supersedes_id: fact_id, source: "user_correction", version: 1, confidence: 1
  });
  ok(res, { fact_id, version: Date.now() });
});

// 跟进中心
router.get("/v1/followups", async (req, res) => {
  const { family_id } = req.auth;
  const { data } = await db.from("follow_up_tasks").select("id,task_type,due_at,status,health_fact_id").eq("family_id", family_id).order("due_at");
  res.json({ items: data ?? [] });
});
router.post("/v1/followups/:id/respond", async (req, res) => {
  const { family_id } = req.auth;
  const result = req.body.result === "skip" ? "skipped" : "done";
  const { error } = await db.from("follow_up_tasks").update({ status: result }).eq("family_id", family_id).eq("id", req.params.id);
  if (error) return err(res, "DB_ERROR", error.message, 500);
  ok(res, { status: result });
});

// 提醒中心
router.get("/v1/reminders", async (req, res) => {
  const { family_id } = req.auth;
  const { data } = await db.from("reminders").select("id,task_type,title,cycle,time_points,next_due_at,status,member_id")
    .eq("family_id", family_id).eq("status", "active").order("next_due_at");
  res.json({ items: data ?? [] });
});
router.post("/v1/reminders", async (req, res) => {
  const { family_id } = req.auth;
  const { task_type, member_id, cycle = "daily", time_points = ["08:00"], dose_note, escalation } = req.body || {};
  if (!task_type || !member_id) return err(res, "INVALID_PARAMS", "task_type 与 member_id 必填");
  const [hh, mm] = String(time_points[0] || "08:00").split(":").map(Number);
  const next = new Date(); next.setHours(hh || 8, mm || 0, 0, 0);
  if (next <= new Date()) next.setDate(next.getDate() + 1);
  const { data, error } = await db.from("reminders").insert({
    family_id, member_id, task_type, cycle, time_points, dose_note: dose_note || null,
    escalation: escalation || {}, next_due_at: next.toISOString(), status: "active"
  }).select("id,next_due_at");
  if (error) return err(res, "DB_ERROR", error.message, 500);
  ok(res, { task_id: data?.[0]?.id, next_due_at: data?.[0]?.next_due_at, status: "active" });
});
router.post("/v1/reminders/:id/record", async (req, res) => {
  const { family_id } = req.auth;
  const result = req.body.result === "missed" ? "missed" : "done";
  const row = (await db.from("reminders").select("member_id").eq("family_id", family_id).eq("id", req.params.id).limit(1)).data?.[0];
  if (!row) return err(res, "REMINDER_NOT_FOUND", "提醒不存在", 404);
  await db.from("reminder_records").insert({
    family_id, member_id: row.member_id, reminder_id: req.params.id, due_at: now(),
    status: result, completed_at: result === "done" ? now() : null
  });
  ok(res, { fact_id: null });
});

// 推送设置
router.get("/v1/push-settings", async (req, res) => {
  const { family_id } = req.auth;
  const { data } = await db.from("push_subscriptions")
    .select("template_id,subscribed_count,last_subscribed_at,status").eq("family_id", family_id).eq("status", "active").limit(1);
  res.json({
    enabled: !!data?.length, push_time: "21:30", items: data ?? [],
    template_id: process.env.SUBSCRIBE_TEMPLATE_ID || null
  });
});
// 授权上报：一次性订阅「一次授权=一条额度」。前端每次 wx.requestSubscribeMessage
// 返回 accept 时调用本接口，把额度 +1 记账到 subscribed_count；scheduler 每下发一条 -1。
router.post("/v1/push-subscribe", async (req, res) => {
  const { family_id, openid } = req.auth;
  const tid = process.env.SUBSCRIBE_TEMPLATE_ID || null;
  const accepted = req.body?.accepted !== false;
  if (!tid) return res.status(500).json({ code: "NO_TEMPLATE", message: "订阅模板未配置" });
  if (!accepted) return ok(res, { ok: true, credited: 0 });
  const { data: exist } = await db.from("push_subscriptions")
    .select("id,subscribed_count").eq("family_id", family_id).eq("openid", openid).eq("template_id", tid).limit(1);
  let count = 1;
  if (exist?.length) {
    count = (exist[0].subscribed_count || 0) + 1;
    await db.from("push_subscriptions").update({ subscribed_count: count, last_subscribed_at: now(), status: "active", updated_at: now() }).eq("id", exist[0].id);
  } else {
    await db.from("push_subscriptions").insert({
      family_id, openid, template_id: tid, subscribed_count: 1,
      last_subscribed_at: now(), status: "active", created_at: now(), updated_at: now()
    });
  }
  ok(res, { ok: true, credited: 1, subscribed_count: count });
});
router.put("/v1/push-settings", async (req, res) => {
  const { family_id } = req.auth;
  const { openid } = req.auth;
  const enabled = req.body.enabled !== false;
  if (!enabled) {
    await db.from("push_subscriptions").update({ status: "inactive", updated_at: now() }).eq("family_id", family_id).eq("openid", openid);
  }
  ok(res, { push_time: req.body.push_time || "21:30" });
});

// 家庭管理（邀请/加入/审批）
router.post("/v1/family/invite", async (req, res) => {
  const { family_id } = req.auth;
  const qr_token = "QR" + genCode(10);
  const expire_at = new Date(Date.now() + 7 * 86400000).toISOString();
  await db.from("families").update({ invite_qr_token: qr_token, qr_expire_at: expire_at, updated_at: now() }).eq("id", family_id);
  ok(res, { qr_token, expire_at });
});
router.post("/v1/family/join", async (req, res) => {
  const { openid } = req.auth;
  const { family_code, qr_token } = req.body || {};
  if (!family_code && !qr_token) return err(res, "INVALID_PARAMS", "family_code 或 qr_token 必填");
  let query = db.from("families").select("id,member_limit,status");
  query = family_code ? query.eq("family_code", family_code) : query.eq("invite_qr_token", qr_token);
  const family = (await query.limit(1)).data?.[0];
  if (!family) return err(res, "INVITE_EXPIRED", "邀请无效或已过期", 404);
  const count = (await db.from("members").select("id", { count: "exact" }).eq("family_id", family.id).is("deleted_at", null)).count ?? 0;
  if (count >= family.member_limit) return err(res, "FAMILY_FULL", "家庭人数已满", 403);
  const { data, error } = await db.from("join_requests").insert({
    family_id: family.id, applicant_openid: openid, join_method: qr_token ? "qr" : "code", status: "pending"
  }).select("id");
  if (error) return err(res, "DB_ERROR", error.message, 500);
  ok(res, { request_id: data?.[0]?.id, status: "pending" });
});
router.post("/v1/family/approve", async (req, res) => {
  const { family_id } = req.auth;
  const { request_id, approve } = req.body || {};
  if (approve) {
    const reqRow = (await db.from("join_requests").select("applicant_openid").eq("family_id", family_id).eq("id", request_id).limit(1)).data?.[0];
    if (reqRow) {
      await db.from("members").insert({ family_id, openid: reqRow.applicant_openid, role: "member", status: "active" });
    }
  }
  await db.from("join_requests").update({ status: approve ? "approved" : "rejected", decided_at: now() }).eq("family_id", family_id).eq("id", request_id);
  ok(res, { ok: true });
});

// 设置/隐私
router.get("/v1/settings/privacy", async (req, res) => {
  const { family_id } = req.auth;
  const { data } = await db.from("members").select("profile_visible").eq("family_id", family_id).limit(1);
  res.json({ profile_visible: data?.[0]?.profile_visible ?? true, consent_version: "1.0", consent_at: null });
});
router.put("/v1/settings/privacy", async (req, res) => {
  const { family_id } = req.auth;
  const patch = { updated_at: now() };
  if (req.body.profile_visible !== undefined) patch.profile_visible = req.body.profile_visible;
  await db.from("members").update(patch).eq("family_id", family_id);
  ok(res, { consent_version: "1.0" });
});
router.delete("/v1/settings/account", async (req, res) => {
  if (req.body?.confirm !== true) return err(res, "CONFIRM_REQUIRED", "需 confirm:true");
  const effective = new Date(Date.now() + 86400000).toISOString();
  ok(res, { effective_at: effective });
});

export default router;
