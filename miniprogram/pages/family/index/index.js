// 家庭管理：家庭 ID、邀请二维码（可发送给微信好友）、成员与加入申请审批
const api = require("../../../utils/api.js");
const qrcode = require("../../../utils/qrcode.js");
const app = getApp();

Page({
  data: { qr: null, qrImg: "", loading: false, familyId: "", familyCode: "", familyInfo: {}, members: [], joinRequests: [] },

  async onShow() {
    if (typeof this.getTabBar === "function" && this.getTabBar()) this.getTabBar().setData({ selected: 3 });
    this.setData({
      familyId: app.globalData.familyId || wx.getStorageSync("familyId") || "未获取",
      familyCode: app.globalData.familyCode || wx.getStorageSync("familyCode") || ""
    });
    try {
      const r = await api.get("/v1/profile/family");
      this.setData({ familyInfo: r.family || {}, members: r.members || [] });
      if (r.family && r.family.family_code) {
        app.globalData.familyCode = r.family.family_code;
        wx.setStorageSync("familyCode", r.family.family_code);
        this.setData({ familyCode: r.family.family_code });
      }
    } catch (e) { /* 未登录或加载失败时保留空态 */ }
    try {
      const jr = await api.get("/v1/family/join-requests");
      this.setData({ joinRequests: (jr && jr.items) || [] });
    } catch (e) { this.setData({ joinRequests: [] }); }
    // 从首页「邀请家人」引导进入时，自动生成邀请码与二维码
    if (wx.getStorageSync("familyAutoInvite")) {
      wx.removeStorageSync("familyAutoInvite");
      this.invite();
    }
  },

  async invite() {
    try {
      const r = await api.post("/v1/family/invite", {});
      this.setData({ qr: r });
      wx.showToast({ title: "邀请已生成" });
      this.renderQr(r.qr_token);
    } catch (e) {
      wx.showToast({ title: e.message || "生成失败", icon: "none" });
    }
  },

  // 把邀请码画成二维码（canvas 2d，本地生成，不依赖网络）
  renderQr(text) {
    const px = 400;
    setTimeout(() => {
      const query = this.createSelectorQuery();
      query.select("#inviteQr").fields({ node: true, size: true }).exec((res) => {
        if (!res || !res[0] || !res[0].node) return;
        const canvas = res[0].node;
        const ctx = canvas.getContext("2d");
        const dpr = (wx.getSystemInfoSync().pixelRatio) || 2;
        canvas.width = px * dpr;
        canvas.height = px * dpr;
        ctx.scale(dpr, dpr);
        let qr;
        try {
          qr = qrcode(0, "M");
          qr.addData(String(text));
          qr.make();
        } catch (e) { return; }
        const n = qr.getModuleCount();
        const margin = 4;
        const total = n + margin * 2;
        const cell = px / total;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, px, px);
        ctx.fillStyle = "#111111";
        for (let row = 0; row < n; row++) {
          for (let col = 0; col < n; col++) {
            if (qr.isDark(row, col)) {
              ctx.fillRect(Math.floor((col + margin) * cell), Math.floor((row + margin) * cell), Math.ceil(cell), Math.ceil(cell));
            }
          }
        }
        wx.canvasToTempFilePath({
          canvas,
          x: 0, y: 0, width: px, height: px,
          destWidth: px * 2, destHeight: px * 2,
          success: (r) => this.setData({ qrImg: r.tempFilePath }),
          fail: () => {}
        });
      });
    }, 120);
  },

  // 二维码可选择发送给微信好友（不支持时退化为长按保存/预览）
  sendInviteQr() {
    const p = this.data.qrImg;
    if (!p) { wx.showToast({ title: "二维码生成中，请稍候", icon: "none" }); return; }
    if (wx.canIUse && wx.canIUse("showShareImageMenu")) {
      wx.showShareImageMenu({
        path: p,
        fail: () => { wx.previewImage({ urls: [p] }); }
      });
    } else {
      wx.previewImage({ urls: [p] });
    }
  },

  async approve(e) {
    const id = e.currentTarget.dataset.id;
    const approve = String(e.currentTarget.dataset.ok) === "1";
    try {
      await api.post("/v1/family/approve", { request_id: id, approve });
      wx.showToast({ title: approve ? "已同意" : "已拒绝" });
      this.onShow();
    } catch (err) {
      wx.showToast({ title: err.message || "操作失败", icon: "none" });
    }
  },

  copyFamilyId() {
    const code = this.data.familyCode || this.data.familyId;
    if (code && code !== "未获取") wx.setClipboardData({ data: code });
    else wx.showToast({ title: "家庭 ID 尚未获取", icon: "none" });
  },
  async selfCheck() {
    try { await api.get("/v1/family/self-check"); wx.showToast({ title: "自检通过" }); }
    catch (e) { wx.showToast({ title: "自检待完善", icon: "none" }); }
  },
  async join() { wx.showModal({ title: "加入家庭", content: "请输入家庭码或邀请码后由管理员审批", showCancel: false }); },
  copyCode() { if (this.data.qr) wx.setClipboardData({ data: this.data.qr.qr_token }); }
});
