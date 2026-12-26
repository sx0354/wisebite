// 内容安全云函数（PRD 8.1 / 7.9#22）：封装微信 msgSecCheck，供 api 与 agent-runtime 调用。
// 两种鉴权模式：
//   1) 配置了 WX_APPID + WX_APPSECRET：直接 HTTPS 调用微信接口，任意调用来源（含服务端 callFunction）均可用；
//   2) 未配置密钥：使用 wx-server-sdk 云调用（凭小程序与 CloudBase 关联鉴权，需小程序上下文）。
// 入参：{ content, openid, scene, version, direction: "input"|"output" }
// 出参：{ ok, passed, suggest, label, message, degraded? }
const https = require("https");
const wxCloud = require("wx-server-sdk");
wxCloud.init({ env: wxCloud.DYNAMIC_CURRENT_ENV });

const MAX_LEN = 2000; // 微信 msgSecCheck 单次文本上限 2500 字节，按 2000 字符分段留余量
let _token = null, _tokenExpire = 0;

function httpJSON(url, method = "GET", payload = null) {
  return new Promise((resolve, reject) => {
    const body = payload ? JSON.stringify(payload) : null;
    const req = https.request(url, {
      method,
      timeout: 6000,
      headers: body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {}
    }, (res) => {
      let buf = "";
      res.on("data", (c) => { buf += c; });
      res.on("end", () => {
        try { resolve(JSON.parse(buf)); } catch (e) { reject(new Error("微信响应解析失败：" + e.message)); }
      });
    });
    req.on("timeout", () => { req.destroy(); reject(new Error("微信接口超时")); });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function getAccessToken() {
  if (_token && Date.now() < _tokenExpire - 60000) return _token;
  const appid = process.env.WX_APPID, secret = process.env.WX_APPSECRET;
  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appid)}&secret=${encodeURIComponent(secret)}`;
  const r = await httpJSON(url);
  if (!r.access_token) throw new Error(r.errmsg || "获取 access_token 失败");
  _token = r.access_token;
  _tokenExpire = Date.now() + (r.expires_in || 7200) * 1000;
  return _token;
}

async function checkDirect(content, openid, scene, version) {
  const token = await getAccessToken();
  const url = `https://api.weixin.qq.com/wxa/msg_sec_check?access_token=${encodeURIComponent(token)}`;
  const payload = { content, scene: scene || 2, version: version || 2 };
  if (openid) payload.openid = openid;
  const r = await httpJSON(url, "POST", payload);
  if (r.errcode && r.errcode !== 0) throw new Error(`msgSecCheck ${r.errcode}: ${r.errmsg}`);
  return { suggest: r.result?.suggest || r.suggest || "pass", label: r.result?.label ?? r.label ?? null };
}

async function checkCloudCall(content, openid, scene, version) {
  const params = { content, scene: scene || 2, version: version || 2 };
  if (openid) params.openid = openid;
  let res;
  if (wxCloud.openapi?.security?.msgSecCheck) res = await wxCloud.openapi.security.msgSecCheck(params);
  else if (wxCloud.openapi?.msgSecCheck) res = await wxCloud.openapi.msgSecCheck(params);
  else throw new Error("wx-server-sdk 不支持 msgSecCheck");
  return { suggest: res?.result?.suggest || res?.suggest || "pass", label: res?.result?.label ?? res?.label ?? null };
}

exports.main = async (event = {}) => {
  const content = String(event.content || "");
  const direction = event.direction === "output" ? "output" : "input";
  if (!content.trim()) return { ok: true, passed: true, suggest: "pass", label: null, direction };
  const useDirect = !!(process.env.WX_APPID && process.env.WX_APPSECRET);
  try {
    const chunks = [];
    for (let i = 0; i < content.length; i += MAX_LEN) chunks.push(content.slice(i, i + MAX_LEN));
    let worst = { suggest: "pass", label: null };
    for (const c of chunks) {
      const r = useDirect
        ? await checkDirect(c, event.openid, event.scene, event.version)
        : await checkCloudCall(c, event.openid, event.scene, event.version);
      if (r.suggest === "risky") { worst = r; break; }
      if (r.suggest === "review") worst = r;
    }
    const passed = worst.suggest === "pass";
    return {
      ok: true, passed, suggest: worst.suggest, label: worst.label, direction, mode: useDirect ? "direct" : "cloudcall",
      message: passed ? "通过" : "内容含有不适宜表述，请重新表述后再试"
    };
  } catch (e) {
    return { ok: false, passed: true, degraded: true, suggest: "pass", label: null, direction, mode: useDirect ? "direct" : "cloudcall", message: e.message };
  }
};
