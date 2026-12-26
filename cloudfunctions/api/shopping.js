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

// PRD 4.17 按采购类别视图：按食材名称归入采购类别，便于凌晨采购分组
const CATEGORY_RULES = [
  ["粮油主食", /大米|小米|燕麦|全麦面包|红薯|土豆|面粉|面条|米饭|玉米|杂粮/],
  ["肉禽蛋", /鸡胸肉|鸡肉|瘦猪肉|猪肉|牛肉|排骨|羊肉|鸡蛋|鸭蛋|鸭肉/],
  ["水产海鲜", /三文鱼|虾|鲈鱼|带鱼|鲫鱼|蟹|贝|鱿鱼|海带/],
  ["蔬菜菌菇", /西兰花|菠菜|番茄(?!酱)|黄瓜|白菜|胡萝卜|冬瓜|茄子|生菜|芹菜|蘑菇|香菇|青椒|豆角|山药|莲藕|香菜/],
  ["奶豆制品", /牛奶|豆腐|豆浆|酸奶|豆干|腐竹|奶酪/],
  ["调味干货", /蒜|姜|葱|盐|油|酱油|生抽|老抽|醋|糖|花椒|胡椒|料酒|芝麻|淀粉|八角|桂皮|干辣椒|蚝油|番茄酱|蜂蜜/]
];
function foodCategory(name) {
  const s = String(name || "");
  for (const [label, re] of CATEGORY_RULES) if (re.test(s)) return label;
  return "其他食材";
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
      // 采购名可用 shop_name 覆盖；菜品「大米饭」的食材显式写「大米」，用量按生米折算（无 shop 字段时兜底）
      let rawName = String(it.shop_name || it.standard_name || it.name || "").trim();
      if (!rawName) continue;
      let amount = Number(it.shop_amount_g != null ? it.shop_amount_g : (it.amount_g || it.amount || 0));
      if (!it.shop_name && /^(大米饭|米饭)$/.test(rawName)) {
        rawName = "大米";
        amount = amount > 0 ? Math.max(15, Math.round((amount * 0.35) / 5) * 5) : amount;
      }
      const name = rawName;
      const key = view === "category" ? name : `${d.name}||${name}`;
      const prev = map.get(key) || {
        key,
        name,
        category: foodCategory(name),
        amount_g: 0,
        dishes: [],
        dish_group: view === "dish" ? d.name : null,
        category_label: foodCategory(name),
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

module.exports = { formatAmount, buildShoppingList, foodCategory };
