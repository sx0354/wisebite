// 提醒中心：任务列表、完成回填、漏做记录
const api = require("../../../utils/api.js");
Page({
  data: { items: [], loading: true, showAdd: false },
  async onShow() {
    try { const r = await api.get("/v1/reminders"); this.setData({ items: r.items || [], loading: false }); }
    catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
  },
  toggleAdd() { this.setData({ showAdd: !this.data.showAdd }); },
  async add() {
    try {
      // 取当前家庭第一个成员作为默认提醒对象
      const profile = await api.get("/v1/profile/family");
      const memberId = profile.members && profile.members[0] && profile.members[0].id;
      if (!memberId) { wx.showToast({ title: "请先完善家庭档案", icon: "none" }); return; }
      await api.post("/v1/reminders", { task_type: "用药提醒", member_id: memberId, cycle: "daily", time_points: ["08:00"] });
      wx.showToast({ title: "已创建" }); this.setData({ showAdd: false }); this.onShow();
    } catch (e) { wx.showToast({ title: e.message || "创建失败", icon: "none" }); }
  },
  async record(e) {
    const id = e.currentTarget.dataset.id; const result = e.currentTarget.dataset.r;
    try { await api.post("/v1/reminders/" + id + "/record", { result }); wx.showToast({ title: "已记录" }); }
    catch (err) { wx.showToast({ title: "操作失败", icon: "none" }); }
  }
});