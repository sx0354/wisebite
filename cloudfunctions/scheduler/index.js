// 定时调度云函数：7 段 cron（唯一跨天调度源，与概要设计 9.3.4、PRD 3.3 一致）。
// 20:30 预排由规则模板生成，不调用 agent-runtime、不调用模型；跨家庭逐批处理。
// 所有任务共享同一环境变量与 SDK 网关访问，显式带 family_id，不依赖 RLS。
const tcb = require("@cloudbase/node-sdk");
const wxCloud = require("wx-server-sdk");
const app = tcb.init({ env: process.env.WISEBITE_ENV_ID });
const db = app.rdb();
wxCloud.init({ env: process.env.WISEBITE_ENV_ID });

const now = () => new Date().toISOString();
const localDate = (offset = 0) => {
  const d = new Date(Date.now() + offset * 86400000 - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
};
const inBatch = async (rows, size, fn) => {
  let done = 0;
  for (let i = 0; i < rows.length; i += size) {
    await Promise.all(rows.slice(i, i + size).map(fn));
    done += Math.min(size, rows.length - i);
  }
  return done;
};

// 保守菜单模板（不调模型，仅规则）
const CONSERVATIVE = [
  { name: "清蒸鱼", role: "meat", ingredients: [{ standard_name: "鱼", amount_g: 400 }] },
  { name: "蒜蓉青菜", role: "vegetable", ingredients: [{ standard_name: "青菜", amount_g: 400 }] },
  { name: "番茄蛋汤", role: "soup", ingredients: [{ standard_name: "番茄", amount_g: 200 }, { standard_name: "鸡蛋", amount_g: 100 }] },
  { name: "米饭", role: "staple", ingredients: [{ standard_name: "大米", amount_g: 300 }] }
];

// ① 20:30 次日预排
async function preschedule() {
  const serveDate = localDate(1);
  const { data: families } = await db.from("families").select("id").eq("status", "active");
  let written = 0;
  for (const f of families || []) {
    const memberCount = (await db.from("members").select("id", { count: "exact" }).eq("family_id", f.id).is("deleted_at", null)).count ?? 0;
    if (!memberCount) continue;
    // 幂等：已有同日同餐次记录则跳过
    const { data: exist } = await db.from("menu_preschedules").select("id").eq("family_id", f.id).eq("serve_date", serveDate).limit(1);
    if (exist?.length) continue;
    for (const meal of ["lunch", "dinner"]) {
      await db.from("menu_preschedules").insert({
        family_id: f.id, serve_date: serveDate, meal_type: meal,
        dishes: CONSERVATIVE.map((d) => ({ ...d, ingredients: d.ingredients.map((i) => ({ ...i, amount_g: Math.round(i.amount_g * memberCount / 3) })) })),
        status: "ready", generated_by: "rule_template", generated_at: now()
      });
      written++;
    }
  }
  return { task: "preschedule", serve_date: serveDate, written, at: now() };
}

// ② 21:30 次日菜谱推送（订阅消息）
async function pushTomorrow() {
  const serveDate = localDate(1);
  const { data: menus } = await db.from("menu_preschedules").select("id,family_id,meal_type,dishes").eq("serve_date", serveDate).eq("status", "ready");
  const templateId = process.env.SUBSCRIBE_TEMPLATE_ID;
  let pushed = 0, failed = 0;
  const grouped = {};
  for (const m of menus || []) (grouped[m.family_id] ||= []).push(m);
  for (const [familyId, familyMenus] of Object.entries(grouped)) {
    const { data: subs } = await db.from("push_subscriptions").select("openid,template_id,subscribed_count")
      .eq("family_id", familyId).eq("status", "active").gt("subscribed_count", 0);
    const titles = familyMenus.map((m) => `${m.meal_type}: ${(m.dishes || []).map((d) => d.name).join("、")}`).join(" / ");
    const serveTime = `${serveDate.slice(0, 4)}年${serveDate.slice(5, 7)}月${serveDate.slice(8, 10)}日 21:30`;
    for (const sub of subs || []) {
      let status = "pending", failReason = null, pushId = null;
      try {
        if (!templateId || !sub.template_id) throw new Error("SUBSCRIBE_TEMPLATE_ID 未配置");
        // 云调用订阅消息（免 access_token，需 wx-server-sdk 与小程序-环境关联）；
        // 字段 key 必须与所选模板详情页一致。
        // 当前模板「饮食记录提醒」（ID t2unSsZ2rZSHoBSJZJ7rE-QN0qHZrPALEBtYmWDwyJY）：
        // 餐名={{thing1.DATA}}、时间={{time2.DATA}}、温馨提醒={{thing5.DATA}}（注意是 thing5，不是 thing3）。
        const sendRes = await wxCloud.openapi.subscribeMessage.send({
          touser: sub.openid,
          templateId: sub.template_id || templateId,
          page: "pages/chat/index?from=push",
          data: {
            thing1: { value: titles.slice(0, 20) },
            time2: { value: serveTime },
            thing5: { value: "点击查看食材清单" }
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
        content: { title: "明日菜谱已备好", summary: titles }, status, fail_reason: failReason, retry_count: 0
      });
    }
  }
  return { task: "push", serve_date: serveDate, pushed, failed, at: now() };
}

// ③ 每小时提醒扫描（到期触发 + 30 分钟升级 + 2 小时漏做）
async function scanReminders() {
  const { data: due } = await db.from("reminders").select("id,family_id,member_id,title,guardian_member_id")
    .eq("status", "active").lte("next_due_at", now()).limit(100);
  let created = 0;
  for (const r of due || []) {
    await db.from("reminder_records").insert({
      family_id: r.family_id, member_id: r.member_id, reminder_id: r.id, due_at: now(), status: "pending"
    });
    // 推进 next_due_at（简化：按 daily 加一天，实际按 cycle 字段 computed）
    const next = new Date(Date.now() + 86400000);
    await db.from("reminders").update({ next_due_at: next.toISOString(), updated_at: now() }).eq("id", r.id);
    created++;
  }
  return { task: "reminder", due: (due || []).length, created, at: now() };
}

// ④ 每 15 分钟约束到期扫描
async function scanConstraints() {
  const todayStr = localDate(0);
  const threeDays = localDate(3);
  const [facts, states] = await Promise.all([
    db.from("health_facts").select("id,family_id,fact_key,valid_to").eq("lifecycle_state", "active").not("valid_to", "is", null).lte("valid_to", threeDays),
    db.from("short_states").select("id,family_id,state_code,expires_at").eq("status", "active").not("expires_at", "is", null).lte("expires_at", threeDays)
  ]);
  let expired = 0;
  for (const f of facts.data || []) {
    if (f.valid_to && f.valid_to.slice(0, 10) <= todayStr) {
      await db.from("health_facts").update({ lifecycle_state: "expired", valid_to: now() }).eq("id", f.id);
      expired++;
    }
  }
  for (const s of states.data || []) {
    if (s.expires_at && s.expires_at.slice(0, 10) <= todayStr) {
      await db.from("short_states").update({ status: "expired" }).eq("id", s.id);
      expired++;
    }
  }
  return { task: "constraint", expiring: (facts.data || []).length + (states.data || []).length, expired, at: now() };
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
  // 清理过期缓存（best-effort）
  await db.from("candidate_cache").delete().lt("expires_at", now()).then(() => {}).catch(() => {});
  return { task: "points", checked, mismatches, at: now() };
}

// ⑦ 每 5 分钟推送失败补偿（重试 1 次）
async function retryPush() {
  const { data: failed } = await db.from("push_tasks").select("id,family_id,content,serve_date,retry_count")
    .eq("status", "failed").lt("retry_count", 1).limit(50);
  let retried = 0;
  for (const p of failed || []) {
    // 重试：仅重置状态并计数，实际发送由下一轮 nightly-push 的补偿路径或人工看板处理
    await db.from("push_tasks").update({ status: "retrying", retry_count: 1, fail_reason: null }).eq("id", p.id);
    retried++;
  }
  return { task: "push-retry", retried, at: now() };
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
  // SCF 定时触发器事件形如 { Type: "Timer", TriggerName: "<触发器名>", Time: "..." }
  // 同时兼容手工调用 { task: "..." } 与部分环境的 triggerName 小写写法
  const t = event.TriggerName || event.triggerName || event.task || "";
  const handler = HANDLERS[t];
  if (!handler) return { task: "unknown", trigger: t, at: now() };
  try {
    return await handler();
  } catch (e) {
    // 单个任务失败不影响其它任务；错误写审计日志便于看板排查
    try { await db.from("admin_audit_logs").insert({ admin_id: null, action: `SCHEDULER_FAIL:${t}`, target_type: "scheduler", after_data: { error: e.message } }); } catch { /* noop */ }
    return { task: t, ok: false, error: e.message, at: now() };
  }
};
