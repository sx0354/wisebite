// 短期健康状态/动态信息采集（PRD 4.3「随时采集」、4.10「短期状态跟进」）
// 用户说「我最近有点感冒了」「女儿今天流鼻涕、有点咳嗽」这类身体状态信息时，
// 属于要写入健康档案的短期状态，不能当普通配餐请求直接出菜单：
//   1) 写 health_events（原始事件）→ health_facts（fact_type=symptom）→ short_states（跟踪中）
//   2) 回复确认采集结果与饮食照护原则，并询问是否按此推荐菜谱（说「可以」才出菜单）
//   3) 若同一句话里既说状态又问吃啥（如「我感冒了吃什么」），先采集再继续出餐，理由中会带上状态
//   4) 「感冒好了 / 退烧了」把对应状态标记为已康复（status=resolved），停止影响推荐但保留记录
import { db, now } from "./db.js";

// 状态字典：state_code / 名称 / 触发词 / 饮食照护原则（非诊断，仅饮食搭配方向）
export const SHORT_STATE_RULES = [
  { code: "cold", label: "感冒", re: /感冒|着凉|受凉|流鼻涕|流涕|鼻塞|打喷嚏|咳嗽|嗓子疼|嗓子痛|咽痛|喉咙痛|咽喉痛/, principle: "清淡易消化、少油少辣、多喝温水" },
  { code: "fever", label: "发热", re: /发烧|发热|低烧|高烧|烧到|体温偏高/, principle: "足量补水、清淡易消化、少油少辛辣" },
  { code: "diarrhea", label: "腹泻", re: /拉肚子|腹泻|肠胃炎|吃坏肚子|大便稀|拉稀/, principle: "避免油腻、生冷与高纤维，注意补水和电解质" },
  { code: "stomach", label: "胃肠不适", re: /胃疼|胃痛|胃不舒服|胃胀|反酸|腹胀|烧心|消化不良/, principle: "少油少辛辣、少量多餐、宜软烂易消化" },
  { code: "post_op", label: "术后恢复", re: /术后|手术后|刚做完手术|刚出院|病后恢复|大病初愈/, principle: "优质蛋白、易消化、少油少刺激，遵医嘱进食" },
  { code: "poor_sleep", label: "熬夜/睡眠不足", re: /熬夜|没睡好|睡眠不足|失眠|睡得少|通宵/, principle: "清淡少油、晚餐不过饱，避免睡前咖啡因与酒精" },
  { code: "period", label: "经期", re: /生理期|来月经|例假|经期/, principle: "温热易消化、注意补铁与水分，少吃生冷" },
  { code: "constipation", label: "便秘", re: /便秘|排便不畅|大便干|几天没排便/, principle: "增加膳食纤维与饮水，适量粗粮蔬果" },
  { code: "poor_appetite", label: "食欲不振", re: /没胃口|不想吃|食欲不振|吃不下|吃啥都不香/, principle: "清淡开胃、少量多餐、易消化" },
  { code: "heat", label: "上火", re: /上火|口腔溃疡|嘴角烂|牙龈肿痛/, principle: "清淡少辛辣煎炸、多喝水、多吃蔬果" }
];

export const SHORT_STATE_META = Object.fromEntries(SHORT_STATE_RULES.map((r) => [r.code, { label: r.label, principle: r.principle }]));

const MENU_ASK_RE = /(吃什么|吃啥|推荐|菜谱|做什么菜|搭配|早餐|午餐|晚餐|早饭|午饭|晚饭|夜宵|配餐|来一桌|一桌菜)/;
const NEG_RE = /(没|没有|不是|并没有|并不是|哪有)(感冒|发烧|发热|咳嗽|拉肚子|腹泻|上火|失眠|便秘|怀孕|术后)/;
// 明确「我在说自己的状态」或「刚发生」的标记：避免「感冒吃什么好」这类咨询被误采集
const SELF_OR_RECENT_RE = /(我|本人|自己|俺|咱|爸|妈|爹|娘|老婆|老公|爱人|女儿|儿子|孩子|宝宝|家人|老人|爷爷|奶奶|外公|外婆|哥|姐|弟|妹)|(最近|这两天|这几天|今天|昨天|昨晚|有点|有些|轻微|已经|一直|突然|好像|开始|得了|患了|犯了|了$|了[，,。.!！?？])/;
// 康复表达（须与状态词同时出现，或「病好了/康复了」这类明确痊愈）
const RECOVER_RE = /(好了|好啦|痊愈|康复|没事了|恢复了|退烧了|不烧了|不发烧了|不咳嗽了|不流鼻涕了|不拉了|不拉肚子了|病好了|退烧)/;

function detectStates(text) {
  const t = String(text || "");
  if (NEG_RE.test(t)) return [];
  const hits = [];
  for (const r of SHORT_STATE_RULES) {
    if (r.re.test(t)) hits.push(r);
  }
  return hits;
}

function detectRecovery(text) {
  const t = String(text || "");
  if (!RECOVER_RE.test(t)) return null;
  const states = detectStates(t);
  return { generic: states.length === 0, states };
}

// 找出发言对应的成员：提到家人称呼则落到该成员，否则为说话人本人
export async function resolveMember(text, ctx) {
  const t = String(text || "");
  try {
    const { data } = await db.from("members").select("id,alias").eq("family_id", ctx.family_id).is("deleted_at", null);
    const list = data || [];
    const mentioned = list.find((m) => m.alias && m.alias.length >= 2 && t.includes(m.alias) && m.id !== ctx.member_id);
    if (mentioned) return { member_id: mentioned.id, alias: mentioned.alias, isSelf: false };
    const self = list.find((m) => m.id === ctx.member_id);
    return { member_id: ctx.member_id, alias: self?.alias || "您", isSelf: true };
  } catch {
    return { member_id: ctx.member_id, alias: "您", isSelf: true };
  }
}

async function activeStates(family_id, member_id) {
  try {
    const { data } = await db.from("short_states")
      .select("id,member_id,state_code,started_at,expires_at,status")
      .eq("family_id", family_id).eq("member_id", member_id).eq("status", "active");
    return data || [];
  } catch { return []; }
}

// 按已确定的成员与状态命中写入档案；同一成员同一状态跟踪中则不重复写入
async function captureFor(text, ctx, who, hits) {
  if (!hits.length) return null;
  const active = await activeStates(ctx.family_id, who.member_id);
  const existingCodes = new Set(active.map((s) => s.state_code));
  const fresh = hits.filter((h) => !existingCodes.has(h.code));
  const occurred = now();
  if (fresh.length) {
    // 健康事件（原始文本）→ 健康事实（fact_type=symptom）→ 短期状态（跟踪中，不自动过期）
    const { data: ev } = await db.from("health_events").insert({
      family_id: ctx.family_id,
      member_id: who.member_id,
      event_type: "short_state",
      raw_input_type: "text",
      raw_text: text,
      occurred_at: occurred,
      source: "conversation",
      evidence: { state_code: fresh[0].code, states: fresh.map((f) => ({ code: f.code, label: f.label })), matched_text: text },
      confidence: 1,
      status: "confirmed"
    }).select("id");
    const eventId = ev?.[0]?.id || null;
    for (const h of fresh) {
      try {
        await db.from("health_facts").insert({
          family_id: ctx.family_id,
          member_id: who.member_id,
          event_id: eventId,
          fact_type: "symptom",
          fact_key: h.code,
          fact_value: { label: h.label, raw: text, status: "tracking", closed_set: true },
          severity: "info",
          valid_from: occurred,
          validity_source: "user_declared",
          lifecycle_state: "active",
          evidence: { source: "conversation", event_id: eventId, raw_text: text },
          confidence: 1,
          confirmed_by_user: true,
          version: 1
        });
      } catch (e) { console.error("[agent] short state fact failed:", e?.message || e); }
      try {
        await db.from("short_states").insert({
          family_id: ctx.family_id,
          member_id: who.member_id,
          state_code: h.code,
          started_at: occurred,
          expires_at: null,
          status: "active"
        });
      } catch (e) { console.error("[agent] short state insert failed:", e?.message || e); }
    }
  }
  return { who, fresh, all: hits, activeCount: existingCodes.size };
}

// 把「感冒好了 / 退烧了」对应的跟踪中状态标记为已康复（保留记录）
// opts.who：已解析的成员；opts.hits：指定要康复的状态（空数组表示全部当前跟踪中状态）
async function resolveStates(text, ctx, opts = {}) {
  const rec = opts.hits ? { generic: opts.hits.length === 0, states: opts.hits } : detectRecovery(text);
  if (!rec) return null;
  const who = opts.who || (rec.generic ? { member_id: ctx.member_id, alias: "您", isSelf: true } : await resolveMember(text, ctx));
  const actives = await activeStates(ctx.family_id, who.member_id);
  if (!actives.length) return null;
  const targets = rec.generic
    ? actives
    : actives.filter((s) => rec.states.some((st) => st.code === s.state_code));
  const chosen = targets.length ? targets : (rec.generic ? actives : []);
  if (!chosen.length) return null;
  const ended = now();
  for (const s of chosen) {
    try {
      await db.from("short_states").update({ status: "resolved", expires_at: ended }).eq("id", s.id).eq("family_id", ctx.family_id);
    } catch (e) { console.error("[agent] short state resolve failed:", e?.message || e); }
    try {
      await db.from("health_facts").update({ lifecycle_state: "resolved", valid_to: ended })
        .eq("family_id", ctx.family_id).eq("member_id", who.member_id).eq("fact_type", "symptom").eq("fact_key", s.state_code).eq("lifecycle_state", "active");
    } catch { /* 事实状态同步失败不影响主流程 */ }
  }
  return { who, labels: chosen.map((s) => SHORT_STATE_META[s.state_code]?.label || s.state_code) };
}

// 按姓名/称谓提示解析成员（供意图路由使用）：命中则返回，否则回退文本匹配/本人
async function memberByHint(hint, ctx) {
  const h = String(hint || "").trim();
  if (!h) return null;
  if (/^(我|本人|自己|俺|咱)$/.test(h)) return { member_id: ctx.member_id, alias: "您", isSelf: true };
  try {
    const { data } = await db.from("members").select("id,alias").eq("family_id", ctx.family_id).is("deleted_at", null);
    const hit = (data || []).find((m) => m.id !== ctx.member_id && m.alias && (m.alias === h || m.alias.includes(h) || h.includes(m.alias)));
    if (hit) return { member_id: hit.id, alias: hit.alias, isSelf: false };
  } catch { /* 查询失败则回退文本匹配 */ }
  return null;
}

// 供意图路由使用：按大模型分拣出的成员与状态码执行采集/康复（不再依赖关键词命中）
// 返回 { kind: "captured"|"recovered"|"none", who?, hits?, fresh?, activeCount?, labels? }
export async function applyShortState({ rawText, codes = [], resolved = false, memberHint = "" }, ctx) {
  const who = (await memberByHint(memberHint, ctx)) || await resolveMember(rawText, ctx);
  const hits = (codes || []).map((c) => SHORT_STATE_RULES.find((r) => r.code === c)).filter(Boolean);
  if (resolved) {
    const res = await resolveStates(rawText, ctx, { who, hits });
    return res ? { kind: "recovered", ...res } : { kind: "none", who };
  }
  const useHits = hits.length ? hits : detectStates(rawText);
  if (!useHits.length) return { kind: "none", who };
  const res = await captureFor(rawText, ctx, who, useHits);
  if (!res) return { kind: "none", who };
  return { kind: "captured", who, hits: useHits, fresh: res.fresh, activeCount: res.activeCount };
}

// 康复确认文案（tryShortState 与意图路由共用）
export function buildRecoveryReply(res) {
  const joined = res.labels.map((l) => `「${l}」`).join("、");
  const tail = res.who.isSelf ? "您的" : `${res.who.alias}的`;
  return `好的，已把${tail}${joined}标记为已康复，菜单恢复正常推荐，记录仍保留在健康档案中（可在往期记录查看）。\n\n现在需要我按正常原则推荐菜谱吗？直接说「可以」即可。`;
}

// 状态采集确认文案（tryShortState 与意图路由共用）
export function buildShortStateReply(res) {
  const whoText = res.who.isSelf ? "您" : res.who.alias;
  const labels = res.hits.map((h) => h.label);
  const labelText = labels.map((l) => `「${l}」`).join("、");
  const principles = [...new Set(res.hits.map((h) => h.principle))].join("；");
  const dupNote = res.fresh.length ? "" : "\n\n（该状态已在跟踪中，无需重复记录；康复后请对我说「" + labels[0] + "好了」。）";
  return `已记入${whoText}的健康档案：近期状态 ${labelText}（今天起，跟踪中）。\n\n饮食照护：${principles}。\n\n需要我按这个原则推荐菜谱吗？直接说「可以」即可${res.fresh.length ? "；如果已经康复，对我说「" + labels[0] + "好了」，我会停止按此调整" : ""}。${dupNote}`;
}

// 入口：识别短期状态/康复表达并写入健康档案。非此类消息返回 null，交回主流程。
export async function tryShortState(text, ctx) {
  const t = String(text || "").trim();
  if (!t || !ctx?.family_id || !ctx?.member_id) return null;

  // 1) 康复表达优先：标记已康复，停止影响推荐
  const resolved = await resolveStates(t, ctx);
  if (resolved) {
    if (MENU_ASK_RE.test(t)) return null; // 同一句里要出餐：先康复，再按正常菜单出
    return { text: buildRecoveryReply(resolved), custom: null };
  }

  // 2) 状态识别：需要「有主体或刚发生」的语义，且不是纯咨询句（如「感冒吃什么好」）
  const hits = detectStates(t);
  if (!hits.length) return null;
  if (!SELF_OR_RECENT_RE.test(t)) return null;

  const who = await resolveMember(t, ctx);
  const res = await captureFor(t, ctx, who, hits);
  if (!res) return null;
  // 同一句里还问了吃什么/推荐：先采集入档，交给主流程出餐（配餐说明会带上该状态）
  if (MENU_ASK_RE.test(t)) return null;
  return { text: buildShortStateReply({ who: res.who, hits, fresh: res.fresh }), custom: null };
}

// 读取家庭成员当前跟踪中的短期状态（供配餐说明使用）：返回 [{member_id, alias, code, label, principle}]
export async function activeShortStateDetails(family_id, members = []) {
  try {
    const { data } = await db.from("short_states")
      .select("member_id,state_code,started_at,status")
      .eq("family_id", family_id).eq("status", "active");
    const nameOf = (id) => members.find((m) => m.id === id)?.alias || "";
    return (data || []).map((s) => ({
      member_id: s.member_id,
      alias: nameOf(s.member_id),
      code: s.state_code,
      label: SHORT_STATE_META[s.state_code]?.label || s.state_code,
      principle: SHORT_STATE_META[s.state_code]?.principle || ""
    }));
  } catch { return []; }
}
