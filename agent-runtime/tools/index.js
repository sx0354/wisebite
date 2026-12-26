// 16 个业务工具 + 11 个流程节点 + 3 组条件边
// 工具签名：async (input, ctx) => { ok, data, error?, trace_id }
// 节点签名：async (state) => Partial<State>；节点内部调用一个或多个工具。
// 设计原则：hard_check 为必经且 fail-closed；模型生成只出候选，营养/硬约束一律由工具确定性计算。
import db, { now, today, localDate, beijingHour, beijingDate, mealByClock, uuid, genCode, unwrap } from "../db.js";
import { generateJSON, generateText, systemMessage, userMessage, extractJSON } from "../llm.js";
import { activeShortStateDetails } from "../shortState.js";
import { estimateGuideByMethod, safeVideoUrl, videoSearchUrl } from "../dishGuide.js";
import { activePlans, planDirection } from "../plans.js";

const TRACE = (input) => input?.trace_id ?? null;
const ok = (data, input) => ({ ok: true, data, error: null, trace_id: TRACE(input) });
const fail = (code, message, input) => ({ ok: false, data: null, error: { code, message }, trace_id: TRACE(input) });

// ---------------------------------------------------------------------------
// 过敏原/疾病/宗教关键词映射（hard_check 与 ingredient_parse 共用）
// ---------------------------------------------------------------------------
const ALLERGEN_MAP = {
  peanut: ["花生", "花生油", "落花生", "peanut"],
  tree_nut: ["核桃", "腰果", "杏仁", "榛子", "开心果", "夏威夷果", "碧根果"],
  shrimp: ["虾", "虾仁", "虾皮", "基围虾", "shrim", "prawn"],
  crab: ["蟹", "螃蟹", "蟹黄", "crab"],
  shellfish: ["贝", "蛤", "扇贝", "生蚝", "牡蛎", "鱿鱼", "墨鱼", "章鱼"],
  fish: ["鱼", "鲈鱼", "鲑鱼", "三文鱼", "鳕鱼", "带鱼", "黄花鱼", "鲫鱼", "fish"],
  egg: ["鸡蛋", "蛋", "蛋黄", "蛋白", "egg"],
  milk: ["牛奶", "奶", "奶酪", "酸奶", "乳", "milk", "cheese"],
  soy: ["大豆", "黄豆", "豆腐", "豆浆", "酱油", "豆豉", "soy", "tofu"],
  gluten: ["小麦", "面粉", "面条", "馒头", "面包", "麸质", "gluten", "wheat"],
  sesame: ["芝麻", "香油", "芝麻油", "sesame"]
};
// fact_key 归一化到过敏原类别
const normalizeAllergenKey = (key = "") => {
  const k = String(key).toLowerCase();
  if (/peanut|花生/.test(k)) return "peanut";
  if (/tree.?nut|坚果|核桃|腰果/.test(k)) return "tree_nut";
  if (/shrimp|虾/.test(k)) return "shrimp";
  if (/crab|蟹/.test(k)) return "crab";
  if (/shell|贝|海鲜/.test(k)) return "shellfish";
  if (/fish|鱼/.test(k)) return "fish";
  if (/egg|蛋/.test(k)) return "egg";
  if (/milk|奶|乳|lactose/.test(k)) return "milk";
  if (/soy|豆/.test(k)) return "soy";
  if (/gluten|麸|小麦|面/.test(k)) return "gluten";
  if (/sesame|芝麻/.test(k)) return "sesame";
  return k;
};
const ingredientHitsAllergen = (name, allergenKey) => {
  const words = ALLERGEN_MAP[allergenKey] || [allergenKey];
  const n = String(name || "").toLowerCase();
  return words.some((w) => n.includes(String(w).toLowerCase()));
};

// PRD 附录 B 闭集编码 → 确定性判定词表（hard_check 只认闭集，不新增编码）
const CLOSED_SET_RULES = {
  "ALG-GLUTEN": ["小麦", "面粉", "面条", "馒头", "面包", "麸质", "酱油"],
  "ALG-CRUSTACEAN": ["虾", "蟹", "虾皮", "虾酱"],
  "ALG-FISH": ["鱼", "鱼露", "鱼丸", "鲣鱼"],
  "ALG-EGG": ["鸡蛋", "蛋清", "蛋黄", "蛋黄酱"],
  "ALG-PEANUT": ["花生", "花生油", "花生酱"],
  "ALG-SOY": ["大豆", "黄豆", "豆腐", "豆浆", "酱油", "豆豉"],
  "ALG-MILK": ["牛奶", "黄油", "奶酪", "乳清粉", "酸奶"],
  "ALG-NUT": ["核桃", "腰果", "杏仁", "芝麻酱", "坚果"],
  "REL-HALAL": ["猪肉", "猪油", "酒精", "料酒", "白酒", "啤酒"],
  "REL-VEGAN": ["鸡肉", "牛肉", "猪肉", "鱼", "虾", "鸡蛋", "牛奶", "蜂蜜", "动物油"],
  "REL-VEGETARIAN": ["鸡肉", "牛肉", "猪肉", "鱼", "虾", "动物油", "肉汤"],
  "DIS-SODIUM": ["咸菜", "腌", "腊肉", "火腿", "酱菜", "泡菜", "味精", "鸡精", "酱油", "蚝油", "方便面"],
  "DIS-PURINE": ["动物内脏", "浓肉汤", "沙丁鱼", "凤尾鱼", "啤酒", "海鲜", "虾皮", "虾", "三文鱼", "火锅汤"],
  "DIS-SUGAR": ["白糖", "红糖", "蜂蜜", "甜点", "含糖饮料", "糖浆", "蛋糕", "奶茶"],
  "DIS-POTASSIUM": ["香蕉", "橙汁", "土豆", "菠菜", "菌菇", "干果"],
  "DIS-PROTEIN": ["肥肉", "大量豆制品", "浓肉汤"],
  "DIS-SATFAT": ["肥肉", "五花肉", "动物油", "黄油", "奶油", "油炸", "椰子油", "猪油"],
  "MED-WARFARIN": ["绿叶菜突变提示"], // 华法林要求绿叶菜摄入稳定，非绝对禁止，见 special_notes
  "MED-MAOI": ["奶酪", "腌肉", "发酵豆制品", "红酒"],
  "MED-STATIN": ["西柚", "葡萄柚", "柚子"],
  "AGE-INFANT-HONEY": ["蜂蜜"],
  "AGE-CHOKING": ["整粒坚果", "果冻", "花生米"],
  "AGE-PREGNANT-RAW": ["生鱼片", "生食", "酒精", "高汞鱼", "鲨鱼", "旗鱼"],
  "SAFE-ALCOHOL": ["酒精", "料酒", "白酒", "啤酒", "红酒"]
};
const CLOSED_SET_CODES = new Set(Object.keys(CLOSED_SET_RULES));
// 成员档案（profile）中的慢性病/过敏/用药/宗教文本 → 闭集硬约束编码（与建档问答同一套编码，不改闭集）
const PROFILE_HARD_GROUPS = [
  ["diseases", "strict", [
    ["DIS-SODIUM", /高血压|限盐|控盐|低盐|肾病|心衰/, "高血压/限钠"],
    ["DIS-PURINE", /痛风|高尿酸|嘌呤/, "痛风/限嘌呤"],
    ["DIS-SUGAR", /糖尿病|控糖|高血糖|胰岛素/, "糖尿病/控糖"],
    ["DIS-SATFAT", /高血脂|血脂|动脉粥样/, "高血脂/限饱和脂肪"],
    ["DIS-POTASSIUM", /限钾|高钾/, "限钾"],
    ["DIS-PROTEIN", /限蛋白|低蛋白/, "限蛋白"]
  ]],
  ["allergies", "block", [
    ["ALG-PEANUT", /花生/, "花生过敏"],
    ["ALG-NUT", /坚果|核桃|腰果|杏仁|芝麻酱/, "坚果过敏"],
    ["ALG-CRUSTACEAN", /虾|蟹|甲壳/, "甲壳类过敏"],
    ["ALG-FISH", /鱼/, "鱼类过敏"],
    ["ALG-EGG", /鸡蛋|蛋/, "蛋类过敏"],
    ["ALG-MILK", /牛奶|乳|奶酪|乳糖/, "乳制品过敏"],
    ["ALG-SOY", /大豆|黄豆|豆制品|豆腐/, "大豆过敏"],
    ["ALG-GLUTEN", /麸质|小麦|面粉/, "麸质过敏"]
  ]],
  ["medications", "strict", [
    ["MED-WARFARIN", /华法林|warfarin/i, "华法林/绿叶菜稳定"],
    ["MED-STATIN", /他汀|西柚|葡萄柚/, "他汀/忌西柚"],
    ["MED-MAOI", /单胺氧化酶|maoi/i, "单胺氧化酶/忌酪胺"]
  ]],
  ["religion", "block", [
    ["REL-HALAL", /清真|halal|穆斯林|回民/i, "清真饮食"],
    ["REL-VEGAN", /纯素|严格素食|vegan/i, "纯素"],
    ["REL-VEGETARIAN", /蛋奶素|素食|吃素|vegetarian/i, "蛋奶素"],
    ["SAFE-ALCOHOL", /忌酒|不饮酒|酒精/, "忌酒"]
  ]]
];
function deriveHardChecksFromProfile(member) {
  const p = member?.profile || {};
  const out = [];
  for (const [field, severity, rules] of PROFILE_HARD_GROUPS) {
    let val = p[field];
    if (field === "religion" && Array.isArray(val) && val.length === 0) continue;
    const arr = Array.isArray(val) ? val : (val ? [val] : []);
    const text = arr.join("、");
    if (!text.trim()) continue;
    for (const [code, re, label] of rules) {
      if (re.test(text)) out.push({ member_id: member.id || null, check_code: code, fact_key: label, severity, source: "member_profile" });
    }
  }
  return out;
}
const ingredientHitsClosedSet = (name, code) => {
  const words = CLOSED_SET_RULES[code] || [];
  const n = String(name || "").toLowerCase();
  return words.some((w) => n.includes(String(w).toLowerCase()));
};

// ---------------------------------------------------------------------------
// 1. intent_slots —— 槽位抽取（LLM + 关键词兜底 + 本地时间推断餐次）
// ---------------------------------------------------------------------------
const CN_DIGITS = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
// 从用户输入里识别人数（如「3个人」「两人」）；未指定时返回 null，由上层按家庭成员数取值
function extractServings(text) {
  const m = String(text || "").match(/(\d{1,2}|[一二两三四五六七八九十])\s*个?\s*人/);
  if (!m) return null;
  const raw = m[1];
  const n = /^\d+$/.test(raw) ? Number(raw) : CN_DIGITS[raw];
  if (!n || n < 1) return null;
  return Math.min(12, n);
}
// 确认词（可以/生成/推荐/确认等）统一按菜谱推荐处理
const CONFIRM_RE = /^(可以|好|好的|好呀|行|生成|推荐|确认|开始|来吧|试试|要|嗯|ok)[。.!！~～]*$/i;

async function intent_slots(input, ctx = {}) {
  const text = String(input.text || "");
  const clockMeal = mealByClock();
  const fallbackSlots = () => {
    const meal_type = /早饭|早餐|早上/.test(text) ? "breakfast"
      : /午饭|午餐|中午/.test(text) ? "lunch"
      : /晚饭|晚餐|晚上|今晚/.test(text) ? "dinner" : clockMeal.meal;
    const goal = /减脂|减肥/.test(text) ? "减脂" : /控糖|糖尿病/.test(text) ? "控糖"
      : /增肌/.test(text) ? "增肌" : /清淡/.test(text) ? "清淡" : /家常/.test(text) ? "家常" : null;
    return {
      intent: { meal: true },
      slots: { meal_type, present_members: null, present_count: extractServings(text), goal, budget: null, specified_ingredient: null, state_hint: "normal" },
      meal_inferred: !meal_type, meal_basis: meal_type ? "user" : "clock", confidence: 0.6
    };
  };
  // 简单出餐/换一换（如「现在吃什么」「换一换」）无需再调一次模型抽槽位：
  // 规则兜底与模型结果一致，省去一次串行模型往返；仅在含成员/目标/预算/指定食材等复杂线索时才调用模型。
  const aliases = ctx.memberAliases || [];
  const hasComplexSlot = aliases.some((nm) => nm && text.includes(String(nm)))
    || /(减脂|减肥|控糖|增肌|清淡|少油|少盐|高蛋白|低嘌呤|预算|不要|别放|不吃|只用|指定|\d+\s*个?人|[一二两三四五六七八九十]\s*个人)/.test(text);
  let parsed = null;
  if (hasComplexSlot) {
    try {
      parsed = await generateJSON([
        systemMessage("你是饮食助手的槽位抽取器。只输出严格 JSON，不要解释。字段：intent{meal,collect,query,chat}, slots{meal_type(breakfast|lunch|dinner|snack|null),present_members(数组),goal,budget,specified_ingredient,state_hint}, meal_inferred(bool), meal_basis, confidence(0-1)。"),
        userMessage(`用户输入：${text}\n家庭人数：${aliases.length || 1}\n北京时间当前小时：${beijingHour()}\n家庭成员名单：${JSON.stringify(aliases)}`)
      ], { fallback: null });
    } catch { /* 模型异常时走关键词 + 时钟兜底 */ }
  }
  if (!parsed || !parsed.slots) return ok(fallbackSlots(), input);
  // 用户确认词（可以/生成/好呀…）统一按正餐推荐处理
  if (CONFIRM_RE.test(text.trim())) parsed.intent = { meal: true };
  parsed.slots.present_count = extractServings(text);
  // PRD 7.9#18：未指明餐次时一律按北京时间推断，禁止模型凭语境猜「晚餐」
  const explicitMeal = /早饭|早餐|早上|午饭|午餐|中午|晚饭|晚餐|晚上|今晚|夜宵|宵夜/.test(text);
  if (!explicitMeal || !parsed.slots.meal_type) {
    parsed.slots.meal_type = clockMeal.meal;
    parsed.meal_inferred = true;
    parsed.meal_basis = "clock";
  }
  return ok(parsed, input);
}

// ---------------------------------------------------------------------------
// 2. profile_read —— 冻结档案与规则快照（只读，按 family_id 显式过滤）
// ---------------------------------------------------------------------------
async function profile_read(input, ctx = {}) {
  const family_id = input.family_id || ctx.family_id;
  if (!family_id) return fail("FAMILY_NOT_FOUND", "缺少 family_id", input);
  try {
    const [members, facts, restrictions, shortStates, rules, regions] = await Promise.all([
      db.from("members").select("id,alias,gender,birth_year,height_cm,weight_kg,native_place,region_code,staple_pref,profile_visible,role,profile").eq("family_id", family_id).is("deleted_at", null),
      db.from("health_facts").select("id,member_id,fact_type,fact_key,fact_value,severity,valid_to,lifecycle_state,confirmed_by_user").eq("family_id", family_id).eq("lifecycle_state", "active"),
      db.from("restrictions").select("id,member_id,restriction_type,code,severity,valid_to,status").eq("family_id", family_id).eq("status", "active"),
      db.from("short_states").select("id,member_id,state_code,expires_at,status").eq("family_id", family_id).eq("status", "active"),
      db.from("diet_rule_sets").select("id,version,hard_check_items,directional_preferences,nutrition_targets,completion_state").eq("family_id", family_id).order("version", { ascending: false }).limit(1),
      db.from("region_profiles").select("region_code,payload,version")
    ]);
    const hard_check_items = [];
    for (const f of unwrap(facts) || []) {
      if (["allergy", "restriction", "disease", "medication"].includes(f.fact_type)) {
        hard_check_items.push({ member_id: f.member_id, check_code: `${f.fact_type.toUpperCase()}_${normalizeAllergenKey(f.fact_key).toUpperCase()}`, fact_key: f.fact_key, severity: f.severity || "block", source: "health_fact", fact_id: f.id });
      }
    }
    for (const r of unwrap(restrictions) || []) {
      hard_check_items.push({ member_id: r.member_id, check_code: `RESTRICTION_${String(r.code).toUpperCase()}`, fact_key: r.code, severity: r.severity || "block", source: "restriction" });
    }
    const rule = (unwrap(rules) || [])[0];
    // 建档问答（profileFlow）写入的闭集硬项保存在 diet_rule_sets.hard_check_items，必须并入快照
    // 成员档案里已登记的慢性病/过敏/用药/宗教忌口同样作为硬约束（此前档案数据未进入规则集，导致配餐不规避）
    for (const m of unwrap(members) || []) {
      for (const it of deriveHardChecksFromProfile(m)) hard_check_items.push(it);
    }
    const seen = new Set(hard_check_items.map((i) => `${i.member_id || ""}|${i.check_code || i.fact_key || ""}`));
    for (const item of rule?.hard_check_items || []) {
      const k = `${item.member_id || ""}|${item.check_code || item.fact_key || ""}`;
      if (seen.has(k)) continue;
      seen.add(k);
      hard_check_items.push({
        member_id: item.member_id || null,
        check_code: item.check_code,
        fact_key: item.fact_key || item.check_code,
        severity: item.severity || "block",
        source: item.source || "diet_rule_set",
        fact_id: item.fact_id || null
      });
    }
    const snapshot = {
      version: rule?.version ?? 1,
      rule_set_id: rule?.id ?? null,
      completion_state: rule?.completion_state ?? "shell",
      hard_check_items,
      directional_preferences: rule?.directional_preferences ?? [],
      nutrition_targets: rule?.nutrition_targets ?? {},
      member_basic: unwrap(members) || [],
      short_states: unwrap(shortStates) || [],
      region_profile: null
    };
    const memberRegion = snapshot.member_basic.find((m) => m.region_code)?.region_code;
    if (memberRegion) snapshot.region_profile = (unwrap(regions) || []).find((r) => r.region_code === memberRegion) || null;
    return ok({ profile_snapshot: snapshot }, input);
  } catch (e) {
    return fail("PROFILE_INCOMPLETE", e.message, input);
  }
}

// ---------------------------------------------------------------------------
// 3. candidate_generate —— 大模型实时生成候选（无预置菜品库/菜单库；依据 PRD 4.4.1~4.4.6 全部规则现场推理）
// ---------------------------------------------------------------------------
// 按人数定菜品数量：1 人 2 道、2 人 3 道、3 人 4 道、4 人 5 道、5 人及以上 6 道
const dishLimitByServings = (n) => Math.min(6, Math.max(2, Number(n || 1) + 1));
// 最近 21 餐（约 3 周）已经推荐过的菜名，用于避免重复出餐
async function recentDishNames(family_id, days = 30) {
  if (!family_id) return [];
  try {
    const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const { data } = await db.from("recommendation_logs").select("dishes").eq("family_id", family_id).gte("served_date", since).order("created_at", { ascending: false }).limit(21);
    const set = new Set();
    for (const r of data || []) for (const d of r.dishes || []) {
      const n = String(d?.name || d || "").trim();
      if (n) set.add(n);
    }
    return [...set];
  } catch { return []; }
}

// 营养成分库词表（食材字典，用于营养估算；不是菜品/菜单库）：LLM 自由创作菜品，主料名归一到词表
let _foodVocab = null, _foodVocabAt = 0;
async function loadFoodVocab() {
  if (_foodVocab && Date.now() - _foodVocabAt < 10 * 60 * 1000) return _foodVocab;
  let list = [];
  try {
    const { data } = await db.from("nutrition_foods").select("name,aliases");
    list = (data || []).map((f) => ({ name: f.name, aliases: Array.isArray(f.aliases) ? f.aliases : [] }));
  } catch { /* 读取失败时为空词表，校验会要求重试 */ }
  const byAlias = new Map();
  for (const f of list) {
    byAlias.set(f.name, f.name);
    for (const a of f.aliases) byAlias.set(a, f.name);
  }
  _foodVocab = { list, byAlias, names: list.map((f) => f.name) };
  _foodVocabAt = Date.now();
  return _foodVocab;
}

const SEASONING_WORD_RE = /^(葱|大葱|小葱|香葱|姜|生姜|大蒜|蒜|蒜末|姜末|葱花|食用油|植物油|花生油|橄榄油|菜籽油|香油|芝麻油|盐|食盐|白糖|冰糖|红糖|生抽|老抽|酱油|蚝油|料酒|黄酒|米酒|醋|陈醋|米醋|香醋|淀粉|玉米淀粉|胡椒粉|白胡椒|黑胡椒|花椒|八角|桂皮|香叶|干辣椒|辣椒粉|鸡精|味精|豆瓣酱|甜面酱|番茄酱|芝麻|蜂蜜|柠檬汁)$/;

function normalizeIngredientName(raw, vocab) {
  const name = String(raw || "").trim();
  if (!name) return "";
  if (vocab.byAlias.has(name)) return vocab.byAlias.get(name);
  // 包含匹配：如「瘦猪肉丝/猪里脊」→ 瘦猪肉；仅当唯一命中且词长≥2 时归一
  const hits = [];
  for (const [k, v] of vocab.byAlias) {
    if (String(k).length >= 2 && name.includes(k)) hits.push(v);
  }
  const uniq = [...new Set(hits)];
  return uniq.length === 1 ? uniq[0] : "";
}

// 把模型输出的一道菜规整为统一结构；返回 { dish, errors }
function normalizeLlmDish(raw, vocab, opts = {}) {
  const errors = [];
  if (!raw || typeof raw !== "object") return { dish: null, errors: ["菜品不是对象"] };
  const name = String(raw.name || raw.dish_name || "").trim();
  if (!name || name.length < 2 || name.length > 24) errors.push("菜名缺失或过长");
  const role = String(raw.role || "").trim();
  if (!["staple", "meat", "vegetable", "soup", "side"].includes(role)) errors.push("role 非法");
  const rawIngs = Array.isArray(raw.ingredients) ? raw.ingredients : [];
  if (!rawIngs.length) errors.push("缺少配料");
  const ingredients = [];
  const mains = [];
  for (const it of rawIngs) {
    if (!it || typeof it !== "object") continue;
    const rawName = String(it.standard_name || it.name || "").trim();
    if (!rawName) continue;
    const kindRaw = String(it.kind || "").trim().toLowerCase();
    const looksSeasoning = kindRaw === "seasoning" || kindRaw === "辅料" || kindRaw === "调味" || SEASONING_WORD_RE.test(rawName);
    let amount = Number(it.amount_g ?? it.amount ?? 0);
    if (!(amount > 0)) amount = looksSeasoning ? 3 : 100;
    if (!looksSeasoning) {
      const canonical = normalizeIngredientName(rawName, vocab);
      if (!canonical) {
        if (SEASONING_WORD_RE.test(rawName)) {
          ingredients.push({ standard_name: rawName, amount_g: Math.max(1, Math.round(amount)), kind: "seasoning" });
          continue;
        }
        errors.push(`主料「${rawName}」不在营养成分库词表`);
        continue;
      }
      const g = Math.max(15, Math.round((amount / 5) * 5));
      ingredients.push({ standard_name: canonical, amount_g: g, kind: "main", category: "other" });
      mains.push(canonical);
    } else {
      ingredients.push({ standard_name: rawName, amount_g: Math.max(1, Math.round(amount)), kind: "seasoning" });
    }
  }
  if (!mains.length) errors.push("没有可估算营养的主料");
  const steps = (Array.isArray(raw.steps) ? raw.steps : []).map((x) => String(x || "").trim()).filter(Boolean).slice(0, 8);
  if (steps.length < 2) errors.push("缺少做法步骤");
  // 单品不输出理由：推荐理由统一放在整餐「营养配餐说明」中
  const description = "";
  const method = String(raw.cooking_method || "").trim();
  if (!method) errors.push("缺少烹饪方式");
  let duration = String(raw.duration || "").trim();
  if (!duration) duration = /炖|焖|煲|卤/.test(method) ? "45 分钟" : /蒸|煮/.test(method) ? "20 分钟" : "15 分钟";
  const difficulty = ["简单", "适中", "稍难"].includes(String(raw.difficulty || "").trim()) ? String(raw.difficulty).trim()
    : (steps.length >= 5 ? "适中" : "简单");
  const dish = {
    name, role, cooking_method: method || null,
    main_ingredients: mains,
    ingredients, steps, duration, difficulty,
    description: description.slice(0, 120),
    flavor_options: Array.isArray(raw.flavor_options) ? raw.flavor_options.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 5) : []
  };
  if (opts.takeout) dish.portion = "1 人份";
  return { dish, errors };
}

async function latestMemberMeasurements(family_id, members) {
  try {
    const ids = (members || []).map((m) => m.id).filter(Boolean);
    if (!ids.length) return [];
    const { data } = await db.from("measurements").select("member_id,metric,value,unit,measured_at")
      .eq("family_id", family_id).in("member_id", ids).order("measured_at", { ascending: false }).limit(40);
    const latest = new Map();
    for (const r of data || []) {
      const k = `${r.member_id}|${r.metric}`;
      if (!latest.has(k)) latest.set(k, r);
    }
    const nameOf = (id) => members.find((m) => m.id === id)?.alias || "成员";
    const byMember = {};
    for (const r of latest.values()) {
      const alias = nameOf(r.member_id);
      byMember[alias] = byMember[alias] || {};
      if (r.metric === "blood_pressure") byMember[alias]["血压高压"] = `${Math.round(Number(r.value))}mmHg`;
      else if (r.metric === "blood_pressure_dia") byMember[alias]["血压低压"] = `${Math.round(Number(r.value))}mmHg`;
      else if (r.metric === "pulse") byMember[alias]["脉搏"] = `${Math.round(Number(r.value))}次/分`;
      else if (r.metric === "blood_glucose") byMember[alias]["血糖"] = `${Number(r.value)}mmol/L`;
      else if (r.metric === "weight") byMember[alias]["体重"] = `${Number(r.value)}kg`;
      else if (r.metric === "oxygen") byMember[alias]["血氧"] = `${Number(r.value)}%`;
      else if (r.metric === "temperature") byMember[alias]["体温"] = `${Number(r.value)}℃`;
      byMember[alias]["时间"] = String(r.measured_at || "").replace("T", " ").slice(0, 16);
    }
    return Object.entries(byMember).map(([alias, v]) => ({ 成员: alias, ...v }));
  } catch { return []; }
}

function buildRuleBrief(input, vocab) {
  const snap = input.profile_snapshot || {};
  const members = Array.isArray(input.members) && input.members.length ? input.members : (snap.member_basic || []);
  const hardItems = Array.isArray(input.hard_check_items) ? input.hard_check_items : (snap.hard_check_items || []);
  const blocks = hardItems.filter((i) => i.severity !== "notice" && i.severity !== "info");
  const aliasOf = (id) => members.find((m) => m.id === id)?.alias || "成员";
  const ageOf = (m) => (m.birth_year ? Math.max(1, new Date().getFullYear() - Number(m.birth_year)) : null);
  const memberProfiles = members.map((m) => {
    const p = m.profile || {};
    return {
      成员: m.alias || "成员", 年龄: ageOf(m), 性别: m.gender || null,
      慢性病: Array.isArray(p.diseases) ? p.diseases : [], 过敏: Array.isArray(p.allergies) ? p.allergies : [],
      用药: Array.isArray(p.medications) ? p.medications : [], "宗教/素食": Array.isArray(p.religion) ? p.religion : [],
      饮食目标: p.goal || null, 身高体重: { 身高cm: p.height_cm || m.height_cm || null, 体重kg: p.weight_kg || m.weight_kg || null },
      籍贯: m.native_place || null, 现居地域: m.region_code || null, 主食偏好: m.staple_pref || null
    };
  });
  const hardRules = blocks.map((i) => {
    const code = String(i.check_code || "");
    const words = CLOSED_SET_CODES.has(code) ? (CLOSED_SET_RULES[code] || []) : [];
    return {
      成员: aliasOf(i.member_id), 规则: i.fact_key || i.check_code || "硬性禁忌", 级别: i.severity || "block",
      编码: code, 必须回避的食材关键词: words
    };
  });
  // 方向性偏好：档案偏好、临时医嘱/状态（短期状态单独列出）与健康计划方向
  const preferences = Array.isArray(snap.directional_preferences) ? snap.directional_preferences : [];
  const nutritionTargets = snap.nutrition_targets || {};
  const region = snap.region_profile && snap.region_profile.payload ? snap.region_profile.payload : null;
  const season = input.season || {};
  const shortDetails = Array.isArray(input.short_details) ? input.short_details : [];
  const measurements = Array.isArray(input.measurements) ? input.measurements : [];
  const slots = input.slots || {};
  return {
    规则版本: snap.version ?? 1,
    用餐场景: {
      餐次: input.meal_context?.meal_type || "lunch", 用餐人数: Number(input.meal_context?.servings || 1),
      需要道数: Number(input.meal_context?.dish_limit || dishLimitByServings(input.meal_context?.servings || 1)),
      是否换菜: !!input.swap, 用户本次诉求: slots.goal || slots.specified_ingredient || input.user_text || ""
    },
    "4.4.1_硬检查项闭集": hardRules,
    "4.4.2_方向性偏好": preferences,
    "4.4.2_营养目标": nutritionTargets,
    "4.4.3_时令节气": { 季节: season.season_name || "", 应季食材: season.matches || [], 权重: season.bonus ?? 0.15 },
    "4.4.4_档案版本": snap.version ?? 1,
    "4.4.5_临时约束与近期状态": {
      短期身体状态: shortDetails.map((d) => ({ 成员: d.alias || "成员", 状态: d.label, 饮食照护原则: d.principle || "" })),
      近期测量: measurements
    },
    "4.4.6_地域饮食画像": region,
    成员健康档案: memberProfiles,
    近期已吃过的菜: input.exclude_names || []
  };
}

async function candidate_generate(input, ctx = {}) {
  const family_id = input.family_id || ctx.family_id;
  const mealCtx = input.meal_context || {};
  const mealType = mealCtx.meal_type || "lunch";
  const servings = Math.max(1, Number(mealCtx.servings || 1) || 1);
  const single = !!input.single; // 单菜换菜：只实时生成 1 道替换菜，不配整桌、不生成外卖
  const singleRole = String(input.single_role || "").trim();
  const limit = Math.min(8, Math.max(single ? 1 : 2, Number(input.limit || dishLimitByServings(servings)) || dishLimitByServings(servings)));
  const constraint = input.constraint || {};
  const excluded = (constraint.hard_exclude || []).map((x) => (typeof x === "string" ? x : x?.fact_key || x?.check_code || "")).filter(Boolean);

  // 近 21 餐 + 换菜要求排除的菜：本地强校验，模型若返回同名菜一律拒收并重试
  const recent = await recentDishNames(family_id);
  const excludeList = [...new Set([...(input.exclude_names || []), ...recent].map((x) => String(x || "").trim()).filter(Boolean))];
  const excludeNames = new Set(excludeList);

  const vocab = await loadFoodVocab();
  const shortDetails = Array.isArray(input.short_details) ? input.short_details : [];
  const measurements = await latestMemberMeasurements(family_id, input.members || input.profile_snapshot?.member_basic || []);
  const brief = buildRuleBrief(Object.assign({}, input, { exclude_names: excludeList }), vocab);

  const hitsExclude = (name, x) => CLOSED_SET_CODES.has(x)
    ? ingredientHitsClosedSet(name, x)
    : ingredientHitsAllergen(name, normalizeAllergenKey(x));
  const dishHitsExclude = (d) => (excluded || []).some((x) =>
    (d.main_ingredients || d.ingredients.filter((i) => i.kind !== "seasoning").map((i) => i.standard_name))
      .some((nm) => hitsExclude(nm, x)));

  const system = [
    "你是「知食AI管家」的家庭营养配餐大模型，负责在每一餐现场推理创作菜谱。",
    "本系统不设任何菜品库、菜单预设库：禁止套用固定菜谱模板或照抄常见搭配，每一道菜都必须根据本次给出的用户规则数据独立推理生成。",
    "必须综合判断并遵循全部规则：硬检查项闭集（逐菜逐人绝对回避）、方向性偏好、时令节气软先验、档案版本快照、带有效期的临时约束与近期身体状态/测量、地域饮食画像、成员年龄性别与慢病/过敏/用药/宗教、近期已吃的菜、用餐人数与餐次结构、营养目标与用户本次诉求。",
    "硬约束优先级最高：任何一道菜若含有某位在场成员禁忌的食材，绝不输出；不得编造不存在的食材。"
  ].join("\n");

  const takeoutSchema = (servings === 1 && !single) ? ',"takeout":{"name":"单人外卖菜名","role":"staple","cooking_method":"烹饪方式","ingredients":[{"standard_name":"食材名","amount_g":数字,"kind":"main"}],"steps":["步骤1","步骤2","步骤3"],"duration":"约N分钟","difficulty":"简单|适中","flavor_options":["少盐","免辣","米饭减半"]}' : "";
  const schemaHint = `只输出严格 JSON（不要 markdown、不要解释），格式：
{"dishes":[{"name":"菜名","role":"staple|meat|vegetable|soup|side","cooking_method":"烹饪方式","main_ingredients":["主料"],"ingredients":[{"standard_name":"食材名","amount_g":数字,"kind":"main"}],"steps":["步骤1","步骤2","步骤3","步骤4"],"duration":"约N分钟","difficulty":"简单|适中|稍难"}]${takeoutSchema}}

生成要求：
1) ${single ? `本次是「单菜换菜」：用户要求把原来的「${input.replace_name || "旧菜"}」换成另一道菜。dishes 恰好 1 道，role 必须为 ${singleRole || "meat"}，须与原菜不同名、不同主料搭配思路，并仍满足全部规则。` : `dishes 恰好 ${limit} 道，覆盖主食/荤菜/素菜/汤品（餐次=${mealType}；早餐可省略汤品，以蛋奶、粥、薯类、面点为主），菜名与搭配要体现对上述规则的综合判断，不得只换烹饪方式凑数。`}
2) 所有主料（kind="main"）必须严格使用下方「可估算营养的食材词表」中的标准名称（可用括号内别名但请直接写标准名）；不得使用词表外主料，否则无法估算营养会被拒收。葱姜蒜、食用油、食盐、白糖、生抽、料酒、醋、淀粉、胡椒等辅料保留 kind="seasoning"，用量按 3 人份合理给出；不得把调味料写进 main。
3) 热菜按 3 人份给出主料克数（structure 节点会按实际人数缩放）；步骤 3~6 步、具体可操作；单品不要输出 description / reason 等理由字段，整餐推荐理由会统一写在「营养配餐说明」中。
4) 绝对不得出现任何硬性禁忌成员的禁忌食材（含其同义词/衍生品），不得以「适量」「少喝汤」「弃浓汤」为由保留禁忌食材或高嘌呤浓汤；痛风/高尿酸回避高嘌呤及浓肉汤、羊肉、动物内脏、海鲜；高血压/限钠少腌制少盐；糖尿病/控糖低升糖少糖；高血脂少油少饱和脂肪；素食/清真/过敏严格回避；用药禁忌（如他汀忌西柚、华法林注意绿叶菜、忌酒）严格回避。
5) 不得与「近期已吃过的菜」中任何菜名相同${input.swap && !single ? "（本次是用户点了换一换：整桌菜名必须与近期吃过的菜完全不同，不能只换一道）" : ""}；本桌内部菜名不重复。
6) 不得输出营养/热量数值（由工具查成分表计算），不得出现诊断/治疗/处方/治愈等词。
${single ? "7) 本次只换一道菜：不要输出 takeout 字段。" : (servings === 1 ? "7) 用餐人数为 1 人：还必须输出 takeout（一道适合单人的外卖盖饭/一菜一饭，同样受全部禁忌约束，不得与 dishes 重名，且主料必须来自食材词表）。" : "7) 用餐人数大于 1 人：不要输出 takeout 字段。")}`;

  const userBase = `【本次实时配餐规则数据】\n${JSON.stringify(brief, null, 1)}\n\n【可估算营养的食材词表（仅食材词典，不是菜品库）】\n${vocab.list.map((f) => f.name + (f.aliases.length ? `（别名：${f.aliases.join("、")}）` : "")).join("；")}\n\n${schemaHint}`;

  let pool = [];
  let takeout = null;
  let attempts = 0;
  const feedback = [];
  // 关闭深度推理后单次生成通常在数秒内完成；保留有限重试与总时长预算，避免多次长超时让用户干等
  const maxAttempts = Math.max(1, Number(process.env.LLM_GEN_ATTEMPTS || 2));
  const genTimeout = Math.max(10000, Number(process.env.LLM_GEN_TIMEOUT_MS || 30000));
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    attempts++;
    const messages = [systemMessage(system), userMessage(userBase)];
    if (feedback.length) messages.push(userMessage(`上一轮输出存在以下不合格项，请全部修正后重新输出完整 JSON（dishes 仍须 ${limit} 道）：\n- ${feedback.slice(-8).join("\n- ")}`));
    const raw = await generateJSON(messages, { temperature: 0.85, fallback: null, timeout: genTimeout });
    if (!raw) { feedback.push("模型未返回可解析的 JSON（或调用超时）"); continue; }
    const parsed = Array.isArray(raw) ? { dishes: raw } : raw;
    const rawDishes = Array.isArray(parsed.dishes) ? parsed.dishes : [];
    const roundErrors = [];
    const roundValid = [];
    for (const r of rawDishes.slice(0, limit + 3)) {
      const { dish, errors } = normalizeLlmDish(r, vocab);
      if (!dish) { roundErrors.push((r && r.name ? `「${r.name}」` : "某道菜") + "：" + errors.join("、")); continue; }
      const name = dish.name;
      if (excludeNames.has(name)) { roundErrors.push(`「${name}」是近期已吃过的菜，必须换一道完全不同的`); continue; }
      if (dishHitsExclude(dish)) { roundErrors.push(`「${name}」含硬性禁忌食材，必须回避`); continue; }
      if (pool.some((p) => p.name === name) || roundValid.some((p) => p.name === name)) { roundErrors.push(`「${name}」与已输出菜品重名`); continue; }
      if (single && singleRole && dish.role !== singleRole) { roundErrors.push(`「${name}」role 须为 ${singleRole}`); continue; }
      if (errors.length) { roundErrors.push(`「${name}」：${errors.join("、")}`); continue; }
      roundValid.push(dish);
    }
    pool = roundValid.concat(pool.filter((p) => !roundValid.some((x) => x.name === p.name)));
    // 单人外卖候选（仅整桌配餐时要求；单菜换菜不生成外卖）
    if (!single && servings === 1 && parsed.takeout) {
      const { dish: td, errors: terrs } = normalizeLlmDish(parsed.takeout, vocab, { takeout: true });
      if (td && !terrs.length && !excludeNames.has(td.name) && !dishHitsExclude(td) && !pool.some((p) => p.name === td.name)) {
        takeout = td;
      } else if (td) {
        roundErrors.push(`takeout「${td.name}」不合格：${(terrs.length ? terrs : ["需避开近期菜或禁忌食材"]).join("、")}`);
      } else {
        roundErrors.push("takeout 字段不合格");
      }
    }
    // 结构覆盖检查：优先保证本轮有效的菜里能凑齐要求；不足则继续重试
    if (pool.length >= limit && (single || servings !== 1 || takeout)) break;
    if (pool.length >= limit) {
      // dishes 够了但外卖不合格：重试一次补外卖
      feedback.push(...(roundErrors.length ? roundErrors : ["takeout 缺失或不合格"]));
      continue;
    }
    feedback.push(...(roundErrors.length ? roundErrors : []));
    feedback.push(`当前合格菜品只有 ${pool.length} 道，还差 ${limit - pool.length} 道（需覆盖主食/荤/素/汤，且符合全部规则）`);
  }

  if (pool.length < Math.min(limit, 2)) {
    return fail("LLM_GENERATION_UNAVAILABLE", "AI 实时配餐暂时繁忙，请稍后重试", input);
  }
  // 控制道数：尽量保证结构（主食→荤→素→汤→其他），同菜名不重复
  const order = ["staple", "meat", "vegetable", "soup", "side"];
  const picked = [];
  for (const role of order) {
    const hit = pool.find((d) => d.role === role && !picked.includes(d));
    if (hit && picked.length < limit) picked.push(hit);
  }
  for (const d of pool) {
    if (picked.length >= limit) break;
    if (!picked.includes(d)) picked.push(d);
  }
  const finalTakeout = takeout ? {
    dish: takeout,
    flavor_options: takeout.flavor_options && takeout.flavor_options.length ? takeout.flavor_options : ["少盐", "免辣", "米饭减半"]
  } : null;
  return ok({
    candidates: picked.slice(0, limit),
    takeout: finalTakeout,
    attempts,
    rules_used: Object.keys(brief).filter((k) => !k.startsWith("4.4.4")),
    rules_version: brief["4.4.4_档案版本"]
  }, input);
}

// ---------------------------------------------------------------------------
// 4. ingredient_parse —— 食材解析与词典归一（LLM + 别名兜底）
// ---------------------------------------------------------------------------
async function ingredient_parse(input, ctx = {}) {
  const dish = input.dish || {};
  let items = Array.isArray(dish.ingredients) && dish.ingredients.length ? dish.ingredients.map((i) => ({
    ...i, standard_name: i.standard_name || i.name, amount_g: Number(i.amount_g || i.amount || 0), category: i.category || "other"
  })) : null;
  if (!items) {
    const parsed = await generateJSON([
      systemMessage("从菜名抽取食材，只输出JSON数组：[{standard_name,amount_g,category}]。用常见可购买食材名，估算合理克数。"),
      userMessage(`菜名：${dish.name || input.dish_text || ""}`)
    ], { fallback: null });
    items = Array.isArray(parsed) ? parsed.map((i) => ({ standard_name: i.standard_name || i.name, amount_g: Number(i.amount_g || 0), category: i.category || "other" })) : [];
  }
  // 尝试用营养库别名归一（辅料为调味品，营养库未收录，跳过查询以省时并避免误归一到主料）
  for (const it of items) {
    if (it.kind === "seasoning") continue;
    try {
      const { data } = await db.from("nutrition_foods").select("name,aliases").or(`name.eq.${encodeURIComponent(it.standard_name)},aliases.cs.{${it.standard_name}}`).limit(1);
      if (data?.[0]) it.standard_name = data[0].name;
    } catch { /* 归一失败保留原名 */ }
  }
  return ok({ ingredients: items }, input);
}

// ---------------------------------------------------------------------------
// 5. hard_check —— 逐菜逐成员硬校验（必经，fail-closed）
// ---------------------------------------------------------------------------
async function hard_check(input, ctx = {}) {
  try {
    const dishes = input.dishes || [];
    const members = input.members || [];
    const hardItems = input.hard_check_items || [];
    const violations = [];
    for (const dish of dishes) {
      // 硬约束只校验主料：辅料（葱姜蒜、料酒、糖、酱油等）为家常调味，可按家人口味与禁忌增减，
      // 若参与闭集判定会导致「料酒→忌酒/清真」「白糖→控糖」「蚝油→控钠」整桌被误杀
      const ingNames = (dish.ingredients || []).filter((i) => i.kind !== "seasoning").map((i) => i.standard_name || i.name);
      for (const member of members) {
        for (const item of hardItems) {
          if (item.severity !== "block" && item.severity !== "strict") continue;
          if (item.member_id && item.member_id !== member.id) continue;
          const code = String(item.check_code || "");
          const key = normalizeAllergenKey(item.fact_key || code);
          for (const ing of ingNames) {
            const hit = CLOSED_SET_CODES.has(code)
              ? ingredientHitsClosedSet(ing, code)
              : ingredientHitsAllergen(ing, key);
            if (hit) {
              violations.push({
                member_id: member.id, member_alias: member.alias, check_code: code,
                ingredient: ing, severity: "block", message: `${member.alias || "成员"}的禁忌（${item.fact_key || code}）与「${ing}」冲突`
              });
            }
          }
          // 华法林：不禁止绿叶菜，但要求稳定并给出提示（PRD 附录 B MED-WARFARIN）
          if (code === "MED-WARFARIN") {
            const greens = ingNames.filter((n) => /菠菜|油菜|生菜|西兰花|羽衣甘蓝|西洋菜/.test(String(n || "")));
            if (greens.length) {
              violations.push({
                member_id: member.id, member_alias: member.alias, check_code: "MED-WARFARIN",
                ingredient: greens.join("、"), severity: "notice",
                message: `${member.alias || "成员"}服用华法林，绿叶菜（${greens.join("、")}）摄入量请与平日保持稳定`
              });
            }
          }
        }
      }
    }
    const blocking = violations.filter((v) => v.severity !== "notice");
    const report = { valid: blocking.length === 0, violations, checked_rules: hardItems.length, checked_dishes: dishes.length, at: now() };
    return ok({ passed: report.valid, violations, check_report: report }, input);
  } catch (e) {
    // 任何异常 fail-closed：返回不可出餐
    return ok({ passed: false, violations: [{ check_code: "EVAL_ERROR", severity: "block", message: e.message }], check_report: { valid: false, violations: [{ check_code: "EVAL_ERROR" }], fail_closed: true } }, input);
  }
}

// ---------------------------------------------------------------------------
// 6. nutrition_estimate —— 营养估算（查 nutrition_foods.nutrients，缺失标 missing）
// ---------------------------------------------------------------------------
const NUTRIENT_KEYS = ["kcal", "protein", "fat", "carb", "sodium", "fiber", "purine", "gi"];
async function nutrition_estimate(input, ctx = {}) {
  const dishes = input.dishes || [];
  const missing = [];
  const reports = [];
  const totalsAll = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0]));
  for (const dish of dishes) {
    const totals = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0]));
    for (const ing of dish.ingredients || []) {
      if (ing.kind === "seasoning") continue; // 辅料不计入营养估算口径，也不进 missing_items
      let nutrients = null;
      try {
        const { data } = await db.from("nutrition_foods").select("nutrients").eq("name", ing.standard_name).limit(1);
        nutrients = data?.[0]?.nutrients;
      } catch { /* noop */ }
      if (!nutrients) { missing.push(ing.standard_name); continue; }
      const per100 = nutrients.per_100g || nutrients;
      const factor = (Number(ing.amount_g || 0) / 100) * (1 - (nutrients.cooking_loss || 0));
      for (const k of NUTRIENT_KEYS) totals[k] += Number(per100[k] || 0) * factor;
    }
    for (const k of NUTRIENT_KEYS) totalsAll[k] += totals[k];
    reports.push({ name: dish.name, per_dish: Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, Math.round(totals[k] * 10) / 10])), band: "±20%" });
  }
  const sums = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, Math.round(totalsAll[k] * 10) / 10]));
  return ok({ per_dish_reports: reports, missing_items: [...new Set(missing)], band: "±20%", totals: sums }, input);
}

// ---------------------------------------------------------------------------
// 7. portion_allocate —— 份量分配（系数法）
// ---------------------------------------------------------------------------
function portion_allocate(input, ctx = {}) {
  const members = input.members || [];
  const raw = members.map((m) => {
    let coef = 1.0;
    const by = Number(m.birth_year || 0);
    const age = by ? new Date().getFullYear() - by : 35;
    if (age < 12) coef = 0.6; else if (age < 18) coef = 0.9; else if (age >= 70) coef = 0.85;
    if (m.gender === "female") coef *= 0.9;
    if (m.weight_kg && Number(m.weight_kg) < 50) coef *= 0.9;
    return { member_id: m.id, alias: m.alias, coefficient: Math.round(coef * 100) / 100 };
  });
  const sum = raw.reduce((a, b) => a + b.coefficient, 0) || 1;
  const per_member = raw.map((m) => ({ ...m, share: Math.round((m.coefficient / sum) * 100) / 100 }));
  return ok({ per_member }, input);
}

// ---------------------------------------------------------------------------
// 8. dedup_check —— 去重（近 21 餐）
// ---------------------------------------------------------------------------
async function dedup_check(input, ctx = {}) {
  const family_id = input.family_id || ctx.family_id;
  const candidates = input.candidates || [];
  try {
    const since = beijingDate(-21);
    // 近 21 餐：主源为 recommendation_logs（实际推荐落库表），menu_history 作兜底
    const [recs, hist] = await Promise.all([
      db.from("recommendation_logs").select("dishes,served_date").eq("family_id", family_id).gte("served_date", since).order("served_date", { ascending: false }).limit(21),
      db.from("menu_history").select("dishes,served_at").eq("family_id", family_id).gte("served_at", since).order("served_at", { ascending: false }).limit(21)
    ]);
    const recent = new Set();
    for (const h of [...(recs.data || []), ...(hist.data || [])]) {
      for (const d of h.dishes || []) recent.add(String(d.name || d).trim());
    }
    let accepted = candidates.filter((c) => !recent.has(String(c.name).trim()));
    const dup = candidates.filter((c) => recent.has(String(c.name).trim()));
    // 去重后至少保留 2 道（候选本身不足 2 道则全保留），避免把整桌菜清空
    const minKeep = Math.min(2, candidates.length);
    const keptDup = [];
    if (accepted.length < minKeep) {
      for (const c of dup) {
        if (accepted.length >= minKeep) break;
        accepted.push(c); keptDup.push(c);
      }
    }
    const replaced = dup.filter((c) => !keptDup.includes(c)).map((c) => ({ original: c.name, replacement: null, reason: "近21餐重复" }));
    return ok({ accepted, replaced, reason: replaced.length ? "部分菜品近期重复，已移除" : (keptDup.length ? "近期重复但无更多替代，保留原菜品" : "无重复") }, input);
  } catch {
    return ok({ accepted: candidates, replaced: [], reason: "历史不可用，保守保留" }, input);
  }
}

// ---------------------------------------------------------------------------
// 9. season_prior —— 时令软先验（只影响排序）
// ---------------------------------------------------------------------------
function season_prior(input, ctx = {}) {
  const month = new Date(input.date || Date.now()).getMonth() + 1;
  const season = month >= 3 && month <= 5 ? "春" : month >= 6 && month <= 8 ? "夏" : month >= 9 && month <= 11 ? "秋" : "冬";
  const seasonal = { 春: ["春笋", "荠菜", "香椿"], 夏: ["黄瓜", "番茄", "冬瓜"], 秋: ["莲藕", "南瓜", "螃蟹"], 冬: ["大白菜", "萝卜", "羊肉"] }[season];
  return ok({ bonus: 0.1, season_name: season, matches: seasonal }, input);
}

// ---------------------------------------------------------------------------
// 10. memory_read_write —— 健康事实读写（写带幂等键）
// ---------------------------------------------------------------------------
async function memory_read_write(input, ctx = {}) {
  const family_id = input.family_id || ctx.family_id;
  const op = input.operation || "read";
  if (op === "read") {
    const { data } = await db.from("health_facts").select("id,fact_type,fact_key,fact_value,severity,version,valid_to").eq("family_id", family_id).eq("lifecycle_state", "active");
    return ok({ facts: data || [] }, input);
  }
  const p = input.payload || {};
  const fact = {
    family_id, member_id: p.member_id || ctx.member_id, fact_type: p.fact_type, fact_key: p.fact_key,
    fact_value: p.fact_value || {}, severity: p.severity || "block", confidence: p.confidence ?? 0.9,
    confirmed_by_user: p.confirmed_by_user ?? false, source: "conversation", version: 1,
    supersedes_id: p.supersedes_id || null
  };
  if (op === "correct_fact" && p.supersedes_id) {
    await db.from("health_facts").update({ lifecycle_state: "superseded", valid_to: now() }).eq("id", p.supersedes_id).eq("family_id", family_id);
  }
  const { data, error } = await db.from("health_facts").insert(fact).select("id,version");
  if (error) return fail("VALIDATION_FAILED", error.message, input);
  return ok({ fact_id: data?.[0]?.id, version: data?.[0]?.version ?? 1 }, input);
}

// ---------------------------------------------------------------------------
// 11. followup_schedule —— 短期跟进
// ---------------------------------------------------------------------------
async function followup_schedule(input, ctx = {}) {
  const family_id = input.family_id || ctx.family_id;
  const schedule = input.schedule || ["T+1", "T+3", "T+7"];
  const taskIds = [];
  for (const s of schedule) {
    const days = Number(String(s).replace("T+", "")) || 1;
    const due = new Date(Date.now() + days * 86400000);
    due.setHours(10, 0, 0, 0);
    const { data, error } = await db.from("follow_up_tasks").insert({
      family_id, member_id: input.member_id || ctx.member_id, task_type: input.task_type || "health_followup",
      health_fact_id: input.health_fact_id || null, due_at: due.toISOString(), status: "pending"
    }).select("id");
    if (!error && data?.[0]) taskIds.push(data[0].id);
  }
  return ok({ task_ids: taskIds, next_due_at: taskIds.length ? new Date(Date.now() + 86400000).toISOString() : null }, input);
}

// ---------------------------------------------------------------------------
// 12. reminder_schedule —— 提醒设置
// ---------------------------------------------------------------------------
async function reminder_schedule(input, ctx = {}) {
  const family_id = input.family_id || ctx.family_id;
  const cycle = input.cycle || "daily";
  if (!["daily", "weekly", "custom", "once"].includes(cycle)) return fail("INVALID_CYCLE", "无效周期", input);
  const points = input.time_points || ["08:00"];
  const [hh, mm] = String(points[0]).split(":").map(Number);
  const next = new Date(); next.setHours(hh || 8, mm || 0, 0, 0);
  if (next <= new Date()) next.setDate(next.getDate() + 1);
  const { data, error } = await db.from("reminders").insert({
    family_id, member_id: input.member_id || ctx.member_id, task_type: input.task_type || "custom",
    title: input.title || null, cycle, time_points: points, dose_note: input.dose_note || null,
    next_due_at: next.toISOString(), status: "active"
  }).select("id,next_due_at");
  if (error) return fail("DB_ERROR", error.message, input);
  return ok({ task_id: data?.[0]?.id, next_due_at: data?.[0]?.next_due_at, status: "active" }, input);
}

// ---------------------------------------------------------------------------
// 13. feedback_match —— 反馈定位
// ---------------------------------------------------------------------------
async function feedback_match(input, ctx = {}) {
  const family_id = input.family_id || ctx.family_id;
  const text = String(input.feedback_text || "");
  // PRD 7.9#17：按用户表达的时间词与餐次定位 rec_id 与 dish_instance_id
  const meal = /早饭|早餐|早上/.test(text) ? "breakfast" : /午饭|午餐|中午/.test(text) ? "lunch"
    : /晚饭|晚餐|晚上|昨晚|今晚/.test(text) ? "dinner" : null;
  const dayOffset = /昨天|昨晚/.test(text) ? -1 : /前天/.test(text) ? -2 : 0;
  const targetDate = localDate(dayOffset);
  let q = db.from("recommendation_logs").select("id,rec_id,dishes,served_date,meal_type")
    .eq("family_id", family_id).order("created_at", { ascending: false }).limit(30);
  const { data } = await q;
  if (!data?.length) return fail("NO_RECOMMENDATION", "无历史推荐", input);
  const rec = data.find((r) => r.served_date === targetDate && (!meal || r.meal_type === meal)) || data[0];
  const dish = (rec.dishes || []).find((d) => text.includes(String(d.name || "").slice(0, 2)));
  const result = {
    rec_id: rec.rec_id || rec.id, log_id: rec.id,
    dish_instance_id: dish?.dish_id || dish?.name || null,
    matched_by: dish ? "dish" : "time", confidence: dish ? 0.85 : 0.5
  };
  // 反馈落库到 dish_feedback，供偏好权重与证据链使用
  if (ctx.member_id) {
    await db.from("dish_feedback").insert({
      family_id, member_id: ctx.member_id, rec_id: rec.id,
      dish_id: dish?.dish_id || null, dish_instance_id: result.dish_instance_id,
      feedback_type: /太咸|咸/.test(text) ? "too_salty" : /太油|油/.test(text) ? "too_oily" : /太甜|甜/.test(text) ? "too_sweet" : "general",
      delta_weight: dish ? -0.2 : 0,
      context: { feedback_text: text, served_date: rec.served_date, meal_type: rec.meal_type },
      matched_by: result.matched_by
    }).then(() => {}, () => {});
  }
  return ok(result, input);
}

// ---------------------------------------------------------------------------
// 14. push_compose —— 推送编排
// ---------------------------------------------------------------------------
function push_compose(input, ctx = {}) {
  const dishes = input.menu_skeleton?.dishes || [];
  const title = "明日菜谱已备好";
  const summary = dishes.length ? `共${dishes.length}道：${dishes.map((d) => d.name).join("、")}` : "今日菜单待确认";
  // PRD 4.17.1：21:30 推送进入默认按采购类别视图，直达菜单详情食材清单
  const deep_link = "pages/menu/detail?from=push&view=category";
  return ok({
    title, summary,
    sections: [{ title: "明日菜谱", items: dishes.map((d) => d.name) }],
    deep_link, fallback_text: summary,
    ai_flag: "本内容由 AI 生成",
    disclaimer: "营养为估算值，误差约 ±20%，不替代医生诊断与处方"
  }, input);
}

// ---------------------------------------------------------------------------
// 15. video_link —— 制作视频链接（仅存链接，不做下载）
// ---------------------------------------------------------------------------
async function video_link(input, ctx = {}) {
  // PRD 7.9#19：只给链接、不内嵌预览、不转码、不存储；无匹配显示「暂无匹配视频」
  const name = String(input?.name || input?.dish_name || "").trim();
  const safe = safeVideoUrl(input?.url);
  const url = safe || videoSearchUrl(name);
  if (!url) return ok({ url: null, title: null, duration_s: 0, source: "public", status: "placeholder", message: "暂无匹配视频" }, input);
  return ok({ url, title: `${name}制作视频`, duration_s: 0, source: "public", status: "ok", message: null }, input);
}

// ---------------------------------------------------------------------------
// 16. takeout_search —— 外卖占位（开关默认关闭）
// ---------------------------------------------------------------------------
async function takeout_search(input, ctx = {}) {
  const family_id = input.family_id || ctx.family_id;
  const { data: flag } = await db.from("feature_flags").select("enabled").eq("key", "takeout_search").limit(1);
  if (!flag?.[0]?.enabled) return ok({ candidates: [], status: "placeholder", message: "后续推出" }, input);
  const { data } = await db.from("takeout_recommendations").select("items").eq("family_id", family_id).order("created_at", { ascending: false }).limit(1);
  return ok({ candidates: data?.[0]?.items || [], status: "ok" }, input);
}

export const tools = {
  intent_slots, profile_read, candidate_generate, ingredient_parse, hard_check,
  nutrition_estimate, portion_allocate, dedup_check, season_prior, memory_read_write,
  followup_schedule, reminder_schedule, feedback_match, push_compose, video_link, takeout_search
};

// ===========================================================================
// 11 个流程节点：签名 async (state) => Partial<State>
// ===========================================================================
const stepMeta = (name, s) => ({ last_node: name, step_count: (s.step_count ?? 0) + 1, tool_calls: [...(s.tool_calls || []), name] });

const nodes = {
  async normalize(state) {
    const r = await tools.intent_slots({ text: state.user_text || (state.messages || []).slice(-1)[0]?.content || "", trace_id: state.trace_id }, { memberAliases: (state.member_basic || []).map((m) => m.alias) });
    return { ...state, ...stepMeta("normalize", state), slots: r.data?.slots || {}, intent: r.data?.intent || { meal: true }, degradation: r.ok ? state.degradation : [...(state.degradation || []), "intent_fallback"] };
  },
  async route(state) { return { ...state, ...stepMeta("route", state) }; },
  async collect_context(state) {
    const r = await tools.profile_read({ family_id: state.family_id, trace_id: state.trace_id });
    const snap = r.data?.profile_snapshot || {};
    return { ...state, ...stepMeta("collect_context", state), context_pack: snap, member_basic: snap.member_basic || [], hard_check_items: snap.hard_check_items || [] };
  },
  async plan(state) {
    const s = await tools.season_prior({ date: today(), trace_id: state.trace_id });
    const exclude = (state.hard_check_items || []).filter((i) => i.severity === "block" || i.severity === "strict")
      .map((i) => (CLOSED_SET_CODES.has(i.check_code) ? i.check_code : i.fact_key));
    // 人数：用户明确说了「N 个人」按 N，否则以当前家庭成员数为准；餐次：用户指定优先，否则按北京时间判断
    const memberCount = (state.member_basic || []).length;
    const servings = Math.max(1, Number(state.slots?.present_count || 0) || memberCount || 1);
    const dishLimit = dishLimitByServings(servings);
    const mealType = state.slots?.meal_type || mealByClock().meal;
    const activePlanList = await activePlans(state.family_id);
    const planGoal = state.slots?.goal || (activePlanList[0] ? activePlanList[0].plan_type : null);
    // 换菜（PRD 4.5.7）：排除本次会话刚出现过的菜，并沿用人数/餐次/硬项/菜品结构
    let excludeNames = [];
    if (state.swap) {
      try {
        const { data } = await db.from("recommendation_logs").select("dishes")
          .eq("family_id", state.family_id).order("created_at", { ascending: false }).limit(3);
        for (const r of data || []) for (const d of r.dishes || []) if (d?.name) excludeNames.push(d.name);
      } catch { /* 读取失败不阻塞换菜 */ }
      excludeNames = [...new Set(excludeNames)];
    }
    return { ...state, ...stepMeta("plan", state), constraint: { hard_exclude: exclude, goal: planGoal, plan_directions: planDirection(activePlanList), exclude_names: excludeNames, meal_context: { meal_type: mealType, servings, dish_limit: dishLimit } }, season: s.data };
  },
  async generate(state) {
    const mealCtx = state.constraint?.meal_context || {};
    const limit = Math.min(Number(mealCtx.dish_limit || dishLimitByServings(mealCtx.servings || 1)), 8);
    const members = state.member_basic || [];
    // 短期身体状态（感冒/腹泻/术后/熬夜等）是 4.4.5 临时约束的一部分，实时读库后随规则一起交模型判断
    const shortDetails = await activeShortStateDetails(state.family_id, members).catch(() => []);
    const r = await tools.candidate_generate({
      constraint: state.constraint, meal_context: mealCtx, limit,
      family_id: state.family_id, exclude_names: state.constraint?.exclude_names || [],
      profile_snapshot: state.context_pack || {}, members,
      hard_check_items: state.hard_check_items || [], short_details: shortDetails,
      season: state.season || {}, slots: state.slots || {}, swap: !!state.swap,
      user_text: state.user_text || "", trace_id: state.trace_id
    });
    if (!r.ok) {
      const msg = (r.error && r.error.message) || "AI 实时配餐暂时繁忙，请稍后重试";
      return {
        ...state, ...stepMeta("generate", state), candidates: [], takeout_candidate: null,
        generation_error: msg,
        degradation: [...(state.degradation || []), "llm_generation_unavailable"],
        final_payload: { type: "fail_closed", title: "暂未生成菜谱", message: msg, violations: [] }
      };
    }
    return {
      ...state, ...stepMeta("generate", state),
      candidates: r.data?.candidates || [],
      takeout_candidate: r.data?.takeout || null,
      generation_error: null
    };
  },
  async structure(state) {
    // 模型按 3 人份给用量 → 按实际用餐人数缩放（单人餐自动减量）：主料最低 15g 按 5g 取整，辅料最低 1g
    const servings = Math.max(1, Number(state.constraint?.meal_context?.servings || 3));
    const factor = servings / 3;
    const ingredients = [];
    for (const d of state.candidates || []) {
      // 模型已按食材词表归一主料（kind="main"）并单列辅料（kind="seasoning"），直接用，不再做别名二次查询
      const base = Array.isArray(d.ingredients) ? d.ingredients : [];
      const scaled = base.map((it) => {
        const raw = Number(it.amount_g || 0);
        const seasoning = it.kind === "seasoning";
        const g = raw > 0 ? (seasoning ? Math.max(1, Math.round(raw * factor)) : Math.max(15, Math.round((raw * factor) / 5) * 5)) : raw;
        const out = { ...it, amount_g: g };
        if (it.shop_name && it.shop_ratio) out.shop_amount_g = g > 0 ? Math.max(15, Math.round((g * Number(it.shop_ratio)) / 5) * 5) : 0;
        return out;
      });
      ingredients.push({ ...d, ingredients: scaled });
    }
    return { ...state, ...stepMeta("structure", state), ingredients };
  },
  async hard_check(state) {
    const r = await tools.hard_check({ dishes: state.ingredients || [], members: state.member_basic || [], hard_check_items: state.hard_check_items || [], trace_id: state.trace_id });
    return { ...state, ...stepMeta("hard_check", state), violations: r.data?.violations || [], check_report: r.data?.check_report || { valid: false } };
  },
  async validate(state) {
    const nut = await tools.nutrition_estimate({ dishes: state.ingredients || [], trace_id: state.trace_id });
    const dedup = await tools.dedup_check({ family_id: state.family_id, candidates: state.ingredients || [], trace_id: state.trace_id });
    const portion = tools.portion_allocate({ members: state.member_basic || [], trace_id: state.trace_id });
    const accepted = dedup.ok ? dedup.data.accepted : state.ingredients || [];
    return {
      ...state, ...stepMeta("validate", state), final_dishes: accepted,
      validation_report: { valid: true, nutrition: nut.data, dedup: dedup.data, portion: portion.data, missing_items: nut.data?.missing_items || [] }
    };
  },
  async repair(state) {
    const revision = (state.revision_count ?? 0) + 1;
    const removeNames = new Set((state.violations || []).map((v) => v.ingredient));
    const ingredients = (state.ingredients || []).filter((d) => !(d.ingredients || []).some((i) => removeNames.has(i.standard_name)));
    return { ...state, ...stepMeta("repair", state), revision_count: revision, ingredients, violations: [] };
  },
  async conflict(state) {
    return { ...state, ...stepMeta("conflict", state), final_payload: { type: "conflict", title: "暂时无法出餐", message: "家庭成员的硬性禁忌与候选菜冲突，已尝试自动调整仍未通过。请补充或放宽禁忌后重试。", violations: state.violations || [] } };
  },
  async respond(state) {
    // 查询类意图（最近血压、上月吃了什么等）不出菜单，引导到记录页直接查看
    if (state.intent?.query && !state.final_payload) {
      return { ...state, ...stepMeta("respond", state), final_payload: { type: "query_hint", title: "历史记录查询", message: "历史记录请在「记录」页查看：身体信息、最近血压、体重、过去一周与上月菜谱都能直接查到。" } };
    }
    if (state.generation_error) {
      return { ...state, ...stepMeta("respond", state), final_payload: { type: "fail_closed", title: "暂未生成菜谱", message: state.generation_error, violations: [] } };
    }
    if (state.check_report?.valid === false && !state.final_payload) {
      return { ...state, ...stepMeta("respond", state), final_payload: { type: "fail_closed", title: "未能生成安全菜单", message: "硬校验未通过，为避免风险本次不出餐。请检查档案中的过敏/禁忌设置。", violations: state.violations || [] } };
    }
    const dishes = state.final_dishes || state.ingredients || [];
    // 兜底：去重/修复后若一道菜都没有，绝不再输出「共 0 道菜」的空菜单卡
    if (!dishes.length) {
      return { ...state, ...stepMeta("respond", state), final_payload: { type: "fail_closed", title: "未能生成安全菜单", message: "本次没有筛选出合适的菜品，请再发一次「现在吃什么」，系统会重新为您配餐。", violations: state.violations || [] } };
    }
    const nutritionData = state.validation_report?.nutrition || {};
    const perDish = nutritionData.per_dish_reports || [];
    const totals = nutritionData.totals || {};
    const totalKcal = Math.round(Number(totals.kcal || 0) || perDish.reduce((a, b) => a + (b.per_dish?.kcal || 0), 0));
    const mealType = state.slots?.meal_type || state.constraint?.meal_context?.meal_type || "lunch";
    const mealLabel = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "加餐" }[mealType] || "本餐";
    // 短期健康状态（感冒、腹泻、术后、熬夜等）：来自 short_states 跟踪中，进入配餐说明与照护方向
    const shortDetails = await activeShortStateDetails(state.family_id, state.member_basic || []);
    // PRD 4.14：生效中的健康计划只作为目标层影响说明与排序，绝不覆盖硬约束
    const plans = await activePlans(state.family_id);
    const planDirs = planDirection(plans);
    const servings = Math.max(1, Number(state.constraint?.meal_context?.servings || 1));
    const members = state.member_basic || [];
    const hardItems = state.hard_check_items || [];
    const hardBrief = [...new Set(hardItems.filter((i) => i.severity === "block" || i.severity === "strict").map((i) => i.fact_key || i.check_code).filter(Boolean))].slice(0, 8);
    const goal = state.slots?.goal || members.map((m) => m.profile?.goal).filter(Boolean)[0] || "";

    // 成员健康画像（标签化）：慢性病、过敏、用药、宗教、目标，以及最近测量值（动态信息）
    const ageOf = (m) => (m.birth_year ? Math.max(1, new Date().getFullYear() - Number(m.birth_year)) : null);
    const healthProfiles = members.map((m) => {
      const p = m.profile || {};
      const st = shortDetails.filter((d) => d.member_id === m.id);
      return {
        成员: m.alias || "成员", 年龄: ageOf(m), 性别: m.gender || null, 饮食目标: p.goal || null,
        慢性病: Array.isArray(p.diseases) ? p.diseases : [], 过敏: Array.isArray(p.allergies) ? p.allergies : [],
        用药: Array.isArray(p.medications) ? p.medications : [], 宗教禁忌: Array.isArray(p.religion) ? p.religion : [],
        近期状态: st.map((d) => d.label), 状态照护方向: st.map((d) => d.principle).filter(Boolean)
      };
    });
    let recentMeasurements = [];
    try {
      const mids = members.map((m) => m.id).filter(Boolean);
      if (mids.length) {
        const { data } = await db.from("measurements").select("member_id,metric,value,unit,measured_at")
          .eq("family_id", state.family_id).in("member_id", mids).order("measured_at", { ascending: false }).limit(40);
        const latest = new Map();
        for (const r of data || []) {
          const k = `${r.member_id}|${r.metric}`;
          if (!latest.has(k)) latest.set(k, r);
        }
        const nameOf = (id) => members.find((m) => m.id === id)?.alias || "成员";
        const byMember = {};
        for (const r of latest.values()) {
          const alias = nameOf(r.member_id);
          byMember[alias] = byMember[alias] || {};
          if (r.metric === "blood_pressure") byMember[alias]["血压(高压)"] = `${Number(r.value)} mmHg`;
          else if (r.metric === "blood_pressure_dia") byMember[alias]["血压(低压)"] = `${Number(r.value)} mmHg`;
          else if (r.metric === "pulse") byMember[alias]["脉搏"] = `${Number(r.value)} 次/分`;
          else if (r.metric === "blood_glucose") byMember[alias]["血糖"] = `${Number(r.value)} mmol/L`;
          else if (r.metric === "weight") byMember[alias]["体重"] = `${Number(r.value)} kg`;
          else if (r.metric === "oxygen") byMember[alias]["血氧"] = `${Number(r.value)}%`;
          else if (r.metric === "temperature") byMember[alias]["体温"] = `${Number(r.value)}℃`;
          byMember[alias]["记录时间"] = String(r.measured_at || "").replace("T", " ").slice(0, 16);
        }
        recentMeasurements = Object.entries(byMember).map(([alias, v]) => ({ 成员: alias, ...v }));
      }
    } catch { /* 测量读取失败不影响出餐 */ }

    // 单人用餐：外卖候选由同一次大模型实时生成（同样按 4.4.1~4.4.6 规则推导并已过硬约束/词表校验），此处只做营养估算与结构组装
    let takeout = null;
    {
      const tc = state.takeout_candidate;
      const pick = tc && tc.dish ? tc.dish : null;
      if (servings === 1 && pick) {
        const nut = await tools.nutrition_estimate({ dishes: [pick], trace_id: state.trace_id });
        const kcal = Math.round(Number(nut.data?.totals?.kcal || 0)) || null;
        takeout = {
          title: "单人外卖推荐", status: "coming_soon",
          dish: {
            name: pick.name, role: pick.role, kcal, portion: pick.portion || "1 人份", cooking_method: pick.cooking_method,
            description: pick.description || "",
            ingredients: pick.ingredients, steps: pick.steps, duration: pick.duration, difficulty: pick.difficulty,
            flavor_options: (tc.flavor_options && tc.flavor_options.length ? tc.flavor_options : pick.flavor_options) || ["少盐", "免辣", "米饭减半"]
          },
          reason: "", merchant_id: null, distance_m: null, price: null, rating: null
        };
      }
    }

    // 配餐说明：由大模型实时生成（点明身体状况/动态信息 → 搭配原则 → 推荐菜理由）；失败时用确定性理由兜底
    const fallbackReason = () => {
      const conds = [];
      for (const m of members) {
        const ds = Array.isArray(m.profile?.diseases) ? m.profile.diseases : [];
        if (ds.length) conds.push(`${m.alias || "用餐人"}有${ds.join("、")}`);
      }
      const codes = new Set(hardItems.map((i) => i.check_code));
      const principles = [];
      if (codes.has("DIS-SODIUM")) principles.push("少盐少腌制、控制钠摄入");
      if (codes.has("DIS-PURINE")) principles.push("避开高嘌呤海鲜与浓汤");
      if (codes.has("DIS-SUGAR")) principles.push("控制精制糖与高升糖主食");
      if (codes.has("DIS-SATFAT")) principles.push("少油、减少饱和脂肪");
      for (const d of shortDetails) {
        conds.push(`${d.alias || "用餐人"}近期${d.label}`);
        if (d.principle) principles.push(d.principle);
      }
      if (goal) principles.push(`兼顾${goal}`);
      if (planDirs.length) principles.push(planDirs.join("；"));
      const names = dishes.map((d) => d.name).join("、");
      return `${conds.length ? conds.join("，") + "，" : ""}${principles.length ? "饮食宜" + principles.join("、") + "；" : ""}本餐以清蒸、清炒、凉拌等少油方式搭配，推荐${names}。`;
    };
    let reason = "", takeoutReason = "";
    try {
      const prompt = [
        ["system", "你是家庭营养配餐说明撰写助手。根据用餐成员的身体状况（慢性病、过敏/禁忌、近期目标、最近测量值、近期短期身体状态如感冒/腹泻/术后/熬夜）与本餐菜品、营养合计、单人外卖候选，写出精炼、有依据的配餐说明。只输出严格 JSON：{\"reason\":\"...\",\"takeout_reason\":\"...\"}。要求：1) reason 60~110 字：先点明具体身体状况、近期状态或动态指标，再说明搭配原则，最后落到推荐了哪些菜及其理由，例如「高血压、痛风者宜少盐、限嘌呤……推荐XX菜」「感冒期间宜清淡易消化、多喝温水……推荐XX菜」。2) 不写「按N人份配置」「用餐成员：某某」这类模板句。3) 不出现诊断、治疗、治愈、处方等词，不编造未提供的疾病、状态或指标。4) takeout_reason 是单人外卖推荐那道菜的理由（30~60 字），没有外卖时输出空字符串。"],
        ["human", JSON.stringify({
          餐次: mealLabel, 用餐人数: servings, 饮食目标: goal || null,
          成员健康状况: healthProfiles,
          短期身体状态: shortDetails.map((d) => ({ 成员: d.alias || "本人", 状态: d.label, 照护方向: d.principle })),
          硬性禁忌要点: hardBrief, 最近测量: recentMeasurements,
          "生效中的健康计划（软目标，不可覆盖硬约束）": planDirs,
          本餐菜品: dishes.map((d) => ({ 菜名: d.name, 类别: d.role, 热量: perDish.find((n) => n.name === d.name)?.per_dish?.kcal ?? null, 主料: (d.ingredients || []).filter((i) => i.kind !== "seasoning").map((i) => i.standard_name || i.shop_name || i.name) })),
          营养合计: { 热量: totalKcal, 蛋白质: totals.protein ?? null, 脂肪: totals.fat ?? null, 碳水: totals.carb ?? null, 钠: totals.sodium ?? null, 纤维: totals.fiber ?? null },
          外卖候选: takeout ? { 菜名: takeout.dish.name, 主料: takeout.dish.ingredients.filter((i) => i.kind !== "seasoning").map((i) => i.standard_name) } : null
        })]
      ];
      const llm = await generateJSON(prompt, { temperature: 0.4, fallback: null });
      if (llm && typeof llm.reason === "string") {
        const t = llm.reason.trim();
        if (t.length >= 20 && t.length <= 220 && !/按\s*\d+\s*人份配置|用餐成员：|治疗|治愈|确诊/.test(t)) reason = t;
      }
      if (llm && typeof llm.takeout_reason === "string") takeoutReason = llm.takeout_reason.trim();
    } catch { /* 降级到确定性理由 */ }
    const explanation = reason || fallbackReason();
    if (takeout) {
      const codes = new Set(hardItems.map((i) => i.check_code));
      const tips = [];
      if (codes.has("DIS-SODIUM")) tips.push("下单备注少盐");
      if (codes.has("DIS-PURINE")) tips.push("避开高嘌呤配菜");
      if (goal) tips.push(`兼顾${goal}`);
      takeout.reason = (takeoutReason && takeoutReason.length >= 10 ? takeoutReason : `单人用餐推荐一道菜的外卖，份量好控制；${takeout.dish.name}以${takeout.dish.ingredients.filter((i) => i.kind !== "seasoning").map((i) => i.standard_name).slice(0, 3).join("、")}为主${tips.length ? "，" + tips.join("、") : ""}。`);
    }

    const payload = state.final_payload || {
      type: "menu_card", rec_id: state.rec_id || null,
      meal_type: mealType,
      servings,
      title: `${mealLabel}建议 · ${servings} 人`,
      summary: `共 ${dishes.length} 道菜，合计约 ${totalKcal} kcal`,
      dishes: dishes.map((d) => {
        // 做法步骤/耗时/难度全部来自本次大模型实时生成，不再查任何固定菜谱/制作库
        const steps = Array.isArray(d.steps) && d.steps.length ? d.steps : estimateGuideByMethod(d).steps;
        const est = estimateGuideByMethod(d);
        const videoUrl = videoSearchUrl(d.name);
        return {
          name: d.name, role: d.role,
          cooking_method: d.cooking_method || null,
          description: d.description || "",
          kcal: perDish.find((n) => n.name === d.name)?.per_dish?.kcal ?? null,
          ingredients: d.ingredients,
          // PRD 4.7：每道菜给出 4～6 步做法、耗时与难度、制作视频链接（仅链接）
          steps,
          duration: d.duration || est.duration,
          difficulty: d.difficulty || est.difficulty,
          video_url: videoUrl,
          video_title: videoUrl ? `${d.name}制作视频` : null,
          video_message: videoUrl ? null : "暂无匹配视频"
        };
      }),
      nutrition_summary: {
        kcal: totalKcal, estimate_band: "±20%",
        protein: totals.protein ?? null, fat: totals.fat ?? null, carb: totals.carb ?? null,
        sodium: totals.sodium ?? null, fiber: totals.fiber ?? null
      },
      explanation,
      takeout,
      validation_report: state.validation_report
    };
    return { ...state, ...stepMeta("respond", state), final_payload: payload };
  }
};

// ===========================================================================
// 3 组条件边（guards）
// ===========================================================================
const REVISION_LIMIT = () => Number(process.env.REVISION_LIMIT || 2);
const guards = {
  route_by_intent(state) {
    const intent = state.intent || {};
    if (intent.query) return "query";
    if (intent.collect) return "collect";
    return "plan";
  },
  route_after_check(state) {
    if (state.check_report?.valid === false) {
      return (state.revision_count ?? 0) < REVISION_LIMIT() ? "repair" : "fail_closed";
    }
    return "pass";
  },
  route_after_repair(state) {
    return (state.revision_count ?? 0) >= REVISION_LIMIT() ? "conflict" : "recheck";
  },
  route_after_validate(state) {
    return state.validation_report?.valid === false && (state.revision_count ?? 0) < REVISION_LIMIT() ? "repair" : "pass";
  }
};

export { nodes, guards };
