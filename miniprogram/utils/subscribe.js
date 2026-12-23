// 订阅额度「无感累积」工具
// 背景：微信对餐饮/工具类小程序只开放「一次性订阅」——一次授权=一条推送额度，
// 且 wx.requestSubscribeMessage 只能在用户点击行为中调用，不能后台自动攒。
// 机制：引导用户在授权弹窗勾选「总是保持以上选择」后，后续调用不再弹窗、静默通过，
// 每次仍累积一条额度。本工具在用户日常点击（发消息等）里静默调用并上报后端累加额度，
// 用户勾选过「总是保持」后全程无感；未勾选时只在主动开启开关时授权，不打扰用户。
const api = require("./api.js");

let _tid = "";        // 模板 ID 缓存
let _lastTry = 0;     // 上次尝试时间（节流，避免每次点击都调接口）
const THROTTLE_MS = 15000; // 15 秒内最多静默授权一次

async function getTemplateId() {
  if (_tid) return _tid;
  try {
    const r = await api.get("/v1/push-settings");
    _tid = (r && r.template_id) || "";
  } catch (e) {
    _tid = "";
  }
  return _tid;
}

// 读取用户是否已对某模板勾选「总是保持以上选择，不再询问」
// 返回 true 表示后续调用 requestSubscribeMessage 不会弹窗；false 表示未勾选或用户拒绝过
function hasAlwaysKeep(tid) {
  return new Promise((resolve) => {
    wx.getSetting({
      withSubscriptions: true,
      success(res) {
        const item = res && res.subscriptionsSetting && res.subscriptionsSetting.itemSettings;
        // itemSettings[tid] === 'accept' 表示此前勾选了「总是保持」并允许
        resolve(!!(item && item[tid] === "accept"));
      },
      fail() { resolve(false); }
    });
  });
}

// 真正调用一次授权并把结果上报后端
function requestAndCredit(tid) {
  return new Promise((resolve) => {
    wx.requestSubscribeMessage({
      tmplIds: [tid],
      success(res) {
        const accepted = res && res[tid] === "accept";
        if (accepted) api.post("/v1/push-subscribe", { accepted: true }).catch(() => {});
        resolve(accepted);
      },
      fail() { resolve(false); }
    });
  });
}

// 静默累积额度：仅当用户已勾选「总是保持」时才在后台调用（此时不弹窗，用户无感）。
// 未勾选时直接跳过，避免频繁打扰；这种用户走 push-settings 页手动开启路径。
async function quietGrant() {
  const now = Date.now();
  if (now - _lastTry < THROTTLE_MS) return false;
  _lastTry = now;
  const tid = await getTemplateId();
  if (!tid) return false;
  const canSilent = await hasAlwaysKeep(tid);
  if (!canSilent) return false; // 未勾选「总是保持」：不弹窗打扰
  return requestAndCredit(tid);
}

// 显式授权（用户主动点开关时）：一定弹窗，允许后上报额度
async function explicitGrant() {
  const tid = await getTemplateId();
  if (!tid) return false;
  return requestAndCredit(tid);
}

module.exports = { getTemplateId, hasAlwaysKeep, quietGrant, explicitGrant };
