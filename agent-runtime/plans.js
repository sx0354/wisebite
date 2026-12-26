// PRD 4.14 健康计划：模板、坚持度与配餐目标层（不参与硬检查、不覆盖硬约束）
import db from "./db.js";

export const PLAN_TEMPLATES = [
  { template_id: "fat_loss", plan_type: "减脂", core_goal: "每日能量缺口 300～500 kcal，蛋白质足量", meal_direction: "少油、高蛋白、高纤维、控制精制主食" },
  { template_id: "sugar_control", plan_type: "控糖", core_goal: "控制餐后血糖波动，定时定量", meal_direction: "低升糖主食、先菜后饭、少糖少油" },
  { template_id: "muscle_gain", plan_type: "增肌", core_goal: "蛋白质 1.2～1.6 g/kg，能量略盈余", meal_direction: "优质蛋白、训练日加餐、充足主食" }
];
export const PLAN_MILESTONES = [3, 7, 14, 30];

// 读取家庭内生效中的计划：供配餐说明与候选排序使用；硬约束仍由 hard_check 决定
export async function activePlans(family_id) {
  if (!family_id) return [];
  try {
    const { data } = await db.from("health_plans")
      .select("id,member_id,plan_type,template_id,goal,start_date,end_date,status,adherence_days,streak_days,completion_rate")
      .eq("family_id", family_id).eq("status", "active").is("deleted_at", null).limit(20);
    return data || [];
  } catch { return []; }
}

// 计划目标 → 配餐方向提示（只作软目标，不参与硬检查）
export function planDirection(plans) {
  const map = {
    fat_loss: "少油高蛋白、高纤维、控制精制主食与总能量",
    sugar_control: "低升糖主食、先菜后饭、定时定量、少糖少油",
    muscle_gain: "优质蛋白足量、主食充足、训练日可加餐"
  };
  const dirs = [];
  for (const p of plans || []) {
    const d = map[p.template_id] || p.goal?.meal_direction || p.goal?.target;
    if (d) dirs.push(`${p.plan_type}计划：${d}`);
  }
  return dirs;
}
