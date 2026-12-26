// 定位与地域工具（PRD 4.4.6）：授权定位只取城市用于判断可得食材与本地菜系，不推断籍贯。
// 逆地理编码在云函数 api 侧调用腾讯位置服务 WebService，Key 不进小程序包。
const api = require("./api.js");

function getSetting() {
  return new Promise((resolve) => wx.getSetting({ success: resolve, fail: () => resolve({}) }));
}

function authorizeLocation() {
  return new Promise((resolve) => {
    wx.authorize({
      scope: "scope.userLocation",
      success: () => resolve(true),
      fail: () => resolve(false)
    });
  });
}

function getLocation() {
  return new Promise((resolve, reject) => {
    wx.getLocation({
      type: "gcj02", // 腾讯位置服务 WebService 使用 GCJ-02
      isHighAccuracy: false,
      success: resolve,
      fail: reject
    });
  });
}

// 返回 { ok, city, region_code, region_source, reason, message }
async function detectCity() {
  const setting = await getSetting();
  const auth = setting.authSetting || {};
  if (auth["scope.userLocation"] === false) {
    return { ok: false, reason: "denied", message: "定位权限已拒绝，请在微信设置中开启，或手动选择城市" };
  }
  if (auth["scope.userLocation"] !== true) {
    const granted = await authorizeLocation();
    if (!granted) return { ok: false, reason: "denied", message: "未获得定位授权，可手动选择城市" };
  }
  let loc;
  try {
    loc = await getLocation();
  } catch (e) {
    return { ok: false, reason: "location_failed", message: "获取定位失败，可手动选择城市" };
  }
  try {
    const r = await api.post("/v1/location/resolve", { latitude: loc.latitude, longitude: loc.longitude });
    if (!r || !r.city) return { ok: false, reason: "resolve_failed", message: r?.message || "逆地理编码未配置，可手动选择城市" };
    await api.post("/v1/location/save", {
      residence_city: r.city,
      region_code: r.region_code || null,
      region_source: "location_authorized",
      latitude: loc.latitude,
      longitude: loc.longitude
    });
    return { ok: true, city: r.city, region_code: r.region_code, region_source: "location_authorized" };
  } catch (e) {
    return { ok: false, reason: "resolve_failed", message: e?.message || "城市解析失败，可手动选择城市" };
  }
}

async function saveManualCity(city) {
  const name = String(city || "").trim();
  if (!name) throw new Error("请填写城市名称");
  const r = await api.post("/v1/location/save", { residence_city: name, region_source: "user_selected" });
  return { ok: true, city: name, region_source: "user_selected", ...(r || {}) };
}

module.exports = { detectCity, saveManualCity };
