// 家庭积分明细（PRD 4.18.3）：余额、本月获得、邀请人数与不可变流水
const api = require("../../utils/api.js");
const TYPE_NAME = { register: "注册/创建家庭", invite: "邀请奖励", login: "登录奖励", admin: "后台调整" };
Page({
  data: { balance: 0, month_earned: 0, invited_count: 0, transactions: [], display: [], filter: "all", loading: true },
  async onShow() {
    try {
      const r = await api.get("/v1/points/summary");
      this.setData({
        balance: r.balance || 0, month_earned: r.month_earned || 0,
        invited_count: r.invited_count || 0, transactions: r.transactions || [], loading: false
      }, () => this.applyFilter());
    } catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
  },
  setFilter(e) { this.setData({ filter: e.currentTarget.dataset.f }, () => this.applyFilter()); },
  applyFilter() {
    const list = (this.data.transactions || []).filter((t) => this.data.filter === "all" || t.source === this.data.filter)
      .map((t) => ({
        ...t,
        type_label: TYPE_NAME[t.source] || t.source || "奖励",
        time_text: String(t.created_at || "").replace("T", " ").slice(0, 16),
        sign: t.amount >= 0 ? "+" : ""
      }));
    this.setData({ display: list });
  },
  goFamily() { wx.switchTab({ url: "/pages/family/index/index" }); }
});
