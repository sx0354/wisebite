// 数据接口封装：统一带 JWT，错误码透传；401 时静默重新登录并自动重放一次。
// 默认走 wx.cloud.callFunction('api')（无需配置 request 合法域名，最稳妥）；
// 若 config.js 的 API_BASE 非空，则改走 HTTP 访问服务（需把域名加入 request 合法域名）。
const { API_BASE } = require("../config.js");

function token() {
  return wx.getStorageSync("token") || (getApp()?.globalData?.token) || "";
}

async function refreshToken() {
  const app = getApp();
  if (app && typeof app.ensureToken === "function") {
    try { return await app.ensureToken(true); } catch (e) { /* ignore */ }
  }
  return "";
}

async function viaCloud(path, method, data, retried) {
  const { result } = await wx.cloud.callFunction({
    name: "api",
    data: { path, method, body: data || {}, token: token() }
  });
  if (!result) throw new Error("空响应");
  if (result.statusCode === 401 || result.body?.code === "UNAUTHORIZED") {
    if (!retried) {
      await refreshToken();
      return viaCloud(path, method, data, true);
    }
    throw Object.assign(new Error("登录已过期，请重新进入小程序"), { code: "UNAUTHORIZED" });
  }
  if (result.statusCode && result.statusCode >= 400) {
    throw Object.assign(new Error(result.body?.message || `HTTP ${result.statusCode}`), { code: result.body?.code || `HTTP_${result.statusCode}` });
  }
  if (result.code && result.message) throw Object.assign(new Error(result.message), { code: result.code });
  return result.body !== undefined ? result.body : result;
}

async function viaHttp(path, method, data, retried) {
  const url = API_BASE.replace(/\/$/, "") + path;
  const r = await new Promise((resolve, reject) => {
    wx.request({
      url, method, data,
      header: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
      success: resolve,
      fail: reject
    });
  });
  const body = r.data;
  if (r.statusCode === 401 || body?.code === "UNAUTHORIZED") {
    if (!retried) {
      await refreshToken();
      return viaHttp(path, method, data, true);
    }
    throw Object.assign(new Error("登录已过期，请重新进入小程序"), { code: "UNAUTHORIZED" });
  }
  if (r.statusCode >= 200 && r.statusCode < 300) return body;
  throw Object.assign(new Error(body?.message || `HTTP ${r.statusCode}`), { code: body?.code || `HTTP_${r.statusCode}` });
}

function request(path, method, data) {
  if (API_BASE) return viaHttp(path, method, data, false);
  return viaCloud(path, method, data, false);
}

module.exports = {
  get: (p, q) => request(p + (q ? "?" + Object.keys(q).map((k) => `${k}=${encodeURIComponent(q[k])}`).join("&") : ""), "GET", null),
  post: (p, d) => request(p, "POST", d || {}),
  put: (p, d) => request(p, "PUT", d || {}),
  del: (p, d) => request(p, "DELETE", d || {})
};
