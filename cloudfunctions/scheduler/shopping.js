// 食材清单计算（PRD 4.17）：按菜品 / 按采购类别双视图，同名食材合并，5% 损耗，斤/两/克换算

// PRD 7.9#13：>500 g 用斤、>50 g 用两、其余用克，少量食材带括号折算克数
function formatAmount(amount_g) {
  const g = Number(amount_g);
  if (!Number.isFinite(g) || g <= 0) return { text: "待定", unit: "待定", grams: 0, pending: true };
  const rounded = Math.round(g);
  if (g > 500) {
    const jin = Math.round((g / 500) * 10) / 10;
    return { text: `${String(jin).replace(/\.0$/, "")}斤（${rounded}克）`, unit: "斤", grams: rounded };
  }
  if (g > 50) {
    const liang = Math.round((g / 50) * 10) / 10;
    return { text: `${String(liang).replace(/\.0$/, "")}两（${rounded}克）`, unit: "两", grams: rounded };
  }
  return { text: `${rounded}克`, unit: "克", grams: rounded };
}

function buildShoppingList(dishes, view = "dish") {
  const map = new Map();
  const missingDishes = [];
  for (const d of dishes || []) {
    const ingList = Array.isArray(d?.ingredients) ? d.ingredients : [];
    if (!ingList.length) {
      missingDishes.push(d?.name || "未命名菜品");
      continue;
    }
    for (const it of ingList) {
      const name = String(it.standard_name || it.name || "").trim();
      if (!name) continue;
      const amount = Number(it.amount_g || it.amount || 0);
      const key = view === "category" ? name : `${d.name}||${name}`;
      const prev = map.get(key) || {
        key,
        name,
        category: it.category || "other",
        amount_g: 0,
        dishes: [],
        dish_group: view === "dish" ? d.name : null,
        pending: false
      };
      // 采购量 = 菜品用量 × 份数 ×（1 + 5% 损耗）
      prev.amount_g += Math.round(amount * 1.05);
      if (amount <= 0) prev.pending = true;
      if (!prev.dishes.includes(d.name)) prev.dishes.push(d.name);
      map.set(key, prev);
    }
  }
  const items = [...map.values()].map((it) => {
    const amount = formatAmount(it.amount_g);
    const extra = {
      ...it,
      amount_text: amount.text,
      unit: amount.unit,
      pending: it.pending || amount.pending,
      dish_count: it.dishes.length,
      // PRD 4.17.5#4：汇总视图对应菜品最多展示 3 个，其余折叠为「等 N 道」
      dishes_display: it.dishes.slice(0, 3),
      folded_count: Math.max(0, it.dishes.length - 3)
    };
    return extra;
  });
  return { items, missing_dishes: missingDishes };
}

module.exports = { formatAmount, buildShoppingList };
