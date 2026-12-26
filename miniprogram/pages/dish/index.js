// 菜品做法详情页（原型「冬瓜薏米汤」）：基本信息 + 食材清单（可复制）+ 做法步骤 + 制作视频
// 入口：菜单卡点菜品 / 点「制作方法」、菜单推荐页点菜品或「制作方法」、记录页菜谱
const api = require("../../utils/api.js");
const ROLE_LABEL = { meat: "荤菜", vegetable: "素菜", soup: "汤品", staple: "主食", side: "配菜" };

// 克数 → 老百姓习惯的说法：≥50g 换算成两，25~50g 直接按克，小于 25g 说「少许（x克）」
function amountText(g) {
  const n = Math.round(Number(g || 0));
  if (!n) return "";
  if (n >= 50) {
    const liang = Math.round((n / 50) * 10) / 10;
    return `${liang}两（${n}克）`;
  }
  if (n >= 25) return `${n}克`;
  return `少许（${n}克）`;
}

function fallbackDesc(dish) {
  const mains = (dish.ingredients || []).filter((i) => i.kind !== "seasoning").map((i) => i.standard_name || i.shop_name || "").filter(Boolean).slice(0, 3).join("、");
  const parts = [];
  if (mains) parts.push(`主料为${mains}`);
  if (dish.cooking_method) parts.push(`${dish.cooking_method}做法`);
  if (dish.kcal != null) parts.push(`约 ${Math.round(Number(dish.kcal))} kcal`);
  return parts.length ? parts.join("，") + "。" : "";
}

Page({
  data: { loading: true, menuId: "", dish: null, mainIngredients: [], seasonings: [] },

  onLoad(q) {
    const name = q.name ? decodeURIComponent(q.name) : "";
    this.setData({ menuId: q.menu_id || "" });
    this._idx = q.idx != null && q.idx !== "" ? Number(q.idx) : -1;
    this._name = name;
    if (name) wx.setNavigationBarTitle({ title: name });
    // 从菜单页带入整份菜品对象（兜底：无 menu_id 或菜单已过期时仍可查看做法）
    let cached = null;
    try { cached = wx.getStorageSync("dishDetail"); } catch (e) { /* ignore */ }
    if (cached && cached.dish && (!name || cached.dish.name === name)) {
      this.applyDish(cached.dish);
    }
    this.load();
  },

  async load() {
    if (!this.data.menuId) { this.setData({ loading: false }); return; }
    try {
      const menu = await api.get("/v1/menu/" + this.data.menuId);
      const dishes = (menu && menu.dishes) || [];
      let raw = null;
      if (this._name) raw = dishes.find((d) => d.name === this._name);
      if (!raw && this._idx >= 0) raw = dishes[this._idx];
      if (raw) this.applyDish(raw);
    } catch (e) {
      if (!this.data.dish) wx.showToast({ title: e.message || "加载失败", icon: "none" });
    } finally {
      this.setData({ loading: false });
    }
  },

  applyDish(raw) {
    const dish = {
      name: raw.name || "",
      role: raw.role || "side",
      role_label: ROLE_LABEL[raw.role] || "菜品",
      kcal: raw.kcal != null && raw.kcal !== "" ? Math.round(Number(raw.kcal)) : null,
      duration: raw.duration || "",
      difficulty: raw.difficulty || "",
      description: raw.description || raw.reason || fallbackDesc(raw),
      ingredients: (raw.ingredients || []).map((ing) => ({
        display_name: ing.shop_name || ing.standard_name || ing.name || "",
        amount_text: ing.amount_text || amountText(ing.shop_amount_g != null ? ing.shop_amount_g : ing.amount_g),
        kind: ing.kind === "seasoning" ? "seasoning" : "main"
      })),
      steps: Array.isArray(raw.steps) ? raw.steps : [],
      video_url: raw.video_url || null,
      video_title: raw.video_title || (raw.name ? `${raw.name}制作视频` : "制作视频")
    };
    // 食材清单分「主料 / 辅料」两段展示：辅料含葱姜蒜、油盐酱醋糖等调味品，照着能直接买菜
    const mainIngredients = dish.ingredients.filter((i) => i.kind !== "seasoning");
    const seasonings = dish.ingredients.filter((i) => i.kind === "seasoning");
    this.setData({ dish, mainIngredients, seasonings, loading: false });
    if (dish.name) wx.setNavigationBarTitle({ title: dish.name });
  },

  copyShoppingList() {
    const d = this.data.dish;
    if (!d) return;
    const all = d.ingredients.map((i) => `${i.display_name} ${i.amount_text}`.trim());
    if (!all.length) { wx.showToast({ title: "暂无食材可复制", icon: "none" }); return; }
    const mains = this.data.mainIngredients.map((i) => `${i.display_name} ${i.amount_text}`.trim());
    const ses = this.data.seasonings.map((i) => `${i.display_name} ${i.amount_text}`.trim());
    const body = [mains.length ? `【主料】\n${mains.join("\n")}` : "", ses.length ? `【辅料】\n${ses.join("\n")}` : ""].filter(Boolean).join("\n");
    wx.setClipboardData({ data: `【${d.name}】食材清单\n${body || all.join("\n")}` });
  },

  openVideo() {
    const d = this.data.dish;
    if (!d || !d.video_url) { wx.showToast({ title: "视频即将上线", icon: "none" }); return; }
    wx.navigateTo({
      url: "/pages/webview/index?url=" + encodeURIComponent(d.video_url) + "&title=" + encodeURIComponent(d.video_title || "制作视频"),
      fail: () => {
        wx.setClipboardData({ data: d.video_url });
        wx.showToast({ title: "视频链接已复制，请在浏览器打开", icon: "none" });
      }
    });
  }
});
