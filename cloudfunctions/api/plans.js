// PRD 4.14 健康计划：模板、创建、坚持度/连续天数/完成率、里程碑、到期与终止
// 表：health_plans / plan_day_logs；计划为目标层，不参与硬检查，不能覆盖过敏/宗教/疾病/医嘱硬约束。
const now = () => new Date().toISOString();
const bjDate = (offset = 0) => new Date(Date.now() + 8 * 3600000 + offset * 86400000).toISOString().slice(0, 10);

const TEMPLATES = [
  { template_id: "fat_loss", plan_type: "减脂", core_goal: "每日能量缺口 300～500 kcal，蛋白质足量", meal_direction: "少油、高蛋白、高纤维、控制精制主食", default_days: 30 },
  { template_id: "sugar_control", plan_type: "控糖", core_goal: "控制餐后血糖波动，定时定量", meal_direction: "低升糖主食、先菜后饭、少糖少油", default_days: 60 },
  { template_id: "muscle_gain", plan_type: "增肌", core_goal: "蛋白质 1.2～1.6 g/kg，能量略盈余", meal_direction: "优质蛋白、训练日加餐、充足主食", default_days: 60 },
  { template_id: "custom", plan_type: "自定义", core_goal: "用户填写目标、周期、禁忌与偏好", meal_direction: "按目标与已确认档案定制；孕期、术后、慢性病治疗期以医嘱硬约束优先，需与医生确认", default_days: 30 }
];
const MILESTONES = [3, 7, 14, 30];

function addDays(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function diffDays(a, b) {
  return Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);
}
function isIsoDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")); }

// 根据 plan_day_logs 重算坚持天数、连续天数、完成率与里程碑
function computeAdherence(plan, logs) {
  const byDate = new Map((logs || []).map((r) => [r.log_date, r]));
  const start = plan.start_date || bjDate();
  const end = plan.end_date || addDays(start, 30);
  const plannedMeals = Array.isArray(plan.goal?.meals) && plan.goal.meals.length ? plan.goal.meals : ["breakfast", "lunch", "dinner"];
  const dates = [];
  for (let d = start, guard = 0; d <= end && guard < 190; d = addDays(d, 1), guard++) {
    if (d > bjDate()) break;
    dates.push(d);
  }
  let adherenceDays = 0, totalPlanned = 0, totalDone = 0, streak = 0, maxStreak = 0;
  for (const d of dates) {
    const row = byDate.get(d);
    const done = Array.isArray(row?.completed_meals) ? row.completed_meals : [];
    const isDone = row?.status === "done" || done.length >= Math.min(2, plannedMeals.length);
    totalPlanned += plannedMeals.length;
    totalDone += done.filter((m) => plannedMeals.includes(m)).length;
    if (isDone) { adherenceDays++; streak++; maxStreak = Math.max(maxStreak, streak); }
    else streak = 0;
  }
  const completionRate = totalPlanned ? Math.round((Math.min(totalDone, totalPlanned) / totalPlanned) * 10000) / 100 : 0;
  const milestone = MILESTONES.filter((m) => adherenceDays >= m);
  return { adherence_days: adherenceDays, streak_days: streak, best_streak: maxStreak, completion_rate: completionRate, milestone };
}

module.exports = { TEMPLATES, MILESTONES, computeAdherence, addDays, diffDays, isIsoDate, bjDate, now };
