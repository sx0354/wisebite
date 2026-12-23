// 菜单详情：菜品配料/做法/证据链 + 食材清单双视图 + 勾选同步
const api = require("../../utils/api.js");
const app = getApp();
Page({
  data: { menuId: "", menu: null, shopping: [], view: "dish", checks: {}, checkedCount: 0, tab: "detail", loading: true, familyId: "" },
  onLoad(q) {
    this.setData({ menuId: q.menu_id || "", tab: q.tab || "detail", familyId: app.globalData.familyId || wx.getStorageSync("familyId") || "正在获取…" });
    this.load();
  },
  async load() {
    if (!this.data.menuId) { this.setData({ loading: false }); return; }
    try {
      const [menu, shopping] = await Promise.all([
        api.get("/v1/menu/" + this.data.menuId),
        api.get("/v1/menu/" + this.data.menuId + "/shopping-list", { view: this.data.view })
      ]);
      const items = shopping.items || [];
      const checks = shopping.checks || {};
      this.setData({ menu, shopping: items, checks, checkedCount: items.filter(i => checks[i.name]).length, loading: false });
    } catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
  },
  switchView(e) { this.setData({ view: e.currentTarget.dataset.v }, () => this.load()); },
  switchTab(e) { this.setData({ tab: e.currentTarget.dataset.t }); },
  goShopping() { this.setData({ tab: "shopping" }); },
  takeoutHint() { wx.showToast({ title: "外卖入口后续推出", icon: "none" }); },
  copyList() {
    const lines = this.data.shopping
      .filter(i => !this.data.checkedCount || this.data.checks[i.name])
      .map(i => `${i.name} ${i.amount_text || (i.amount_g + 'g')}`);
    if (!lines.length) { wx.showToast({ title: "暂无可复制食材", icon: "none" }); return; }
    wx.setClipboardData({ data: "食材清单：\n" + lines.join("\n") });
  },
  async onCheck(e) {
    const key = e.currentTarget.dataset.key; const checked = e.detail.value;
    const checks = { ...this.data.checks, [key]: checked };
    const checkedCount = this.data.shopping.filter(i => checks[i.name]).length;
    this.setData({ checks, checkedCount });
    try { await api.post("/v1/menu/" + this.data.menuId + "/shopping-list/check", { item_key: key, checked }); }
    catch (err) { wx.showToast({ title: "同步失败", icon: "none" }); }
  }
});