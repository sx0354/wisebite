// 数据接口代理云函数：小程序通过 wx.cloud.callFunction('api') 调用 /v1/* 数据接口，
// 无需配置 request 合法域名。鉴权同 agent-runtime：JWT 只含 openid，family_id 服务端解析。
// 这里直接实现核心数据接口（与 agent-runtime/routes.js 同口径），避免跨函数调用链。
const tcb = require("@cloudbase/node-sdk");
const jwt = require("jsonwebtoken");
const https = require("https");
const { buildShoppingList } = require("./shopping.js");
const planLib = require("./plans.js");
const points = require("./points.js");
const dishLib = require("./dishLib.js");
const app = tcb.init({ env: process.env.WISEBITE_ENV_ID });
const db = app.rdb();
const now = () => new Date().toISOString();
// 云端默认 UTC：日期统一按北京时间（UTC+8）计算，避免凌晨前后日期错位
const localDate = (offset = 0) => new Date(Date.now() + 8 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
const genCode = (n = 6) => Math.random().toString(36).slice(2, 2 + n).toUpperCase();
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
const aliasString = (v) => Array.isArray(v) ? v.filter(Boolean).join("") : String(v ?? "");
const R = (statusCode, body) => ({ statusCode, body });

// ── CloudBase PG 云存储（私有桶 wisebite-files；服务端持 CLOUDBASE_APIKEY 读写，客户端不直连） ──
// 目录约定：avatars/ health/ measurements/ ingredients/；本函数目前只负责头像。
const STORAGE_BUCKET = "wisebite-files";
const AVATAR_KEY_RE = /^avatars\/[A-Za-z0-9._\-\/]+$/;
const storageBase = () => `https://${process.env.WISEBITE_ENV_ID}.api.tcloudbasegateway.com`;
async function storageRequest(path, opts = {}) {
  const key = process.env.CLOUDBASE_APIKEY;
  if (!key) throw Object.assign(new Error("云存储服务端凭据未配置"), { code: "STORAGE_NOT_CONFIGURED", status: 500 });
  const r = await fetch(storageBase() + path, {
    method: opts.method || "GET",
    headers: Object.assign({ Authorization: "Bearer " + key }, opts.headers || {}),
    body: opts.body
  });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* 非 JSON 响应 */ }
  return { ok: r.ok, status: r.status, json, text };
}
// data:image base64 → 上传到 avatars/<family_id>/<member_id>/<时间戳>.<ext>，返回对象 key
async function saveAvatarToStorage(avatarUrl, family_id, member_id) {
  const m = /^data:(image\/(png|jpeg|jpg|webp|heic|heif));base64,([\s\S]+)$/i.exec(String(avatarUrl || ""));
  if (!m) return null;
  const mime = m[1].toLowerCase() === "image/jpg" ? "image/jpeg" : m[1].toLowerCase();
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" }[mime] || "jpg";
  const buf = Buffer.from(m[3].replace(/\s+/g, ""), "base64");
  if (!buf.length) throw Object.assign(new Error("图片内容为空"), { code: "INVALID_IMAGE", status: 400 });
  if (buf.length > 5 * 1024 * 1024) throw Object.assign(new Error("图片超过 5MB，请换一张小一些的照片"), { code: "IMAGE_TOO_LARGE", status: 400 });
  const key = `avatars/${family_id}/${member_id}/${Date.now()}.${ext}`;
  const r = await storageRequest(`/v1/storages/object/${STORAGE_BUCKET}/${key}`, {
    method: "PUT", headers: { "Content-Type": mime }, body: buf
  });
  if (!r.ok) throw Object.assign(new Error(`头像上传失败（${r.status}）：${r.json?.message || r.text || "未知错误"}`), { code: "STORAGE_UPLOAD_FAILED", status: 500 });
  return key;
}
// 批量生成私有桶临时读取链接（PRD 约定 ≤ 2 小时；每次拉档案重新签）
async function storageSignKeys(keys, expiresIn = 7200) {
  const unique = [...new Set((keys || []).filter((k) => AVATAR_KEY_RE.test(String(k || ""))))];
  if (!unique.length || !process.env.CLOUDBASE_APIKEY) return {};
  try {
    const r = await storageRequest(`/v1/storages/object/sign/${STORAGE_BUCKET}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paths: unique, expiresIn })
    });
    if (!r.ok || !Array.isArray(r.json)) return {};
    const out = {};
    for (const it of r.json) if (it && it.path && it.fullSignedURL) out[it.path] = it.fullSignedURL;
    return out;
  } catch { return {}; }
}
async function storageDeleteObject(key) {
  if (!AVATAR_KEY_RE.test(String(key || "")) || !process.env.CLOUDBASE_APIKEY) return;
  try { await storageRequest(`/v1/storages/object/${STORAGE_BUCKET}/${key}`, { method: "DELETE" }); } catch { /* 清理旧图失败不影响主流程 */ }
}

// 腾讯位置服务 WebService 逆地理编码（Key 只存云端环境变量 TENCENT_MAP_KEY）
function mapReverseGeocode(lat, lng) {
  const key = process.env.TENCENT_MAP_KEY;
  if (!key) return Promise.resolve({ ok: false, reason: "NO_KEY", message: "未配置 TENCENT_MAP_KEY" });
  const url = `https://apis.map.qq.com/ws/geocoder/v1/?location=${encodeURIComponent(lat + "," + lng)}&key=${encodeURIComponent(key)}&get_poi=0`;
  return new Promise((resolve) => {
    const req = https.get(url, { timeout: 6000 }, (res) => {
      let buf = "";
      res.on("data", (c) => { buf += c; });
      res.on("end", () => {
        try {
          const j = JSON.parse(buf);
          if (j.status !== 0) return resolve({ ok: false, reason: "MAP_API", message: j.message || "逆地理编码失败" });
          const comp = j.result?.address_component || {};
          const ad = j.result?.ad_info || {};
          const city = comp.city || comp.province || "";
          resolve({
            ok: true,
            province: comp.province || "",
            city,
            district: comp.district || "",
            region_code: ad.adcode ? String(ad.adcode).slice(0, 6) : null
          });
        } catch (e) { resolve({ ok: false, reason: "MAP_PARSE", message: e.message }); }
      });
    });
    req.on("timeout", () => { req.destroy(); resolve({ ok: false, reason: "MAP_TIMEOUT", message: "位置服务超时" }); });
    req.on("error", (e) => resolve({ ok: false, reason: "MAP_ERROR", message: e.message }));
  });
}

function auth(token) {
  let claims;
  try { claims = jwt.verify(String(token || "").replace(/^Bearer\s+/i, ""), process.env.WISEBITE_JWT_SECRET); }
  catch { return null; }
  return claims?.openid ? claims : null;
}

// PRD 8.1：用户输入文本经微信 msgSecCheck 过滤，违规不入库
async function assertSafeText(text, openid) {
  const content = String(text || "").trim();
  if (!content) return;
  try {
    const r = await app.callFunction({
      name: process.env.SEC_CHECK_FUNCTION || "sec-check",
      data: { content, openid, direction: "input", scene: 2, version: 2 }
    });
    const res = r?.result ?? r?.Response?.Result ?? r;
    if (res && res.passed === false) {
      throw Object.assign(new Error(res.message || "内容含有不适宜表述，请重新表述"), { code: "CONTENT_RISKY", status: 400 });
    }
  } catch (e) {
    if (e.code === "CONTENT_RISKY") throw e;
    // 内容安全服务不可用时写审计并降级，避免整站不可用
    await db.from("admin_audit_logs").insert({ action: "MSG_SECCHECK_DEGRADED", target_type: "content_security", after_data: { reason: e.message } }).then(() => {}, () => {});
  }
}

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
    const familyCode = "JT-" + genFamilyCode(6);
    const { data: boot, error } = await db.rpc("bootstrap_family", { p_openid: openid, p_family_code: familyCode });
    if (error) throw Object.assign(new Error(error.message), { code: "BOOTSTRAP_FAILED", status: 500 });
    const fid = boot?.family_id || boot;
    if (!fid) throw Object.assign(new Error("创建家庭失败，请重试"), { code: "BOOTSTRAP_FAILED", status: 500 });
    // PRD 4.2/4.3：owner 称谓统一为字符串口径（空串表示待建档追问），避免 jsonb 数组 []
    await db.from("members").update({ alias: "" }).eq("family_id", fid).eq("openid", openid).is("deleted_at", null);
    const { data: nf } = await db.from("families").select("family_code").eq("id", fid).limit(1);
    // PRD 4.18：首次创建家庭 +100；若经邀请链接进入，推荐人与被推荐人各 +100
    await points.awardBootstrap(fid).catch(() => {});
    const inviterCode = body?.family_code || body?.invite_qr_token;
    if (inviterCode) {
      let q = db.from("families").select("id,creator_openid");
      q = body?.family_code ? q.in("family_code", codeVariants(inviterCode)) : q.eq("invite_qr_token", inviterCode);
      const inviterFamily = (await q.limit(1)).data?.[0];
      if (inviterFamily && inviterFamily.id !== fid && inviterFamily.creator_openid) {
        await points.awardInviteNewUser(inviterFamily.id, inviterFamily.creator_openid, openid, fid).catch(() => {});
      }
    }
    return { family_id: fid, family_code: nf?.[0]?.family_code || null, existed: false };
  }
  // 首启页「加入家庭」：申请人尚未创建家庭，须在 family_id 前置校验之前放行（PRD 4.2/5.2）
  if (path === "/v1/family/join" && method === "POST") {
    const { family_code, qr_token } = body || {};
    if (!family_code && !qr_token) throw Object.assign(new Error("参数缺失"), { code: "INVALID_PARAMS", status: 400 });
    // 一人一家庭：已是活跃成员则拒绝重复加入
    const { data: myMember } = await db.from("members").select("family_id").eq("openid", openid).is("deleted_at", null).limit(1);
    if (myMember?.length) throw Object.assign(new Error("您已加入家庭，不能重复加入"), { code: "ALREADY_IN_FAMILY", status: 409 });
    let q = db.from("families").select("id,member_limit,status,qr_expire_at");
    q = family_code ? q.in("family_code", codeVariants(family_code)) : q.eq("invite_qr_token", qr_token);
    const family = (await q.limit(1)).data?.[0];
    if (!family) throw Object.assign(new Error("邀请无效或已过期"), { code: "INVITE_EXPIRED", status: 404 });
    if (qr_token && family.qr_expire_at && new Date(family.qr_expire_at).getTime() < Date.now()) {
      throw Object.assign(new Error("邀请无效或已过期"), { code: "INVITE_EXPIRED", status: 404 });
    }
    const { data: dup } = await db.from("join_requests").select("id")
      .eq("family_id", family.id).eq("applicant_openid", openid).eq("status", "pending").limit(1);
    if (dup?.length) throw Object.assign(new Error("已提交过加入申请，请等待管理员审批"), { code: "ALREADY_APPLIED", status: 409 });
    const count = (await db.from("members").select("id", { count: "exact" }).eq("family_id", family.id).is("deleted_at", null)).count || 0;
    if (count >= family.member_limit) throw Object.assign(new Error("家庭已满"), { code: "FAMILY_FULL", status: 403 });
    const applicant_name = maskOpenid(openid);
    const { data, error } = await db.from("join_requests").insert({
      family_id: family.id, applicant_openid: openid, applicant_name,
      join_method: qr_token ? "qr" : "code", status: "pending"
    }).select("id");
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return { ok: true, request_id: data?.[0]?.id, status: "pending", applicant_name };
  }
  if (!family_id) throw Object.assign(new Error("家庭尚未初始化"), { code: "FORBIDDEN", status: 403 });

  // 菜单详情（recommendation_logs.id 即菜单 ID）
  let m = path.match(/^\/v1\/menu\/([^/]+)$/);
  if (m && method === "GET") {
    const { data } = await db.from("recommendation_logs").select("id,served_date,meal_type,dishes,nutrition_report,validation_report,created_at")
      .eq("family_id", family_id).eq("id", m[1]).limit(1);
    if (!data?.length) throw Object.assign(new Error("菜单不存在"), { code: "MENU_NOT_FOUND", status: 404 });
    const row = data[0];
    return { ...row, dishes: dishLib.enrichDishes(row.dishes, row.nutrition_report?.servings), rec_id: row.id, nutrition_summary: row.nutrition_report || {} };
  }
  // 单菜「换一下」：已改为由 Agent 大模型按 PRD 4.4.1~4.4.6 实时推理生成（本系统不设菜品/菜单预设库），
  // 小程序端直接向 Agent 发送「换一道菜：把「菜名」换掉（菜单 recId）」，本接口不再用模板库换菜。
  m = path.match(/^\/v1\/menu\/([^/]+)\/swap-dish$/);
  if (m && method === "POST") {
    throw Object.assign(new Error("换菜已改为 AI 实时生成，请在对话页或菜单页点「换一下」"), { code: "USE_AGENT_SWAP", status: 409 });
  }
  // 食材清单
  m = path.match(/^\/v1\/menu\/([^/]+)\/shopping-list$/);
  if (m && method === "GET") {
    const view = query?.view === "category" ? "category" : "dish";
    const { data } = await db.from("recommendation_logs").select("dishes,shopping_checks,nutrition_report,request").eq("family_id", family_id).eq("id", m[1]).limit(1);
    if (!data?.length) throw Object.assign(new Error("菜单不存在"), { code: "MENU_NOT_FOUND", status: 404 });
    const servings = Number(data[0].nutrition_report?.servings || data[0].request?.servings || 0) || 0;
    const list = buildShoppingList(dishLib.enrichDishes(data[0].dishes, servings), view);
    return { menu_id: m[1], view, items: list.items, missing_dishes: list.missing_dishes, checks: data[0].shopping_checks || {}, version: "1.1" };
  }
  // 勾选同步
  m = path.match(/^\/v1\/menu\/([^/]+)\/shopping-list\/check$/);
  if (m && method === "POST") {
    const item_key = String(body?.item_key || ""); const checked = !!body?.checked;
    if (!item_key) throw Object.assign(new Error("item_key 必填"), { code: "INVALID_ITEM_KEY", status: 400 });
    let table = "recommendation_logs", pk = "id", prev = {};
    const live = await db.from("recommendation_logs").select("shopping_checks").eq("family_id", family_id).eq("id", m[1]).limit(1);
    if (live.data?.length) prev = live.data[0].shopping_checks || {};
    else {
      const pre = await db.from("menu_preschedules").select("shopping_checks").eq("family_id", family_id).eq("id", m[1]).limit(1);
      if (!pre.data?.length) throw Object.assign(new Error("菜单不存在"), { code: "MENU_NOT_FOUND", status: 404 });
      table = "menu_preschedules"; pk = "id"; prev = pre.data[0].shopping_checks || {};
    }
    const { error: chkErr } = await db.from(table).update({ shopping_checks: { ...prev, [item_key]: checked } }).eq("family_id", family_id).eq(pk, m[1]);
    if (chkErr) throw Object.assign(new Error(chkErr.message), { code: "DB_ERROR", status: 500 });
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
    const { data: target } = await db.from("members").select("id").eq("family_id", family_id).eq("id", m[1]).is("deleted_at", null).limit(1);
    if (!target?.length) throw Object.assign(new Error("成员不存在"), { code: "MEMBER_NOT_FOUND", status: 404 });
    const allowed = ["alias", "gender", "birth_year", "height_cm", "weight_kg", "birth_place", "native_place", "residence_city", "region_code", "region_source", "staple_pref", "profile_visible", "profile"];
    const patch = { updated_at: now() };
    for (const k of allowed) if (body && body[k] !== undefined) patch[k] = body[k];
    // 头像 base64 不送内容安全检查（超长且非自然语言），其余档案文字照常检查
    const rawAvatar = patch.profile && typeof patch.profile.avatar_url === "string" ? patch.profile.avatar_url : "";
    const profileText = patch.profile ? Object.assign({}, patch.profile, { avatar_url: undefined }) : null;
    await assertSafeText([patch.alias, patch.native_place, profileText ? JSON.stringify(profileText) : ""].filter(Boolean).join(" "), openid);
    // 头像落云存储：前端传 data:image base64 → 上传 wisebite-files/avatars/<family>/<member>/<ts>，库里只存对象 key
    let avatarKey = null, prevAvatarKey = null;
    if (/^data:image\//i.test(rawAvatar)) {
      const { data: prevRow } = await db.from("members").select("profile").eq("family_id", family_id).eq("id", m[1]).limit(1);
      const prevUrl = prevRow?.[0]?.profile?.avatar_url || "";
      if (AVATAR_KEY_RE.test(prevUrl)) prevAvatarKey = prevUrl;
      avatarKey = await saveAvatarToStorage(rawAvatar, family_id, m[1]);
      if (!avatarKey) throw Object.assign(new Error("头像图片格式不支持"), { code: "INVALID_IMAGE", status: 400 });
      patch.profile = Object.assign({}, patch.profile, { avatar_url: avatarKey });
    }
    const { error } = await db.from("members").update(patch).eq("family_id", family_id).eq("id", m[1]);
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    if (prevAvatarKey && prevAvatarKey !== avatarKey) await storageDeleteObject(prevAvatarKey);
    if (avatarKey) {
      const signed = await storageSignKeys([avatarKey]);
      return { ok: true, profile_version: Date.now(), avatar_key: avatarKey, avatar_url: signed[avatarKey] || "" };
    }
    return { ok: true, profile_version: Date.now() };
  }
  // PRD 4.15 规则视图纠错：不对 / 改为偏好 / 撤销，当天生效
  if (path === "/v1/profile/rules/correct" && method === "POST") {
    const { item_key, action = "revoke", member_id, reason } = body || {};
    if (!item_key) throw Object.assign(new Error("item_key 必填"), { code: "INVALID_PARAMS", status: 400 });
    await assertSafeText(reason, openid);
    const { data: rules } = await db.from("diet_rule_sets").select("*")
      .eq("family_id", family_id).order("version", { ascending: false }).limit(1);
    const rule = rules?.[0];
    if (!rule) throw Object.assign(new Error("规则集不存在"), { code: "RULES_NOT_FOUND", status: 404 });
    const items = Array.isArray(rule.hard_check_items) ? rule.hard_check_items : [];
    const prefs = Array.isArray(rule.directional_preferences) ? rule.directional_preferences : [];
    const matched = items.find((i) => `${i.check_code}|${i.member_id || ""}` === item_key || i.id === item_key);
    if (!matched) throw Object.assign(new Error("未找到对应的硬检查项"), { code: "ITEM_NOT_FOUND", status: 404 });
    const nextItems = items.filter((i) => `${i.check_code}|${i.member_id || ""}` !== item_key && i.id !== item_key);
    const nextPrefs = action === "to_preference"
      ? [...prefs, { member_id: matched.member_id || member_id, fact_key: matched.fact_key || matched.check_code, direction: "avoid", source: "rule_correction", created_at: now() }]
      : prefs;
    // PRD 4.4.4：每次修订生成新版本行并留存快照，不覆盖旧版本
    const newVersion = (Number(rule.version) || 1) + 1;
    const { error: verErr } = await db.from("diet_rule_sets").insert({
      family_id, member_id: rule.member_id, version: newVersion,
      hard_check_items: nextItems, directional_preferences: nextPrefs,
      nutrition_targets: rule.nutrition_targets || {},
      member_snapshot: rule.member_snapshot || {},
      completion_state: rule.completion_state || "shell",
      review_status: rule.review_status || "active",
      effective_from: now(), updated_by: "rule_correction",
      diff_summary: `${action}:${item_key}`
    });
    if (verErr) throw Object.assign(new Error(verErr.message), { code: "DB_ERROR", status: 500 });
    await db.from("admin_audit_logs").insert({
      action: "RULE_CORRECTION", target_type: "diet_rule_sets", target_id: rule.id,
      after_data: { item_key, action, reason, matched, version: newVersion }
    }).then(() => {}, () => {});
    return { ok: true, action, item_key, version: newVersion, effective_at: now() };
  }
  // 菜谱记录查询：days=N 查近 N 天；month=YYYY-MM 查指定月份（记录页「过去一周」「上月吃了什么」直查）
  if (path === "/v1/menus" && method === "GET") {
    let q = db.from("recommendation_logs")
      .select("id,served_date,meal_type,dishes,nutrition_report,created_at")
      .eq("family_id", family_id);
    let days = 7, from = null, to = null;
    const month = String(query?.month || "").match(/^(\d{4})-(\d{2})$/);
    if (month) {
      const y = Number(month[1]), mo = Number(month[2]);
      from = `${month[1]}-${month[2]}-01`;
      const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      to = `${month[1]}-${month[2]}-${String(lastDay).padStart(2, "0")}`;
      q = q.gte("served_date", from).lte("served_date", to);
    } else {
      days = Math.min(90, Math.max(1, parseInt(query?.days, 10) || 7));
      from = localDate(-(days - 1));
      q = q.gte("served_date", from);
    }
    const { data, error } = await q.order("served_date", { ascending: false }).limit(60);
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return {
      days, from_date: from, month: month ? from.slice(0, 7) : null,
      items: (data || []).map((r) => ({ ...r, dishes: dishLib.enrichDishes(r.dishes, r.nutrition_report?.servings), rec_id: r.id, nutrition_summary: r.nutrition_report || {} }))
    };
  }
  // 身体测量记录：查询（血压按 收缩压/舒张压 两条同时间记录合并展示）
  if (path === "/v1/measurements" && method === "GET") {
    const metric = String(query?.metric || "").trim();
    // self=1：只查当前登录成员本人的记录（查询页为个人视角，不显示成员称呼）
    const selfOnly = String(query?.self || "") === "1" || query?.self === true || query?.self === "true";
    const myId = mrow?.[0]?.id || "";
    const metrics = metric === "blood_pressure" ? ["blood_pressure", "blood_pressure_dia", "pulse"]
      : metric ? [metric]
      : ["blood_pressure", "blood_pressure_dia", "pulse", "weight", "blood_glucose", "oxygen", "temperature"];
    let q = db.from("measurements")
      .select("id,member_id,metric,value,unit,measured_at,created_at")
      .eq("family_id", family_id).in("metric", metrics);
    if (selfOnly && myId) q = q.eq("member_id", myId);
    const { data: rows, error } = await q
      .order("measured_at", { ascending: false }).limit(60);
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    const { data: members } = await db.from("members").select("id,alias").eq("family_id", family_id);
    const nameOf = (id) => (members || []).find((x) => x.id === id)?.alias || "成员";
    let items;
    if (metric === "blood_pressure") {
      const dia = new Map((rows || []).filter((r) => r.metric === "blood_pressure_dia").map((r) => [`${r.member_id}|${r.measured_at}`, Number(r.value)]));
      const pulse = new Map((rows || []).filter((r) => r.metric === "pulse").map((r) => [`${r.member_id}|${r.measured_at}`, Number(r.value)]));
      items = (rows || []).filter((r) => r.metric === "blood_pressure").map((r) => {
        const key = `${r.member_id}|${r.measured_at}`;
        const d = dia.get(key);
        const p = pulse.get(key);
        return {
          id: r.id, member_id: r.member_id, member_alias: nameOf(r.member_id), metric: "blood_pressure",
          systolic: Number(r.value), diastolic: d !== undefined ? d : null, pulse: p !== undefined ? p : null,
          value_text: `${Number(r.value)}${d !== undefined ? "/" + d : ""} mmHg`, measured_at: r.measured_at
        };
      });
    } else {
      items = (rows || []).map((r) => ({
        id: r.id, member_id: r.member_id, member_alias: nameOf(r.member_id), metric: r.metric,
        value: Number(r.value), unit: r.unit || "", value_text: `${Number(r.value)} ${r.unit || ""}`.trim(), measured_at: r.measured_at
      }));
    }
    return { metric, items };
  }
  // 身体测量记录：新增（血压同时写入收缩压与舒张压两条）
  if (path === "/v1/measurements" && method === "POST") {
    const metric = String(body?.metric || "blood_pressure");
    const measured_at = body?.measured_at || now();
    let member_id = body?.member_id;
    if (!member_id) {
      const { data: my } = await db.from("members").select("id").eq("family_id", family_id).eq("openid", openid).limit(1);
      member_id = my?.[0]?.id;
    }
    const { data: mm } = await db.from("members").select("id").eq("family_id", family_id).eq("id", member_id).limit(1);
    if (!mm?.length) throw Object.assign(new Error("成员不存在"), { code: "MEMBER_NOT_FOUND", status: 400 });
    const num = (v) => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
    const rows = [];
    if (metric === "blood_pressure") {
      const sys = num(body?.systolic ?? body?.value);
      const dia = num(body?.diastolic);
      const pulse = num(body?.pulse);
      if (sys === null || sys < 50 || sys > 260) throw Object.assign(new Error("高压请输入 50–260 之间的数字"), { code: "INVALID_VALUE", status: 400 });
      if (dia !== null && (dia < 30 || dia > 200)) throw Object.assign(new Error("低压请输入 30–200 之间的数字"), { code: "INVALID_VALUE", status: 400 });
      if (pulse !== null && (pulse < 30 || pulse > 220)) throw Object.assign(new Error("脉搏请输入 30–220 之间的数字"), { code: "INVALID_VALUE", status: 400 });
      rows.push({ family_id, member_id, metric: "blood_pressure", value: sys, unit: "mmHg", measured_at });
      if (dia !== null) rows.push({ family_id, member_id, metric: "blood_pressure_dia", value: dia, unit: "mmHg", measured_at });
      if (pulse !== null) rows.push({ family_id, member_id, metric: "pulse", value: pulse, unit: "次/分", measured_at });
    } else {
      const value = num(body?.value);
      if (value === null || value <= 0) throw Object.assign(new Error("请输入有效的测量数值"), { code: "INVALID_VALUE", status: 400 });
      const ranges = { weight: [20, 300], blood_glucose: [0.5, 40], oxygen: [50, 100], temperature: [30, 45] };
      const range = ranges[metric];
      if (range && (value < range[0] || value > range[1])) {
        throw Object.assign(new Error(`数值需在 ${range[0]}–${range[1]} 之间`), { code: "INVALID_VALUE", status: 400 });
      }
      const units = { weight: "kg", blood_glucose: "mmol/L", oxygen: "%", temperature: "℃" };
      rows.push({ family_id, member_id, metric, value, unit: body?.unit || units[metric] || "", measured_at });
    }
    for (const r of rows) {
      const { error } = await db.from("measurements").insert(r);
      if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    }
    return { ok: true, metric, saved: rows.length, member_id, measured_at };
  }
  // 家庭档案
  if (path === "/v1/profile/family" && method === "GET") {
    const [family, members, rules, regions] = await Promise.all([
      db.from("families").select("id,family_code,family_name,member_limit,settings").eq("id", family_id).limit(1),
      db.from("members").select("id,alias,role,profile_visible,gender,birth_year,height_cm,weight_kg,birth_place,native_place,residence_city,region_code,region_source,staple_pref,profile").eq("family_id", family_id).is("deleted_at", null),
      db.from("diet_rule_sets").select("version,hard_check_items").eq("family_id", family_id).order("version", { ascending: false }).limit(1),
      db.from("region_profiles").select("region_code,payload,version")
    ]);
    const regionCode = members.data?.find((x) => x.region_code)?.region_code;
    // 头像：云存储对象 key 批量换签名链接（24h 有效，每次拉档案都重新签）；历史 base64 直接返回兼容
    const memberList = members.data || [];
    const avatarKeys = memberList.map((x) => x.profile?.avatar_url).filter((u) => AVATAR_KEY_RE.test(String(u || "")));
    const signedMap = await storageSignKeys(avatarKeys);
    // 当前登录成员（谁是我）与角色，前端据此显示「我」「改称谓」「移除」等入口
    const meId = mrow?.[0]?.id || "";
    const myRole = mrow?.[0]?.role || "member";
    const membersOut = memberList.map((x) => {
      const u = String(x.profile?.avatar_url || "");
      const isKey = AVATAR_KEY_RE.test(u);
      return Object.assign({}, x, {
        is_me: x.id === meId,
        avatar_key: isKey ? u : "",
        avatar_display: isKey ? (signedMap[u] || "") : (/^data:image\//i.test(u) ? u : "")
      });
    });
    return { family: family.data?.[0] || null, members: membersOut, my_member_id: meId, my_role: myRole, rules: { version: rules.data?.[0]?.version || 1, hard_check_items: rules.data?.[0]?.hard_check_items || [] }, region: regionCode ? (regions.data || []).find((x) => x.region_code === regionCode) || null : null };
  }
  // 跟进
  if (path === "/v1/followups" && method === "GET") {
    const { data } = await db.from("follow_up_tasks").select("id,task_type,due_at,status,health_fact_id").eq("family_id", family_id).order("due_at");
    return { items: data || [] };
  }
  m = path.match(/^\/v1\/followups\/([^/]+)\/respond$/);
  if (m && method === "POST") {
    const { data: exist } = await db.from("follow_up_tasks").select("id").eq("family_id", family_id).eq("id", m[1]).limit(1);
    if (!exist?.length) throw Object.assign(new Error("跟进任务不存在"), { code: "FOLLOWUP_NOT_FOUND", status: 404 });
    const status = body?.result === "skip" ? "skipped" : "done";
    await db.from("follow_up_tasks").update({ status }).eq("family_id", family_id).eq("id", m[1]);
    return { ok: true, status };
  }
  // ── PRD 4.11 定时提醒与设置 ──
  // 统一返回「严格晚于当前时刻的最近时间点」；周期只决定后续滚动间隔，不改变首次触发日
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
  if (path === "/v1/reminders" && method === "GET") {
    const { data } = await db.from("reminders").select("id,task_type,title,cycle,time_points,next_due_at,status,member_id,initiator_member_id,guardian_member_id,dose_note,escalation,start_date,end_date")
      .eq("family_id", family_id).in("status", ["active", "paused"]).order("next_due_at");
    const { data: mems } = await db.from("members").select("id,alias").eq("family_id", family_id).is("deleted_at", null);
    const nameOf = (id) => mems?.find((m) => m.id === id)?.alias || "成员";
    return { items: (data || []).map((r) => Object.assign({}, r, { member_alias: nameOf(r.member_id), guardian_alias: r.guardian_member_id ? nameOf(r.guardian_member_id) : null })) };
  }
  if (path === "/v1/reminders/records" && method === "GET") {
    const { data } = await db.from("reminder_records").select("*").eq("family_id", family_id).order("due_at", { ascending: false }).limit(50);
    return { items: data || [] };
  }
  if (path === "/v1/reminders" && method === "POST") {
    const { task_type, member_id, cycle = "daily", time_points = ["08:00"], dose_note, title, guardian_member_id, cycle_days = 0 } = body || {};
    if (!task_type || !member_id) throw Object.assign(new Error("参数缺失"), { code: "INVALID_PARAMS", status: 400 });
    const { data: validMembers } = await db.from("members").select("id").eq("family_id", family_id).is("deleted_at", null)
      .in("id", [member_id, guardian_member_id].filter(Boolean));
    const validIds = new Set((validMembers || []).map((x) => x.id));
    if (!validIds.has(member_id)) throw Object.assign(new Error("提醒对象不是本家庭成员"), { code: "MEMBER_NOT_FOUND", status: 400 });
    if (guardian_member_id && !validIds.has(guardian_member_id)) throw Object.assign(new Error("监护成员不是本家庭成员"), { code: "MEMBER_NOT_FOUND", status: 400 });
    await assertSafeText(`${title || ""} ${dose_note || ""}`, openid);
    const tps = Array.isArray(time_points) && time_points.length ? time_points : ["08:00"];
    const isMeasure = /测量|血压|血糖|体重|血氧|体温/.test(task_type);
    const escalation = body?.escalation || { remind_min: 30, miss_hours: 2, guardian_notify: isMeasure && !!guardian_member_id };
    const { data, error } = await db.from("reminders").insert({
      family_id, member_id, initiator_member_id: mrow?.[0]?.id || null,
      guardian_member_id: isMeasure ? (guardian_member_id || null) : null,
      title: title || null, task_type, cycle, time_points: tps,
      dose_note: dose_note || null, escalation,
      next_due_at: nextDueAt(tps, cycle, Number(cycle_days) || 0), status: "active"
    }).select("id,next_due_at,status");
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return { ok: true, task_id: data?.[0]?.id, next_due_at: data?.[0]?.next_due_at, status: "active" };
  }
  m = path.match(/^\/v1\/reminders\/([^/]+)$/);
  if (m && method === "PUT") {
    const { data: exist } = await db.from("reminders").select("id").eq("family_id", family_id).eq("id", m[1]).limit(1);
    if (!exist?.length) throw Object.assign(new Error("提醒不存在"), { code: "REMINDER_NOT_FOUND", status: 404 });
    if (body?.guardian_member_id) {
      const { data: gm } = await db.from("members").select("id").eq("family_id", family_id).is("deleted_at", null).eq("id", body.guardian_member_id).limit(1);
      if (!gm?.length) throw Object.assign(new Error("监护成员不是本家庭成员"), { code: "MEMBER_NOT_FOUND", status: 400 });
    }
    const patch = { updated_at: now() };
    for (const k of ["title", "task_type", "cycle", "time_points", "dose_note", "status", "guardian_member_id", "escalation", "start_date", "end_date"]) {
      if (body && body[k] !== undefined) patch[k] = body[k];
    }
    if (["active", "paused", "ended"].includes(body?.status)) patch.status = body.status;
    if (body?.time_points || body?.cycle) patch.next_due_at = nextDueAt(body.time_points || ["08:00"], body.cycle || "daily");
    const { error } = await db.from("reminders").update(patch).eq("family_id", family_id).eq("id", m[1]);
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return { ok: true, id: m[1] };
  }
  m = path.match(/^\/v1\/reminders\/([^/]+)\/(record|skip)$/);
  if (m && method === "POST") {
    const result = m[2] === "skip" ? "skipped" : (body?.result === "missed" ? "missed" : "done");
    const row = (await db.from("reminders").select("member_id,cycle,time_points").eq("family_id", family_id).eq("id", m[1]).limit(1)).data?.[0];
    if (!row) throw Object.assign(new Error("提醒不存在"), { code: "REMINDER_NOT_FOUND", status: 404 });
    await db.from("reminder_records").insert({ family_id, member_id: row.member_id, reminder_id: m[1], due_at: now(), status: result, completed_at: result === "done" ? now() : null });
    // 完成与跳过均推进到下一个触发点（PRD 4.11.3 步骤5）
    const next_due_at = nextDueAt(row.time_points, row.cycle);
    await db.from("reminders").update({ next_due_at, updated_at: now() }).eq("family_id", family_id).eq("id", m[1]);
    return { ok: true, status: result, next_due_at, fact_id: null };
  }
  // ── PRD 4.14 健康计划 ──
  if (path === "/v1/plans/templates" && method === "GET") return { templates: planLib.TEMPLATES, milestones: planLib.MILESTONES };
  if (path === "/v1/plans" && method === "GET") {
    const { data } = await db.from("health_plans").select("*").eq("family_id", family_id).is("deleted_at", null)
      .order("created_at", { ascending: false });
    const { data: logs } = await db.from("plan_day_logs").select("plan_id,log_date,completed_meals,status").eq("family_id", family_id);
    const out = (data || []).map((p) => {
      const mine = (logs || []).filter((l) => l.plan_id === p.id);
      const stat = planLib.computeAdherence(p, mine);
      return Object.assign({}, p, stat);
    });
    return { items: out };
  }
  if (path === "/v1/plans" && method === "POST") {
    const tpl = planLib.TEMPLATES.find((t) => t.template_id === body?.template_id) || planLib.TEMPLATES.find((t) => t.plan_type === body?.plan_type);
    if (!tpl) throw Object.assign(new Error("请选择计划模板"), { code: "INVALID_PARAMS", status: 400 });
    const member_id = body?.member_id || mrow?.[0]?.id;
    if (!member_id) throw Object.assign(new Error("缺少成员"), { code: "INVALID_PARAMS", status: 400 });
    const start_date = planLib.isIsoDate(body?.start_date) ? body.start_date : planLib.bjDate();
    const end_date = planLib.isIsoDate(body?.end_date) ? body.end_date : planLib.addDays(start_date, tpl.default_days);
    const diffDays = planLib.diffDays(start_date, end_date);
    if (end_date < start_date || diffDays < 7 || diffDays > 186) throw Object.assign(new Error("计划周期需为 1 周～6 个月"), { code: "INVALID_PARAMS", status: 400 });
    const { data: pm } = await db.from("members").select("id").eq("family_id", family_id).is("deleted_at", null).eq("id", member_id).limit(1);
    if (!pm?.length) throw Object.assign(new Error("计划对象不是本家庭成员"), { code: "MEMBER_NOT_FOUND", status: 400 });
    await assertSafeText(`${body?.goal?.target || ""} ${body?.goal?.note || ""} ${tpl.plan_type}`, openid);
    const goal = Object.assign({}, body?.goal || {}, {
      template_id: tpl.template_id, plan_type: tpl.plan_type,
      core_goal: tpl.core_goal, meal_direction: tpl.meal_direction,
      meals: Array.isArray(body?.goal?.meals) && body.goal.meals.length ? body.goal.meals : ["breakfast", "lunch", "dinner"]
    });
    const { data, error } = await db.from("health_plans").insert({
      family_id, member_id, plan_type: tpl.plan_type, template_id: tpl.template_id,
      goal, start_date, end_date, status: "active"
    }).select("*");
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return { ok: true, plan: data?.[0] };
  }
  m = path.match(/^\/v1\/plans\/([^/]+)$/);
  if (m && method === "GET") {
    const { data } = await db.from("health_plans").select("*").eq("family_id", family_id).eq("id", m[1]).limit(1);
    if (!data?.length) throw Object.assign(new Error("计划不存在"), { code: "PLAN_NOT_FOUND", status: 404 });
    const { data: logs } = await db.from("plan_day_logs").select("*").eq("family_id", family_id).eq("plan_id", m[1]).order("log_date");
    return Object.assign({}, data[0], planLib.computeAdherence(data[0], logs), { day_logs: logs || [] });
  }
  if (m && method === "PUT") {
    const { data: exist } = await db.from("health_plans").select("id").eq("family_id", family_id).eq("id", m[1]).limit(1);
    if (!exist?.length) throw Object.assign(new Error("计划不存在"), { code: "PLAN_NOT_FOUND", status: 404 });
    const patch = { updated_at: now() };
    for (const k of ["goal", "start_date", "end_date", "status", "terminated_reason"]) if (body && body[k] !== undefined) patch[k] = body[k];
    const { error } = await db.from("health_plans").update(patch).eq("family_id", family_id).eq("id", m[1]);
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return { ok: true, id: m[1] };
  }
  m = path.match(/^\/v1\/plans\/([^/]+)\/log$/);
  if (m && method === "POST") {
    const log_date = planLib.isIsoDate(body?.log_date) ? body.log_date : planLib.bjDate();
    const completed_meals = Array.isArray(body?.completed_meals) ? body.completed_meals : [];
    const status = body?.status || (completed_meals.length ? "done" : "pending");
    const { data: plans } = await db.from("health_plans").select("*").eq("family_id", family_id).eq("id", m[1]).limit(1);
    if (!plans?.length) throw Object.assign(new Error("计划不存在"), { code: "PLAN_NOT_FOUND", status: 404 });
    const row = {
      family_id, plan_id: m[1], member_id: plans[0].member_id, log_date,
      planned_meals: plans[0].goal?.meals || ["breakfast", "lunch", "dinner"],
      completed_meals, status
    };
    const { data: exist } = await db.from("plan_day_logs").select("id").eq("family_id", family_id).eq("plan_id", m[1]).eq("log_date", log_date).limit(1);
    const { error: logErr } = exist?.length
      ? await db.from("plan_day_logs").update(row).eq("id", exist[0].id)
      : await db.from("plan_day_logs").insert(row);
    if (logErr) throw Object.assign(new Error(logErr.message), { code: "DB_ERROR", status: 500 });
    const { data: logs } = await db.from("plan_day_logs").select("plan_id,log_date,completed_meals,status").eq("family_id", family_id).eq("plan_id", m[1]);
    const stat = planLib.computeAdherence(plans[0], logs);
    await db.from("health_plans").update({
      adherence_days: stat.adherence_days, streak_days: stat.streak_days,
      completion_rate: stat.completion_rate, updated_at: now()
    }).eq("family_id", family_id).eq("id", m[1]);
    return { ok: true, ...stat };
  }
  // 推送设置
  if (path === "/v1/push-settings" && method === "GET") {
    const [{ data: fam }, { data: subs }] = await Promise.all([
      db.from("families").select("settings").eq("id", family_id).limit(1),
      db.from("push_subscriptions").select("template_id,subscribed_count,last_subscribed_at,status").eq("family_id", family_id).eq("status", "active").limit(1)
    ]);
    const cfg = pushConfigOf(fam?.[0]?.settings);
    return {
      enabled: cfg.enabled, push_time: cfg.push_time, items: subs || [],
      template_id: process.env.SUBSCRIBE_TEMPLATE_ID || null,
      subscribed_count: (subs || []).reduce((n, x) => n + (Number(x.subscribed_count) || 0), 0)
    };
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
    if (body?.push_time !== undefined && !validPushTime(body.push_time)) {
      throw Object.assign(new Error("推送时间需为 20:00–23:00"), { code: "INVALID_PUSH_TIME", status: 400 });
    }
    const { data: famRow } = await db.from("families").select("settings").eq("id", family_id).limit(1);
    const nextSettings = Object.assign({}, famRow?.[0]?.settings || {});
    if (body?.enabled !== undefined) nextSettings.push_enabled = body.enabled !== false;
    if (body?.push_time !== undefined) nextSettings.push_time = body.push_time;
    if (Object.keys(nextSettings).length) {
      const { error: setErr } = await db.from("families").update({ settings: nextSettings, updated_at: now() }).eq("id", family_id);
      if (setErr) throw Object.assign(new Error(setErr.message), { code: "DB_ERROR", status: 500 });
    }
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
    const cfg = pushConfigOf(nextSettings);
    return { ok: true, enabled: cfg.enabled, push_time: cfg.push_time };
  }
  // 家庭管理
  if (path === "/v1/family/invite" && method === "POST") {
    const qr_token = "QR" + genCode(10); const expire_at = new Date(Date.now() + 7 * 86400000).toISOString();
    await db.from("families").update({ invite_qr_token: qr_token, qr_expire_at: expire_at, updated_at: now() }).eq("id", family_id);
    return { ok: true, qr_token, expire_at };
  }
  // 移除家庭成员（仅家庭管理员；软删除 deleted_at；不能移除自己或家庭创建者）
  m = path.match(/^\/v1\/family\/member\/([^/]+)\/remove$/);
  if (m && method === "POST") {
    if (!["admin", "owner"].includes(String(mrow?.[0]?.role || ""))) {
      throw Object.assign(new Error("仅家庭管理员可以移除成员"), { code: "FORBIDDEN", status: 403 });
    }
    const target = (await db.from("members").select("id,openid,role,alias").eq("family_id", family_id).eq("id", m[1]).is("deleted_at", null).limit(1)).data?.[0];
    if (!target) throw Object.assign(new Error("成员不存在或已被移除"), { code: "MEMBER_NOT_FOUND", status: 404 });
    if (target.openid === openid) throw Object.assign(new Error("不能移除自己"), { code: "CANNOT_REMOVE_SELF", status: 400 });
    if (target.role === "owner") throw Object.assign(new Error("家庭创建者不能被移除"), { code: "CANNOT_REMOVE_OWNER", status: 400 });
    const { error: rmErr } = await db.from("members").update({ deleted_at: now(), updated_at: now() }).eq("family_id", family_id).eq("id", m[1]);
    if (rmErr) throw Object.assign(new Error(rmErr.message), { code: "DB_ERROR", status: 500 });
    return { ok: true, member_id: m[1], alias: target.alias || "" };
  }
  if (path === "/v1/family/approve" && method === "POST") {
    if (!["admin", "owner"].includes(String(mrow?.[0]?.role || ""))) {
      throw Object.assign(new Error("仅家庭管理员可审批"), { code: "FORBIDDEN", status: 403 });
    }
    const { request_id, approve } = body || {};
    if (!request_id) throw Object.assign(new Error("缺少 request_id"), { code: "INVALID_PARAMS", status: 400 });
    const row = (await db.from("join_requests").select("id,applicant_openid,status").eq("family_id", family_id).eq("id", request_id).limit(1)).data?.[0];
    if (!row) throw Object.assign(new Error("加入申请不存在"), { code: "REQUEST_NOT_FOUND", status: 404 });
    if (row.status !== "pending") throw Object.assign(new Error("该申请已处理"), { code: "REQUEST_ALREADY_DECIDED", status: 409 });
    if (approve) {
      const [{ count }, { data: famRow }] = await Promise.all([
        db.from("members").select("id", { count: "exact" }).eq("family_id", family_id).is("deleted_at", null),
        db.from("families").select("member_limit").eq("id", family_id).limit(1)
      ]);
      const limit = Number(famRow?.[0]?.member_limit || 8);
      if ((count || 0) >= limit) throw Object.assign(new Error("家庭成员已达上限"), { code: "FAMILY_FULL", status: 403 });
      const { error: insErr } = await db.from("members").insert({ family_id, openid: row.applicant_openid, role: "member", status: "active", alias: "" });
      if (insErr) throw Object.assign(new Error("该用户已是家庭成员"), { code: "ALREADY_IN_FAMILY", status: 409 });
      // PRD 4.18：邀请家人加入并成为成员，邀请方家庭 +100（每个 openid 仅一次）
      await points.awardInviteMember(family_id, openid, row.applicant_openid).catch(() => {});
    }
    await db.from("join_requests").update({
      status: approve ? "approved" : "rejected", decided_at: now(), approver_member_id: mrow?.[0]?.id || null
    }).eq("family_id", family_id).eq("id", request_id);
    return { ok: true };
  }
  // 待审批加入申请（家庭页展示，管理员同意/拒绝）
  if (path === "/v1/family/join-requests" && method === "GET") {
    const { data, error } = await db.from("join_requests")
      .select("id,applicant_openid,applicant_name,join_method,status,created_at")
      .eq("family_id", family_id).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(20);
    if (error) throw Object.assign(new Error(error.message), { code: "DB_ERROR", status: 500 });
    return { items: (data || []).map((x) => Object.assign({}, x, {
      applicant_alias: x.applicant_name || maskOpenid(x.applicant_openid)
    })) };
  }
  // 家庭初始化自检（家庭管理页按钮）
  if (path === "/v1/family/self-check" && method === "GET") {
    const [f, rules, acc, subs] = await Promise.all([
      db.from("families").select("id,family_code,creator_openid").eq("id", family_id).limit(1),
      db.from("diet_rule_sets").select("id,version").eq("family_id", family_id).order("version", { ascending: false }).limit(1),
      db.from("points_accounts").select("balance").eq("family_id", family_id).limit(1),
      db.from("families").select("settings").eq("id", family_id).limit(1)
    ]);
    return {
      ok: true,
      family: !!f.data?.[0],
      rules: !!rules.data?.[0],
      points_account: !!acc.data?.[0],
      push_subscription: pushConfigOf(subs.data?.[0]?.settings).enabled,
      at: now()
    };
  }
  // 定位逆地理编码：仅返回城市与行政编码，籍贯不由定位推断
  if (path === "/v1/location/resolve" && method === "POST") {
    const lat = Number(body?.latitude), lng = Number(body?.longitude);
    if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) {
      throw Object.assign(new Error("坐标无效"), { code: "INVALID_LOCATION", status: 400 });
    }
    const r = await mapReverseGeocode(lat, lng);
    if (!r.ok) return { ok: false, reason: r.reason, message: r.message, city: "" };
    return r;
  }
  // 保存现居城市（授权定位或手选），同步写入成员档案
  if (path === "/v1/location/save" && method === "POST") {
    const patch = { updated_at: now() };
    if (body?.residence_city !== undefined) patch.residence_city = String(body.residence_city).trim() || null;
    if (body?.region_code !== undefined) patch.region_code = body.region_code || null;
    if (body?.region_source !== undefined) patch.region_source = String(body.region_source);
    const { data: mrow } = await db.from("members").select("id").eq("family_id", family_id).eq("openid", openid).limit(1);
    const memberId = mrow?.[0]?.id;
    if (!memberId) throw Object.assign(new Error("成员不存在"), { code: "MEMBER_NOT_FOUND", status: 404 });
    await db.from("members").update(patch).eq("id", memberId);
    const regions = patch.region_code
      ? (await db.from("region_profiles").select("region_code,payload,version").eq("region_code", patch.region_code).limit(1)).data?.[0] || null
      : null;
    return { ok: true, ...patch, region: regions };
  }
  // 隐私设置（按当前 openid，而非整家庭）
  if (path === "/v1/settings/privacy" && method === "GET") {
    const { data } = await db.from("members").select("profile_visible").eq("family_id", family_id).eq("openid", openid).limit(1);
    return { profile_visible: data?.[0]?.profile_visible ?? true, consent_version: "1.0", consent_at: null };
  }
  if (path === "/v1/settings/privacy" && method === "PUT") {
    const patch = { updated_at: now() };
    if (body?.profile_visible !== undefined) patch.profile_visible = body.profile_visible;
    await db.from("members").update(patch).eq("family_id", family_id).eq("openid", openid);
    return { ok: true, consent_version: "1.0" };
  }
  // PRD 4.18：家庭积分余额、本月获得与不可变流水
  if (path === "/v1/points/summary" && method === "GET") {
    return await points.getSummary(family_id);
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
