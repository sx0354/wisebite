// 记录与查询：过去一周菜谱直查、待回访状态、提醒设置
const api = require("../../../utils/api.js");
const MEALS = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "加餐", 早餐: "早餐", 午餐: "午餐", 晚餐: "晚餐", 加餐: "加餐" };

Page({
  data: {
    items: [], loading: true, query: "",
    quickTags: ["过去一周的菜谱", "上月吃了什么", "最近血压", "高尿酸菜品"],
    weekMenus: [], weekLoading: false, weekQueried: false
  },

  async onShow() {
    if (typeof this.getTabBar === "function" && this.getTabBar()) this.getTabBar().setData({ selected: 1 });
    try { const r = await api.get("/v1/followups"); this.setData({ items: r.items || [], loading: false }); }
    catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
    // 从首页「查下我过去一周的菜谱」进入：自动完成一周菜谱查询
    if (wx.getStorageSync("recordAutoQuery")) {
      wx.removeStorageSync("recordAutoQuery");
      this.setData({ query: "过去一周的菜谱" });
      this.loadWeekMenus();
    }
  },

  onQueryInput(e) { this.setData({ query: e.detail.value }); },
  onTag(e) { this.submitQuery(e.currentTarget.dataset.q); },
  onQuery() { this.submitQuery(this.data.query); },

  submitQuery(q) {
    const text = (q || "").trim();
    if (!text) { wx.showToast({ title: "请输入查询内容", icon: "none" }); return; }
    // 一周菜谱在记录页直接查询展示；其余自然语言查询交给对话页 AI
    if (/一周|近\s*7\s*天|过去\s*7\s*天|这周|本周/.test(text)) {
      this.setData({ query: text });
      this.loadWeekMenus();
      return;
    }
    wx.setStorageSync("pendingQuery", text);
    wx.switchTab({ url: "/pages/chat/index" });
  },

  async loadWeekMenus() {
    this.setData({ weekLoading: true });
    try {
      const r = await api.get("/v1/menus", { days: 7 });
      const list = (r.items || []).map((it) => {
        const dishes = Array.isArray(it.dishes) ? it.dishes : [];
        const names = dishes.map((d) => d.name || d.dish_name || "").filter(Boolean).join("、");
        const ns = it.nutrition_summary || {};
        const kcal = ns.kcal || ns.energy_kcal || ns.total_kcal || "";
        return {
          rec_id: it.rec_id,
          served_date: it.served_date || "",
          meal: MEALS[it.meal_type] || it.meal_type || "餐次",
          dishNames: names || "暂无菜品明细",
          kcal: kcal ? Math.round(Number(kcal)) : ""
        };
      });
      this.setData({ weekMenus: list, weekLoading: false, weekQueried: true });
    } catch (e) {
      this.setData({ weekLoading: false, weekQueried: true });
      wx.showToast({ title: e.message || "查询失败，请重试", icon: "none" });
    }
  },

  onOpenMenu(e) {
    const id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: "/pages/menu/detail?menu_id=" + id });
  },

  async respond(e) {
    const id = e.currentTarget.dataset.id; const result = e.currentTarget.dataset.r;
    try { await api.post("/v1/followups/" + id + "/respond", { result }); wx.showToast({ title: "已记录" }); this.onShow(); }
    catch (err) { wx.showToast({ title: "操作失败", icon: "none" }); }
  }
});
