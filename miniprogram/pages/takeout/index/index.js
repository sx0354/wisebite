// 单人餐与外卖（原型 10）：读取最近一次单人餐菜单，以「外卖」模式展示推荐；
// 外卖下单入口统一「后续推出」，不渲染可点击的商户/下单按钮。
const api = require("../../../utils/api.js");

Page({
  data: { loading: true, hasTakeout: false },
  async onShow() {
    if (this._redirecting) return;
    this.setData({ loading: true });
    try {
      const r = await api.get("/v1/menus", { days: 7 });
      const items = Array.isArray(r.items) ? r.items : [];
      const hit = items.find((it) => {
        const ns = it.nutrition_summary || {};
        return ns.takeout && ns.takeout.dish;
      });
      if (hit) {
        const id = hit.rec_id || hit.id;
        this._redirecting = true;
        wx.redirectTo({ url: "/pages/menu/detail?menu_id=" + encodeURIComponent(id) + "&mode=takeout" });
        return;
      }
      this.setData({ loading: false, hasTakeout: false });
    } catch (e) {
      this.setData({ loading: false, hasTakeout: false });
    }
  },
  goChat() { wx.switchTab({ url: "/pages/chat/index" }); }
});
