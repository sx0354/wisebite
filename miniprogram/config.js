// 仅放非敏感常量（密钥不进小程序）。
// API_BASE：数据接口的 HTTP 访问服务根地址。留空时 utils/api.js 走 wx.cloud.callFunction('api')，
// 这是最稳妥的方式——无需配置 request 合法域名。若要用 HTTP 直连，把 HTTP 访问服务地址填到这里并把该域名加入 request 合法域名。
const ENV_ID = "env-d2gnfannv88df6587";
const BOT_ID = "agt-wisebite-4gu4sxi3bd11afd1";
const API_BASE = "";
const AI_FLAG = "AI 实时生成";
const DISCLAIMER = "本建议为生活参考，不构成医疗诊断或治疗建议";

module.exports = { ENV_ID, BOT_ID, API_BASE, AI_FLAG, DISCLAIMER };
