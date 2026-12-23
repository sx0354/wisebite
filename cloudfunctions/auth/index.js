// 登录云函数：方案 C —— JWT 只含 openid，不含 family_id。
// 身份由 wx-server-sdk 的 getWXContext() 提供（与概要设计 9.3.4 一致）。
// 首次登录不在此建家庭：由 agent-runtime 的 /v1/family/bootstrap 事务建档，避免两处重复。
const cloud = require("wx-server-sdk");
const jwt = require("jsonwebtoken");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event = {}) => {
  const { OPENID, UNIONID } = cloud.getWXContext();
  if (!OPENID) return { code: "NO_OPENID", message: "无法获取微信身份" };
  const secret = process.env.WISEBITE_JWT_SECRET;
  if (!secret) return { code: "NO_SECRET", message: "WISEBITE_JWT_SECRET 未配置" };
  const token = jwt.sign({ openid: OPENID }, secret, { expiresIn: "15m" });
  return {
    code: 0,
    token,
    expires_in: 900,
    openid_hint: String(OPENID).slice(0, 6) + "***",
    unionid_present: !!UNIONID
  };
};
