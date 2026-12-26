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
    console.log("[启动] wx.cloud.init 初始化完成 env=" + this.globalData.envId);
    this._ready = this.login();
  },

  async login() {
    try {
      console.log("[启动] 调用云函数 auth 登录…");
      const { result } = await wx.cloud.callFunction({ name: "auth" });
      if (result && result.code === 0 && result.token) {
        console.log("[启动] auth 返回 code=0，token 已获取");
        this.globalData.token = result.token;
        wx.setStorageSync("token", result.token);
        console.log("[启动] token 已写入本地 Storage");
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
    console.log("[首启] 调用 /v1/family/bootstrap 创建家庭…");
    const r = await api.post("/v1/family/bootstrap", {});
    if (r && r.family_id) {
      console.log("[首启] bootstrap 返回 family_id=" + r.family_id + (r.family_code ? " family_code=" + r.family_code : ""));
      this.globalData.familyId = r.family_id;
      wx.setStorageSync("familyId", r.family_id);
      if (r.family_code) {
        this.globalData.familyCode = r.family_code;
        wx.setStorageSync("familyCode", r.family_code);
      }
    }
    return r;
  },

  // JWT 有效期 15 分钟：本地按 exp 提前 60 秒判定过期，支持 401 后强制静默续期。
  async ensureToken(force = false) {
    if (force) {
      this.globalData.token = null;
      try { wx.removeStorageSync("token"); } catch (e) { /* ignore */ }
      this._ready = null;
      return this.login();
    }
    if (this.globalData.token && !isTokenNearExpiry(this.globalData.token)) return this.globalData.token;
    if (this._ready) {
      try { await this._ready; } catch (e) { /* ignore */ }
    }
    if (this.globalData.token && !isTokenNearExpiry(this.globalData.token)) return this.globalData.token;
    const stored = wx.getStorageSync("token");
    if (stored && !isTokenNearExpiry(stored)) {
      this.globalData.token = stored;
      return stored;
    }
    this._ready = this.login();
    try { await this._ready; } catch (e) { /* ignore */ }
    return this.globalData.token || null;
  }
});

// 仅解析 JWT payload 中的 exp 数值，不依赖小程序环境的 atob
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function decodeB64(s) {
  let out = "", i = 0;
  s = String(s || "").replace(/[^A-Za-z0-9+/=]/g, "");
  while (i < s.length) {
    const c1 = B64.indexOf(s[i++]);
    const c2 = B64.indexOf(s[i++]);
    const c3 = B64.indexOf(s[i++]);
    const c4 = B64.indexOf(s[i++]);
    out += String.fromCharCode(((c1 << 2) | (c2 >> 4)) & 0xff);
    if (c3 !== -1) out += String.fromCharCode((((c2 & 15) << 4) | (c3 >> 2)) & 0xff);
    if (c4 !== -1) out += String.fromCharCode((((c3 & 3) << 6) | c4) & 0xff);
  }
  return out;
}

function isTokenNearExpiry(tk) {
  try {
    const part = String(tk || "").split(".")[1];
    if (!part) return true;
    const exp = JSON.parse(decodeB64(part)).exp;
    if (!exp) return true;
    return exp * 1000 - Date.now() < 60000;
  } catch (e) { return true; }
}
