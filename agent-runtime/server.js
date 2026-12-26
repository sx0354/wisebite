// agent-runtime 入口（本地：LOCAL_DEV=1 node server.js；云端 handler = server.main）
// 一个 Express 应用同时承载：数据接口（/v1/*）与 Agent 网关 AG-UI 路由
// 关键：AG-UI 适配器只把 thread_id 传入 LangGraph，family_id 由这里从 JWT 解析后
//       按 threadId 写入请求上下文，供 checkpointer 新建会话行使用（family_id 不进 JWT）。
// 小程序 sidecar 约定：sendMessage 时 JWT 通过 forwardedProps.token 传入。
import express from "express";
import jwt from "jsonwebtoken";
import tcb from "@cloudbase/node-sdk";
import { createExpressRoutes } from "@cloudbase/agent-server";
import { app as graph } from "./agent.js";
import routes from "./routes.js";
import { setRunContext, getRunContext } from "./requestContext.js";
import { isProfileIntent, loadFlowActive, runProfileStep } from "./profileFlow.js";
import { tryShortState, activeShortStateDetails } from "./shortState.js";
import { tools } from "./tools/index.js";
import { estimateGuideByMethod, videoSearchUrl } from "./dishGuide.js";
import { routeUserMessage, tryRuleArchive, looksLikeMenuRequest, offTopicFallback } from "./intentRouter.js";
import { checkContentSecurity } from "./security.js";
import { today } from "./db.js";
import { runWithLlmHeaders } from "./llmContext.js";
import { generateJSON, systemMessage, userMessage } from "./llm.js";

const db = tcb.init({ env: process.env.WISEBITE_ENV_ID }).rdb();

export const server = express();
server.use(express.json());

// 小程序 wx.cloud.extend.AI.bot.sendMessage 无法自定义请求头，JWT 通过 forwardedProps.token 传入。
// 在 Agent 路由之前拦截并写入请求上下文（threadId → family_id）。
server.use(async (req, _res, next) => {
  // 记录一次请求头键名（不含值），用于确认网关是否下发用户身份 x-cloudbase-context（排查 AI 403）
  if (!globalThis.__wbHeaderLogged) {
    globalThis.__wbHeaderLogged = true;
    try {
      const h = req.headers || {};
      console.log("[agent] header keys:", Object.keys(h).join(","), "| has_x_cloudbase_context:", !!h["x-cloudbase-context"], "| cookies:", !!h.cookie);
    } catch { /* noop */ }
  }
  // 大模型调用必须带用户身份：把本次请求头放进 AsyncLocalStorage，供 llm.js 读取
  runWithLlmHeaders(req.headers || {}, () => {
    (async () => {
      try {
        const body = req.body || {};
        const threadId = body.threadId || body?.params?.threadId;
        const token = body?.forwardedProps?.token;
        if (threadId && token) await bindRunContext(threadId, token);
      } catch { /* 上下文解析失败交给后续环节兜底 */ }
      next();
    })();
  });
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

// ---------------------------------------------------------------------------
// 对话记录身体指标：「记一下血压 128/82 脉搏 76」「记录血糖 5.6」等。
// 直接写入 measurements（字段与记录页 /v1/measurements 一致）并返回确认；非记录意图返回 null。
// ---------------------------------------------------------------------------
// 确认词（建档/入档完成后的「可以/好/开始…」）：承接上文直接按当前餐次出餐，不再走意图分拣
const CONFIRM_ACK_RE = /^(可以|好|好的|好呀|行|生成|推荐|确认|开始|来吧|试试|要|嗯|ok)[。.!！~～]*$/i;
// 换菜（PRD 4.5.7）：沿用人数/餐次/硬项/结构，排除本次会话已出现的菜与近 3 天的菜
const SWAP_RE = /^(帮我|给我|再)?(换一换|换菜|换一批|换个菜|换几个菜|换一下|换换|重新推荐|重新配餐|重新来一桌|不想吃这些|都不要)[。.!！~～]*$/;
async function swapCountToday(ctx) {
  try {
    const { data } = await db.from("recommendation_logs").select("request")
      .eq("family_id", ctx.family_id).eq("served_date", today()).order("created_at", { ascending: false }).limit(1);
    if (!data?.length || !data[0].request?.swap) return 0;
    return Number(data[0].request.swap_count || 1);
  } catch { return 0; }
}
const RECORD_VERB_RE = /(记一下|记下|记录一下|记录|录入|登记|保存|帮我记|记上)/;
const RECORD_QUERY_RE = /(最近|过去|历史|查询|查一下|查下|查查|看看|多少|怎么样|哪些|什么时间|记录吗|记录呢)/;
const RECORD_STRICT_VERB_RE = /(记一下|记下|记录一下|录入|保存|帮我记|登记|记上)/;
const NOT_MEASURE_RE = /(吃什么|菜谱|推荐|怎么吃|吃啥|搭配|正常吗|高吗|低吗|偏高|偏低|为什么|怎么办|注意什么)/;
const MEASURE_RANGE = { weight: [20, 300], blood_glucose: [0.5, 40], oxygen: [50, 100], temperature: [30, 45] };
const MEASURE_UNIT = { blood_glucose: "mmol/L", weight: "kg", oxygen: "%", temperature: "℃" };
const MEASURE_LABEL = { blood_glucose: "血糖", weight: "体重", oxygen: "血氧", temperature: "体温" };
const MEASURE_DEMO = { blood_glucose: "5.6", weight: "68.5", oxygen: "98", temperature: "36.5" };
function cnTimeText(iso) {
  const d = new Date(Date.parse(iso) + 8 * 3600000);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
async function tryRecordMeasurement(text, ctx) {
  const t = String(text || "").trim();
  if (!RECORD_VERB_RE.test(t)) return null;
  const isBP = /血压|高压|低压/.test(t);
  const metric = isBP ? "blood_pressure"
    : /血糖/.test(t) ? "blood_glucose"
    : /体重/.test(t) ? "weight"
    : /血氧|氧饱和/.test(t) ? "oxygen"
    : /体温/.test(t) ? "temperature" : "";
  if (!metric) return null;
  // 带明确数值即视为记录；否则含查询词按查询处理（如「最近血压记录」）
  const hasValue = isBP
    ? /\d{2,3}\s*[/／]\s*\d{2,3}/.test(t) || /(?:高压|收缩压)[^\d]{0,4}\d{2,3}/.test(t)
    : new RegExp(`(?:${MEASURE_LABEL[metric]}|血氧|氧饱和)[^0-9]{0,6}\\d+(?:\\.\\d+)?`).test(t);
  if (RECORD_QUERY_RE.test(t) && !RECORD_STRICT_VERB_RE.test(t) && !hasValue) return null;
  const measured_at = new Date().toISOString();
  const rows = [];
  let reply = "";
  if (metric === "blood_pressure") {
    const m1 = t.match(/(\d{2,3})\s*[/／]\s*(\d{2,3})/);
    const ms = t.match(/(?:高压|收缩压)[^\d]{0,4}(\d{2,3})/);
    const md = t.match(/(?:低压|舒张压)[^\d]{0,4}(\d{2,3})/);
    const mp = t.match(/(?:脉搏|心率|心跳)[^\d]{0,4}(\d{2,3})/);
    let sys = null, dia = null;
    if (m1) { sys = Number(m1[1]); dia = Number(m1[2]); }
    else if (ms && md) { sys = Number(ms[1]); dia = Number(md[1]); }
    const pulse = mp ? Number(mp[1]) : null;
    if (sys === null || dia === null) {
      if (NOT_MEASURE_RE.test(t)) return null;
      return { text: "请带上具体数值再记录，例如：记一下血压 128/82 脉搏 76（或「记录血压 高压128 低压82」）。", custom: null };
    }
    if (sys < 50 || sys > 260 || dia < 30 || dia > 200 || (pulse !== null && (pulse < 30 || pulse > 220))) {
      return { text: "数值超出合理范围（高压 50–260、低压 30–200、脉搏 30–220），请核对后再记录。", custom: null };
    }
    rows.push({ family_id: ctx.family_id, member_id: ctx.member_id, metric: "blood_pressure", value: sys, unit: "mmHg", measured_at });
    rows.push({ family_id: ctx.family_id, member_id: ctx.member_id, metric: "blood_pressure_dia", value: dia, unit: "mmHg", measured_at });
    if (pulse !== null) rows.push({ family_id: ctx.family_id, member_id: ctx.member_id, metric: "pulse", value: pulse, unit: "次/分", measured_at });
    reply = `已记录您的血压：${sys}/${dia} mmHg${pulse !== null ? ` · 脉搏 ${pulse} 次/分` : ""}（${cnTimeText(measured_at)}）。打开「记录」页说「最近血压」即可查看。`;
  } else {
    const label = MEASURE_LABEL[metric];
    const mv = t.match(new RegExp(`(?:${label}|数值|是|为|：|:)[^0-9]{0,6}(\\d+(?:\\.\\d+)?)`));
    if (!mv) {
      if (NOT_MEASURE_RE.test(t)) return null;
      return { text: `请带上具体数值再记录，例如：记一下${label} ${MEASURE_DEMO[metric]}。`, custom: null };
    }
    const value = Number(mv[1]);
    const [lo, hi] = MEASURE_RANGE[metric];
    if (!Number.isFinite(value) || value < lo || value > hi) {
      return { text: `${label}数值 ${mv[1]} 超出合理范围（${lo}–${hi}），请核对后再记录。`, custom: null };
    }
    rows.push({ family_id: ctx.family_id, member_id: ctx.member_id, metric, value, unit: MEASURE_UNIT[metric], measured_at });
    reply = `已记录您的${label}：${value} ${MEASURE_UNIT[metric]}（${cnTimeText(measured_at)}）。打开「记录」页说「最近${label}」即可查看。`;
  }
  try {
    for (const r of rows) {
      const { error } = await db.from("measurements").insert(r);
      if (error) throw new Error(error.message || "insert failed");
    }
  } catch (e) {
    console.error("[agent] record measurement failed:", e?.message || e);
    return { text: "记录保存失败，请稍后再试，或到「记录」页用手写输入/语音记录。", custom: null };
  }
  return { text: reply, custom: null };
}

// 单菜「换一下」：不设任何菜品/菜单预设库，与整桌配餐走同一套实时推理（PRD 4.4.1~4.4.6），
// 只生成 1 道与被替换菜同角色的新菜，随后重算整桌营养并原地更新 recommendation_logs。
async function runSingleSwap(ctx, { dishName, recId, text }) {
  const traceId = ctx.trace_id || `tr_${Date.now()}`;
  let row = null;
  if (recId) {
    const { data } = await db.from("recommendation_logs").select("*").eq("family_id", ctx.family_id).eq("id", recId).limit(1);
    row = data?.[0] || null;
  }
  if (!row) {
    const { data } = await db.from("recommendation_logs").select("*").eq("family_id", ctx.family_id).order("created_at", { ascending: false }).limit(1);
    row = data?.[0] || null;
  }
  if (!row) return { text: "还没有可换菜的菜单，先说「现在吃什么」让我推荐一餐吧。", custom: null };
  const oldDishes = Array.isArray(row.dishes) ? row.dishes : [];
  const idx = oldDishes.findIndex((d) => String(d?.name || "").trim() === dishName);
  if (idx < 0) return { text: "这道菜不在当前菜单里，可能已经换过了。", custom: null };
  const oldDish = oldDishes[idx];
  const nr = row.nutrition_report || {};
  const servings = Math.max(1, Number(nr.servings || row.request?.servings || 2) || 2);
  const profile = await tools.profile_read({ family_id: ctx.family_id, trace_id: traceId });
  const snap = profile.data?.profile_snapshot || {};
  const members = snap.member_basic || [];
  const hardItems = snap.hard_check_items || [];
  const shortDetails = await activeShortStateDetails(ctx.family_id, members).catch(() => []);
  const season = (await tools.season_prior({ date: today(), trace_id: traceId })).data || {};
  const blocked = hardItems.filter((i) => i.severity === "block" || i.severity === "strict")
    .map((i) => i.check_code || i.fact_key).filter(Boolean);
  const exclude = [...new Set([...oldDishes.map((d) => d?.name), dishName].filter(Boolean))];
  const gen = await tools.candidate_generate({
    single: true, single_role: oldDish.role || "meat", replace_name: dishName,
    limit: 1, meal_context: { meal_type: row.meal_type || "lunch", servings, dish_limit: 1 },
    family_id: ctx.family_id, exclude_names: exclude,
    profile_snapshot: snap, members, hard_check_items: hardItems, short_details: shortDetails,
    season, slots: {}, swap: true, user_text: text, trace_id: traceId,
    constraint: { hard_exclude: blocked }
  });
  if (!gen.ok || !gen.data?.candidates?.length) {
    return { text: (gen.error && gen.error.message) || "抱歉目前访问人数多，请稍候重试！", custom: null };
  }
  // 模型按 3 人份给量 → 按本桌人数缩放
  const factor = servings / 3;
  const raw = gen.data.candidates[0];
  raw.ingredients = (raw.ingredients || []).map((it) => {
    const amt = Number(it.amount_g || 0);
    const isSeasoning = it.kind === "seasoning";
    const g = amt > 0 ? (isSeasoning ? Math.max(1, Math.round(amt * factor)) : Math.max(15, Math.round((amt * factor) / 5) * 5)) : amt;
    return { ...it, amount_g: g };
  });
  const dishes = oldDishes.slice();
  dishes[idx] = raw;
  const nut = await tools.nutrition_estimate({ dishes, trace_id: traceId });
  const nutritionData = nut.data || {};
  const perDish = nutritionData.per_dish_reports || [];
  const totals = nutritionData.totals || {};
  const totalKcal = Math.round(Number(totals.kcal || 0) || perDish.reduce((a, b) => a + (b.per_dish?.kcal || 0), 0));
  const outDishes = dishes.map((d) => {
    const est = estimateGuideByMethod(d);
    const videoUrl = videoSearchUrl(d.name);
    return {
      name: d.name, role: d.role || "side", cooking_method: d.cooking_method || null,
      description: d.description || "",
      kcal: perDish.find((n) => n.name === d.name)?.per_dish?.kcal ?? d.kcal ?? null,
      ingredients: d.ingredients || [],
      steps: Array.isArray(d.steps) && d.steps.length ? d.steps : est.steps,
      duration: d.duration || est.duration,
      difficulty: d.difficulty || est.difficulty,
      video_url: videoUrl || d.video_url || null,
      video_title: `${d.name}制作视频`,
      video_message: videoUrl || d.video_url ? null : "暂无匹配视频"
    };
  });
  const nutrition_summary = {
    kcal: totalKcal, estimate_band: "±20%",
    protein: totals.protein ?? nr.protein ?? null, fat: totals.fat ?? nr.fat ?? null,
    carb: totals.carb ?? nr.carb ?? null, sodium: totals.sodium ?? nr.sodium ?? null,
    fiber: totals.fiber ?? nr.fiber ?? null
  };
  const mealLabel = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "加餐" }[row.meal_type] || "本餐";
  // 配餐说明随换菜实时重写（大模型按成员身体状况+新菜重新撰写；失败时按旧说明替换菜名并追加替换说明）
  let explanation = "";
  {
    const profileBrief = members.map((m) => ({
      成员: m.alias || "成员", 慢性病: m.profile?.diseases || [], 过敏: m.profile?.allergies || [],
      用药: m.profile?.medications || [], 饮食目标: m.profile?.goal || null
    }));
    const blockBrief = hardItems.filter((i) => i.severity === "block" || i.severity === "strict")
      .map((i) => `${members.find((x) => x.id === i.member_id)?.alias || "成员"}：${i.fact_key || i.check_code}`);
    const shortBrief = shortDetails.map((d) => `${d.alias || "成员"}：${d.label}`);
    try {
      const llm = await generateJSON([
        systemMessage("你是家庭营养配餐说明撰写助手。根据成员身体状况、硬性禁忌与本餐菜品，写 60~110 字配餐说明：先点明具体身体状况、近期状态与搭配原则，再落到推荐了哪些菜及理由；不写模板句，不出现诊断/治疗/治愈/处方等词。只输出严格 JSON：{\"reason\":\"...\"}。"),
        userMessage(JSON.stringify({
          餐次: mealLabel, 用餐人数: servings, 成员情况: profileBrief, 硬性禁忌要点: blockBrief, 近期身体状态: shortBrief,
          本餐菜品: outDishes.map((d) => ({ 菜名: d.name, 类别: d.role, 热量: d.kcal })),
          营养合计: { 热量: totalKcal, 蛋白质: totals.protein ?? null, 脂肪: totals.fat ?? null, 碳水: totals.carb ?? null, 钠: totals.sodium ?? null, 纤维: totals.fiber ?? null },
          本次替换: { 原菜: dishName, 新菜: raw.name }
        }))
      ], { temperature: 0.4, fallback: null });
      if (llm && typeof llm.reason === "string") {
        const t = llm.reason.trim();
        if (t.length >= 20 && t.length <= 220 && !/治疗|治愈|确诊|处方/.test(t)) explanation = t;
      }
    } catch { /* 降级到文本替换 */ }
    if (!explanation) {
      let t = String(nr.explanation || "");
      if (t.includes(dishName)) t = t.split(dishName).join(raw.name);
      const tail = `已将「${dishName}」替换为「${raw.name}」。`;
      if (!t.includes(tail)) t = t ? (/[。.!！]$/.test(t.trim()) ? t.trim() + tail : t.trim() + "。" + tail) : tail;
      explanation = t;
    }
  }
  const nextNr = {
    ...nr, ...nutrition_summary, servings, dish_count: dishes.length,
    per_dish: perDish, explanation, swapped_at: new Date().toISOString()
  };
  const { error } = await db.from("recommendation_logs")
    .update({ dishes: outDishes, nutrition_report: nextNr })
    .eq("family_id", ctx.family_id).eq("id", row.id);
  if (error) return { text: "换菜结果保存失败，请稍后再试。", custom: null };
  const payload = {
    type: "menu_card", rec_id: row.id, meal_type: row.meal_type || "lunch", servings,
    title: `${mealLabel}建议 · ${servings} 人`,
    summary: `共 ${dishes.length} 道菜，合计约 ${totalKcal} kcal`,
    dishes: outDishes,
    nutrition_summary,
    explanation,
    takeout: nr.takeout || null,
    validation_report: row.validation_report || {},
    swapped: { from: dishName, to: raw.name }
  };
  return { text: `已把「${dishName}」换成「${raw.name}」。`, custom: payload };
}

// AG-UI 自定义 Agent：显式输出 TEXT_MESSAGE_CONTENT 与 CUSTOM 事件。
// 原 LanggraphAgent 只从 LangChain 的 on_chat_model_stream 发文本，而本项目的 11 节点图
// 直接调用 CloudBase SDK（llm.js），因此不会发出任何文本事件，小程序表现为"发送无反应"。
class WiseBiteAgent {
  setMessages(msgs) { this.messages = msgs || []; }
  setState(s) { this.state = s || {}; }
  async runAgent(input, { onEvent }) {
    const emit = (event) => onEvent && onEvent({ event });
    const threadId = input.threadId || this.threadId;
    const runId = input.runId || "run_" + Date.now();
    const messageId = "msg_" + Date.now();
    emit({ type: "RUN_STARTED", threadId, runId });
    try {
      const ctx = getRunContext(threadId) || {};
      const lastUser = [...(input.messages || this.messages || [])].reverse().find((m) => m.role === "user");
      const content = lastUser?.content;
      const text = typeof content === "string" ? content : (Array.isArray(content) ? (content.find((c) => c?.type === "text")?.text || "") : "");
      const trimmed = String(text || "").trim();

      // PRD 8.1 / 7.9#22：用户输入先过 msgSecCheck，违规不入库、不传给模型
      const inputCheck = await checkContentSecurity(trimmed, {
        openid: ctx.openid || null, direction: "input", trace_id: ctx.trace_id || null
      });
      if (!inputCheck.passed) {
        // 含违规语：统一加一句「我们不讲悄悄话！」
        const blockedMsg = `我们不讲悄悄话！${inputCheck.message || "请换一种说法后再试。"}`;
        emit({ type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
        emit({ type: "TEXT_MESSAGE_CONTENT", messageId, delta: blockedMsg });
        emit({ type: "TEXT_MESSAGE_END", messageId });
        emit({ type: "RUN_FINISHED", threadId, runId });
        return;
      }

      let result = null;
      // 单菜「换一下」（客户端发起）：只实时生成并替换这一道菜，不设预设菜库
      const singleSwap = /^换一道菜[：:]\s*把[「『"]([^」』"]{1,24})[」』"]换掉(?:[（(]菜单\s*([A-Za-z0-9_-]+)[）)])?$/.exec(trimmed);
      if (!result && singleSwap && ctx.family_id) {
        emit({ type: "CUSTOM", value: { type: "progress", text: "正在为您换一道菜…" } });
        result = await runSingleSwap(ctx, { dishName: singleSwap[1], recId: singleSwap[2] || null, text: trimmed });
      }
      const activeFlow = !result && ctx.family_id && ctx.member_id
        ? await loadFlowActive(threadId, ctx.family_id)
        : false;
      const isSwap = !result && SWAP_RE.test(trimmed);
      // 1) 建档问答进行中，或用户明确说「建档 / 补一下档案」：直接进入建档问答流程
      if (!result && !isSwap && ctx.family_id && ctx.member_id && isProfileIntent(trimmed, activeFlow)) {
        result = await runProfileStep({ text: trimmed, threadId, family_id: ctx.family_id, member_id: ctx.member_id });
      }
      // 2) 大模型意图分拣与按类归档（PRD 4.2/4.3/4.10）：
      //    家属建档 add_member / 档案更新 update_profile / 指标记录 record_measurement /
      //    近期状态 short_state / 历史查询 query / 口味反馈·闲聊 chat|feedback → 直接落库并回复；
      //    判定为 menu（要推荐菜谱 / 确认出餐）才交回下方 LangGraph 配餐。
      //    确认词（可以/好/开始…）承接上文，直接出餐不再分拣。
      let routed = null;
      if (!result && !activeFlow && !isSwap && ctx.family_id && ctx.member_id && !CONFIRM_ACK_RE.test(trimmed)) {
        try { routed = await routeUserMessage(trimmed, ctx); } catch (e) { console.error("[agent] route failed:", e?.message || e); routed = null; }
        if (routed && routed.action === "reply") {
          result = { text: routed.text, custom: routed.custom || null };
        }
      }
      // 3) 模型不可用/无法判定（routed 为空）时的规则兜底：指标记录 → 近期状态 → 规则建档/档案补充；仍无结果则出餐
      if (!result && !activeFlow && !isSwap && ctx.family_id && ctx.member_id && !routed) {
        result = await tryRecordMeasurement(trimmed, ctx);
        if (!result) result = await tryShortState(trimmed, ctx);
        if (!result) result = await tryRuleArchive(trimmed, ctx);
      }
      if (!result && !ctx.family_id) {
        result = { text: "登录已过期，请重新进入小程序后再试。", custom: null };
      } else if (!result) {
        // 历史查询类（最近血压、上月吃了什么等）不出菜单，统一引导到记录页；记录页本身可直接查
        const QUERY_ONLY_RE = /(最近血压|血压记录|血压怎么样|上月吃|上个月吃|过去一周|近\s*7\s*天|身体信息|我的档案|体重变化|血糖记录|记录了哪些)/;
        const MENU_ASK_RE = /(吃什么|推荐|做什么|搭配|早餐|午餐|晚餐|早饭|午饭|晚饭|夜宵|生成)/;
        const isAck = CONFIRM_ACK_RE.test(trimmed);
        if (!isSwap && QUERY_ONLY_RE.test(trimmed) && !MENU_ASK_RE.test(trimmed)) {
          result = { text: "历史记录请在「记录」页查看：身体信息、最近血压、体重、过去一周与上月菜谱都能直接查到。", custom: null };
        } else if (!isSwap && !isAck && !looksLikeMenuRequest(trimmed)) {
          // 与饮食无关的话题（天气、日期、闲聊等）或分拣失败：统一口径回应，绝不误出菜谱
          result = { text: offTopicFallback(trimmed), custom: null };
        } else {
          // 换菜：同一会话最多 3 次（PRD 4.5.7），第 4 次提示换个口味方向
          let swapCount = 0;
          if (isSwap) {
            swapCount = await swapCountToday(ctx);
            if (swapCount >= 3) {
              result = { text: "已经帮您换了 3 次啦。可以换个口味方向试试：清淡 / 少油 / 高蛋白 / 主食减半，直接告诉我就好。", custom: null };
            }
          }
          if (!result) {
            // 仅真正出餐/换菜时通知前端显示配餐进度提示
            emit({ type: "CUSTOM", value: { type: "progress", text: isSwap ? "正在为您换一换…" : "正在为您配餐…（含硬校验，约数秒）" } });
            // 建档完成后引导用户说「可以」：确认词/换菜按当前北京时间推断餐次，不再固定「今晚」
            const graphText = (isAck || isSwap) ? "现在吃什么" : trimmed;
            const traceId = ctx.trace_id || `tr_${Date.now()}`;
            const recursionLimit = Math.max(Number(process.env.MAX_STEPS) || 20, 16);
            // checkpointer 会保留同一 thread 的上一轮 state：每轮必须显式清空运行期字段，
            // 否则 respond 会复用旧 final_payload（表现为第二次「现在吃什么」仍返回第一次的菜）。
            const state = await graph.invoke(
              {
                user_text: graphText,
                messages: [["human", graphText]],
                family_id: ctx.family_id,
                member_id: ctx.member_id || null,
                openid: ctx.openid || null,
                trace_id: traceId,
                swap: isSwap,
                swap_count: isSwap ? swapCount + 1 : 0,
                slots: null,
                intent: null,
                context_pack: null,
                member_basic: null,
                hard_check_items: null,
                constraint: null,
                season: null,
                candidates: null,
                ingredients: null,
                final_dishes: null,
                violations: null,
                check_report: null,
                validation_report: null,
                revision_count: 0,
                step_count: 0,
                tool_calls: [],
                final_payload: null,
                degradation: [],
                rec_id: null,
                takeout_candidate: null,
                generation_error: null
              },
              { configurable: { thread_id: threadId, family_id: ctx.family_id, member_id: ctx.member_id, trace_id: traceId }, recursionLimit }
            );
            // 推荐菜谱落库推荐日志，回填 rec_id，菜单详情与食材清单据此可打开
            if (state.final_payload?.type === "menu_card") {
              const rid = await persistMenuCard(ctx, state, trimmed, traceId);
              if (rid) state.final_payload.rec_id = rid;
            }
            result = renderPayload(state.final_payload);
          }
        }
      }

      // 输出同样过 msgSecCheck；违规时只输出安全提示，不下发卡片事件
      const outputCheck = await checkContentSecurity(result.text, {
        openid: ctx.openid || null, direction: "output", trace_id: ctx.trace_id || null
      });
      if (!outputCheck.passed) {
        result = { text: `我们不讲悄悄话！${outputCheck.message || "请换一种说法后再试。"}`, custom: null };
      }

      emit({ type: "TEXT_MESSAGE_START", messageId, role: "assistant" });
      if (result.text) emit({ type: "TEXT_MESSAGE_CONTENT", messageId, delta: result.text });
      emit({ type: "TEXT_MESSAGE_END", messageId });
      if (result.custom) emit({ type: "CUSTOM", value: result.custom });
      emit({ type: "RUN_FINISHED", threadId, runId });
    } catch (e) {
      console.error("[agent] run failed:", e?.message || e);
      emit({ type: "RUN_ERROR", code: "AGENT_BUSY", message: "抱歉目前访问人数多，请稍候重试！" });
      emit({ type: "RUN_FINISHED", threadId, runId });
    }
  }
}

// 推荐菜谱落库：recommendation_logs.id 作为菜单 ID，写入 dishes / nutrition_report / validation_report
async function persistMenuCard(ctx, state, userText, traceId) {
  const payload = state.final_payload;
  if (!payload || payload.type !== "menu_card") return null;
  try {
    const row = {
      family_id: ctx.family_id,
      member_id: ctx.member_id || null,
      served_date: today(),
      meal_type: payload.meal_type || state.slots?.meal_type || "lunch",
      request: {
        user_text: userText,
        ...(state.swap ? { swap: true, swap_count: Number(state.swap_count || 1) } : {})
      },
      present_member_ids: (state.member_basic || []).map((m) => m.id),
      dishes: payload.dishes || [],
      validation_report: payload.validation_report || {},
      nutrition_report: {
        ...(payload.nutrition_summary || {}),
        servings: payload.servings ?? state.constraint?.meal_context?.servings ?? null,
        dish_count: (payload.dishes || []).length,
        explanation: payload.explanation || "",
        takeout: payload.takeout || null,
        per_dish: payload.validation_report?.nutrition?.per_dish_reports || []
      },
      trace_id: traceId
    };
    const { data, error } = await db.from("recommendation_logs").insert(row).select("id");
    if (error) { console.error("[agent] persist menu failed:", error.message || error); return null; }
    return data?.[0]?.id || null;
  } catch (e) {
    console.error("[agent] persist menu error:", e?.message || e);
    return null;
  }
}

// 说明：AI 标识与营养估算说明只在推荐菜谱时由菜单卡底部统一展示，
// 普通对话气泡不再重复拼装免责声明。
function renderPayload(payload) {
  if (!payload) return { text: "本次未生成内容，请换个说法再试。", custom: null };
  if (payload.type === "menu_card") {
    // 推荐菜谱只下发菜单卡（CUSTOM 事件），不再先输出「午餐建议 · 1 人：共 N 道菜…菜品：…」的文本摘要气泡
    return { text: "", custom: payload };
  }
  const text = `${payload.title || "提示"}：${payload.message || ""}`;
  return { text, custom: payload };
}

// 挂载 Agent 网关路由（send-message / AG-UI / healthz 等）
createExpressRoutes({
  express: server,
  createAgent: async (context) => {
    try { await resolveRunContext(context.request); } catch { /* 兜底：checkpointer 按 config 处理 */ }
    return { agent: new WiseBiteAgent() };
  }
});

// 数据接口放在 Agent 路由之后挂载：/send-message、/agui、/v1/aibot/bots/:agentId/* 由 Agent 网关处理，
// 不会被数据接口的 JWT 中间件拦截。
server.use(routes); // 数据接口：/v1/family/*、/v1/menu/*、/v1/plan/*、/v1/profile/*、/v1/reminders 等（需 JWT）

// 云端 HTTP 云函数入口：直接导出 Express 应用（cloudbaserc handler = server.main）
export const main = server;
// 导出供本地流程验证脚本直接调用（云端不受影响）
export { tryRecordMeasurement, runSingleSwap, WiseBiteAgent };

// 本地调试才监听端口；云端由平台接管请求，不执行该分支
if (process.env.LOCAL_DEV === "1") {
  server.listen(Number(process.env.PORT || 8080), () => {
    console.log(`agent-runtime listening on ${process.env.PORT || 8080}`);
  });
}
