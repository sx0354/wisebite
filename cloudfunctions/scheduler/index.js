// 定时调度云函数：7 段 cron（唯一跨天调度源，与概要设计 9.3.4、PRD 3.3 一致）。
// 20:30 预排由规则模板生成，不调用 agent-runtime、不调用模型；跨家庭逐批处理。
// 所有任务共享同一环境变量与 SDK 网关访问，显式带 family_id，不依赖 RLS。
const tcb = require("@cloudbase/node-sdk");
const wxCloud = require("wx-server-sdk");
const { buildShoppingList } = require("./shopping.js");
const app = tcb.init({ env: process.env.WISEBITE_ENV_ID });
const db = app.rdb();
wxCloud.init({ env: process.env.WISEBITE_ENV_ID });

const now = () => new Date().toISOString();
// 北京时间 HH:mm（用于按家庭自定义推送时间判断当前 15 分钟窗口）
const bjHHmm = () => {
  const d = new Date(Date.now() + 8 * 3600000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};
const minsOf = (hhmm) => { const [h, m] = String(hhmm || "21:30").split(":").map(Number); return (Number(h) || 0) * 60 + (Number(m) || 0); };
const pushConfigOf = (settings) => ({
  enabled: settings?.push_enabled !== false,
  push_time: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(settings?.push_time || "")) ? settings.push_time : "21:30"
});
const localDate = (offset = 0) => {
  const d = new Date(Date.now() + offset * 86400000 - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
};
const AI_FLAG = "本内容由 AI 生成";
const DISCLAIMER = "营养为估算值，误差约 ±20%，不替代医生诊断与处方";
const MEALS = ["breakfast", "lunch", "dinner"];
const MEAL_NAME = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐" };

// 保守菜单模板（不调模型，仅规则；早/午/晚三餐）
const CONSERVATIVE = {
  breakfast: [
    { name: "杂粮粥", role: "staple", ingredients: [{ standard_name: "大米", amount_g: 80 }, { standard_name: "小米", amount_g: 40 }] },
    { name: "水煮蛋", role: "meat", ingredients: [{ standard_name: "鸡蛋", amount_g: 100 }] },
    { name: "凉拌黄瓜", role: "vegetable", ingredients: [{ standard_name: "黄瓜", amount_g: 200 }] }
  ],
  lunch: [
    { name: "清蒸鱼", role: "meat", ingredients: [{ standard_name: "鲈鱼", amount_g: 400 }] },
    { name: "蒜蓉青菜", role: "vegetable", ingredients: [{ standard_name: "青菜", amount_g: 400 }] },
    { name: "番茄蛋汤", role: "soup", ingredients: [{ standard_name: "番茄", amount_g: 200 }, { standard_name: "鸡蛋", amount_g: 100 }] },
    { name: "米饭", role: "staple", ingredients: [{ standard_name: "大米", amount_g: 300 }] }
  ],
  dinner: [
    { name: "香菇滑鸡", role: "meat", ingredients: [{ standard_name: "鸡腿肉", amount_g: 350 }, { standard_name: "香菇", amount_g: 150 }] },
    { name: "清炒时蔬", role: "vegetable", ingredients: [{ standard_name: "青菜", amount_g: 400 }] },
    { name: "紫菜蛋花汤", role: "soup", ingredients: [{ standard_name: "紫菜", amount_g: 20 }, { standard_name: "鸡蛋", amount_g: 100 }] },
    { name: "米饭", role: "staple", ingredients: [{ standard_name: "大米", amount_g: 300 }] }
  ]
};

// 从硬约束提取排除关键词（20:30 预排不调模型，用规则模板做确定性规避）
const FORBID_WORDS = {
  "ALG-GLUTEN": ["小麦", "面粉", "面条", "馒头", "面包", "酱油"],
  "ALG-CRUSTACEAN": ["虾", "蟹"],
  "ALG-FISH": ["鱼", "鱼露", "鱼丸"],
  "ALG-EGG": ["鸡蛋", "蛋"],
  "ALG-PEANUT": ["花生"],
  "ALG-SOY": ["豆腐", "豆浆", "酱油"],
  "ALG-MILK": ["牛奶", "奶酪"],
  "ALG-NUT": ["核桃", "腰果", "杏仁", "芝麻酱"],
  "REL-HALAL": ["猪肉", "猪油", "料酒", "白酒"],
  "REL-VEGAN": ["鸡蛋", "牛奶", "鸡肉", "鱼", "虾", "蜂蜜"],
  "REL-VEGETARIAN": ["鸡肉", "鱼", "虾", "猪肉"],
  "DIS-SODIUM": ["咸菜", "腌", "腊肉", "酱油", "蚝油"],
  "DIS-PURINE": ["动物内脏", "浓肉汤", "沙丁鱼", "啤酒", "海鲜"],
  "DIS-SUGAR": ["白糖", "蜂蜜", "蛋糕", "糖浆"],
  "DIS-SATFAT": ["肥肉", "五花肉", "黄油", "油炸"],
  "MED-STATIN": ["西柚", "葡萄柚"]
};

async function familyHardWords(family_id) {
  const [rules, facts] = await Promise.all([
    db.from("diet_rule_sets").select("hard_check_items").eq("family_id", family_id).order("version", { ascending: false }).limit(1),
    db.from("health_facts").select("fact_key,severity").eq("family_id", family_id).eq("lifecycle_state", "active").eq("severity", "block")
  ]);
  const codes = new Set();
  for (const it of rules.data?.[0]?.hard_check_items || []) if (it.severity === "block" || it.severity === "strict") codes.add(it.check_code);
  for (const f of facts.data || []) {
    if (/^ALG-|^REL-|^DIS-|^MED-/.test(f.fact_key)) codes.add(f.fact_key);
    else if (/过敏|忌口|不能吃/.test(f.fact_key)) {
      for (const [code, words] of Object.entries(FORBID_WORDS)) {
        if (words.some((w) => String(f.fact_key).includes(w))) codes.add(code);
      }
    }
  }
  const words = new Set();
  for (const c of codes) for (const w of FORBID_WORDS[c] || []) words.add(w);
  return [...words];
}

// ① 20:30 次日预排（早/午/晚三餐，逐菜逐成员硬规避）
async function preschedule() {
  const serveDate = localDate(1);
  const { data: families } = await db.from("families").select("id,family_name,settings").eq("status", "active");
  let written = 0;
  for (const f of families || []) {
    const { data: mrows } = await db.from("members").select("id,role").eq("family_id", f.id).is("deleted_at", null);
    const memberCount = (mrows || []).length;
    if (!memberCount) continue;
    const { data: exist } = await db.from("menu_preschedules").select("id").eq("family_id", f.id).eq("serve_date", serveDate).limit(1);
    if (exist?.length) continue;
    const forbid = await familyHardWords(f.id);
    for (const meal of MEALS) {
      const dishes = (CONSERVATIVE[meal] || []).map((d) => ({
        ...d,
        ingredients: d.ingredients.map((i) => ({
          ...i,
          standard_name: i.standard_name,
          amount_g: Math.round(i.amount_g * memberCount / 3)
        }))
      })).filter((d) => !forbid.some((w) => d.ingredients.some((i) => String(i.standard_name).includes(w)) || d.name.includes(w)));
      // 全部菜品被硬约束剔除时不出餐，由 21:30 推送降级为「明日菜单待确认」
      await db.from("menu_preschedules").insert({
        family_id: f.id, serve_date: serveDate, meal_type: meal,
        dishes, status: dishes.length ? "ready" : "blocked",
        generated_by: "rule_template", generated_at: now(),
        shopping_checks: {}
      });
      written++;
    }
  }
  return { task: "preschedule", serve_date: serveDate, meals_per_family: MEALS.length, written, at: now() };
}

// 汇总次日全餐采购清单（按采购类别合并同名食材，含 5% 损耗，斤/两/克）
async function aggregateShopping(familyMenus) {
  const all = [];
  for (const m of familyMenus || []) {
    for (const d of m.dishes || []) all.push(d);
  }
  const list = buildShoppingList(all, "category");
  return { items: list.items, count: list.items.length, missing_dishes: list.missing_dishes };
}

// ② 21:30 次日菜谱推送（订阅消息）
async function pushTomorrow() {
  const serveDate = localDate(1);
  const { data: menus } = await db.from("menu_preschedules").select("id,family_id,meal_type,dishes,status,change_flag,change_summary")
    .eq("serve_date", serveDate).in("status", ["ready", "blocked"]);
  const templateId = process.env.SUBSCRIBE_TEMPLATE_ID;
  let pushed = 0, failed = 0;
  const grouped = {};
  for (const m of menus || []) (grouped[m.family_id] ||= []).push(m);
  const curMin = minsOf(bjHHmm());
  for (const [familyId, familyMenus] of Object.entries(grouped)) {
    const { data: famRow } = await db.from("families").select("settings").eq("id", familyId).limit(1);
    const cfg = pushConfigOf(famRow?.[0]?.settings);
    if (!cfg.enabled) continue;
    const targetMin = minsOf(cfg.push_time);
    // 20:00–23:00 每 15 分钟扫描一次；仅命中该家庭设定时间的 15 分钟窗口
    if (curMin < targetMin || curMin >= targetMin + 15) continue;
    const { data: sentAlready } = await db.from("push_tasks").select("id")
      .eq("family_id", familyId).eq("serve_date", serveDate).in("status", ["sent", "pending"]).limit(1);
    if (sentAlready?.length) continue;
    const { data: subs } = await db.from("push_subscriptions").select("openid,template_id,subscribed_count")
      .eq("family_id", familyId).eq("status", "active").gt("subscribed_count", 0);
    const shopping = await aggregateShopping(familyMenus);
    const mealLines = familyMenus.map((m) => `${MEAL_NAME[m.meal_type] || m.meal_type}：${(m.dishes || []).map((d) => d.name).join("、") || "待确认"}`);
    const titles = mealLines.join(" / ");
    const blocked = familyMenus.every((m) => m.status === "blocked" || !(m.dishes || []).length);
    const summary = blocked
      ? "明日菜单待确认，请手动对话生成"
      : `需买 ${shopping.count} 样，明早按清单采购`;
    const changes = familyMenus.filter((m) => m.change_flag && m.change_summary).map((m) => typeof m.change_summary === "string" ? m.change_summary : m.change_summary?.text).filter(Boolean);
    const serveTime = `${serveDate.slice(0, 4)}年${serveDate.slice(5, 7)}月${serveDate.slice(8, 10)}日 ${cfg.push_time}`;
    const content = {
      title: blocked ? "明日菜单待确认" : "明日菜单与采购清单已备好",
      summary,
      meals: mealLines,
      shopping_count: shopping.count,
      shopping_items: shopping.items,
      change_note: changes.length ? changes.join("；") : null,
      ai_flag: AI_FLAG,
      disclaimer: DISCLAIMER,
      deep_link: "pages/menu/detail?from=push&view=category",
      footnote: `${AI_FLAG}；${DISCLAIMER}`
    };
    for (const sub of subs || []) {
      let status = "pending", failReason = null, pushId = null;
      try {
        if (!templateId && !sub.template_id) throw new Error("SUBSCRIBE_TEMPLATE_ID 未配置");
        // 当前模板「饮食记录提醒」：thing1=餐名, time2=时间, thing5=温馨提醒（≤20 字）
        const sendRes = await wxCloud.openapi.subscribeMessage.send({
          touser: sub.openid,
          templateId: sub.template_id || templateId,
          page: "pages/menu/detail?from=push&view=category",
          data: {
            thing1: { value: (blocked ? "明日菜单待确认" : `明日三餐·${shopping.count}样`).slice(0, 20) },
            time2: { value: serveTime },
            thing5: { value: `${AI_FLAG}；${DISCLAIMER}`.slice(0, 20) }
          },
          miniprogramState: "formal"
        });
        pushId = sendRes?.msgid || null;
        status = "sent"; pushed++;
        await db.from("push_subscriptions").update({ subscribed_count: Math.max(0, sub.subscribed_count - 1), updated_at: now() })
          .eq("family_id", familyId).eq("openid", sub.openid);
      } catch (e) {
        status = "failed"; failReason = e.message; failed++;
      }
      await db.from("push_tasks").insert({
        family_id: familyId, push_id: pushId, serve_date: serveDate, scheduled_at: now(),
        content, status, fail_reason: failReason, retry_count: 0
      });
    }
  }
  return { task: "push", serve_date: serveDate, pushed, failed, at: now() };
}

// 按周期计算下一次触发时间（Asia/Shanghai 本地时间）：统一取严格晚于当前时刻的最近时间点，周期只决定后续滚动间隔
function nextDueDate(cycle, timePoints, from = new Date()) {
  const points = Array.isArray(timePoints) && timePoints.length ? timePoints : ["08:00"];
  const fromMs = from.getTime();
  const candidates = [];
  for (let d = 0; d <= 92; d++) {
    const day = localDate(d);
    for (const tp of points) {
      const hhmm = String(tp || "08:00").split(":").map(Number);
      const ms = Date.parse(`${day}T${String(hhmm[0] || 8).padStart(2, "0")}:${String(hhmm[1] || 0).padStart(2, "0")}:00+08:00`);
      if (ms > fromMs) candidates.push(ms);
    }
    if (cycle === "once") break;
  }
  return new Date(candidates[0] || fromMs + 3600000).toISOString();
}

// ③ 每小时提醒扫描（到期触发 + T+30min 监护人升级 + T+2h 记漏做）
async function scanReminders() {
  const { data: active } = await db.from("reminders").select("id,family_id,member_id,initiator_member_id,guardian_member_id,task_type,title,cycle,time_points,escalation_sent_at")
    .eq("status", "active").limit(200);
  let created = 0, escalated = 0, missed = 0;
  for (const r of active || []) {
    const { data: pendings } = await db.from("reminder_records")
      .select("id,due_at,status").eq("reminder_id", r.id).eq("status", "pending").order("due_at", { ascending: false }).limit(1);
    const pending = pendings?.[0];
    if (pending) {
      const elapsedMin = (Date.now() - new Date(pending.due_at).getTime()) / 60000;
      const isMeasurement = ["blood_pressure", "blood_glucose", "weight", "oxygen", "血压测量", "血糖测量", "体重测量", "血氧测量"].includes(r.task_type);
      // T+30min：测量类向 guardian_member 升级一次；非测量类补提醒
      if (elapsedMin >= 30 && !r.escalation_sent_at) {
        if (isMeasurement && r.guardian_member_id) {
          await db.from("admin_audit_logs").insert({
            action: "REMINDER_ESCALATE_GUARDIAN", target_type: "reminder", target_id: r.id,
            after_data: { family_id: r.family_id, guardian_member_id: r.guardian_member_id, member_id: r.member_id, title: r.title }
          }).then(() => {}, () => {});
          await db.from("reminders").update({ escalation_sent_at: now(), updated_at: now() }).eq("id", r.id);
          escalated++;
        } else if (!isMeasurement) {
          await db.from("admin_audit_logs").insert({
            action: "REMINDER_REMIND_AGAIN", target_type: "reminder", target_id: r.id,
            after_data: { family_id: r.family_id, member_id: r.member_id }
          }).then(() => {}, () => {});
          await db.from("reminders").update({ escalation_sent_at: now(), updated_at: now() }).eq("id", r.id);
        }
      }
      // T+2h：记漏做，当日不再重复推送
      if (elapsedMin >= 120) {
        await db.from("reminder_records").update({ status: "missed" }).eq("id", pending.id);
        await db.from("reminders").update({ escalation_sent_at: null, updated_at: now() }).eq("id", r.id);
        missed++;
      }
    }
    if (!r.next_due_at || new Date(r.next_due_at) <= new Date()) {
      const dueAt = r.next_due_at || now();
      await db.from("reminder_records").insert({
        family_id: r.family_id, member_id: r.member_id, reminder_id: r.id,
        due_at: dueAt, status: "pending"
      });
      const next = nextDueDate(r.cycle || "daily", r.time_points);
      await db.from("reminders").update({ next_due_at: next, escalation_sent_at: null, updated_at: now() }).eq("id", r.id);
      created++;
    }
  }
  return { task: "reminder", created, escalated, missed, at: now() };
}

// ④ 每小时约束到期扫描（cron 0 5 * * * * *；短期状态不自动过期，仅提醒确认；带有效期的临时约束到期自动失效）
async function scanConstraints() {
  const todayStr = localDate(0);
  const threeDays = localDate(3);
  const [facts, restrictions, states] = await Promise.all([
    db.from("health_facts").select("id,family_id,fact_key,valid_to").eq("lifecycle_state", "active").not("valid_to", "is", null).lte("valid_to", threeDays),
    db.from("restrictions").select("id,family_id,code,valid_to,status").eq("status", "active").not("valid_to", "is", null).lte("valid_to", threeDays),
    db.from("short_states").select("id,family_id,member_id,state_code,expires_at,status").eq("status", "active").not("expires_at", "is", null).lte("expires_at", threeDays)
  ]);
  let expired = 0, reminded = 0;
  for (const f of facts.data || []) {
    if (f.valid_to && f.valid_to.slice(0, 10) <= todayStr) {
      await db.from("health_facts").update({ lifecycle_state: "expired", valid_to: now() }).eq("id", f.id);
      expired++;
    }
  }
  for (const r of restrictions.data || []) {
    if (r.valid_to && r.valid_to.slice(0, 10) <= todayStr) {
      await db.from("restrictions").update({ status: "expired" }).eq("id", r.id);
      expired++;
    } else if (r.valid_to) {
      await db.from("follow_up_tasks").insert({
        family_id: r.family_id, task_type: "constraint_expiring", due_at: now(), status: "pending"
      }).then(() => {}, () => {});
      reminded++;
    }
  }
  // PRD 7.9#9：短期状态不自动过期，进入未确认跟进，等待用户确认康复或标记未确认
  for (const s of states.data || []) {
    if (s.expires_at && s.expires_at.slice(0, 10) <= todayStr) {
      await db.from("short_states").update({ status: "unconfirmed" }).eq("id", s.id);
      await db.from("follow_up_tasks").insert({
        family_id: s.family_id, member_id: s.member_id, task_type: "short_state_confirm", due_at: now(), status: "pending"
      }).then(() => {}, () => {});
      reminded++;
    }
  }
  return { task: "constraint", expiring: (facts.data || []).length + (restrictions.data || []).length + (states.data || []).length, expired, reminded, at: now() };
}

// ⑤ 07:00 跟进扫描（T+1/T+3/T+7）
async function scanFollowups() {
  const { data: tasks } = await db.from("follow_up_tasks").select("id,family_id,member_id,health_fact_id,attempts")
    .eq("status", "pending").lte("due_at", now()).limit(100);
  let triggered = 0;
  for (const t of tasks || []) {
    const attempts = (t.attempts || 0) + 1;
    await db.from("follow_up_tasks").update({ attempts, status: attempts >= 3 ? "unconfirmed" : "pending", due_at: new Date(Date.now() + 86400000).toISOString() }).eq("id", t.id);
    triggered++;
  }
  return { task: "followup", triggered, at: now() };
}

// ⑥ 02:00 积分对账（只读校验 + 清理过期缓存）
async function reconcilePoints() {
  const { data: accounts } = await db.from("points_accounts").select("id,family_id,balance,version").eq("status", "active");
  let checked = 0, mismatches = 0;
  for (const a of accounts || []) {
    const { data: txns } = await db.from("points_transactions").select("amount,type").eq("family_id", a.family_id);
    const sum = (txns || []).reduce((s, t) => s + (t.type === "debit" ? -Math.abs(t.amount) : Math.abs(t.amount)), 0);
    checked++;
    if (sum !== a.balance) {
      mismatches++;
      await db.from("admin_audit_logs").insert({ admin_id: null, action: "POINTS_MISMATCH", target_type: "points", after_data: { family_id: a.family_id, balance: a.balance, sum } });
    }
  }
  await db.from("candidate_cache").delete().lt("expires_at", now()).then(() => {}).then(() => {}, () => {});
  return { task: "points", checked, mismatches, at: now() };
}

// ⑦ 每 30 分钟推送失败补偿（cron 0 */30 * * * * *；最多重试 2 次，实际重发订阅消息）
async function retryPush() {
  const { data: failed } = await db.from("push_tasks").select("id,family_id,content,serve_date,retry_count")
    .eq("status", "failed").lt("retry_count", 2).limit(50);
  let retried = 0, succeeded = 0;
  const templateId = process.env.SUBSCRIBE_TEMPLATE_ID;
  for (const p of failed || []) {
    const { data: subs } = await db.from("push_subscriptions").select("openid,template_id,subscribed_count")
      .eq("family_id", p.family_id).eq("status", "active").gt("subscribed_count", 0).limit(1);
    const sub = subs?.[0];
    let status = "retrying", failReason = null, pushId = null;
    if (sub && templateId) {
      try {
        const content = p.content || {};
        const res = await wxCloud.openapi.subscribeMessage.send({
          touser: sub.openid, templateId: sub.template_id || templateId,
          page: content.deep_link || "pages/menu/detail?from=push&view=category",
          data: {
            thing1: { value: String(content.title || "明日菜单已备好").slice(0, 20) },
            time2: { value: `${p.serve_date} 21:30` },
            thing5: { value: `${AI_FLAG}；${DISCLAIMER}`.slice(0, 20) }
          },
          miniprogramState: "formal"
        });
        pushId = res?.msgid || null; status = "sent"; succeeded++;
        await db.from("push_subscriptions").update({ subscribed_count: Math.max(0, sub.subscribed_count - 1), updated_at: now() }).eq("openid", sub.openid);
      } catch (e) { failReason = e.message; }
    } else { failReason = "NO_SUBSCRIBER_OR_TEMPLATE"; }
    await db.from("push_tasks").update({
      status, retry_count: (p.retry_count || 0) + 1, push_id: pushId, fail_reason: failReason
    }).eq("id", p.id);
    retried++;
  }
  return { task: "push-retry", retried, succeeded, at: now() };
}

const HANDLERS = {
  "nightly-preschedule": preschedule,
  "nightly-push": pushTomorrow,
  "hourly-reminder": scanReminders,
  "constraint-expire": scanConstraints,
  "followup-scan": scanFollowups,
  "points-reconcile": reconcilePoints,
  "push-retry": retryPush
};

exports.main = async (event = {}) => {
  const t = event.TriggerName || event.triggerName || event.task || "";
  const handler = HANDLERS[t];
  if (!handler) return { task: "unknown", trigger: t, at: now() };
  try {
    return await handler();
  } catch (e) {
    try { await db.from("admin_audit_logs").insert({ admin_id: null, action: `SCHEDULER_FAIL:${t}`, target_type: "scheduler", after_data: { error: e.message } }); } catch { /* noop */ }
    return { task: t, ok: false, error: e.message, at: now() };
  }
};
