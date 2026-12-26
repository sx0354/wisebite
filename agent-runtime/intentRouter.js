// 对话意图分拣与按类归档（大模型优先，PRD 4.2 / 4.3 / 4.10）
// 用户每条消息先由大模型判断属于哪一类，再分发到对应的确定性归档落库逻辑：
//   menu              → 交回主流程出餐（LangGraph 配餐）
//   add_member        → 家属/成员建档：写 members + health_events
//   update_profile    → 修改已有成员档案（疾病/过敏/目标/年龄等）：更新 members.profile 等 + health_events
//   record_measurement→ 写入 measurements（血压/血糖/体重/血氧/体温）
//   short_state       → 近期身体状态采集/康复：写 health_events → health_facts → short_states
//   query             → 真实查询：指标 / 菜谱 / 档案 / 提醒 / 健康计划
//   feedback          → 口味反馈轻量回应
//   off_topic / chat  → 与饮食无关（天气、日期、问候、闲聊…）：固定前缀「我是您的饮食助理，关注您的营养健康。」+ 大模型一句贴合语境的补充，绝不出菜谱
// 模型不可用或无法判定（返回 null）时，由 server.js 走规则兜底；兜底同样保证非出餐话题不误出菜谱。
import db, { beijingDate, now, uuid } from "./db.js";
import { generateJSON } from "./llm.js";
import { SHORT_STATE_META, applyShortState, buildRecoveryReply, buildShortStateReply } from "./shortState.js";

const INTENT_ENUM = ["menu", "add_member", "update_profile", "record_measurement", "short_state", "create_reminder", "health_plan", "query", "feedback", "off_topic", "chat"];
// 只有句子里确实在要菜谱/点餐/确认出餐，才算「要菜谱」；问天气、日期、档案、查询都不算
const MENU_ASK_RE = /(吃什么|吃啥|吃点什么|吃点啥|吃哪|推荐|菜谱|菜单|配餐|做什么菜|做菜|做饭|搭配|早餐|午餐|晚餐|早饭|午饭|晚饭|夜宵|宵夜|出餐|来一餐|这顿|这一顿)/;
const MENU_SOFT_RE = /(清淡|少油|少盐|少糖|口味|荤素|几个人|人份|\d+\s*个?人|[两三四五六七八九十]\s*个?人|我们.{0,4}(吃|餐)|家里.{0,4}(吃|餐)|控糖餐|减脂餐|增肌餐|下饭|家常|来点|吃点)/;
export function looksLikeMenuRequest(text) {
  const s = String(text || "");
  if (MENU_ASK_RE.test(s)) return true;
  return MENU_SOFT_RE.test(s);
}

const SYS_PROMPT = `你是家庭饮食助手「知食」的意图分拣器。用户会通过语音或文字说一句话，你要先把这句话归入下面四大类之一，再按类抽取要归档或查询的结构化信息。只输出严格 JSON，不要解释、不要输出 Markdown。

【第一层：四大类（必选其一）】
A. 要菜谱 → intent = menu：用户想推荐菜谱、问现在/这顿吃什么、指定餐次或人数要配餐、说「可以/好/开始/推荐」等确认出餐的话。
B. 档案信息 → intent = add_member / update_profile / record_measurement / short_state / create_reminder / health_plan / feedback：介绍或修改家人档案、报身体指标、说近期身体状态、要设提醒、要定健康计划、评价口味。
C. 查询 → intent = query：查已经记录过的数据或档案（最近血压、上个月吃了什么、我的档案、体重变化、有哪些提醒、计划坚持得怎么样）。
D. 无关 → intent = off_topic：与饮食、营养、健康档案、提醒、计划都无关的话题，包括问天气、问日期/星期/时间、新闻、笑话、闲聊、问系统外的事。
   ★ 问天气、问今天几号、问星期几、问日期，一律 off_topic，绝不能判成 menu，绝不推荐菜谱。

【intent 只能取以下之一】
1. menu：用户想要推荐菜谱 / 问现在吃什么 / 指定餐次人数要配餐 / 说「可以、好、行、开始、推荐」等确认出餐的话。
2. add_member：用户在介绍或新增一位家庭成员（孩子、伴侣、父母、祖辈等），或提供一位尚未建档家人的称呼、关系、年龄、性别、身高体重、健康目标、疾病过敏等信息（例：「我家小孩叫小西，今年14岁，天天说要长高」「我女儿 12 岁，有点胖，想控制体重」）。
3. update_profile：用户修改/补充已有成员（本人或已建档家人）的档案信息，如「我有高血压」「小西对虾过敏」「我今年 70 岁了」「把目标改成控糖」「我爸不吃海鲜」。
4. record_measurement：报告一次身体测量数值（血压、高压/低压、脉搏、血糖、体重、血氧、体温）。
5. short_state：报告本人或家人的近期身体状态/症状（感冒、发烧、咳嗽、拉肚子、胃不舒服、术后恢复、熬夜、经期、便秘、没胃口、上火），或说明这些状态已经康复（「感冒好了」「退烧了」）。
6. query：查询历史记录或档案（最近血压、上月吃了什么、我的档案、体重变化、记录了哪些等）。
7. feedback：对上一餐的口味评价（太咸、太淡、太油、太甜）。
8. create_reminder：用户要求设置定时提醒（「每天7点提醒我爸量血压」「每月提醒我喝一次土茯苓陈皮水」「提醒我晚饭后吃药」）；fields 抽取 member、task_type、cycle(daily|weekly|monthly|quarterly|once)、time_points(数组，如 ["07:00","19:00"])、title、dose_note、guardian。
9. health_plan：用户制定或查询阶段性健康计划（「我要一个月减脂3公斤」「帮我做个控糖计划」「我的健康计划坚持得怎么样」）；fields 抽取 action(create|query|log)、plan_type(减脂|控糖|增肌|自定义)、target、days、member。
10. off_topic：与饮食、营养、健康档案、提醒、计划都无关的话题，包括问天气、问日期/星期/时间、新闻、笑话、闲聊、问系统外的事。★ 问天气、问日期、问今天几号、问星期几，一律 off_topic，绝不能判成 menu，绝不推荐菜谱。
11. chat：仅在用户问「你能做什么 / 怎么用」等关于本助手能力时使用；其余无关话题一律用 off_topic。

【判定规则】
- 先分四大类：A 要菜谱 → menu；B 档案信息 → add_member / update_profile / record_measurement / short_state / create_reminder / health_plan / feedback；C 查询 → query；D 与饮食无关（天气、日期、闲聊、新闻等）→ off_topic。
- 只有当用户在要菜谱/问吃什么/确认出餐/指定餐次人数时才是 menu；只是在介绍家人信息、说身体状态、报测量数值、补档案、查记录、聊天气日期，一律不是 menu。
- 一句话里同时包含「给家人建档或补档案」和「问吃什么」（例：「我孩子 14 岁要长高，晚餐吃什么」）：intent 记 add_member 或 update_profile，同时把 also_menu 设为 true。
- 一句话里同时包含身体状态和问吃什么（例：「我感冒了吃什么」）：intent 记 short_state，also_menu 设为 true。
- 不确定时，看用户是否在提供可写入健康档案的事实：是就归 add_member / update_profile / short_state / record_measurement，不要归 menu。
- 不要编造用户没说的信息；没有的字段给 null 或空数组。

【输出 JSON 结构】
{"intent":"...","confidence":0.0,"member":"涉及成员的姓名或称谓（可为空，默认本人）","also_menu":false,"fields":{},"reply":""}

fields 按 intent 填写：
- add_member: {"alias":"称呼或姓名","relation":"关系，如 孩子/女儿/儿子/父亲/母亲/妻子/丈夫","age":数字或null,"birth_year":数字或null,"gender":"男|女 或 null","height_cm":数字或null,"weight_kg":数字或null,"goal":"饮食目标或期望，如 长高/减脂/控糖/增肌/控盐","diseases":[],"allergies":[],"medications":[],"notes":"原话里的其他要点","care_tip":"一句饮食照护方向（非诊断），如 保证优质蛋白、钙与维生素D摄入"}
- update_profile: {"target":"成员姓名或称谓（本人可写 我）","set":{"alias":"","gender":"","birth_year":null,"age":null,"height_cm":null,"weight_kg":null,"goal":"","native_place":"","residence_city":"","staple_pref":"","relation":""},"diseases":[],"allergies":[],"medications":[],"religion":[],"remove":[]}
- record_measurement: {"metric":"blood_pressure|blood_glucose|weight|oxygen|temperature","systolic":null,"diastolic":null,"pulse":null,"value":null,"member":""}
- short_state: {"states":["cold|fever|diarrhea|stomach|post_op|poor_sleep|period|constipation|poor_appetite|heat"],"resolved":false,"member":""}
  状态码含义：cold 感冒/咳嗽/流鼻涕/嗓子痛，fever 发烧，diarrhea 腹泻/拉肚子，stomach 胃肠不适/胃疼/反酸，post_op 术后或病后恢复，poor_sleep 熬夜/失眠，period 经期，constipation 便秘，poor_appetite 没胃口/食欲不振，heat 上火/口腔溃疡。
- create_reminder: {"member":"成员称谓","task_type":"blood_pressure|blood_glucose|weight|medication|water|diet_log|followup","cycle":"daily|weekly|monthly|quarterly|once","time_points":["07:00","19:00"],"title":"","dose_note":"","guardian":"监护人称谓或空"}
- health_plan: {"action":"create|query|log","plan_type":"减脂|控糖|增肌|自定义","target":"如 一个月减脂3公斤","days":30,"member":""}
- query: {"topic":"血压|血糖|体重|血氧|体温|菜谱|档案|提醒|计划|其他","member":""}
- off_topic: {"topic":"weather|date|greeting|other","hint":"一句贴合语境的短句，不超过 30 字"}
- feedback / chat: reply 填 1~2 句口语化中文回应（不超过 60 字，不推荐具体菜名、不做诊断）；其余 intent 的 reply 留空字符串。

【off_topic 的 hint / reply 要求】
- 只给一句与用户话题自然衔接的关怀或信息，绝不推荐任何菜、食物、菜谱，也不出现治疗/诊断/处方等词。
- 问天气：看不到实时天气就不要编造天气数值，给一句关怀，如「变天了，请您注意保暖」。
- 问日期/星期：按上面给出的「当前北京时间」回答，如「今天是2026年12月25日」。
- 问候：如「祝您今天心情愉快」。`;

// ---------------------------------------------------------------------------
// 通用小工具
// ---------------------------------------------------------------------------
const str = (v, max = 60) => (v === null || v === undefined ? "" : String(v).trim().slice(0, max));
const cleanList = (v) => {
  const arr = Array.isArray(v) ? v : (typeof v === "string" && v.trim() ? v.split(/[、,，;；]/) : []);
  return [...new Set(arr.map((x) => str(x, 20)).filter((x) => x && !/^(无|没有|暂无|否|none|null)$/i.test(x)))].slice(0, 10);
};
const intIn = (v, lo, hi) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n) : null;
};
const numIn = (v, lo, hi) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};
const normGender = (v) => {
  const s = str(v, 8);
  if (/^(男|男性|男孩|男生|male|m)$/i.test(s) || /男孩|儿子/.test(s)) return "男";
  if (/^(女|女性|女孩|女生|female|f)$/i.test(s) || /女孩|女儿/.test(s)) return "女";
  return "";
};
function cnTimeText(iso) {
  const d = new Date(Date.parse(iso) + 8 * 3600000);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

// ---------------------------------------------------------------------------
// 家庭成员上下文
// ---------------------------------------------------------------------------
async function loadFamilyState(family_id) {
  const [ms, fs] = await Promise.all([
    db.from("members").select("id,alias,role,gender,birth_year,height_cm,weight_kg,profile,created_at").eq("family_id", family_id).is("deleted_at", null),
    db.from("families").select("member_limit,family_name,family_code").eq("id", family_id).limit(1)
  ]);
  return { members: ms?.data || [], family: fs?.data?.[0] || null };
}

// 最近新增/提到的成员（承接「她今年14岁了，身高163，体重55」这类省略主语的补充）
function latestMember(members, selfId) {
  const list = (members || []).slice().sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  return list.find((m) => m.id !== selfId) || list[0] || null;
}

// 规则判定「在补充档案事实」：年龄/身高/体重等数值，且不是点餐/记录指标
function looksLikeProfileFact(t) {
  const s = String(t || "");
  if (MENU_ASK_RE.test(s) || /(记一下|记下|记录一下|录入|帮我记)/.test(s)) return false;
  return /(\d{1,3}\s*(?:岁|周岁)|身高[^\d]{0,8}\d{2,3}|体重[^\d]{0,8}\d{2,3}|\d{2,3}(?:\.\d+)?\s*(?:cm|厘米|公分|kg|公斤|斤))/i.test(s);
}

// 从原话直接抽取档案补充项（模型漏抽时兜底）
function extractProfileFacts(rawText) {
  const t = String(rawText || "");
  const out = {};
  const age = t.match(/(\d{1,3})\s*(?:岁|周岁)/);
  if (age) out.age = Number(age[1]);
  const h = t.match(/身高[^\d]{0,8}(\d{2,3}(?:\.\d+)?)/) || t.match(/(\d{2,3}(?:\.\d+)?)\s*(?:cm|厘米|公分)/i);
  if (h) out.height_cm = Number(h[1]);
  const w = t.match(/体重[^\d]{0,8}(\d{2,3}(?:\.\d+)?)/) || t.match(/(\d{2,3}(?:\.\d+)?)\s*(?:kg|公斤)/i);
  if (w) out.weight_kg = Number(w[1]);
  else {
    const jin = t.match(/(\d{2,3}(?:\.\d+)?)\s*斤/);
    if (jin) out.weight_kg = Math.round((Number(jin[1]) / 2) * 10) / 10;
  }
  if (/她|女儿|妻子|老婆|妈妈|姐姐|妹妹|奶奶|外婆|阿姨/.test(t) && !/他|儿子|丈夫|老公|爸爸|哥哥|弟弟|爷爷|外公/.test(t)) out.gender = "女";
  else if (/他|儿子|丈夫|老公|爸爸|哥哥|弟弟|爷爷|外公/.test(t) && !/她|女儿|妻子|老婆|妈妈|姐姐|妹妹|奶奶|外婆/.test(t)) out.gender = "男";
  return out;
}

// 更新档案时的目标成员解析：显式称谓 → 原话提到的称呼 → 她/他/孩子按关系或最近新增成员 → 本人
function resolveUpdateTarget(members, hint, rawText, selfId) {
  const explicit = resolveMemberHint(members, hint, selfId);
  if (explicit) return explicit;
  const byName = members.find((m) => m.alias && String(rawText || "").includes(m.alias));
  if (byName) return byName;
  const t = String(rawText || "");
  if (/(她|女儿|妈妈|妻子|老婆|姐姐|妹妹|奶奶|外婆)/.test(t) && !/^(我|本人)/.test(t)) {
    const female = members.find((m) => m.id !== selfId && /女|小孩|孩子|女儿|姑娘|孙女|外孙女|妻子|妈妈|姐姐|妹妹|奶奶|外婆/.test(String(m.profile?.relation || "")));
    if (female) return female;
  }
  if (/(他|儿子|爸爸|丈夫|老公|哥哥|弟弟|爷爷|外公)/.test(t) && !/^(我|本人)/.test(t)) {
    const male = members.find((m) => m.id !== selfId && /男|小孩|孩子|儿子|男孩|孙子|外孙|丈夫|爸爸|哥哥|弟弟|爷爷|外公/.test(String(m.profile?.relation || "")));
    if (male) return male;
  }
  if (/(孩子|小孩|宝宝)/.test(t) && !/^(我|本人)/.test(t)) {
    const child = members.find((m) => m.id !== selfId && /小孩|孩子|女儿|儿子|宝宝/.test(String(m.profile?.relation || "")));
    if (child) return child;
  }
  if (!hint && !/^(我|本人|我自己)/.test(t) && looksLikeProfileFact(t)) {
    const fresh = latestMember(members, selfId);
    if (fresh) return fresh;
  }
  return members.find((m) => m.id === selfId) || null;
}

function memberBrief(members, selfId) {
  const Y = new Date().getFullYear();
  return members.map((m) => {
    const p = m.profile || {};
    const o = { 称谓: m.alias || "未命名" };
    if (m.id === selfId) o.是否本人 = true;
    if (p.relation) o.关系 = p.relation;
    if (m.gender && m.gender !== "unknown") o.性别 = m.gender;
    if (m.birth_year) o.年龄 = Math.max(1, Y - Number(m.birth_year));
    if (p.goal) o.饮食目标 = p.goal;
    if (Array.isArray(p.diseases) && p.diseases.length) o.慢性病 = p.diseases;
    if (Array.isArray(p.allergies) && p.allergies.length) o.过敏 = p.allergies;
    return o;
  });
}

function resolveMemberHint(members, hint, selfId) {
  const h = str(hint, 20);
  if (!h || /^(我|本人|自己|俺|咱|我的|本人自己)$/.test(h)) return members.find((m) => m.id === selfId) || null;
  const exact = members.find((m) => m.alias === h);
  if (exact) return exact;
  const byAlias = members.find((m) => m.alias && (m.alias.includes(h) || h.includes(m.alias)));
  if (byAlias) return byAlias;
  const byRel = members.find((m) => m.profile?.relation && (m.profile.relation === h || h.includes(m.profile.relation) || m.profile.relation.includes(h)));
  return byRel || null;
}

// ---------------------------------------------------------------------------
// 大模型分类
// ---------------------------------------------------------------------------
async function classify(text, members, selfId) {
  const bj = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 16).replace("T", " ");
  const fresh = latestMember(members, selfId);
  try {
    const r = await generateJSON([
      ["system", SYS_PROMPT],
      ["human", `当前北京时间：${bj}\n家庭成员：${JSON.stringify(memberBrief(members, selfId))}\n最近新增/正在补充档案的成员：${fresh ? fresh.alias : "无"}\n用户输入：${text}`]
    ], { temperature: 0, fallback: null });
    if (!r || typeof r !== "object") return null;
    const intent = str(r.intent, 30);
    if (!INTENT_ENUM.includes(intent)) return null;
    return r;
  } catch { return null; }
}

// ---------------------------------------------------------------------------
// add_member：家属/成员建档
// ---------------------------------------------------------------------------
function extractAliasFromText(t) {
  const s = String(t || "");
  const m = s.match(/(?:名叫|名字叫|名字是|叫做|叫|称呼为|称呼是|喊他|喊她|喊我)\s*[，,：:\s]?\s*([\u4e00-\u9fa5A-Za-z]{1,6})/);
  if (!m) return "";
  const v = m[1].replace(/(今年|今天|现在|是|吧|呀|啊|的|岁)+$/g, "");
  if (!v || v.length > 6 || /^(什么|啥|我|他|她|小孩|孩子|儿子|女儿)$/.test(v)) return "";
  return v;
}

function careTipFor(goal, relation, age) {
  const g = `${goal || ""} ${relation || ""}`;
  if (/长高|增高|身高|长个|发育/.test(g)) return "保证优质蛋白、钙和维生素 D 的摄入，三餐均衡、不挑食，并配合充足睡眠与户外运动";
  if (/减脂|减肥|控制体重|瘦身/.test(g)) return "控制总热量与油脂，主食适量，保证蛋白质和蔬菜";
  if (/控糖|降糖|血糖|糖尿病/.test(g)) return "控制精制糖与高升糖主食，主食粗细搭配、定时定量";
  if (/控盐|降血压|血压|高血压/.test(g)) return "少盐少腌制、少油，多吃新鲜蔬果";
  if (/增肌/.test(g)) return "补足优质蛋白，配合力量训练";
  if (/尿酸|痛风/.test(g)) return "限制高嘌呤食物，少海鲜浓汤与酒，多喝水";
  if (age && age < 18) return "保证优质蛋白、钙与蔬果，三餐规律、不挑食，少吃含糖饮料与油炸食品";
  return "";
}

async function handleAddMember(fields, rawText, ctx, members, family) {
  const modelAlias = str(fields.alias, 12).replace(/[，,。.！!？?\s]/g, "");
  const ruleAlias = extractAliasFromText(rawText);
  // 模型有时把「小孩/孩子」等关系词当称呼：优先采用「叫 X」里抽出的姓名
  const alias = (modelAlias && !/^(小孩|孩子|儿子|女儿|宝宝|老公|老婆|爱人|丈夫|妻子|父亲|母亲|爸爸|妈妈|爷爷|奶奶)$/.test(modelAlias))
    ? modelAlias
    : (ruleAlias || modelAlias);
  if (!alias) {
    return { action: "reply", text: "想为哪位家人建档？告诉我称呼就行，例如「我女儿叫小西，今年 14 岁」。", custom: null };
  }
  // 已有同名成员：转为补充/更新档案，不重复建人
  const existing = members.find((m) => m.alias === alias);
  if (existing) return handleUpdateProfile(fields, rawText, ctx, members, alias);

  const limit = Number(family?.member_limit || 8);
  if (members.length >= limit) {
    return { action: "reply", text: `家庭成员已达上限（${limit} 人），暂时不能再新增。如需调整成员，请到「家庭」页处理。`, custom: null };
  }

  const Y = new Date().getFullYear();
  const age = intIn(fields.age, 1, 120);
  let birthYear = intIn(fields.birth_year, 1900, Y);
  if (!birthYear && age) birthYear = Y - age;
  const gender = normGender(fields.gender);
  const height = numIn(fields.height_cm, 80, 250);
  const weight = numIn(fields.weight_kg, 20, 300);
  const relation = str(fields.relation, 12);
  const goal = str(fields.goal, 30);
  const diseases = cleanList(fields.diseases);
  const allergies = cleanList(fields.allergies);
  const medications = cleanList(fields.medications);
  const notes = str(fields.notes, 100);
  const careTip = str(fields.care_tip, 80) || careTipFor(goal, relation, age);

  const profile = {
    relation, goal, diseases, allergies, medications, religion: [],
    added_via: "conversation"
  };
  if (notes) profile.notes = notes;

  const row = {
    family_id: ctx.family_id,
    openid: `archive_${uuid()}`,
    alias,
    role: "member",
    status: "active",
    profile
  };
  if (gender) row.gender = gender;
  if (birthYear) row.birth_year = birthYear;
  if (height) row.height_cm = height;
  if (weight) row.weight_kg = weight;

  let newId = null;
  try {
    const { data: ins, error } = await db.from("members").insert(row).select("id");
    if (error) throw new Error(error.message || "insert failed");
    newId = ins?.[0]?.id || null;
  } catch (e) {
    console.error("[agent] add member failed:", e?.message || e);
    return { action: "reply", text: "建档保存失败，请稍后再试一次。", custom: null };
  }
  if (!newId) return { action: "reply", text: "建档保存失败，请稍后再试一次。", custom: null };

  // 建档事件留痕（原始文本 → 事件），供健康档案审计
  try {
    await db.from("health_events").insert({
      family_id: ctx.family_id,
      member_id: newId,
      event_type: "member_archive",
      raw_input_type: "text",
      raw_text: rawText,
      occurred_at: now(),
      source: "conversation",
      evidence: { added_by: ctx.member_id, alias, relation, age, birth_year: birthYear, goal, diseases, allergies, medications, notes },
      confidence: 1,
      status: "confirmed"
    });
  } catch (e) { console.error("[agent] member archive event failed:", e?.message || e); }

  const meta = [];
  if (relation) meta.push(`关系 ${relation}`);
  if (age) meta.push(`${age} 岁${birthYear ? `（${birthYear} 年生）` : ""}`);
  else if (birthYear) meta.push(`${birthYear} 年生`);
  if (gender) meta.push(gender);
  const lines = [`已把「${alias}」加入家庭成员档案${meta.length ? `（${meta.join(" · ")}）` : ""}。`];
  if (goal) lines.push(`健康目标记为「${goal}」。`);
  if (diseases.length || allergies.length || medications.length) {
    const bits = [];
    if (diseases.length) bits.push(`慢性病/忌口：${diseases.join("、")}`);
    if (allergies.length) bits.push(`过敏：${allergies.join("、")}`);
    if (medications.length) bits.push(`用药：${medications.join("、")}`);
    lines.push(`同时已归档：${bits.join("；")}（之后配餐会作为硬约束规避）。`);
  }
  if (careTip) lines.push(`日常饮食方向：${careTip}。`);
  lines.push(`还需要补充直接说，比如「${alias}对虾过敏」；想现在就按这个情况推荐菜谱，说「可以」即可。`);
  return { action: "reply", text: lines.join("\n"), custom: null };
}

// ---------------------------------------------------------------------------
// update_profile：补充/修改已有成员档案
// ---------------------------------------------------------------------------
async function handleUpdateProfile(fields, rawText, ctx, members, hint) {
  const set = (fields.set && typeof fields.set === "object") ? fields.set : {};
  const src = { ...fields, ...set };
  const targetHint = str(fields.target, 20) || str(fields.member, 20) || str(hint, 20);
  const target = resolveUpdateTarget(members, targetHint, rawText, ctx.member_id);
  if (!target) {
    const names = members.map((m) => m.alias).filter(Boolean).join("、") || "暂无";
    return { action: "reply", text: `没有找到「${targetHint || "这位成员"}」的档案，当前家庭成员有：${names}。请告诉我具体是哪一位，比如「我女儿小西对虾过敏」。`, custom: null };
  }

  const Y = new Date().getFullYear();
  const p = target.profile || {};
  const patch = {};
  const profileNext = { ...p };
  const changed = [];
  // 模型只抽取了部分字段：年龄/身高/体重/性别再从原话直接兜底抽取（如「她今年14岁了，身高已经163了，体重55」）
  const rawFacts = extractProfileFacts(rawText);

  const alias = str(src.alias, 12).replace(/[，,。.！!？?\s]/g, "");
  if (alias && alias !== target.alias) {
    if (members.some((m) => m.id !== target.id && m.alias === alias)) {
      return { action: "reply", text: `家庭里已经有叫「${alias}」的成员了，换个称呼再告诉我吧。`, custom: null };
    }
    patch.alias = alias; changed.push(`称呼→${alias}`);
  }
  const gender = normGender(src.gender) || rawFacts.gender || "";
  if (gender && gender !== target.gender) { patch.gender = gender; changed.push(`性别→${gender}`); }
  let birthYear = intIn(src.birth_year, 1900, Y);
  const age = intIn(src.age, 1, 120) || rawFacts.age || null;
  if (!birthYear && age) birthYear = Y - age;
  if (birthYear && Number(target.birth_year) !== birthYear) {
    patch.birth_year = birthYear; changed.push(`年龄→${Math.max(1, Y - birthYear)} 岁（${birthYear} 年生）`);
  }
  const height = numIn(src.height_cm, 80, 250) || numIn(rawFacts.height_cm, 80, 250);
  if (height && Number(target.height_cm) !== height) { patch.height_cm = height; changed.push(`身高→${height} cm`); }
  const weight = numIn(src.weight_kg, 20, 300) || numIn(rawFacts.weight_kg, 20, 300);
  if (weight && Number(target.weight_kg) !== weight) { patch.weight_kg = weight; changed.push(`体重→${weight} kg`); }
  const nativePlace = str(src.native_place, 30);
  if (nativePlace && nativePlace !== target.native_place) { patch.native_place = nativePlace; changed.push(`籍贯→${nativePlace}`); }
  const city = str(src.residence_city, 30);
  if (city && city !== target.residence_city) { patch.residence_city = city; changed.push(`现居→${city}`); }
  const staple = str(src.staple_pref, 10);
  if (staple && staple !== target.staple_pref) { patch.staple_pref = staple; changed.push(`主食偏好→${staple}`); }
  const relation = str(src.relation, 12);
  if (relation && relation !== (p.relation || "")) { profileNext.relation = relation; changed.push(`关系→${relation}`); }
  const goal = str(src.goal, 30);
  if (goal && goal !== (p.goal || "")) { profileNext.goal = goal; changed.push(`饮食目标→${goal}`); }

  const listFields = [["diseases", "慢性病/忌口"], ["allergies", "过敏"], ["medications", "用药"], ["religion", "饮食禁忌"]];
  for (const [key, label] of listFields) {
    const cur = Array.isArray(p[key]) ? p[key].map(String) : [];
    const add = cleanList(fields[key]).filter((x) => !cur.some((c) => c.includes(x) || x.includes(c)));
    const next = [...cur, ...add];
    if (add.length) {
      profileNext[key] = next;
      changed.push(`新增${label}：${add.join("、")}`);
    }
  }
  const remove = cleanList(fields.remove);
  if (remove.length) {
    for (const [key, label] of listFields) {
      const cur = Array.isArray(profileNext[key]) ? profileNext[key].map(String) : (Array.isArray(p[key]) ? p[key].map(String) : []);
      const kept = cur.filter((c) => !remove.some((r) => c.includes(r) || r.includes(c)));
      if (kept.length !== cur.length) {
        profileNext[key] = kept;
        changed.push(`移除${label}：${cur.filter((c) => !kept.includes(c)).join("、")}`);
      }
    }
  }

  if (!changed.length) {
    return { action: "reply", text: `没有识别到「${target.alias || "您"}」需要修改的具体内容。可以这样说：「我有高血压」「${target.alias || "我"}对虾过敏」「把目标改成控糖」。`, custom: null };
  }

  patch.profile = profileNext;
  patch.updated_at = now();
  try {
    const { error } = await db.from("members").update(patch).eq("id", target.id).eq("family_id", ctx.family_id);
    if (error) throw new Error(error.message || "update failed");
  } catch (e) {
    console.error("[agent] update profile failed:", e?.message || e);
    return { action: "reply", text: "档案更新失败，请稍后再试一次。", custom: null };
  }
  try {
    await db.from("health_events").insert({
      family_id: ctx.family_id,
      member_id: target.id,
      event_type: "profile_update",
      raw_input_type: "text",
      raw_text: rawText,
      occurred_at: now(),
      source: "conversation",
      evidence: { updated_by: ctx.member_id, changed, patch: { alias: patch.alias, gender: patch.gender, birth_year: patch.birth_year, height_cm: patch.height_cm, weight_kg: patch.weight_kg, goal: profileNext.goal || null, diseases: profileNext.diseases || [], allergies: profileNext.allergies || [] } },
      confidence: 1,
      status: "confirmed"
    });
  } catch (e) { console.error("[agent] profile update event failed:", e?.message || e); }

  const who = target.id === ctx.member_id ? "您" : `「${target.alias}」`;
  return {
    action: "reply",
    text: `已更新${who}的档案：${changed.join("；")}。\n\n之后配餐会按最新档案执行。想现在推荐菜谱，说「可以」即可。`,
    custom: null
  };
}

// ---------------------------------------------------------------------------
// record_measurement：身体指标入库
// ---------------------------------------------------------------------------
const MEASURE_RANGE = { blood_pressure: [50, 260], blood_glucose: [0.5, 40], weight: [20, 300], oxygen: [50, 100], temperature: [30, 45] };
const MEASURE_UNIT = { blood_pressure: "mmHg", blood_glucose: "mmol/L", weight: "kg", oxygen: "%", temperature: "℃" };
const MEASURE_LABEL = { blood_pressure: "血压", blood_glucose: "血糖", weight: "体重", oxygen: "血氧", temperature: "体温" };
const METRIC_ALIAS = [
  [/血压|高压|低压|收缩压|舒张压|blood.?pressure|^bp$/i, "blood_pressure"],
  [/血糖|blood.?glucose|glucose/i, "blood_glucose"],
  [/体重|称重|weight/i, "weight"],
  [/血氧|氧饱和|oxygen|spo2/i, "oxygen"],
  [/体温|温度|temperature|发烧度数/i, "temperature"]
];

async function handleMeasurement(fields, ctx, members, memberHint) {
  let metric = str(fields.metric, 20);
  if (!MEASURE_LABEL[metric]) {
    const hit = METRIC_ALIAS.find(([re]) => re.test(metric));
    metric = hit ? hit[1] : "";
  }
  if (!metric) {
    return { action: "reply", text: "想记录哪一项指标？可以这样说：「记一下血压 128/82 脉搏 76」「记录血糖 5.6」「体重 68.5」。", custom: null };
  }
  const target = resolveMemberHint(members, memberHint, ctx.member_id) || members.find((m) => m.id === ctx.member_id) || { id: ctx.member_id, alias: "" };
  const isSelf = target.id === ctx.member_id;
  const whoTail = isSelf ? "您" : `「${target.alias}」`;
  const measured_at = now();
  const rows = [];
  let reply = "";

  if (metric === "blood_pressure") {
    let sys = intIn(fields.systolic, 50, 260);
    let dia = intIn(fields.diastolic, 30, 200);
    let pulse = intIn(fields.pulse, 30, 220);
    if ((sys === null || dia === null) && fields.value != null) {
      const m = String(fields.value).match(/(\d{2,3})\s*[/／]\s*(\d{2,3})/);
      if (m) { sys = intIn(m[1], 50, 260); dia = intIn(m[2], 30, 200); }
    }
    if (sys === null || dia === null) {
      return { action: "reply", text: "请带上具体数值再记录，例如：记一下血压 128/82 脉搏 76（或「记录血压 高压 128 低压 82」）。", custom: null };
    }
    rows.push({ family_id: ctx.family_id, member_id: target.id, metric: "blood_pressure", value: sys, unit: "mmHg", measured_at });
    rows.push({ family_id: ctx.family_id, member_id: target.id, metric: "blood_pressure_dia", value: dia, unit: "mmHg", measured_at });
    if (pulse !== null) rows.push({ family_id: ctx.family_id, member_id: target.id, metric: "pulse", value: pulse, unit: "次/分", measured_at });
    reply = `已记录${whoTail}的血压：${sys}/${dia} mmHg${pulse !== null ? ` · 脉搏 ${pulse} 次/分` : ""}（${cnTimeText(measured_at)}）。打开「记录」页说「最近血压」即可查看。`;
  } else {
    const value = numIn(fields.value, MEASURE_RANGE[metric][0], MEASURE_RANGE[metric][1]);
    if (value === null) {
      return { action: "reply", text: `请带上具体数值再记录，例如：记一下${MEASURE_LABEL[metric]} ${metric === "weight" ? "68.5" : metric === "blood_glucose" ? "5.6" : metric === "oxygen" ? "98" : "36.5"}。`, custom: null };
    }
    rows.push({ family_id: ctx.family_id, member_id: target.id, metric, value, unit: MEASURE_UNIT[metric], measured_at });
    reply = `已记录${whoTail}的${MEASURE_LABEL[metric]}：${value} ${MEASURE_UNIT[metric]}（${cnTimeText(measured_at)}）。打开「记录」页说「最近${MEASURE_LABEL[metric]}」即可查看。`;
  }

  try {
    for (const r of rows) {
      const { error } = await db.from("measurements").insert(r);
      if (error) throw new Error(error.message || "insert failed");
    }
  } catch (e) {
    console.error("[agent] router measurement failed:", e?.message || e);
    return { action: "reply", text: "记录保存失败，请稍后再试，或到「记录」页用手写输入/语音记录。", custom: null };
  }
  return { action: "reply", text: reply, custom: null };
}

// ---------------------------------------------------------------------------
// short_state：近期身体状态采集/康复（使用模型给出的状态码与成员）
// ---------------------------------------------------------------------------
async function handleShortState(fields, rawText, ctx, hint, alsoMenu) {
  const codes = (Array.isArray(fields.states) ? fields.states : [])
    .map((c) => str(c, 20)).filter((c) => SHORT_STATE_META[c]);
  const resolved = fields.resolved === true || /(好了|康复|痊愈|退烧了|不烧了|不咳嗽了|没事了|恢复了)/.test(rawText);
  if (!codes.length && !resolved) return null; // 未拿到有效状态：交回规则兜底
  const memberHint = str(fields.member, 20) || hint;
  const res = await applyShortState({ rawText, codes, resolved, memberHint }, ctx);
  if (res.kind === "captured" || res.kind === "recovered") {
    if (alsoMenu || MENU_ASK_RE.test(rawText)) return { action: "menu" };
    const text = res.kind === "recovered"
      ? buildRecoveryReply(res)
      : buildShortStateReply({ who: res.who, hits: res.hits, fresh: res.fresh });
    return { action: "reply", text, custom: null };
  }
  if (alsoMenu || MENU_ASK_RE.test(rawText)) return { action: "menu" };
  return {
    action: "reply",
    text: resolved ? "目前没有正在跟踪中的身体状态需要解除；如果还有其他不适，直接告诉我就行。" : "这次没有记录到明确的身体状态，可以具体说说，比如「我最近有点感冒」「小西今天拉肚子」。",
    custom: null
  };
}

// ---------------------------------------------------------------------------
// off_topic / chat：与饮食无关的话题（天气、日期、问候、闲聊…）
// 统一口径：固定前缀「我是您的饮食助理，关注您的营养健康。」+ 一句贴合语境的补充，绝不出菜谱
// ---------------------------------------------------------------------------
const OFFTOPIC_PREFIX = "我是您的饮食助理，关注您的营养健康。";
const BAD_HINT_RE = /(菜谱|推荐|吃什么|吃啥|配餐|菜单|道菜|做法)/;
const DATE_Q_RE = /(几号|几月|几月几号|日期|星期几|周几|礼拜几|今天.{0,4}(号|日)|今年.{0,4}年|哪一年|什么日子|日历)/;
const WEATHER_Q_RE = /(天气|气温|下雨|下雪|刮风|降温|升温|冷不冷|热不热|雾霾|台风|几度)/;
const GREET_Q_RE = /^(你好|您好|在吗|在不在|嗨|哈喽|hi|hello|早上好|中午好|下午好|晚上好|早安|晚安)/i;

function cnTodayText() {
  const d = new Date(Date.now() + 8 * 3600000);
  const wd = ["日", "一", "二", "三", "四", "五", "六"][d.getUTCDay()];
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日（星期${wd}）`;
}

function offTopicSuffix(parsed, raw) {
  const t = String(raw || "");
  // 问日期/星期：直接用服务器北京时间给准确答案，避免模型口算偏差
  if (DATE_Q_RE.test(t)) return `今天是${cnTodayText()}。`;
  const modelHint = str(parsed?.reply, 40) || str(parsed?.fields?.hint, 40);
  if (modelHint && !BAD_HINT_RE.test(modelHint) && !/^(ok|好的|无|暂无)$/i.test(modelHint)) return modelHint;
  if (WEATHER_Q_RE.test(t)) {
    return /(冷|降温|下雨|下雪|刮风)/.test(t)
      ? "变天时记得添衣，请您注意保暖。"
      : "我这边看不到实时天气，出门前留意天气变化，注意保暖、适时增减衣物。";
  }
  if (GREET_Q_RE.test(t)) return "您好，有什么饮食或健康方面的事，随时跟我说。";
  return "饮食、营养、档案或提醒方面的问题，随时可以问我。";
}

function handleOffTopic(parsed, raw) {
  return { action: "reply", text: OFFTOPIC_PREFIX + offTopicSuffix(parsed, raw), custom: null };
}

// 规则兜底（模型不可用/分拣失败时）：与饮食无关的话题也按统一口径回应，绝不出菜谱
export function offTopicFallback(raw) {
  return OFFTOPIC_PREFIX + offTopicSuffix(null, raw);
}

function feedbackReply(parsed) {
  let t = str(parsed?.reply, 160).replace(/\s+/g, " ");
  if (t && /(治疗|确诊|处方|治愈|疗效)/.test(t)) t = "";
  return t || "谢谢反馈，已记下这次的口味评价。下次想吃得清淡些，可以直接说「少盐少油」再推荐。";
}

// ---------------------------------------------------------------------------
// query：真实查询历史记录/档案/提醒/计划
// ---------------------------------------------------------------------------
const QUERY_METRICS = [
  [/血压|高压|低压|收缩压|舒张压/, "blood_pressure"],
  [/血糖/, "blood_glucose"],
  [/体重|多重|称重/, "weight"],
  [/血氧|氧饱和/, "oxygen"],
  [/体温|发烧几度/, "temperature"]
];
const METRIC_NAME = { blood_pressure: "血压", blood_pressure_dia: "舒张压", pulse: "脉搏", blood_glucose: "血糖", weight: "体重", oxygen: "血氧", temperature: "体温" };
const MEAL_NAME = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "加餐" };
const CYCLE_NAME = { daily: "每天", weekly: "每周", monthly: "每月", quarterly: "每季", once: "单次" };

function bjTime(iso) {
  const d = new Date(Date.parse(iso) + 8 * 3600000);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

async function handleQuery(fields, rawText, ctx, members) {
  const t = String(rawText || "");
  const topic = str(fields?.topic, 20);
  const allFamily = /(全家|家人|大家)/.test(t);
  const hintMember = str(fields?.member, 20);
  const target = allFamily ? null : (resolveMemberHint(members, hintMember, ctx.member_id) || members.find((m) => m.id === ctx.member_id) || null);
  const nameOf = (id) => (id === ctx.member_id ? "您" : (members.find((m) => m.id === id)?.alias || "成员"));

  // 1) 提醒
  if (/提醒|闹钟/.test(t) || topic === "提醒") {
    try {
      const { data } = await db.from("reminders").select("title,task_type,cycle,time_points,next_due_at,status,member_id")
        .eq("family_id", ctx.family_id).eq("status", "active").is("deleted_at", null).order("next_due_at", { ascending: true }).limit(10);
      if (!data?.length) return { action: "reply", text: "当前没有进行中的提醒。可以这样说「每天7点提醒我爸量血压」，或到「提醒」页新建。", custom: null };
      const lines = data.map((r) => `· ${nameOf(r.member_id)} ${r.title || "提醒"}（${CYCLE_NAME[r.cycle] || r.cycle} ${(r.time_points || []).join("、")}${r.next_due_at ? `，下次 ${bjTime(r.next_due_at).slice(5)}` : ""}）`);
      return { action: "reply", text: `您家进行中的提醒（${data.length} 条）：\n${lines.join("\n")}\n可在「提醒」页编辑、暂停或结束。`, custom: null };
    } catch { /* 落到兜底 */ }
  }
  // 2) 健康计划
  if (/计划|坚持|打卡|完成率/.test(t) || topic === "计划") {
    try {
      const { data } = await db.from("health_plans").select("plan_type,status,adherence_days,streak_days,completion_rate,start_date,end_date,member_id")
        .eq("family_id", ctx.family_id).eq("status", "active").is("deleted_at", null).limit(5);
      if (!data?.length) return { action: "reply", text: "当前没有进行中的健康计划。可在「档案 → 健康计划」里选择减脂、控糖、增肌或自定义模板创建，也可以直接对我说「我要一个月减脂3公斤」。", custom: null };
      const lines = data.map((p) => `· ${nameOf(p.member_id)} ${p.plan_type}计划（${p.start_date || ""} 至 ${p.end_date || ""}）：已坚持 ${p.adherence_days || 0} 天、连续 ${p.streak_days || 0} 天、完成率 ${Number(p.completion_rate) || 0}%`);
      return { action: "reply", text: `进行中的健康计划：\n${lines.join("\n")}\n每日打卡与里程碑在「档案 → 健康计划」查看。`, custom: null };
    } catch { /* 落到兜底 */ }
  }
  // 3) 身体指标
  const mHit = QUERY_METRICS.find(([re]) => re.test(t));
  if (mHit) {
    const metric = mHit[1];
    const metrics = metric === "blood_pressure" ? ["blood_pressure", "blood_pressure_dia", "pulse"] : [metric];
    try {
      let q = db.from("measurements").select("member_id,metric,value,unit,measured_at").eq("family_id", ctx.family_id).in("metric", metrics);
      if (target) q = q.eq("member_id", target.id);
      const { data } = await q.order("measured_at", { ascending: false }).limit(30);
      const whoLabel = target && target.id !== ctx.member_id ? target.alias : "您";
      const demo = metric === "weight" ? "68.5" : metric === "blood_glucose" ? "5.6" : metric === "blood_pressure" ? "128/82" : metric === "oxygen" ? "98" : "36.5";
      if (!data?.length) {
        return { action: "reply", text: `还没有找到${whoLabel}的${METRIC_NAME[metric]}记录。可以直接说「记一下${METRIC_NAME[metric]} ${demo}」，或到「记录」页录入。`, custom: null };
      }
      let lines;
      if (metric === "blood_pressure") {
        const dia = new Map(), pulse = new Map();
        for (const r of data) {
          if (r.metric === "blood_pressure_dia") dia.set(`${r.member_id}|${r.measured_at}`, Number(r.value));
          if (r.metric === "pulse") pulse.set(`${r.member_id}|${r.measured_at}`, Number(r.value));
        }
        lines = data.filter((r) => r.metric === "blood_pressure").slice(0, 5).map((r) => {
          const k = `${r.member_id}|${r.measured_at}`;
          const d = dia.get(k), p = pulse.get(k);
          return `· ${bjTime(r.measured_at).slice(5)} ${nameOf(r.member_id)} ${Number(r.value)}${d !== undefined ? "/" + d : ""} mmHg${p !== undefined ? ` · 脉搏 ${p}` : ""}`;
        });
      } else {
        lines = data.slice(0, 5).map((r) => `· ${bjTime(r.measured_at).slice(5)} ${nameOf(r.member_id)} ${Number(r.value)} ${r.unit || ""}`.trim());
      }
      if (!lines.length) return { action: "reply", text: `还没有找到${whoLabel}的${METRIC_NAME[metric]}记录，可到「记录」页录入。`, custom: null };
      return { action: "reply", text: `${whoLabel}最近的${METRIC_NAME[metric]}记录（${lines.length} 条）：\n${lines.join("\n")}\n完整记录可在「记录」页查看。`, custom: null };
    } catch { /* 落到兜底 */ }
  }
  // 4) 菜谱/菜单
  if (/菜谱|菜单|吃了什么|吃过什么|吃啥了|上周|过去一周|近7天|近一周|这周|上月|上个月/.test(t) || topic === "菜谱") {
    try {
      const days = /上月|上个月/.test(t) ? 30 : 7;
      const since = beijingDate(-(days - 1));
      const { data } = await db.from("recommendation_logs").select("id,served_date,meal_type,dishes,nutrition_report")
        .eq("family_id", ctx.family_id).gte("served_date", since).order("served_date", { ascending: false }).limit(8);
      if (!data?.length) return { action: "reply", text: `最近 ${days} 天还没有菜谱记录。说「现在吃什么」我就可以为您推荐一餐。`, custom: null };
      const lines = data.map((r) => {
        const names = (Array.isArray(r.dishes) ? r.dishes : []).map((d) => d?.name || d?.dish_name).filter(Boolean).join("、");
        const kcal = r.nutrition_report?.total_kcal ?? r.nutrition_report?.kcal ?? null;
        return `· ${r.served_date} ${MEAL_NAME[r.meal_type] || r.meal_type || ""}：${names || "（菜品）"}${kcal ? `，约 ${Math.round(Number(kcal))} kcal` : ""}`;
      });
      return { action: "reply", text: `最近 ${days} 天的菜谱（${data.length} 餐）：\n${lines.join("\n")}\n打开「记录」页可查看完整菜单与食材清单。`, custom: null };
    } catch { /* 落到兜底 */ }
  }
  // 5) 档案
  if (/档案|身体信息|健康信息|资料|成员|家里人|家人|几口人/.test(t) || topic === "档案") {
    if (!members.length) return { action: "reply", text: "还没有成员档案。可以说「我爸今年 62 岁，有高血压」来建档。", custom: null };
    const Y = new Date(Date.now() + 8 * 3600000).getUTCFullYear();
    const lines = members.map((m) => {
      const p = m.profile || {};
      const bits = [];
      if (m.id === ctx.member_id) bits.push("本人");
      if (p.relation) bits.push(p.relation);
      if (m.birth_year) bits.push(`${Math.max(1, Y - Number(m.birth_year))} 岁`);
      if (m.gender === "男" || m.gender === "女") bits.push(m.gender);
      if (m.height_cm) bits.push(`${Number(m.height_cm)} cm`);
      if (m.weight_kg) bits.push(`${Number(m.weight_kg)} kg`);
      if (p.goal) bits.push(`目标：${p.goal}`);
      if (p.diseases?.length) bits.push(`慢性病：${p.diseases.join("、")}`);
      if (p.allergies?.length) bits.push(`过敏：${p.allergies.join("、")}`);
      if (p.medications?.length) bits.push(`用药：${p.medications.join("、")}`);
      return `· ${m.alias || "未命名"}（${bits.join("，") || "—"}）`;
    });
    return { action: "reply", text: `家庭档案（共 ${members.length} 人）：\n${lines.join("\n")}\n想补充或修改，直接说「我有高血压」「小西对虾过敏」就行。`, custom: null };
  }
  return { action: "reply", text: "想查哪一项？可以这样问：「最近血压」「过去一周菜谱」「我的档案」「有哪些提醒」「健康计划坚持得怎么样」。", custom: null };
}

// ---------------------------------------------------------------------------
// 入口：对所有非出餐消息做分拣与按类归档
// 返回 { action: "menu" } | { action: "reply", text, custom } | null（模型不可用，调用方走规则兜底）
// ---------------------------------------------------------------------------
// PRD 4.11 / 4.14：对话创建定时提醒与健康计划
// ---------------------------------------------------------------------------
const TASK_TYPE_ALIAS = { "血压": "blood_pressure", "血糖": "blood_glucose", "体重": "weight", "服药": "medication", "用药": "medication", "喝水": "water", "饮水": "water", "饮食记录": "diet_log", "复诊": "followup" };
function bjDate(offset = 0) { return new Date(Date.now() + 8 * 3600000 + offset * 86400000).toISOString().slice(0, 10); }
function nextDueBeijing(tps, cycle = "daily") {
  const list = Array.isArray(tps) && tps.length ? tps : ["08:00"];
  const nowMs = Date.now();
  for (let d = 0; d < 95; d++) {
    const day = bjDate(d);
    for (const tp of list) {
      const [hh, mm] = String(tp || "08:00").split(":").map(Number);
      const ms = Date.parse(`${day}T${String(hh || 8).padStart(2, "0")}:${String(mm || 0).padStart(2, "0")}:00+08:00`);
      if (ms > nowMs) return new Date(ms).toISOString();
    }
    if (cycle === "once") break;
  }
  return new Date(nowMs + 3600000).toISOString();
}
async function handleCreateReminder(fields, rawText, ctx, members) {
  const who = resolveMemberHint(members, str(fields.member || fields.target, 20) || str(ctx.member_alias, 20), ctx.member_id);
  if (!who) return { action: "reply", text: "想为哪位家人设置提醒？告诉我称呼与提醒时间就行，例如「每天7点提醒我爸量血压」。", custom: null };
  let timePoints = Array.isArray(fields.time_points) ? fields.time_points.map((x) => String(x).trim()).filter((x) => /^\d{1,2}:\d{2}$/.test(x)) : [];
  if (!timePoints.length) {
    const m = rawText.match(/(\d{1,2})\s*[:：点]\s*(\d{0,2})/g) || [];
    timePoints = m.map((x) => x.replace(/[点：:]/g, ":").replace(/:$/, ":00")).map((x) => x.split(":").length === 2 ? x : x + ":00");
  }
  if (!timePoints.length) return { action: "reply", text: "请问每天几点提醒？例如「每天 7:00 和 19:00 量血压」。", custom: null };
  const cycle = ["daily", "weekly", "monthly", "quarterly", "once"].includes(fields.cycle) ? fields.cycle : "daily";
  const rawType = str(fields.task_type, 30);
  const taskType = TASK_TYPE_ALIAS[rawType] || (/血压|blood_pressure/.test(rawType + rawText) ? "blood_pressure"
    : /血糖|blood_glucose/.test(rawType + rawText) ? "blood_glucose"
    : /体重|weight/.test(rawType + rawText) ? "weight"
    : /服药|吃药|用药|medication/.test(rawType + rawText) ? "medication" : "diet_log");
  const title = str(fields.title, 60) || `${who.alias || "成员"}·${rawText.slice(0, 20)}`;
  const isMeasure = /blood_pressure|blood_glucose|weight/.test(taskType);
  const guardian = isMeasure ? resolveMemberHint(members, str(fields.guardian, 20), null) : null;
  const next = nextDueBeijing(timePoints, cycle);
  const { error } = await db.from("reminders").insert({
    family_id: ctx.family_id, member_id: who.id, initiator_member_id: ctx.member_id,
    guardian_member_id: guardian && guardian.id !== who.id ? guardian.id : null,
    task_type: taskType, title, cycle, time_points: timePoints,
    dose_note: str(fields.dose_note, 120) || null,
    escalation: { remind_min: 30, miss_hours: 2, guardian_notify: !!(guardian && guardian.id !== who.id) },
    next_due_at: next, status: "active"
  });
  if (error) return { action: "reply", text: "提醒保存失败，请稍后再试，或到「提醒」页手动新建。", custom: null };
  const cyc = { daily: "每天", weekly: "每周", monthly: "每月", quarterly: "每季", once: "单次" }[cycle];
  return { action: "reply", text: `已为${who.alias || "成员"}设置提醒：${title}（${cyc} ${timePoints.join("、")}，北京时间）。下次提醒 ${next.slice(0, 16).replace("T", " ")}。可在「提醒」页编辑、暂停或跳过。`, custom: null };
}
async function handleHealthPlan(fields, rawText, ctx, members) {
  const action = str(fields.action, 10) || "create";
  if (action === "query" || /坚持|完成率|计划怎么样/.test(rawText)) {
    const { data } = await db.from("health_plans").select("plan_type,status,adherence_days,streak_days,completion_rate,start_date,end_date")
      .eq("family_id", ctx.family_id).eq("status", "active").is("deleted_at", null).limit(5);
    if (!data?.length) return { action: "reply", text: "当前没有进行中的健康计划。可在「档案 → 健康计划」里选择减脂、控糖、增肌或自定义模板创建。", custom: null };
    const lines = data.map((p) => `${p.plan_type}计划：已坚持 ${p.adherence_days || 0} 天、连续 ${p.streak_days || 0} 天、完成率 ${p.completion_rate || 0}%`).join("；");
    return { action: "reply", text: `您当前进行中的计划：${lines}。每日打卡与里程碑请在「档案 → 健康计划」查看。`, custom: null };
  }
  const who = resolveMemberHint(members, str(fields.member || fields.target, 20), ctx.member_id);
  if (!who) return { action: "reply", text: "想为谁制定健康计划？告诉我称呼与目标即可。", custom: null };
  const target = str(fields.plan_type, 12) || (/减脂|减肥/.test(rawText) ? "减脂" : /控糖|血糖/.test(rawText) ? "控糖" : /增肌/.test(rawText) ? "增肌" : "自定义");
  const tplMap = { "减脂": ["fat_loss", "少油、高蛋白、高纤维、控制精制主食"], "控糖": ["sugar_control", "低升糖主食、先菜后饭、少糖少油"], "增肌": ["muscle_gain", "优质蛋白、训练日加餐、充足主食"] };
  const [templateId, direction] = tplMap[target] || ["custom", "按目标与已确认档案定制，医嘱硬约束优先"];
  const days = Math.min(180, Math.max(7, Number(fields.days) || (/半年|6\s*个月/.test(rawText) ? 180 : /(\d+)\s*个?月/.exec(rawText) ? Number(/(\d+)\s*个?月/.exec(rawText)[1]) * 30 : 30)));
  const start = bjDate(), end = bjDate(days);
  const { error } = await db.from("health_plans").insert({
    family_id: ctx.family_id, member_id: who.id, plan_type: target, template_id: templateId,
    goal: { target: str(fields.target, 80) || rawText.slice(0, 40), meal_direction: direction, meals: ["breakfast", "lunch", "dinner"] },
    start_date: start, end_date: end, status: "active"
  });
  if (error) return { action: "reply", text: "计划保存失败，请到「档案 → 健康计划」手动创建。", custom: null };
  return { action: "reply", text: `已为${who.alias || "成员"}建立${target}计划（${start} 至 ${end}）：${direction}。计划只影响推荐方向，不覆盖过敏、宗教、疾病与医嘱等硬约束；每日打卡与坚持度请在「档案 → 健康计划」查看。`, custom: null };
}

// ---------------------------------------------------------------------------
// deps 仅用于本地测试注入分类器（生产不传，直接用大模型 classify）
export async function routeUserMessage(text, ctx, deps = {}) {
  const t = String(text || "").trim();
  if (!t || !ctx?.family_id || !ctx?.member_id) return null;
  let familyState;
  try { familyState = await loadFamilyState(ctx.family_id); } catch { return null; }
  const { members, family } = familyState;
  const parsed = await (deps.classify || classify)(t, members, ctx.member_id);
  if (!parsed) return null;

  const intent = str(parsed.intent, 30);
  const rawFields = parsed.fields && typeof parsed.fields === "object" ? parsed.fields : (parsed.data && typeof parsed.data === "object" ? parsed.data : {});
  const hint = str(parsed.member, 20);
  const alsoMenu = parsed.also_menu === true;

  // 新成员建档句式优先（即使模型判成 chat / update_profile 也按 add_member 落库）
  if (intent !== "add_member" && looksLikeNewMember(t, members)) {
    return handleAddMember(rawFields, t, ctx, members, family);
  }

  switch (intent) {
    case "menu":
      // 保护：模型误把天气/日期/闲聊判成 menu 时，句子里没有点餐特征就不出菜谱，按无关话题回应
      return looksLikeMenuRequest(t) ? { action: "menu" } : handleOffTopic(parsed, t);
    case "feedback":
      return { action: "reply", text: feedbackReply(parsed), custom: null };
    case "chat":
    case "off_topic": {
      // 保护：句子里确实在问吃什么/要菜谱时，即使模型判成闲聊也按出餐处理（避免漏出菜单）
      if (looksLikeMenuRequest(t)) return { action: "menu" };
      return handleOffTopic(parsed, t);
    }
    case "add_member": return handleAddMember(rawFields, t, ctx, members, family);
    case "update_profile": return handleUpdateProfile(rawFields, t, ctx, members, hint);
    case "record_measurement": return handleMeasurement(rawFields, ctx, members, hint || str(rawFields.member, 20));
    case "short_state": return handleShortState(rawFields, t, ctx, hint, alsoMenu);
    case "create_reminder": return handleCreateReminder(rawFields, t, ctx, members);
    case "health_plan": return handleHealthPlan(rawFields, t, ctx, members);
    case "query": return handleQuery(rawFields, t, ctx, members);
    default: return null;
  }
}

// 规则判定「在介绍一位新家人」：句子里有「叫 X」的姓名 + 年龄/亲属/健康目标等特征，且不是在问吃什么；
// 命中且该称呼尚不存在时，即使模型判成 chat/update_profile 也按 add_member 处理，避免错归档
function looksLikeNewMember(t, members) {
  if (MENU_ASK_RE.test(t)) return false;
  const alias = extractAliasFromText(t);
  if (!alias) return false;
  if (members.some((m) => m.alias === alias)) return false;
  return /(\d+\s*(?:岁|周岁)|小孩|孩子|儿子|女儿|宝宝|老公|老婆|爱人|丈夫|妻子|爸爸|妈妈|父亲|母亲|爷爷|奶奶|外公|外婆|哥哥|姐姐|弟弟|妹妹|长高|增高|发育|过敏|高血压|糖尿病|痛风)/.test(t);
}

// 规则兜底（模型不可用/超时时）：识别「新增家庭成员」句式，避免这类信息被当作配餐请求直接出菜单
export async function tryRuleArchive(text, ctx) {
  const t = String(text || "").trim();
  if (!t || !ctx?.family_id || !ctx?.member_id) return null;
  if (MENU_ASK_RE.test(t)) return null;
  let state;
  try { state = await loadFamilyState(ctx.family_id); } catch { return null; }
  // 规则兜底：设置定时提醒 / 健康计划
  if (/提醒|定个闹钟/.test(t) && /\d{1,2}\s*[:：点]/.test(t)) {
    const res = await handleCreateReminder({}, t, ctx, state.members);
    return res && res.action === "reply" ? { text: res.text, custom: null } : null;
  }
  if (/(减脂|控糖|增肌|健康计划|减\s*\d+\s*公斤|减肥)/.test(t) && /(计划|个月|周|我要|帮我|制定)/.test(t)) {
    const res = await handleHealthPlan({}, t, ctx, state.members);
    return res && res.action === "reply" ? { text: res.text, custom: null } : null;
  }
  if (!looksLikeNewMember(t, state.members)) return null;
  const fields = { alias: extractAliasFromText(t) };
  const mA = t.match(/(\d{1,3})\s*(?:岁|周岁)/);
  if (mA) fields.age = Number(mA[1]);
  const mR = t.match(/(小孩|孩子|儿子|女儿|宝宝|老公|老婆|爱人|丈夫|妻子|爸爸|妈妈|父亲|母亲|爷爷|奶奶|外公|外婆|哥哥|姐姐|弟弟|妹妹)/);
  if (mR) fields.relation = mR[1];
  const mG = t.match(/(长高|增高|减肥|减脂|控制体重|控糖|增肌|控盐)/);
  if (mG) fields.goal = mG[1];
  const mAllergy = t.match(/(?:对|吃)?([\u4e00-\u9fa5]{1,4})过敏/);
  if (mAllergy && !/^(有点|很|不)/.test(mAllergy[1])) fields.allergies = [mAllergy[1]];
  const res = await handleAddMember(fields, t, ctx, state.members, state.family);
  return res && res.action === "reply" ? { text: res.text, custom: res.custom || null } : null;
}

export { cnTimeText };
