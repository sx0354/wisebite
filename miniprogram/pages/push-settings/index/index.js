// 推送设置：总开关、分项订阅、时间（默认 21:30）、订阅授权
const api = require("../../../utils/api.js");
const subscribe = require("../../../utils/subscribe.js");
Page({
  data: { enabled: false, pushTime: "21:30", templateId: "", items: [], alwaysKept: false, quota: 0 },
  async onShow() {
    try {
      const r = await api.get("/v1/push-settings");
      this.setData({
        enabled: r.enabled, pushTime: r.push_time, templateId: r.template_id || "",
        items: r.items || [],
        quota: r.subscribed_count ?? ((r.items && r.items[0] && r.items[0].subscribed_count) || 0)
      });
      if (r.template_id) {
        const kept = await subscribe.hasAlwaysKeep(r.template_id);
        this.setData({ alwaysKept: kept });
      }
    } catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); }
  },
  async onToggle(e) {
    const enabled = e.detail.value;
    if (enabled) {
      if (!this.data.templateId) { wx.showToast({ title: "请联系运营配置订阅模板", icon: "none" }); return; }
      // 用户主动开启：弹出授权窗，提示勾选「总是保持以上选择」
      wx.requestSubscribeMessage({
        tmplIds: [this.data.templateId],
        success: async (res) => {
          const accepted = res && res[this.data.templateId] === "accept";
          if (accepted) await api.post("/v1/push-subscribe", { accepted: true }).catch(() => {});
          await api.put("/v1/push-settings", { enabled: true, push_time: this.data.pushTime });
          this.setData({ enabled: true });
          const kept = await subscribe.hasAlwaysKeep(this.data.templateId);
          this.setData({ alwaysKept: kept });
          if (!kept) wx.showToast({ title: "建议勾选「总是保持」以连续接收", icon: "none", duration: 2500 });
          this.onShow();
        },
        fail: () => { this.setData({ enabled: false }); }
      });
    } else {
      await api.put("/v1/push-settings", { enabled: false });
      this.setData({ enabled: false });
    }
  },
  async onTime(e) {
    const t = e.detail.value;
    try {
      await api.put("/v1/push-settings", { push_time: t });
      this.setData({ pushTime: t });
      wx.showToast({ title: "推送时间已保存" });
    } catch (err) { wx.showToast({ title: err.message || "保存失败", icon: "none" }); }
  }
});
