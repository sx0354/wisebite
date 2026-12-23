// 单人餐与外卖占位（开关默认关闭，不可下单）
const api = require("../../../utils/api.js");
Page({
  data: { items: [], disabled: true, loading: true },
  async onShow() {
    try { const r = await api.get("/v1/takeout/search"); this.setData({ items: r.items || [], disabled: false, loading: false }); }
    catch (e) { this.setData({ disabled: true, loading: false }); }
  }
});