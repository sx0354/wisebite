const ROLE_LABEL = { meat: "荤菜", vegetable: "素菜", soup: "汤品", staple: "主食", side: "配菜" };
const MEAL_LABEL = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "加餐" };

// 单品不展示理由，推荐理由统一放在「营养配餐说明」中

Component({
  properties: {
    card: {
      type: Object,
      value: null,
      observer(v) { this.build(v); }
    },
    swapping: { type: String, value: "" },
    // 历史菜单卡（已在消息流中归档）：只保留查看做法/食材清单，不再提供「换一下」
    locked: { type: Boolean, value: false }
  },
  data: { vm: null, mode: "self" },
  lifetimes: {
    attached() { this.build(this.data.card); }
  },
  methods: {
    build(card) {
      if (!card) { this.setData({ vm: null }); return; }
      const isMenu = !card.type || card.type === "menu_card";
      if (!isMenu) {
        this.setData({ vm: { isMenu: false, title: card.title || "提示", message: card.message || "" } });
        return;
      }
      const ns = card.nutrition_summary || {};
      const meal = MEAL_LABEL[card.meal_type] || "本餐";
      const servings = Number(card.servings || ns.servings || 0);
      const kcal = ns.kcal != null && ns.kcal !== "" ? Math.round(Number(ns.kcal)) : null;
      const dishes = (card.dishes || []).map((d) => ({
        name: d.name,
        kcal: d.kcal != null && d.kcal !== "" ? Math.round(Number(d.kcal)) : null,
        role_label: ROLE_LABEL[d.role] || "",
        role_cls: d.role || "side"
      }));
      const hasNutri = ns.protein != null || ns.fat != null || ns.carb != null || ns.sodium != null || ns.fiber != null || kcal != null;
      let takeout = null;
      if (card.takeout && card.takeout.dish) {
        takeout = Object.assign({}, card.takeout, {
          dish: Object.assign({}, card.takeout.dish, {
            kcal: card.takeout.dish.kcal != null && card.takeout.dish.kcal !== "" ? Math.round(Number(card.takeout.dish.kcal)) : null,
            flavor_options: Array.isArray(card.takeout.dish.flavor_options) ? card.takeout.dish.flavor_options : []
          })
        });
      }
      this.setData({
        mode: this.data.mode === "takeout" && takeout ? "takeout" : "self",
        vm: {
          isMenu: true,
          head_title: meal + (servings > 0 ? ` · ${servings}人` : ""),
          kcal_text: kcal != null ? `约 ${kcal} kcal` : "",
          sub_text: dishes.length ? `共 ${dishes.length} 道菜` : "",
          dishes,
          ns,
          hasNutri,
          explanation: card.explanation || "",
          firstDish: (dishes[0] && dishes[0].name) || "这道菜",
          takeout,
          hasTakeout: !!takeout
        }
      });
    },
    switchMode(e) {
      const m = e.currentTarget.dataset.m === "takeout" ? "takeout" : "self";
      if (m === "takeout" && !this.data.vm?.takeout) return;
      this.setData({ mode: m });
    },
    // 点菜名/整行：进入这道菜的做法详情页（与「制作方法」一致）
    onDishTap(e) {
      const d = e.currentTarget.dataset;
      this.triggerEvent("opendish", { idx: Number(d.idx), name: d.name || "" });
    },
    onMethod(e) {
      const d = e.currentTarget.dataset;
      this.triggerEvent("opendish", { idx: Number(d.idx), name: d.name || "" });
    },
    // 换一下：只替换这一道菜
    onSwapDish(e) {
      const d = e.currentTarget.dataset;
      this.triggerEvent("swapdish", { idx: Number(d.idx), name: d.name || "" });
    },
    onShoppingList() {
      if (this.data.mode === "takeout") {
        wx.showToast({ title: "外卖不需要采购，切回「大厨」可看食材清单", icon: "none" });
        return;
      }
      this.triggerEvent("shopping", { rec_id: this.data.card && this.data.card.rec_id });
    },
    onTakeout() { wx.showToast({ title: "外卖功能近期推出，敬请期待", icon: "none" }); }
  }
});
