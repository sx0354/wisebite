// 登录云函数：方案 C —— JWT 只含 openid，不含 family_id。
// 身份由 wx-server-sdk 的 getWXContext() 提供（与概要设计 9.3.4 一致）。
// 首次登录不在此建家庭：由 api 的 /v1/family/bootstrap 事务建档，避免两处重复。
// PRD 4.18：已建家庭成员登录成功奖励 +10 分，按自然日计数，当日上限 200 分。
const cloud = require("wx-server-sdk");
const jwt = require("jsonwebtoken");
const tcb = require("@cloudbase/node-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = tcb.init({ env: process.env.WISEBITE_ENV_ID }).rdb();
const now = () => new Date().toISOString();
const localDay = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// 登录奖励：每个成员每个自然日首次登录 +10 分（同一天内重复续期/多次调用不重复加分）
async function awardLogin(family_id, openid) {
  const day = localDay();
  const key = `login:${openid}:${day}`;
  const { data: dup } = await db.from("points_transactions").select("id").eq("idempotency_key", key).limit(1);
  if (dup && dup.length) return 0;
  const { data: accs } = await db.from("points_accounts").select("id,balance,version").eq("family_id", family_id).limit(1);
  let account = accs?.[0];
  if (!account) {
    const { data: ins } = await db.from("points_accounts")
      .insert({ family_id, balance: 0, version: 0, status: "active", created_at: now(), updated_at: now() })
      .select("id,balance,version");
    account = ins?.[0];
  }
  if (!account) return 0;
  const prev = account.balance || 0;
  const balance = prev + 10;
  await db.from("points_accounts").update({ balance, version: (account.version || 0) + 1, updated_at: now() }).eq("id", account.id);
  const { error } = await db.from("points_transactions").insert({
    family_id, account_id: account.id, type: "credit", amount: 10, balance_after: balance,
    source: "login", ref_type: "openid", ref_id: openid,
    idempotency_key: key, remark: "每日首次登录奖励", created_at: now()
  });
  if (error) {
    // 幂等键冲突等异常：回滚余额，保证账户与流水一致
    await db.from("points_accounts").update({ balance: prev, updated_at: now() }).eq("id", account.id);
    return 0;
  }
  return 10;
}

exports.main = async (event = {}) => {
  const { OPENID, UNIONID } = cloud.getWXContext();
  if (!OPENID) return { code: "NO_OPENID", message: "无法获取微信身份" };
  const secret = process.env.WISEBITE_JWT_SECRET;
  if (!secret) return { code: "NO_SECRET", message: "WISEBITE_JWT_SECRET 未配置" };
  const token = jwt.sign({ openid: OPENID }, secret, { expiresIn: "15m" });
  // 首次登录（尚未建家庭）不奖励；已有家庭则登录 +10（不阻断登录链路）
  let login_points = 0;
  try {
    const m = (await db.from("members").select("family_id").eq("openid", OPENID).limit(1)).data?.[0];
    if (m?.family_id) login_points = await awardLogin(m.family_id, OPENID);
  } catch { /* 积分失败不影响登录 */ }
  return {
    code: 0,
    token,
    expires_in: 900,
    openid_hint: String(OPENID).slice(0, 6) + "***",
    unionid_present: !!UNIONID,
    login_points
  };
};
