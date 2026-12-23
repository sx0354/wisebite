// 知食AI管家 小程序入口
// 启动只完成微信静默登录：wx.cloud.init → callFunction(auth) 取 JWT → 存本地。
// 首次进入先到首启页（pages/welcome）：只有「创建家庭」「加入家庭」两个按钮；
// 用户点击「创建家庭」才调用 /v1/family/bootstrap 建家庭，不再启动时自动建家。
App({
  globalData: {
    envId: "env-d2gnfannv88df6587",
    botId: "agt-wisebite-4gu4sxi3bd11afd1",
    openid: null,
    token: null,
    conversationId: null,
    familyId: null,
    familyCode: null,
    apiBase: "" // 数据接口经 CloudBase HTTP 访问服务，见 config.js
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error("请使用基础库 2.2.3 或以上的微信开发者工具");
      return;
    }
    wx.cloud.init({ env: this.globalData.envId, traceUser: true });
    this._ready = this.login();
  },

  async login() {
    try {
      const { result } = await wx.cloud.callFunction({ name: "auth" });
      if (result && result.code === 0 && result.token) {
        this.globalData.token = result.token;
        wx.setStorageSync("token", result.token);
        let cid = wx.getStorageSync("conversationId");
        if (!cid) { cid = "c_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8); wx.setStorageSync("conversationId", cid); }
        this.globalData.conversationId = cid;
        return result.token;
      }
      console.warn("auth 返回异常", result);
    } catch (e) {
      console.error("登录失败", e);
    }
    return null;
  },

  // 仅由首启页「创建家庭」或显式调用：确保用户已有家庭（幂等）
  async bootstrap() {
    const api = require("./utils/api.js");
    const r = await api.post("/v1/family/bootstrap", {});
    if (r && r.family_id) {
      this.globalData.familyId = r.family_id;
      wx.setStorageSync("familyId", r.family_id);
      if (r.family_code) {
        this.globalData.familyCode = r.family_code;
        wx.setStorageSync("familyCode", r.family_code);
      }
    }
    return r;
  },

  async ensureToken() {
    if (this.globalData.token) return this.globalData.token;
    if (this._ready) {
      try { await this._ready; } catch (e) { /* ignore */ }
    }
    if (!this.globalData.token) {
      this._ready = this.login();
      try { await this._ready; } catch (e) { /* ignore */ }
    }
    return this.globalData.token || null;
  }
});
