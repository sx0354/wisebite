// 对话式「一次一问」建档流程（PRD 4.2 / 5.2 / 4.4.6）
// 覆盖信息档案各类别：逐题提问、解析回答、写入 members 与 diet_rule_sets，
// 提问进度存 agent_sessions.context_summary.profile_flow，支持「跳过」与「补一下档案」续补。
import { db, now } from "./db.js";
import { generateJSON } from "./llm.js";

export const PROFILE_QUESTIONS = [
  { key: "gender", label: "性别", type: "enum", question: "请问您是男性还是女性？请直接回答「男」或「女」（答「跳过」可暂不填）。" },
  { key: "birth_year", label: "出生年份", type: "year", question: "您是哪一年出生的？例如「1976年」（答「跳过」可暂不填）。" },
  { key: "height_cm", label: "身高", type: "number", question: "您的身高大约是多少厘米？例如「170」（答「跳过」可暂不填）。" },
  { key: "weight_kg", label: "体重", type: "number", question: "您的体重大约是多少公斤？例如「68」（答「跳过」可暂不填）。" },
  { key: "native_place", label: "籍贯与成长地", type: "text", question: "您是哪里人、在哪里长大？例如「山西太原」（籍贯优先于现居地，决定主食与菜系偏好）。" },
  { key: "residence_city", label: "现居城市", type: "text", question: "您现在住在哪个城市？例如「广东珠海」（仅用于判断当地可得食材，不会替代籍贯）。" },
  { key: "staple_pref", label: "主食偏好", type: "enum", question: "平时主食更偏爱「米饭」「面食」「杂粮」，还是「都可以」？" },
  { key: "allergies", label: "过敏原（硬约束）", type: "hard", question: "有没有食物过敏？例如「花生、海鲜、牛奶」；没有请答「无」。" },
  { key: "diseases", label: "慢性病与医嘱禁忌（硬约束）", type: "hard", question: "有没有需要忌口的慢性病或医嘱？例如「高血压、糖尿病、痛风」；没有请答「无」。" },
  { key: "medications", label: "用药禁忌（硬约束）", type: "hard", question: "目前有没有与食物相冲的用药禁忌？例如「服药期间忌 grapefruit/西柚」；没有请答「无」。" },
  { key: "religion", label: "宗教与生活习惯禁忌（硬约束）", type: "hard", question: "有没有宗教或生活习惯上的饮食禁忌？例如「清真、素食」；没有请答「无」。" },
  { key: "alias", label: "称谓", type: "text", question: "我该怎么称呼您？例如「老赵」「爸爸」（答「跳过」则默认用「我」）。" },
  { key: "goal", label: "近期饮食目标", type: "text", question: "您近期饮食更看重什么？「控糖 / 减脂 / 控盐 / 家常均衡」；答「跳过」默认家常均衡。" }
];

const MEMBER_COLUMNS = new Set([
  "gender", "birth_year", "height_cm", "weight_kg",
  "native_place", "residence_city", "staple_pref", "alias"
]);

// PRD 附录 B 硬检查项闭集：模型/解析只能把用户表述映射到已有编码，不得自行扩展
const CLOSED_SET = {
  allergies: [
    { code: "ALG-GLUTEN", re: /麸质|小麦|面粉|面食|酱油.*小麦|gluten/i, label: "含麸质谷物" },
    { code: "ALG-CRUSTACEAN", re: /虾|蟹|甲壳|虾皮|虾酱|crustacean/i, label: "甲壳类" },
    { code: "ALG-FISH", re: /鱼(?!露.*虾)|鱼露|鱼丸|鲣鱼|海鲜.*鱼|fish/i, label: "鱼类" },
    { code: "ALG-EGG", re: /鸡蛋|蛋清|蛋黄|蛋类|egg/i, label: "蛋类" },
    { code: "ALG-PEANUT", re: /花生|落花生|peanut/i, label: "花生" },
    { code: "ALG-SOY", re: /大豆|黄豆|豆腐|豆浆|豆豉|soy/i, label: "大豆" },
    { code: "ALG-MILK", re: /牛奶|奶酪|黄油|乳制|乳糖|milk/i, label: "乳及乳制品" },
    { code: "ALG-NUT", re: /坚果|核桃|腰果|杏仁|芝麻酱|nut/i, label: "坚果" }
  ],
  diseases: [
    { code: "DIS-SODIUM", re: /高血压|肾病|心衰|限钠|控盐|低盐/i, label: "限钠" },
    { code: "DIS-PURINE", re: /痛风|高尿酸|限嘌呤|低嘌呤/i, label: "限嘌呤" },
    { code: "DIS-SUGAR", re: /糖尿病|胰岛素抵抗|控糖|限糖|高血糖/i, label: "限添加糖与高升糖" },
    { code: "DIS-POTASSIUM", re: /限钾|高钾|肾病中晚期/i, label: "限钾" },
    { code: "DIS-PROTEIN", re: /限蛋白|低蛋白|未透析/i, label: "限蛋白" },
    { code: "DIS-SATFAT", re: /高血脂|血脂|动脉粥样硬化|限饱和脂肪/i, label: "限饱和脂肪" }
  ],
  medications: [
    { code: "MED-WARFARIN", re: /华法林|warfarin|维生素\s*k/i, label: "维生素 K 摄入稳定" },
    { code: "MED-MAOI", re: /单胺氧化酶|maoi/i, label: "酪胺限制" },
    { code: "MED-STATIN", re: /他汀|statin|西柚|grapefruit/i, label: "西柚限制" }
  ],
  religion: [
    { code: "REL-HALAL", re: /清真|halal|穆斯林|回民/i, label: "清真饮食规范" },
    { code: "REL-VEGAN", re: /纯素|严格素食|vegan/i, label: "纯素" },
    { code: "REL-VEGETARIAN", re: /蛋奶素|素食|吃素|vegetarian/i, label: "蛋奶素" },
    { code: "SAFE-ALCOHOL", re: /忌酒|不饮酒|酒精/i, label: "酒精限制" }
  ]
};

const FACT_TYPE_BY_KEY = {
  allergies: "allergy", diseases: "disease", medications: "medication", religion: "religion"
};

function mapToClosedSet(key, value) {
  const rules = CLOSED_SET[key] || [];
  const text = Array.isArray(value) ? value.join("、") : String(value || "");
  if (!text.trim()) return [];
  const hits = [];
  for (const rule of rules) {
    if (rule.re.test(text)) hits.push({ code: rule.code, label: rule.label, fact: text });
  }
  return hits;
}

const START_RE = /建档|身体档案|信息档案|补一下档案|补充档案|一次问我一个|我来说您来记|完善档案|开始采集|重新建档/;
const SKIP_RE = /^(跳过|略过|不知道|不清楚|暂不填|不填|先不填|以后再说|跳过吧|跳过这个|先跳过|暂时跳过|跳过这题|skip|none)(吧|了)?$/i;
const EXIT_RE = /^(退出|取消|结束|不建了|先不建|停止)$/i;
const NONE_RE = /^(无|没有|没有过敏|无过敏|没有忌口|无禁忌|都没|都没有|正常|无用药|无宗教|不忌口)$/i;

// 整体跳过：一旦用户表达「全部跳过 / 都跳过 / 不补充了」，立即结束剩余问答，不再逐题追问
function isSkipAll(text) {
  const t = String(text || "").replace(/[\s，,。.！!~～、]/g, "");
  if (!t) return false;
  if (/^(现在|暂时|先|目前|都|还是)?(先|暂时)?(不填|不补充|不填了|不补充了|不说了)(吧|了)?$/.test(t)) return true;
  return /(全部|所有|都|每个|一律|整体|通通).{0,6}(跳过|略过|不填|不补充|先不填)|(跳过|略过|不填|不补充|先不填|暂时不填|不用填).{0,6}(全部|所有|都|吧|了|问题|掉)/.test(t);
}

// 读取成员档案中已存在的信息，用于跳过已填项、改为「补充信息」
async function loadExisting(family_id, member_id) {
  if (!family_id || !member_id) return {};
  try {
    const { data } = await db.from("members")
      .select("gender,birth_year,height_cm,weight_kg,native_place,residence_city,staple_pref,alias,profile")
      .eq("id", member_id).eq("family_id", family_id).limit(1);
    const row = data?.[0];
    if (!row) return {};
    const p = row.profile || {};
    const out = {};
    const g = String(row.gender || "").trim();
    if (g === "男" || g === "女") out.gender = g;
    for (const k of ["birth_year", "height_cm", "weight_kg", "native_place", "residence_city", "staple_pref", "alias"]) {
      const v = row[k];
      if (v !== null && v !== undefined && String(v).trim() !== "") out[k] = v;
    }
    for (const k of ["allergies", "diseases", "medications", "religion"]) {
      const v = p[k];
      if (Array.isArray(v)) { if (v.length) out[k] = v; }
      else if (typeof v === "string" && v.trim() && !/^(无|没有|都无|都没有|无过敏|无禁忌|不忌口)$/.test(v.trim())) out[k] = v.trim();
    }
    if (typeof p.goal === "string" && p.goal.trim()) out.goal = p.goal.trim();
    return out;
  } catch { return {}; }
}

function fillAnswersFromExisting(existing) {
  const answers = {};
  for (const q of PROFILE_QUESTIONS) {
    if (existing[q.key] !== undefined) answers[q.key] = { value: existing[q.key] };
  }
  return answers;
}

function existingBrief(answers) {
  return PROFILE_QUESTIONS
    .filter((q) => answers[q.key] && !answers[q.key].skipped)
    .map((q) => `${q.label}：${describeAnswer(q, answers[q.key])}`)
    .join("；");
}

function questionTag(flow) {
  const total = (flow.queue || []).length || 0;
  const cur = Math.min((flow.index || 0) + 1, total);
  return flow.supplement ? `[补充信息 ${cur}/${total}]` : `[第 ${cur}/${total} 题]`;
}

export function isProfileIntent(text, active = false) {
  if (active) return true;
  return START_RE.test(String(text || "").trim());
}

// 当前会话是否处于未完成的建档问答中（避免普通聊天被误判为建档）
export async function loadFlowActive(threadId, family_id) {
  try {
    const { flow } = await loadFlow(threadId, family_id);
    return !!(flow && !flow.done);
  } catch { return false; }
}

async function loadFlow(threadId, family_id) {
  const { data } = await db.from("agent_sessions")
    .select("id,context_summary")
    .eq("conversation_id", threadId)
    .limit(1);
  const row = data?.[0];
  const summary = row?.context_summary || {};
  return { row, summary, flow: summary.profile_flow || null };
}

async function saveFlow(threadId, family_id, member_id, summary, flow) {
  const nextSummary = { ...summary, profile_flow: flow };
  if (flow?.done) nextSummary.profile_completed_at = now();
  if (flow?.index === 0 && !flow?.answers?.length && !Object.keys(flow?.answers || {}).length) nextSummary.profile_started_at = now();
  if (threadId) {
    const { row } = await loadFlow(threadId, family_id);
    if (row) {
      await db.from("agent_sessions").update({ context_summary: nextSummary }).eq("conversation_id", threadId);
      return;
    }
    if (family_id) {
      await db.from("agent_sessions").insert({
        family_id,
        member_id: member_id || null,
        conversation_id: threadId,
        trace_id: "profile_" + threadId,
        context_summary: nextSummary
      });
    }
  }
}

// 确定性解析优先；无法判定再交给模型，避免在简单回答上浪费大模型调用
async function parseAnswer(q, raw) {
  const text = String(raw || "").trim();
  if (SKIP_RE.test(text)) return { skipped: true, value: null };
  if (q.type === "enum") {
    if (q.key === "gender") {
      if (/男|男性|先生/.test(text)) return { value: "男" };
      if (/女|女性|女士/.test(text)) return { value: "女" };
    }
    if (q.key === "staple_pref") {
      if (/米饭|米食/.test(text)) return { value: "米饭" };
      if (/面食|面/.test(text)) return { value: "面食" };
      if (/杂粮|粗粮/.test(text)) return { value: "杂粮" };
      if (/都可以|都行|混合|不限/.test(text)) return { value: "mixed" };
    }
  }
  if (q.type === "year") {
    const m = text.match(/(19\d{2}|20\d{2})/);
    if (m) {
      const y = Number(m[1]);
      if (y >= 1900 && y <= new Date().getFullYear()) return { value: y };
    }
  }
  if (q.type === "number") {
    const m = text.match(/(\d+(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1]);
      if (q.key === "height_cm" && n >= 80 && n <= 250) return { value: n };
      if (q.key === "weight_kg" && n >= 20 && n <= 300) return { value: n };
    }
  }
  if (q.type === "hard" && NONE_RE.test(text)) return { value: [] };

  // 模型兜底：只针对当前这一题抽取结构化答案
  const prompt = [
    ["system", "你是信息抽取器。根据用户回答，只输出严格 JSON：{\"value\": ...}，不要解释。若用户明确表示不知道/跳过/不填，输出 {\"skipped\": true}。数值题 value 为数字；过敏/疾病/用药/宗教题 value 为字符串数组；其余为字符串。"],
    ["human", `当前问题：${q.question}\n类别：${q.label}\n类型：${q.type}\n用户回答：${text}`]
  ];
  try {
    const r = await generateJSON(prompt, { temperature: 0, fallback: null });
    if (r?.skipped) return { skipped: true, value: null };
    if (r && r.value !== undefined) return { value: r.value };
  } catch { /* 抽取失败则按原文保存 */ }
  // 枚举/年份/数值题无法解析时不写入原文，避免脏数据（如把「跳过所有」写进性别）
  if (q.type === "enum" || q.type === "year" || q.type === "number") return { skipped: true, value: null };
  return { value: text };
}

async function persistAnswer(q, value, { family_id, member_id }) {
  if (!family_id || !member_id) return;
  const patch = { updated_at: now() };
  if (MEMBER_COLUMNS.has(q.key)) {
    patch[q.key] = value;
  } else {
    const { data: cur } = await db.from("members").select("profile").eq("id", member_id).eq("family_id", family_id).limit(1);
    const p = cur?.[0]?.profile || {};
    patch.profile = { ...p, [q.key]: value };
  }
  await db.from("members").update(patch).eq("id", member_id).eq("family_id", family_id);

  // 硬约束：原始文本写 health_events -> 确认事实写 health_facts -> 闭集编码写 diet_rule_sets
  if (q.type !== "hard") return;
  const rawText = Array.isArray(value) ? value.join("、") : String(value || "");
  if (!rawText.trim()) return;
  const hits = mapToClosedSet(q.key, value);
  const { data: ev, error: evErr } = await db.from("health_events").insert({
    family_id, member_id, event_type: "profile_interview", raw_input_type: "text",
    raw_text: rawText, occurred_at: now(), source: "profile_interview",
    evidence: { question: q.label, question_key: q.key }, confidence: 1, status: "confirmed"
  }).select("id");
  if (evErr) return; // 事件写失败时不继续产生无证据的事实
  const eventId = ev?.[0]?.id || null;
  const factType = FACT_TYPE_BY_KEY[q.key] || q.key;
  const codes = hits.length ? hits.map((h) => h.code) : ["USER_DECLARED_NONE"];
  for (const code of codes) {
    const hit = hits.find((h) => h.code === code);
    const { data: fact } = await db.from("health_facts").insert({
      family_id, member_id, event_id: eventId,
      fact_type: factType, fact_key: code,
      fact_value: { label: hit?.label || q.label, raw: rawText, closed_set: true },
      severity: "block", valid_from: now(), validity_source: "user_declared",
      lifecycle_state: "active", evidence: { source: "profile_interview", event_id: eventId },
      confidence: 1, confirmed_by_user: true, version: 1
    }).select("id");
    if (!fact?.[0]?.id) continue;
    const { data: rules } = await db.from("diet_rule_sets")
      .select("id,version,hard_check_items")
      .eq("family_id", family_id)
      .order("version", { ascending: false })
      .limit(1);
    const rule = rules?.[0];
    const extra = [{
      severity: "block", check_code: code, fact_key: hit?.label || rawText,
      member_id, fact_id: fact[0].id, source: "profile_interview", created_at: now()
    }];
    if (rule) {
      const items = Array.isArray(rule.hard_check_items) ? rule.hard_check_items : [];
      // 幂等：同一成员同一闭集编码只保留一条
      const merged = items.filter((it) => !(it.member_id === member_id && it.check_code === code));
      await db.from("diet_rule_sets")
        .update({ hard_check_items: [...merged, ...extra], updated_by: "profile_interview" })
        .eq("id", rule.id);
    } else {
      await db.from("diet_rule_sets").insert({
        family_id, member_id, version: 1, hard_check_items: extra,
        completion_state: "shell", updated_by: "profile_interview"
      });
    }
  }
}

function describeAnswer(q, ans) {
  if (!ans) return "跳过";
  if (ans.skipped) return "跳过";
  const v = ans.value;
  if (Array.isArray(v)) return v.length ? v.join("、") : "无";
  return String(v);
}

function summaryText(answers) {
  const items = PROFILE_QUESTIONS.map((q) => `${q.label}：${describeAnswer(q, answers[q.key])}`);
  return "档案已记录完成：\n" + items.join("\n") + "\n\n以后随时可以说「补一下档案」继续修改或补充。现在就试试我的推荐吧，直接对我说「可以」。";
}

// 入口：每次用户消息调用一次，返回 { text, done, active, custom }
export async function runProfileStep({ text, threadId, family_id, member_id }) {
  const raw = String(text || "").trim();
  const { summary, flow } = await loadFlow(threadId, family_id);
  const active = !!(flow && !flow.done);

  if (EXIT_RE.test(raw)) {
    await saveFlow(threadId, family_id, member_id, summary, { ...(flow || {}), done: true, exited: true });
    return { text: "好的，建档已暂停，进度已保存。随时说「补一下档案」可以继续。", done: true, active: false };
  }

  // 兼容旧会话：缺少 queue 时按尚未回答的题目补建
  let cur = flow;
  if (active && !Array.isArray(cur.queue)) {
    const answered = Object.keys(cur.answers || {});
    const queue = PROFILE_QUESTIONS.map((q) => q.key).filter((k) => !answered.includes(k));
    cur = { ...cur, queue, index: 0 };
  }

  if (active && /^(重新开始|重来|重新建档)$/.test(raw)) {
    await saveFlow(threadId, family_id, member_id, summary, { queue: PROFILE_QUESTIONS.map((q) => q.key), index: 0, answers: {}, done: false });
    return { text: "[第 1/" + PROFILE_QUESTIONS.length + " 题] " + PROFILE_QUESTIONS[0].question, done: false, active: true };
  }

  if (!active) {
    // 数据库中已有信息不再重复询问：预填已有答案，只补未填项；全部已填则直接引导出菜谱
    const existing = await loadExisting(family_id, member_id);
    const preset = fillAnswersFromExisting(existing);
    const filledKeys = Object.keys(preset);
    const queue = PROFILE_QUESTIONS.map((q) => q.key).filter((k) => !preset[k]);

    if (!queue.length) {
      await saveFlow(threadId, family_id, member_id, summary, { queue: [], index: 0, answers: preset, done: true, supplement: false });
      return {
        text: `已读取您档案中的信息：\n${existingBrief(preset)}\n\n以上信息已齐全，无需再重复填写。需要补充时直接告诉我（例如「补充过敏：花生」）；不补充的话，直接对我说「可以」，我马上为您推荐菜谱。`,
        done: true, active: false
      };
    }

    const supplement = filledKeys.length > 0;
    const initialFlow = { queue, index: 0, answers: preset, done: false, supplement };
    await saveFlow(threadId, family_id, member_id, summary, initialFlow);
    const firstQ = PROFILE_QUESTIONS.find((q) => q.key === queue[0]);
    const intro = supplement
      ? `已读取您档案中的已有信息：${existingBrief(preset)}。\n\n以上内容无需重复填写；下面为「补充信息」，只询问尚未填写的 ${queue.length} 项，随时可以说「全部跳过」或「退出」。`
      : "好的，我们一次一问建立身体档案，您回答我记录，随时可以答「跳过」或「退出」。";
    return { text: `${intro}\n\n${questionTag(initialFlow)} ${firstQ.question}`, done: false, active: true };
  }

  const answers = { ...(cur.answers || {}) };
  const queue = cur.queue || [];
  const idx = cur.index ?? 0;

  // 整体跳过 / 不再补充：立即结束剩余问答，不再逐题追问，并引导直接出菜谱
  if (isSkipAll(raw)) {
    await saveFlow(threadId, family_id, member_id, summary, { ...cur, index: queue.length, answers, done: true, skipped_all: true });
    const brief = existingBrief(answers);
    const body = brief ? `已保留您档案中的已有信息：\n${brief}` : "已为您跳过全部问题，未向档案写入内容。";
    return {
      text: `好的，其余问题不再追问。\n\n${body}\n\n现在就试试我的推荐吧，直接对我说「可以」，我马上为您推荐菜谱。`,
      done: true, active: false
    };
  }

  const key = queue[idx];
  if (!key) {
    await saveFlow(threadId, family_id, member_id, summary, { ...cur, index: queue.length, answers, done: true });
    return { text: summaryText(answers), done: true, active: false };
  }
  const q = PROFILE_QUESTIONS.find((x) => x.key === key);
  const ans = await parseAnswer(q, raw);
  answers[q.key] = ans;
  if (!ans.skipped) await persistAnswer(q, ans.value, { family_id, member_id });

  const nextIndex = idx + 1;
  if (nextIndex >= queue.length) {
    await saveFlow(threadId, family_id, member_id, summary, { ...cur, index: nextIndex, answers, done: true });
    return { text: summaryText(answers), done: true, active: false };
  }

  const nextFlow = { ...cur, index: nextIndex, answers, done: false };
  await saveFlow(threadId, family_id, member_id, summary, nextFlow);
  const nq = PROFILE_QUESTIONS.find((x) => x.key === queue[nextIndex]);
  return {
    text: `已记录「${q.label}：${describeAnswer(q, ans)}」。\n\n${questionTag(nextFlow)} ${nq.question}`,
    done: false,
    active: true
  };
}
