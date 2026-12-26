// 首启页：只允许「创建家庭」「加入家庭」两个动作；完成后才进入对话首页。
const api = require("../../utils/api.js");
const app = getApp();

Page({
  data: {
    checking: true,
    busy: false,
    showJoin: false,
    joinCode: "",
    pending: ""
  },

  onLoad(options) {
    if (options && options.invite) wx.setStorageSync("pendingInvite", String(options.invite));
    if (options && options.from) wx.setStorageSync("inviter", String(options.from));
  },

  async onShow() {
    this.setData({ checking: true });
    try {
      const tok = await app.ensureToken();
      if (tok) {
        // 只以本机缓存判定首启是否完成：清除缓存或首次安装后，均回到本页（创建家庭 / 加入家庭）
        const fid = wx.getStorageSync("familyId");
        if (fid) {
          this.enterChat({ id: fid, family_code: wx.getStorageSync("familyCode") || "" });
          return;
        }
      }
    } catch (e) { /* 未建家庭时停在首启页 */ }
    console.log("[首启] 未检测到已完成的家庭，停留在首启页（创建家庭 / 加入家庭）");
    const pending = wx.getStorageSync("joinPending") ? "已提交加入申请，请让家庭管理员在「家庭」页审批通过后，再点击下方刷新。" : "";
    this.setData({ checking: false, pending });
  },

  enterChat(family) {
    wx.removeStorageSync("joinPending");
    if (family) {
      app.globalData.familyId = family.id;
      wx.setStorageSync("familyId", family.id);
      if (family.family_code) {
        app.globalData.familyCode = family.family_code;
        wx.setStorageSync("familyCode", family.family_code);
      }
    }
    wx.reLaunch({ url: "/pages/chat/index" });
  },

  // 创建家庭：零输入，服务端原子初始化后直接进入对话首页
  async onCreate() {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      const tok = await app.ensureToken();
      if (!tok) { wx.showToast({ title: "登录中，请稍后再试", icon: "none" }); return; }
      const r = await api.post("/v1/family/bootstrap", {});
      if (!r || !r.family_id) throw new Error("创建失败，请重试");
      wx.removeStorageSync("joinPending");
      this.enterChat({ id: r.family_id, family_code: r.family_code });
    } catch (e) {
      wx.showToast({ title: e.message || "创建失败，请重试", icon: "none" });
    } finally {
      this.setData({ busy: false });
    }
  },

  onOpenJoin() {
    const inv = wx.getStorageSync("pendingInvite") || "";
    const prefill = inv && !/^QR/.test(inv) ? inv : "";
    const pending = wx.getStorageSync("joinPending") ? "已提交加入申请，请让家庭管理员在「家庭」页审批通过后，再点击下方刷新。" : "";
    this.setData({ showJoin: true, joinCode: prefill, pending });
  },
  onCloseJoin() { this.setData({ showJoin: false }); },
  noop() {},
  onJoinInput(e) { this.setData({ joinCode: String(e.detail.value || "").trim().toUpperCase() }); },

  onScan() {
    wx.scanCode({
      onlyFromCamera: false,
      success: (res) => {
        const t = String(res.result || "").trim();
        if (!t) return;
        this.setData({ joinCode: /^QR/i.test(t) ? t.toUpperCase() : t.toUpperCase() });
      },
      fail: () => {}
    });
  },

  // 加入家庭：家庭 ID 或邀请二维码（qr_token）提交申请，管理员审批通过后进入首页
  async onJoinSubmit() {
    if (this.data.busy) return;
    let code = String(this.data.joinCode || "").trim();
    const inv = wx.getStorageSync("pendingInvite") || "";
    let body = null;
    if (code) body = /^QR/i.test(code) ? { qr_token: code.toUpperCase() } : { family_code: code.toUpperCase() };
    else if (inv) body = /^QR/i.test(inv) ? { qr_token: inv } : { family_code: inv.toUpperCase() };
    if (!body) { wx.showToast({ title: "请输入家庭 ID 或扫描二维码", icon: "none" }); return; }
    this.setData({ busy: true });
    try {
      const tok = await app.ensureToken();
      if (!tok) { wx.showToast({ title: "登录中，请稍后再试", icon: "none" }); return; }
      await api.post("/v1/family/join", body);
      wx.removeStorageSync("pendingInvite");
      wx.setStorageSync("joinPending", 1);
      const msg = "已提交加入申请，请让家庭管理员在「家庭」页审批通过后，再点击下方刷新。";
      this.setData({ showJoin: false, pending: msg });
      wx.showToast({ title: "申请已提交", icon: "none" });
    } catch (e) {
      wx.showToast({ title: e.message || "提交失败，请重试", icon: "none" });
    } finally {
      this.setData({ busy: false });
    }
  },

  onRefresh() { this.onShow(); },

  onShareAppMessage() {
    return { title: "知食AI管家 · 今天吃什么", path: "/pages/welcome/index" };
  }
});
