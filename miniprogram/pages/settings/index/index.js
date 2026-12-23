// 设置：隐私、可见性、数据删除、免责声明
const api = require("../../../utils/api.js");
Page({
  data: { profileVisible: true, consentVersion: "1.0" },
  async onShow() {
    try { const r = await api.get("/v1/settings/privacy"); this.setData({ profileVisible: r.profile_visible, consentVersion: r.consent_version }); }
    catch (e) {}
  },
  async onVisible(e) {
    const v = e.detail.value; this.setData({ profileVisible: v });
    try { await api.put("/v1/settings/privacy", { profile_visible: v }); } catch (err) {}
  },
  async deleteAccount() {
    const r = await wx.showModal({ title: "删除账号", content: "确认后 24 小时内生效，健康数据将按隐私政策删除。", editable: false });
    if (!r.confirm) return;
    const c = await wx.showModal({ title: "再次确认", content: "此操作不可撤销，请输入确认后继续。", editable: true, placeholderText: "输入 删除 确认" });
    if (c.confirm && c.content === "删除") {
      try { await api.del("/v1/settings/account", { confirm: true }); wx.showToast({ title: "已提交删除申请" }); }
      catch (e) { wx.showToast({ title: e.message || "操作失败", icon: "none" }); }
    }
  },
  showDisclaimer() { wx.showModal({ title: "免责声明", content: "本建议为生活参考，不构成医疗诊断或治疗建议。出现明显不适或症状加重，请及时就医。", showCancel: false }); },
  goPushSettings() { wx.navigateTo({ url: "/pages/push-settings/index/index" }); }
});