// 16 个业务工具 + 11 个流程节点 + 3 组条件边
// 工具签名：async (input, ctx) => { ok, data, error?, trace_id }
// 节点签名：async (state) => Partial<State>；节点内部调用一个或多个工具。
// 设计原则：hard_check 为必经且 fail-closed；模型生成只出候选，营养/硬约束一律由工具确定性计算。
import db, { now, today, localDate, uuid, genCode, unwrap } from "../db.js";
import { generateJSON, generateText, systemMessage, userMessage, extractJSON } from "../llm.js";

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

// ---------------------------------------------------------------------------
// 1. intent_slots —— 槽位抽取（LLM + 关键词兜底 + 本地时间推断餐次）
// ---------------------------------------------------------------------------
async function intent_slots(input, ctx = {}) {
  const text = String(input.text || "");
  const fallbackSlots = () => {
    const meal_type = /早饭|早餐|早上/.test(text) ? "breakfast"
      : /午饭|午餐|中午/.test(text) ? "lunch"
      : /晚饭|晚餐|晚上|今晚/.test(text) ? "dinner" : null;
    const goal = /减脂|减肥/.test(text) ? "减脂" : /控糖|糖尿病/.test(text) ? "控糖"
      : /增肌/.test(text) ? "增肌" : /清淡/.test(text) ? "清淡" : /家常/.test(text) ? "家常" : null;
    const present_members = (text.match(/(\d+|[一二三四五六七八两])\s*个?人/g) || []).length ? text : null;
    return { intent: { meal: true }, slots: { meal_type, present_members, goal, budget: null, specified_ingredient: null, state_hint: "normal" }, meal_inferred: !meal_type, meal_basis: meal_type ? "user" : "clock", confidence: 0.6 };
  };
  let parsed = await generateJSON([
    systemMessage("你是饮食助手的槽位抽取器。只输出严格 JSON，不要解释。字段：intent{meal,collect,query,chat}, slots{meal_type(breakfast|lunch|dinner|snack|null),present_members(数组),goal,budget,specified_ingredient,state_hint}, meal_inferred(bool), meal_basis, confidence(0-1)。"),
    userMessage(`用户输入：${text}\n家庭成员名单：${JSON.stringify(ctx.memberAliases || [])}`)
  ], { fallback: null });
  if (!parsed || !parsed.slots) return ok(fallbackSlots(), input);
  if (!parsed.slots.meal_type) {
    const h = new Date().getHours();
    parsed.slots.meal_type = h < 10 ? "breakfast" : h < 14 ? "lunch" : h < 21 ? "dinner" : "breakfast";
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
      db.from("members").select("id,alias,gender,birth_year,height_cm,weight_kg,native_place,region_code,staple_pref,profile_visible,role").eq("family_id", family_id).is("deleted_at", null),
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
// 3. candidate_generate —— 候选生成（LLM 唯一生成入口 + 规则模板骨架降级）
// ---------------------------------------------------------------------------
const TEMPLATE_CANDIDATES = [
  { name: "清蒸鲈鱼", role: "meat", cooking_method: "清蒸", main_ingredients: ["鲈鱼"], ingredients: [{ standard_name: "鲈鱼", amount_g: 500 }], steps: ["鲈鱼处理干净", "加姜葱清蒸8分钟", "淋蒸鱼豉油"] },
  { name: "蒜蓉炒时蔬", role: "vegetable", cooking_method: "清炒", main_ingredients: ["当季绿叶菜"], ingredients: [{ standard_name: "青菜", amount_g: 400 }], steps: ["洗净切段", "蒜蓉爆香", "大火快炒"] },
  { name: "番茄蛋汤", role: "soup", cooking_method: "煮", main_ingredients: ["番茄", "鸡蛋"], ingredients: [{ standard_name: "番茄", amount_g: 200 }, { standard_name: "鸡蛋", amount_g: 100 }], steps: ["番茄炒出汁", "加水煮开", "淋蛋液"] },
  { name: "米饭", role: "staple", cooking_method: "蒸", main_ingredients: ["大米"], ingredients: [{ standard_name: "大米", amount_g: 300 }], steps: ["淘米", "加水蒸熟"] },
  { name: "白灼虾", role: "meat", cooking_method: "白灼", main_ingredients: ["虾"], ingredients: [{ standard_name: "虾", amount_g: 400 }], steps: ["水开下虾", "灼2分钟", "蘸姜醋"] },
  { name: "香菇滑鸡", role: "meat", cooking_method: "蒸", main_ingredients: ["鸡肉", "香菇"], ingredients: [{ standard_name: "鸡腿肉", amount_g: 400 }, { standard_name: "香菇", amount_g: 150 }], steps: ["鸡肉腌制", "铺香菇蒸15分钟"] },
  { name: "凉拌黄瓜", role: "vegetable", cooking_method: "凉拌", main_ingredients: ["黄瓜"], ingredients: [{ standard_name: "黄瓜", amount_g: 250 }], steps: ["拍碎切段", "蒜末盐醋拌匀"] },
  { name: "紫菜蛋花汤", role: "soup", cooking_method: "煮", main_ingredients: ["紫菜", "鸡蛋"], ingredients: [{ standard_name: "紫菜", amount_g: 20 }, { standard_name: "鸡蛋", amount_g: 100 }], steps: ["紫菜泡开", "水开淋蛋液"] }
];
async function candidate_generate(input, ctx = {}) {
  const constraint = input.constraint || {};
  const limit = Math.min(Number(input.limit || 8), 8);
  const excluded = (constraint.hard_exclude || []).map((x) => (typeof x === "string" ? x : x.fact_key || "")).filter(Boolean);
  let candidates = null;
  try {
    candidates = await generateJSON([
      systemMessage("你是家庭饮食推荐助手。根据约束生成6-8道家常候选菜，只输出JSON数组。每道字段：name,role(meat|vegetable|soup|staple|side),cooking_method,main_ingredients(数组),ingredients([{standard_name,amount_g}]),steps(数组)。必须覆盖荤素汤主食；不得出现被排除的食材；不要输出营养/kcal数值；配料必须是常见可购买食材；同名菜不重复。"),
      userMessage(`约束：${JSON.stringify(constraint)}\n餐次：${JSON.stringify(input.meal_context || {})}\n排除食材：${JSON.stringify(excluded)}`)
    ], { fallback: null });
  } catch { /* 降级 */ }
  if (!Array.isArray(candidates) || candidates.length === 0) {
    candidates = TEMPLATE_CANDIDATES.filter((d) => !excluded.some((x) => d.ingredients.some((i) => ingredientHitsAllergen(i.standard_name, normalizeAllergenKey(x)))));
  }
  // 过滤掉命中硬排除项的候选（模型也可能违规）
  candidates = candidates.filter((d) => !(excluded || []).some((x) => (d.ingredients || []).some((i) => ingredientHitsAllergen(i.standard_name, normalizeAllergenKey(x)))));
  if (candidates.length === 0) return fail("CONSTRAINT_EMPTY", "所有候选均命中排除项", input);
  return ok({ candidates: candidates.slice(0, limit), degraded: !Array.isArray(input._llmUsed) }, input);
}

// ---------------------------------------------------------------------------
// 4. ingredient_parse —— 食材解析与词典归一（LLM + 别名兜底）
// ---------------------------------------------------------------------------
async function ingredient_parse(input, ctx = {}) {
  const dish = input.dish || {};
  let items = Array.isArray(dish.ingredients) && dish.ingredients.length ? dish.ingredients.map((i) => ({
    standard_name: i.standard_name || i.name, amount_g: Number(i.amount_g || i.amount || 0), category: i.category || "other"
  })) : null;
  if (!items) {
    const parsed = await generateJSON([
      systemMessage("从菜名抽取食材，只输出JSON数组：[{standard_name,amount_g,category}]。用常见可购买食材名，估算合理克数。"),
      userMessage(`菜名：${dish.name || input.dish_text || ""}`)
    ], { fallback: null });
    items = Array.isArray(parsed) ? parsed.map((i) => ({ standard_name: i.standard_name || i.name, amount_g: Number(i.amount_g || 0), category: i.category || "other" })) : [];
  }
  // 尝试用营养库别名归一
  for (const it of items) {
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
      const ingNames = (dish.ingredients || []).map((i) => i.standard_name || i.name);
      for (const member of members) {
        for (const item of hardItems) {
          if (item.severity !== "block" && item.severity !== "strict") continue;
          if (item.member_id && item.member_id !== member.id) continue;
          const key = normalizeAllergenKey(item.fact_key || item.check_code || "");
          for (const ing of ingNames) {
            if (ingredientHitsAllergen(ing, key)) {
              violations.push({
                member_id: member.id, member_alias: member.alias, check_code: item.check_code,
                ingredient: ing, severity: "block", message: `${member.alias || "成员"}的禁忌（${item.fact_key}）与「${ing}」冲突`
              });
            }
          }
        }
      }
    }
    const report = { valid: violations.length === 0, violations, checked_rules: hardItems.length, checked_dishes: dishes.length, at: now() };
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
  for (const dish of dishes) {
    const totals = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0]));
    for (const ing of dish.ingredients || []) {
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
    reports.push({ name: dish.name, per_dish: Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, Math.round(totals[k] * 10) / 10])), band: "±20%" });
  }
  return ok({ per_dish_reports: reports, missing_items: [...new Set(missing)], band: "±20%" }, input);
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
    const since = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
    const { data } = await db.from("menu_history").select("dishes,served_at").eq("family_id", family_id).gte("served_at", since).order("served_at", { ascending: false }).limit(21);
    const recent = new Set();
    for (const h of data || []) for (const d of h.dishes || []) recent.add(String(d.name || d).trim());
    const accepted = candidates.filter((c) => !recent.has(String(c.name).trim()));
    const replaced = candidates.filter((c) => recent.has(String(c.name).trim())).map((c) => ({ original: c.name, replacement: null, reason: "近21餐重复" }));
    return ok({ accepted, replaced, reason: replaced.length ? "部分菜品近期重复，已移除" : "无重复" }, input);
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
  const { data } = await db.from("recommendation_logs").select("id,rec_id,dishes,served_date,meal_type").eq("family_id", family_id).order("created_at", { ascending: false }).limit(1);
  if (!data?.length) return fail("NO_RECOMMENDATION", "无历史推荐", input);
  const rec = data[0];
  const text = String(input.feedback_text || "");
  const dish = (rec.dishes || []).find((d) => text.includes(String(d.name || "").slice(0, 2)));
  return ok({ rec_id: rec.rec_id || rec.id, dish_instance_id: dish?.dish_id || dish?.name || null, matched_by: dish ? "dish" : "time", confidence: dish ? 0.85 : 0.5 }, input);
}

// ---------------------------------------------------------------------------
// 14. push_compose —— 推送编排
// ---------------------------------------------------------------------------
function push_compose(input, ctx = {}) {
  const dishes = input.menu_skeleton?.dishes || [];
  const title = "明日菜谱已备好";
  const summary = dishes.length ? `共${dishes.length}道：${dishes.map((d) => d.name).join("、")}` : "今日菜单待确认";
  const deep_link = "pages/shopping/index?view=category&from=push";
  return ok({ title, summary, sections: [{ title: "明日菜谱", items: dishes.map((d) => d.name) }], deep_link, fallback_text: summary }, input);
}

// ---------------------------------------------------------------------------
// 15. video_link —— 制作视频链接（仅存链接，不做下载）
// ---------------------------------------------------------------------------
async function video_link(input, ctx = {}) {
  // 本期返回空，前端显示"暂无匹配视频"；如需可接入公开视频检索并做域名白名单校验。
  return ok({ url: null, title: null, duration_s: 0, source: "public", status: "placeholder" }, input);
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
    const exclude = (state.hard_check_items || []).filter((i) => i.severity === "block").map((i) => i.fact_key);
    return { ...state, ...stepMeta("plan", state), constraint: { hard_exclude: exclude, goal: state.slots?.goal, meal_context: { meal_type: state.slots?.meal_type, servings: (state.member_basic || []).length || 3 } }, season: s.data };
  },
  async generate(state) {
    const r = await tools.candidate_generate({ constraint: state.constraint, meal_context: state.constraint?.meal_context, limit: 8, trace_id: state.trace_id });
    return { ...state, ...stepMeta("generate", state), candidates: r.ok ? r.data.candidates : [], degradation: r.ok ? state.degradation : [...(state.degradation || []), "template_fallback"] };
  },
  async structure(state) {
    const ingredients = [];
    for (const d of state.candidates || []) {
      const r = await tools.ingredient_parse({ dish: d, trace_id: state.trace_id });
      ingredients.push({ ...d, ingredients: r.ok ? r.data.ingredients : (d.ingredients || []) });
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
    if (state.check_report?.valid === false && !state.final_payload) {
      return { ...state, ...stepMeta("respond", state), final_payload: { type: "fail_closed", title: "未能生成安全菜单", message: "硬校验未通过，为避免风险本次不出餐。请检查档案中的过敏/禁忌设置。", violations: state.violations || [] } };
    }
    const dishes = state.final_dishes || state.ingredients || [];
    const nutrition = state.validation_report?.nutrition?.per_dish_reports || [];
    const totalKcal = nutrition.reduce((a, b) => a + (b.per_dish?.kcal || 0), 0);
    const payload = state.final_payload || {
      type: "menu_card", rec_id: state.rec_id || null,
      title: `${state.slots?.meal_type === "dinner" ? "晚餐" : state.slots?.meal_type === "lunch" ? "午餐" : "早餐"}建议`,
      summary: `共${dishes.length}道菜，合计约${Math.round(totalKcal)} kcal`,
      dishes: dishes.map((d) => ({ name: d.name, role: d.role, kcal: nutrition.find((n) => n.name === d.name)?.per_dish?.kcal ?? null, ingredients: d.ingredients })),
      nutrition_summary: { kcal: Math.round(totalKcal), estimate_band: "±20%" },
      validation_report: state.validation_report,
      ai_flag: "AI 实时生成",
      disclaimer: "本建议为生活参考，不构成医疗诊断或治疗建议"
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
