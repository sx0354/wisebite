// 菜单读取兜底：只做字段规范化，不改写/不补任何预设菜品模板、固定辅料或固定做法库。
// 每道菜的菜名、食材用量、做法步骤均来自出餐（或换菜）时大模型实时生成并落库的数据；
// 单品不展示推荐理由，理由统一由「营养配餐说明」承载。
function enrichDish(d) {
  if (!d) return d;
  const out = Object.assign({}, d);
  const ings = Array.isArray(out.ingredients) ? out.ingredients : [];
  out.ingredients = ings;
  if (!Array.isArray(out.steps)) out.steps = [];
  if (out.description) out.description = "";
  if (!out.video_url) out.video_url = null;
  if (!out.video_message) out.video_message = out.video_url ? null : "暂无匹配视频";
  return out;
}

function enrichDishes(dishes) {
  return (Array.isArray(dishes) ? dishes : []).map(enrichDish);
}

module.exports = { enrichDish, enrichDishes };
