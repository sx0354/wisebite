// 数据类接口路由（Express，覆盖 6 个核心接口 + 16 个页面补充接口）
// 统一鉴权：Authorization: Bearer <JWT>，JWT 只含 openid；family_id 由服务端按 openid 查 members 得到，不进 token。
// 所有读写显式带 family_id 过滤，不依赖数据库 RLS。
import { Router } from "express";
import tcb from "@cloudbase/node-sdk";
import { verifyToken } from "./auth.js";
import db, { genCode, localDate, now, uuid } from "./db.js";
import { buildShoppingList } from "./shopping.js";
import { PLAN_TEMPLATES, PLAN_MILESTONES } from "./plans.js";
import * as points from "./points.js";
import { checkContentSecurity } from "./security.js";
import https from "https";

const router = Router();

async function safeOrNull(text, openid) {
  const r = await checkContentSecurity(text, { openid, direction: "input" });
  return r.passed ? null : r.message;
}
// 只对数据接口验签；Agent 网关路径（/agui、/send-message、/v1/aibot/*）不在此中间件范围
router.use((req, res, next) => {
  const p = String(req.path || "");
  if (p.startsWith("/v1/aibot/") || p === "/agui" || p.startsWith("/send-message") || p.startsWith("/chat/completions")) return next();
  return verifyToken(req, res, next);
});

const ok = (res, data) => res.json({ ok: true, ...data });
// 菜单读取只做字段兜底：不改写、不补任何预设菜品/辅料/固定做法，内容完全来自出餐时模型实时生成并落库的数据
function enrichDishesForRead(dishes) {
  return (dishes || []).map((d) => ({
    ...d,
    ingredients: Array.isArray(d.ingredients) ? d.ingredients : [],
    steps: Array.isArray(d.steps) ? d.steps : [],
    description: d.description || "",
    video_message: d.video_url ? null : "暂无匹配视频"
  }));
}
const err = (res, code, message, status = 400) => res.status(status).json({ code, message });
// PRD 4.2/6.1：JT- + 6 位无歧义字符（去除 I/O/0/1）
const FAMILY_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const genFamilyCode = (n = 6) => Array.from({ length: n }, () => FAMILY_CODE_ALPHABET[Math.floor(Math.random() * FAMILY_CODE_ALPHABET.length)]).join("");
const normalizeFamilyCode = (v) => String(v || "").trim().toUpperCase().replace(/^JT-?/, "").replace(/[^A-Z0-9]/g, "");
const codeVariants = (v) => {
  const bare = normalizeFamilyCode(v);
  return bare ? [bare, "JT-" + bare, "JT" + bare] : [String(v || "").trim().toUpperCase()];
};
const maskOpenid = (v) => { const t = String(v || ""); return t.length > 8 ? `${t.slice(0, 3)}***${t.slice(-4)}` : t; };
const validPushTime = (t) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(t || ""));
  if (!m) return false;
  const mins = Number(m[1]) * 60 + Number(m[2]);
  return mins >= 20 * 60 && mins <= 23 * 60;
};
const pushConfigOf = (settings) => ({
  enabled: settings?.push_enabled !== false,
  push_time: validPushTime(settings?.push_time) ? settings.push_time : "21:30"
});
const nextDueAt = (timePoints, cycle = "daily", cycleDays = 0) => {
  const tps = Array.isArray(timePoints) && timePoints.length ? timePoints : ["08:00"];
  const nowMs = Date.now();
  const candidates = [];
  for (let d = 0; d <= 92; d++) {
    const day = localDate(d);
    for (const tp of tps) {
      const hhmm = String(tp || "08:00").split(":").map(Number);
      const ms = Date.parse(`${day}T${String(hhmm[0] || 8).padStart(2, "0")}:${String(hhmm[1] || 0).padStart(2, "0")}:00+08:00`);
      if (ms > nowMs) candidates.push(ms);
    }
    if (cycle === "once" || (cycle === "custom_days" && cycleDays > 0 && d >= cycleDays)) break;
  }
  return new Date(candidates[0] || nowMs + 3600000).toISOString();
};

// ============ 6 个核心接口 ============

// 1) 家庭 bootstrap（幂等：靠 members.openid 唯一约束）
router.post("/v1/family/bootstrap", async (req, res) => {
  const { openid } = req.auth;
  const { data } = await db.from("members").select("family_id").eq("openid", openid).limit(1);
  if (data?.length) {
    const f = (await db.from("families").select("family_code").eq("id", data[0].family_id).limit(1)).data?.[0];
    return ok(res, { family_id: data[0].family_id, family_code: f?.family_code || null, existed: true });
  }
  const family_code = "JT-" + genFamilyCode(6);
  const { data: boot, error } = await db.rpc("bootstrap_family", { p_openid: openid, p_family_code: family_code });
  if (error) return err(res, "BOOTSTRAP_FAILED", error.message, 500);
  const family_id = boot?.family_id || boot;
  if (!family_id) return err(res, "BOOTSTRAP_FAILED", "创建家庭失败，请重试", 500);
  await db.from("members").update({ alias: "" }).eq("family_id", family_id).eq("openid", openid).is("deleted_at", null);
  await points.awardBootstrap(family_id).catch(() => {});
  const inviterCode = req.body?.family_code || req.body?.invite_qr_token;
  if (inviterCode) {
    let q = db.from("families").select("id,creator_openid");
    q = req.body?.family_code ? q.in("family_code", codeVariants(inviterCode)) : q.eq("invite_qr_token", inviterCode);
    const f = (await q.limit(1)).data?.[0];
    if (f && f.id !== family_id && f.creator_openid) {
      await points.awardInviteNewUser(f.id, f.creator_openid, openid, family_id).catch(() => {});
    }
  }
  return ok(res, { family_id, family_code, existed: false });
});

// 2) 菜单查询
router.get("/v1/menu/:menu_id", async (req, res) => {
  const { family_id } = req.auth;
  const { data, error } = await db.from("recommendation_logs")
    .select("id,served_date,meal_type,dishes,nutrition_report,validation_report,created_at")
    .eq("family_id", family_id).eq("id", req.params.menu_id).limit(1);
  if (error) return err(res, "DB_ERROR", error.message, 500);
  if (!data?.length) return err(res, "MENU_NOT_FOUND", "菜单不存在", 404);
  const row = data[0];
  return res.json({ ...row, dishes: enrichDishesForRead(row.dishes, row.nutrition_report?.servings), rec_id: row.id, nutrition_summary: row.nutrition_report || {} });
});

// 3) 食材清单双视图
router.get("/v1/menu/:menu_id/shopping-list", async (req, res) => {
  const { family_id } = req.auth;
  const view = req.query.view === "category" ? "category" : "dish";
  const { data } = await db.from("recommendation_logs")
    .select("dishes,shopping_checks,nutrition_report").eq("family_id", family_id).eq("id", req.params.menu_id).limit(1);
  if (!data?.length) return err(res, "MENU_NOT_FOUND", "菜单不存在", 404);
  const list = buildShoppingList(enrichDishesForRead(data[0].dishes, data[0].nutrition_report?.servings), view);
  return res.json({
    menu_id: req.params.menu_id, view, items: list.items, missing_dishes: list.missing_dishes,
    checks: data[0].shopping_checks ?? {}, version: "1.1"
  });
});

// 4) 勾选同步（幂等，写 shopping_checks jsonb 字段）
router.post("/v1/menu/:menu_id/shopping-list/check", async (req, res) => {
  const { family_id } = req.auth;
  const item_key = String(req.body.item_key || "");
  const checked = !!req.body.checked;
  if (!item_key) return err(res, "INVALID_ITEM_KEY", "item_key 必填");
  let table = "recommendation_logs", pk = "id", prev = {};
  const live = await db.from("recommendation_logs")
    .select("id,shopping_checks").eq("family_id", family_id).eq("id", req.params.menu_id).limit(1);
  if (live.data?.length) {
    prev = live.data[0].shopping_checks ?? {};
  } else {
    const pre = await db.from("menu_preschedules")
      .select("id,shopping_checks").eq("family_id", family_id).eq("id", req.params.menu_id).limit(1);
    if (!pre.data?.length) return err(res, "MENU_NOT_FOUND", "菜单不存在", 404);
    table = "menu_preschedules"; pk = "id"; prev = pre.data[0].shopping_checks ?? {};
  }
  const merged = { ...prev, [item_key]: checked };
  const { error } = await db.from(table).update({ shopping_checks: merged })
    .eq("family_id", family_id).eq(pk, req.params.menu_id);
  if (error) return err(res, "DB_ERROR", error.message, 500);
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
    db.from("members").select("id,alias,role,profile_visible,gender,birth_year,height_cm,weight_kg,birth_place,native_place,residence_city,region_code,region_source,staple_pref,profile").eq("family_id", family_id).is("deleted_at", null),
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
  const { family_id, openid } = req.auth;
  const { data: target } = await db.from("members").select("id").eq("family_id", family_id).eq("id", req.params.member_id).is("deleted_at", null).limit(1);
  if (!target?.length) return err(res, "MEMBER_NOT_FOUND", "成员不存在", 404);
  const blocked = await safeOrNull([req.body?.alias, req.body?.native_place, req.body?.profile && JSON.stringify(req.body.profile)].filter(Boolean).join(" "), openid);
  if (blocked) return err(res, "CONTENT_RISKY", blocked, 400);
  const allowed = ["alias", "gender", "birth_year", "height_cm", "weight_kg", "birth_place", "native_place", "residence_city", "region_code", "region_source", "staple_pref", "profile_visible", "profile"];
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
  const { data: exist } = await db.from("follow_up_tasks").select("id").eq("family_id", family_id).eq("id", req.params.id).limit(1);
  if (!exist?.length) return err(res, "FOLLOWUP_NOT_FOUND", "跟进任务不存在", 404);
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
  const { task_type, member_id, cycle = "daily", time_points = ["08:00"], dose_note, escalation, guardian_member_id } = req.body || {};
  if (!task_type || !member_id) return err(res, "INVALID_PARAMS", "task_type 与 member_id 必填");
  const { data: validMembers } = await db.from("members").select("id").eq("family_id", family_id).is("deleted_at", null)
    .in("id", [member_id, guardian_member_id].filter(Boolean));
  const validIds = new Set((validMembers || []).map((x) => x.id));
  if (!validIds.has(member_id)) return err(res, "MEMBER_NOT_FOUND", "提醒对象不是本家庭成员", 400);
  if (guardian_member_id && !validIds.has(guardian_member_id)) return err(res, "MEMBER_NOT_FOUND", "监护成员不是本家庭成员", 400);
  const { data, error } = await db.from("reminders").insert({
    family_id, member_id, guardian_member_id: guardian_member_id || null, task_type, cycle, time_points, dose_note: dose_note || null,
    escalation: escalation || {}, next_due_at: nextDueAt(time_points, cycle, Number(req.body?.cycle_days) || 0), status: "active"
  }).select("id,next_due_at");
  if (error) return err(res, "DB_ERROR", error.message, 500);
  ok(res, { task_id: data?.[0]?.id, next_due_at: data?.[0]?.next_due_at, status: "active" });
});
router.post("/v1/reminders/:id/record", async (req, res) => {
  const { family_id } = req.auth;
  const result = req.body.result === "missed" ? "missed" : "done";
  const row = (await db.from("reminders").select("member_id,cycle,time_points").eq("family_id", family_id).eq("id", req.params.id).limit(1)).data?.[0];
  if (!row) return err(res, "REMINDER_NOT_FOUND", "提醒不存在", 404);
  await db.from("reminder_records").insert({
    family_id, member_id: row.member_id, reminder_id: req.params.id, due_at: now(),
    status: result, completed_at: result === "done" ? now() : null
  });
  const next_due_at = nextDueAt(row.time_points, row.cycle);
  await db.from("reminders").update({ next_due_at, updated_at: now() }).eq("family_id", family_id).eq("id", req.params.id);
  ok(res, { next_due_at, fact_id: null });
});

// 推送设置
router.get("/v1/push-settings", async (req, res) => {
  const { family_id } = req.auth;
  const [{ data: fam }, { data }] = await Promise.all([
    db.from("families").select("settings").eq("id", family_id).limit(1),
    db.from("push_subscriptions")
      .select("template_id,subscribed_count,last_subscribed_at,status").eq("family_id", family_id).eq("status", "active").limit(1)
  ]);
  const cfg = pushConfigOf(fam?.[0]?.settings);
  res.json({
    enabled: cfg.enabled, push_time: cfg.push_time, items: data ?? [],
    template_id: process.env.SUBSCRIBE_TEMPLATE_ID || null,
    subscribed_count: (data ?? []).reduce((n, x) => n + (Number(x.subscribed_count) || 0), 0)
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
  const { family_id, openid } = req.auth;
  if (req.body.push_time !== undefined && !validPushTime(req.body.push_time)) {
    return err(res, "INVALID_PUSH_TIME", "推送时间需为 20:00–23:00");
  }
  const famRow = (await db.from("families").select("settings").eq("id", family_id).limit(1)).data?.[0];
  const nextSettings = Object.assign({}, famRow?.settings || {});
  if (req.body.enabled !== undefined) nextSettings.push_enabled = req.body.enabled !== false;
  if (req.body.push_time !== undefined) nextSettings.push_time = req.body.push_time;
  if (Object.keys(nextSettings).length) {
    const { error } = await db.from("families").update({ settings: nextSettings, updated_at: now() }).eq("id", family_id);
    if (error) return err(res, "DB_ERROR", error.message, 500);
  }
  if (req.body.enabled === false) {
    await db.from("push_subscriptions").update({ status: "inactive", updated_at: now() }).eq("family_id", family_id).eq("openid", openid);
  }
  const cfg = pushConfigOf(nextSettings);
  ok(res, { enabled: cfg.enabled, push_time: cfg.push_time });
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
  const { data: myMember } = await db.from("members").select("family_id").eq("openid", openid).is("deleted_at", null).limit(1);
  if (myMember?.length) return err(res, "ALREADY_IN_FAMILY", "您已加入家庭，不能重复加入", 409);
  let query = db.from("families").select("id,member_limit,status,qr_expire_at");
  query = family_code ? query.in("family_code", codeVariants(family_code)) : query.eq("invite_qr_token", qr_token);
  const family = (await query.limit(1)).data?.[0];
  if (!family) return err(res, "INVITE_EXPIRED", "邀请无效或已过期", 404);
  if (qr_token && family.qr_expire_at && new Date(family.qr_expire_at).getTime() < Date.now()) {
    return err(res, "INVITE_EXPIRED", "邀请无效或已过期", 404);
  }
  const { data: dup } = await db.from("join_requests").select("id")
    .eq("family_id", family.id).eq("applicant_openid", openid).eq("status", "pending").limit(1);
  if (dup?.length) return err(res, "ALREADY_APPLIED", "已提交过加入申请，请等待管理员审批", 409);
  const count = (await db.from("members").select("id", { count: "exact" }).eq("family_id", family.id).is("deleted_at", null)).count ?? 0;
  if (count >= family.member_limit) return err(res, "FAMILY_FULL", "家庭人数已满", 403);
  const applicant_name = maskOpenid(openid);
  const { data, error } = await db.from("join_requests").insert({
    family_id: family.id, applicant_openid: openid, applicant_name, join_method: qr_token ? "qr" : "code", status: "pending"
  }).select("id");
  if (error) return err(res, "DB_ERROR", error.message, 500);
  ok(res, { request_id: data?.[0]?.id, status: "pending", applicant_name });
});
router.post("/v1/family/approve", async (req, res) => {
  const { family_id, openid } = req.auth;
  const my = (await db.from("members").select("role").eq("family_id", family_id).eq("openid", openid).limit(1)).data?.[0];
  if (!["owner", "admin"].includes(my?.role)) return err(res, "FORBIDDEN", "仅家庭管理员可审批", 403);
  const { request_id, approve } = req.body || {};
  if (!request_id) return err(res, "INVALID_PARAMS", "缺少 request_id");
  const reqRow = (await db.from("join_requests").select("id,applicant_openid,status").eq("family_id", family_id).eq("id", request_id).limit(1)).data?.[0];
  if (!reqRow) return err(res, "REQUEST_NOT_FOUND", "加入申请不存在", 404);
  if (reqRow.status !== "pending") return err(res, "REQUEST_ALREADY_DECIDED", "该申请已处理", 409);
  if (approve) {
    const [{ count }, { data: famRow }] = await Promise.all([
      db.from("members").select("id", { count: "exact" }).eq("family_id", family_id).is("deleted_at", null),
      db.from("families").select("member_limit").eq("id", family_id).limit(1)
    ]);
    if ((count ?? 0) >= Number(famRow?.[0]?.member_limit || 8)) return err(res, "FAMILY_FULL", "家庭成员已达上限", 403);
    const { error } = await db.from("members").insert({ family_id, openid: reqRow.applicant_openid, role: "member", status: "active", alias: "" });
    if (error) return err(res, "ALREADY_IN_FAMILY", "该用户已是家庭成员", 409);
    await points.awardInviteMember(family_id, openid, reqRow.applicant_openid).catch(() => {});
  }
  await db.from("join_requests").update({
    status: approve ? "approved" : "rejected", decided_at: now(), approver_member_id: req.auth.member_id || null
  }).eq("family_id", family_id).eq("id", request_id);
  ok(res, { ok: true });
});

router.get("/v1/family/join-requests", async (req, res) => {
  const { family_id } = req.auth;
  const { data } = await db.from("join_requests").select("id,applicant_openid,applicant_name,join_method,status,created_at")
    .eq("family_id", family_id).eq("status", "pending").order("created_at", { ascending: false }).limit(20);
  res.json({ items: (data ?? []).map((x) => Object.assign({}, x, { applicant_alias: x.applicant_name || maskOpenid(x.applicant_openid) })) });
});

router.get("/v1/menus", async (req, res) => {
  const { family_id } = req.auth;
  const days = Math.min(31, Math.max(1, parseInt(req.query.days, 10) || 7));
  const from = localDate(-(days - 1));
  const { data } = await db.from("recommendation_logs")
    .select("id,served_date,meal_type,dishes,nutrition_report,created_at")
    .eq("family_id", family_id).gte("served_date", from)
    .order("served_date", { ascending: false }).limit(60);
  res.json({
    days, from_date: from,
    items: (data ?? []).map((r) => ({ ...r, rec_id: r.id, nutrition_summary: r.nutrition_report || {} }))
  });
});

router.get("/v1/family/self-check", async (req, res) => {
  const { family_id } = req.auth;
  const [f, rules, acc] = await Promise.all([
    db.from("families").select("id,settings").eq("id", family_id).limit(1),
    db.from("diet_rule_sets").select("id").eq("family_id", family_id).limit(1),
    db.from("points_accounts").select("balance").eq("family_id", family_id).limit(1)
  ]);
  ok(res, {
    family: !!f.data?.[0], rules: !!rules.data?.[0], points_account: !!acc.data?.[0],
    push_subscription: pushConfigOf(f.data?.[0]?.settings).enabled, at: now()
  });
});

// 定位逆地理编码：仅取城市与行政编码，不存精确坐标、不推断籍贯
async function mapReverseGeocode(lat, lng) {
  const key = process.env.TENCENT_MAP_KEY;
  if (!key) return { ok: false, reason: "NO_KEY", message: "未配置 TENCENT_MAP_KEY" };
  const url = `https://apis.map.qq.com/ws/geocoder/v1/?location=${encodeURIComponent(lat + "," + lng)}&key=${encodeURIComponent(key)}&get_poi=0`;
  return new Promise((resolve) => {
    const req = https.get(url, { timeout: 6000 }, (r) => {
      let buf = "";
      r.on("data", (c) => { buf += c; });
      r.on("end", () => {
        try {
          const j = JSON.parse(buf);
          if (j.status !== 0) return resolve({ ok: false, reason: "MAP_API", message: j.message || "逆地理编码失败" });
          const comp = j.result?.address_component || {};
          const ad = j.result?.ad_info || {};
          resolve({ ok: true, province: comp.province || "", city: comp.city || comp.province || "", district: comp.district || "", region_code: ad.adcode ? String(ad.adcode).slice(0, 6) : null });
        } catch (e) { resolve({ ok: false, reason: "MAP_PARSE", message: e.message }); }
      });
    });
    req.on("timeout", () => { req.destroy(); resolve({ ok: false, reason: "MAP_TIMEOUT", message: "位置服务超时" }); });
    req.on("error", (e) => resolve({ ok: false, reason: "MAP_ERROR", message: e.message }));
  });
}
router.post("/v1/location/resolve", async (req, res) => {
  const lat = Number(req.body?.latitude), lng = Number(req.body?.longitude);
  if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) return err(res, "INVALID_LOCATION", "坐标无效");
  const r = await mapReverseGeocode(lat, lng);
  if (!r.ok) return res.json({ ok: false, reason: r.reason, message: r.message, city: "" });
  res.json(r);
});
router.post("/v1/location/save", async (req, res) => {
  const { family_id, openid } = req.auth;
  const patch = { updated_at: now() };
  if (req.body?.residence_city !== undefined) patch.residence_city = String(req.body.residence_city).trim() || null;
  if (req.body?.region_code !== undefined) patch.region_code = req.body.region_code || null;
  if (req.body?.region_source !== undefined) patch.region_source = String(req.body.region_source);
  const m = (await db.from("members").select("id").eq("family_id", family_id).eq("openid", openid).limit(1)).data?.[0];
  if (!m) return err(res, "MEMBER_NOT_FOUND", "成员不存在", 404);
  await db.from("members").update(patch).eq("id", m.id);
  ok(res, patch);
});

router.get("/v1/points/summary", async (req, res) => {
  const { family_id } = req.auth;
  res.json(await points.getSummary(family_id));
});

router.post("/v1/profile/rules/correct", async (req, res) => {
  const { family_id, openid } = req.auth;
  const { item_key, action = "revoke", member_id, reason } = req.body || {};
  if (!item_key) return err(res, "INVALID_PARAMS", "item_key 必填");
  const blocked = await safeOrNull(reason, openid);
  if (blocked) return err(res, "CONTENT_RISKY", blocked, 400);
  const rule = (await db.from("diet_rule_sets").select("*")
    .eq("family_id", family_id).order("version", { ascending: false }).limit(1)).data?.[0];
  if (!rule) return err(res, "RULES_NOT_FOUND", "规则集不存在", 404);
  const items = rule.hard_check_items ?? [];
  const prefs = rule.directional_preferences ?? [];
  const matched = items.find((i) => `${i.check_code}|${i.member_id || ""}` === item_key || i.id === item_key);
  if (!matched) return err(res, "ITEM_NOT_FOUND", "未找到对应的硬检查项", 404);
  const nextItems = items.filter((i) => `${i.check_code}|${i.member_id || ""}` !== item_key && i.id !== item_key);
  const nextPrefs = action === "to_preference"
    ? [...prefs, { member_id: matched.member_id || member_id, fact_key: matched.fact_key || matched.check_code, direction: "avoid", source: "rule_correction", created_at: now() }]
    : prefs;
  const newVersion = (Number(rule.version) || 1) + 1;
  const { error } = await db.from("diet_rule_sets").insert({
    family_id, member_id: rule.member_id, version: newVersion,
    hard_check_items: nextItems, directional_preferences: nextPrefs,
    nutrition_targets: rule.nutrition_targets || {}, member_snapshot: rule.member_snapshot || {},
    completion_state: rule.completion_state || "shell", review_status: rule.review_status || "active",
    effective_from: now(), updated_by: "rule_correction", diff_summary: `${action}:${item_key}`
  });
  if (error) return err(res, "DB_ERROR", error.message, 500);
  ok(res, { action, item_key, version: newVersion, effective_at: now() });
});

// 设置/隐私
router.get("/v1/settings/privacy", async (req, res) => {
  const { family_id, openid } = req.auth;
  const { data } = await db.from("members").select("profile_visible").eq("family_id", family_id).eq("openid", openid).limit(1);
  res.json({ profile_visible: data?.[0]?.profile_visible ?? true, consent_version: "1.0", consent_at: null });
});
router.put("/v1/settings/privacy", async (req, res) => {
  const { family_id, openid } = req.auth;
  const patch = { updated_at: now() };
  if (req.body.profile_visible !== undefined) patch.profile_visible = req.body.profile_visible;
  await db.from("members").update(patch).eq("family_id", family_id).eq("openid", openid);
  ok(res, { consent_version: "1.0" });
});
router.delete("/v1/settings/account", async (req, res) => {
  if (req.body?.confirm !== true) return err(res, "CONFIRM_REQUIRED", "需 confirm:true");
  const effective = new Date(Date.now() + 86400000).toISOString();
  ok(res, { effective_at: effective });
});

// ── PRD 4.11 提醒设置：编辑 / 暂停 / 跳过 / 结束 / 记录查询 ──
router.put("/v1/reminders/:id", async (req, res) => {
  const { family_id } = req.auth;
  const { data: exist } = await db.from("reminders").select("id").eq("family_id", family_id).eq("id", req.params.id).limit(1);
  if (!exist?.length) return err(res, "REMINDER_NOT_FOUND", "提醒不存在", 404);
  if (req.body?.guardian_member_id) {
    const { data: gm } = await db.from("members").select("id").eq("family_id", family_id).is("deleted_at", null).eq("id", req.body.guardian_member_id).limit(1);
    if (!gm?.length) return err(res, "MEMBER_NOT_FOUND", "监护成员不是本家庭成员", 400);
  }
  const patch = { updated_at: now() };
  for (const k of ["title", "task_type", "cycle", "time_points", "dose_note", "status", "guardian_member_id", "escalation"]) {
    if (req.body && req.body[k] !== undefined) patch[k] = req.body[k];
  }
  if (req.body?.time_points || req.body?.cycle) patch.next_due_at = nextDueAt(req.body.time_points || ["08:00"], req.body.cycle || "daily");
  const { error } = await db.from("reminders").update(patch).eq("family_id", family_id).eq("id", req.params.id);
  if (error) return err(res, "DB_ERROR", error.message, 500);
  ok(res, { ok: true, id: req.params.id });
});
router.post("/v1/reminders/:id/skip", async (req, res) => {
  const { family_id } = req.auth;
  const row = (await db.from("reminders").select("member_id").eq("family_id", family_id).eq("id", req.params.id).limit(1)).data?.[0];
  if (!row) return err(res, "REMINDER_NOT_FOUND", "提醒不存在", 404);
  await db.from("reminder_records").insert({ family_id, member_id: row.member_id, reminder_id: req.params.id, due_at: now(), status: "skipped" });
  const next_due_at = nextDueAt(row.time_points, row.cycle);
  await db.from("reminders").update({ next_due_at, updated_at: now() }).eq("family_id", family_id).eq("id", req.params.id);
  ok(res, { ok: true, status: "skipped", next_due_at });
});
router.get("/v1/reminders/records", async (req, res) => {
  const { family_id } = req.auth;
  const { data } = await db.from("reminder_records").select("*").eq("family_id", family_id).order("due_at", { ascending: false }).limit(50);
  res.json({ items: data ?? [] });
});

// ── PRD 4.14 健康计划（与 api 云函数同口径） ──
const bjDate = (offset = 0) => new Date(Date.now() + 8 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
const addDays = (dateStr, n) => { const d = new Date(dateStr + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function adherence(plan, logs) {
  const byDate = new Map((logs || []).map((r) => [r.log_date, r]));
  const start = plan.start_date || bjDate(), end = plan.end_date || addDays(start, 30);
  const meals = plan.goal?.meals?.length ? plan.goal.meals : ["breakfast", "lunch", "dinner"];
  let days = 0, streak = 0, planned = 0, done = 0;
  for (let d = start, g = 0; d <= end && d <= bjDate() && g < 190; d = addDays(d, 1), g++) {
    const r = byDate.get(d); const cm = Array.isArray(r?.completed_meals) ? r.completed_meals : [];
    planned += meals.length; done += cm.filter((m) => meals.includes(m)).length;
    if (r?.status === "done" || cm.length >= Math.min(2, meals.length)) { days++; streak++; }
    else streak = 0;
  }
  return { adherence_days: days, streak_days: streak, completion_rate: planned ? Math.round(Math.min(done, planned) / planned * 10000) / 100 : 0, milestone: PLAN_MILESTONES.filter((m) => days >= m) };
}
router.get("/v1/plans/templates", async (req, res) => res.json({ templates: PLAN_TEMPLATES, milestones: PLAN_MILESTONES }));
router.get("/v1/plans", async (req, res) => {
  const { family_id } = req.auth;
  const { data } = await db.from("health_plans").select("*").eq("family_id", family_id).is("deleted_at", null).order("created_at", { ascending: false });
  const { data: logs } = await db.from("plan_day_logs").select("plan_id,log_date,completed_meals,status").eq("family_id", family_id);
  res.json({ items: (data || []).map((p) => ({ ...p, ...adherence(p, (logs || []).filter((l) => l.plan_id === p.id)) })) });
});
router.post("/v1/plans", async (req, res) => {
  const { family_id } = req.auth;
  const tpl = PLAN_TEMPLATES.find((t) => t.template_id === req.body?.template_id || t.plan_type === req.body?.plan_type);
  if (!tpl) return err(res, "INVALID_PARAMS", "请选择计划模板");
  const member_id = req.body?.member_id || (await db.from("members").select("id").eq("family_id", family_id).limit(1)).data?.[0]?.id;
  if (!member_id) return err(res, "INVALID_PARAMS", "缺少成员");
  const start_date = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.start_date || "") ? req.body.start_date : bjDate();
  const end_date = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.end_date || "") ? req.body.end_date : addDays(start_date, 30);
  const diff = (new Date(end_date + "T00:00:00Z") - new Date(start_date + "T00:00:00Z")) / 86400000;
  if (end_date < start_date || diff < 7 || diff > 186) return err(res, "INVALID_PARAMS", "计划周期需为 1 周～6 个月");
  const { data: pm } = await db.from("members").select("id").eq("family_id", family_id).is("deleted_at", null).eq("id", member_id).limit(1);
  if (!pm?.length) return err(res, "MEMBER_NOT_FOUND", "计划对象不是本家庭成员", 400);
  const goal = { ...(req.body?.goal || {}), template_id: tpl.template_id, plan_type: tpl.plan_type, core_goal: tpl.core_goal, meal_direction: tpl.meal_direction, meals: req.body?.goal?.meals?.length ? req.body.goal.meals : ["breakfast", "lunch", "dinner"] };
  const { data, error } = await db.from("health_plans").insert({ family_id, member_id, plan_type: tpl.plan_type, template_id: tpl.template_id, goal, start_date, end_date, status: "active" }).select("*");
  if (error) return err(res, "DB_ERROR", error.message, 500);
  ok(res, { ok: true, plan: data?.[0] });
});
router.get("/v1/plans/:id", async (req, res) => {
  const { family_id } = req.auth;
  const { data } = await db.from("health_plans").select("*").eq("family_id", family_id).eq("id", req.params.id).limit(1);
  if (!data?.length) return err(res, "PLAN_NOT_FOUND", "计划不存在", 404);
  const { data: logs } = await db.from("plan_day_logs").select("*").eq("family_id", family_id).eq("plan_id", req.params.id).order("log_date");
  res.json({ ...data[0], ...adherence(data[0], logs), day_logs: logs ?? [] });
});
router.put("/v1/plans/:id", async (req, res) => {
  const { family_id } = req.auth;
  const { data: exist } = await db.from("health_plans").select("id").eq("family_id", family_id).eq("id", req.params.id).limit(1);
  if (!exist?.length) return err(res, "PLAN_NOT_FOUND", "计划不存在", 404);
  const patch = { updated_at: now() };
  for (const k of ["goal", "start_date", "end_date", "status", "terminated_reason"]) if (req.body && req.body[k] !== undefined) patch[k] = req.body[k];
  const { error } = await db.from("health_plans").update(patch).eq("family_id", family_id).eq("id", req.params.id);
  if (error) return err(res, "DB_ERROR", error.message, 500);
  ok(res, { ok: true, id: req.params.id });
});
router.post("/v1/plans/:id/log", async (req, res) => {
  const { family_id } = req.auth;
  const log_date = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.log_date || "") ? req.body.log_date : bjDate();
  const completed_meals = Array.isArray(req.body?.completed_meals) ? req.body.completed_meals : [];
  const row = (await db.from("health_plans").select("*").eq("family_id", family_id).eq("id", req.params.id).limit(1)).data?.[0];
  if (!row) return err(res, "PLAN_NOT_FOUND", "计划不存在", 404);
  const payload = { family_id, plan_id: req.params.id, member_id: row.member_id, log_date, planned_meals: row.goal?.meals || ["breakfast", "lunch", "dinner"], completed_meals, status: req.body?.status || (completed_meals.length ? "done" : "pending") };
  const { data: exist } = await db.from("plan_day_logs").select("id").eq("family_id", family_id).eq("plan_id", req.params.id).eq("log_date", log_date).limit(1);
  const { error: logErr } = exist?.length
    ? await db.from("plan_day_logs").update(payload).eq("id", exist[0].id)
    : await db.from("plan_day_logs").insert(payload);
  if (logErr) return err(res, "DB_ERROR", logErr.message, 500);
  const { data: logs } = await db.from("plan_day_logs").select("plan_id,log_date,completed_meals,status").eq("family_id", family_id).eq("plan_id", req.params.id);
  const stat = adherence(row, logs);
  await db.from("health_plans").update({ adherence_days: stat.adherence_days, streak_days: stat.streak_days, completion_rate: stat.completion_rate, updated_at: now() }).eq("family_id", family_id).eq("id", req.params.id);
  ok(res, { ok: true, ...stat });
});

export default router;
