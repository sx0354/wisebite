// 家庭积分记账版（PRD 4.18）：账户 + 不可变流水 + 邀请关系 + 幂等键
// 所有积分均为家庭积分，同一家庭成员共享余额；流水只增不减，余额非负。
import tcb from "@cloudbase/node-sdk";
const db = tcb.init({ env: process.env.WISEBITE_ENV_ID }).rdb();
const now = () => new Date().toISOString();
const localDay = () => {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
};

async function creditPoints({ family_id, amount, source, ref_type = null, ref_id = null, idempotency_key, remark = null }) {
  if (!family_id || !Number.isFinite(Number(amount)) || Number(amount) <= 0 || !idempotency_key) {
    return { credited: 0, balance: null, error: "INVALID_PARAMS" };
  }
  const delta = Math.round(Number(amount));
  const key = String(idempotency_key);
  // 幂等：重复请求返回原结果
  const { data: dup } = await db.from("points_transactions").select("balance_after,amount").eq("idempotency_key", key).limit(1);
  if (dup?.length) return { credited: 0, balance: dup[0].balance_after, duplicated: true };

  const { data: accs } = await db.from("points_accounts").select("id,balance,version").eq("family_id", family_id).limit(1);
  let account = accs?.[0];
  if (!account) {
    const { data: ins, error } = await db.from("points_accounts")
      .insert({ family_id, balance: 0, version: 0, status: "active", created_at: now(), updated_at: now() })
      .select("id,balance,version");
    if (error) return { credited: 0, balance: null, error: error.message };
    account = ins?.[0];
  }
  if (!account) return { credited: 0, balance: null, error: "ACCOUNT_FAILED" };
  const balance = (account.balance || 0) + delta;
  await db.from("points_accounts")
    .update({ balance, version: (account.version || 0) + 1, updated_at: now() })
    .eq("id", account.id);
  const { error: txErr } = await db.from("points_transactions").insert({
    family_id, account_id: account.id, type: "credit", amount: delta, balance_after: balance,
    source, ref_type, ref_id, idempotency_key: key, remark, created_at: now()
  });
  if (txErr) return { credited: 0, balance, error: txErr.message };
  return { credited: delta, balance };
}

// 首次创建家庭 +100（每个家庭一次）
async function awardBootstrap(family_id) {
  return creditPoints({
    family_id, amount: 100, source: "register", ref_type: "family", ref_id: family_id,
    idempotency_key: `bootstrap:${family_id}`, remark: "首次注册并创建家庭"
  });
}

// 邀请家人加入并审批通过 +100（每个被邀请 openid 仅一次）
async function awardInviteMember(family_id, inviter_openid, invitee_openid) {
  if (!invitee_openid || invitee_openid === inviter_openid) return { credited: 0, balance: null };
  const { data: exist } = await db.from("invite_relations").select("id").eq("invitee_openid", invitee_openid).limit(1);
  if (exist?.length) return { credited: 0, balance: null, duplicated: true };
  const { error } = await db.from("invite_relations").insert({
    family_id, inviter_family_id: family_id, inviter_openid, invitee_openid,
    relation_type: "member", status: "rewarded", reward_amount: 100, rewarded_at: now()
  });
  if (error) return { credited: 0, balance: null, error: error.message };
  return creditPoints({
    family_id, amount: 100, source: "invite", ref_type: "member", ref_id: invitee_openid,
    idempotency_key: `invite_member:${invitee_openid}`, remark: "邀请家人加入"
  });
}

// 推荐非家人注册并创建新家庭：邀请方与被邀请方各 +100
async function awardInviteNewUser(inviter_family_id, inviter_openid, invitee_openid, invitee_family_id) {
  if (!invitee_openid || invitee_openid === inviter_openid) return { credited: 0 };
  const { data: exist } = await db.from("invite_relations").select("id").eq("invitee_openid", invitee_openid).limit(1);
  if (exist?.length) return { credited: 0, duplicated: true };
  await db.from("invite_relations").insert({
    family_id: invitee_family_id, inviter_family_id, inviter_openid, invitee_openid,
    invitee_family_id, relation_type: "register", status: "rewarded", reward_amount: 200, rewarded_at: now()
  }).then(() => {}, () => {});
  const a = await creditPoints({
    family_id: inviter_family_id, amount: 100, source: "invite", ref_type: "register", ref_id: invitee_openid,
    idempotency_key: `invite_register:${invitee_openid}:inviter`, remark: "推荐新用户注册"
  });
  const b = await creditPoints({
    family_id: invitee_family_id, amount: 100, source: "register", ref_type: "register", ref_id: invitee_openid,
    idempotency_key: `invite_register:${invitee_openid}:invitee`, remark: "受邀注册并创建家庭"
  });
  return { inviter: a, invitee: b };
}

// 登录 +10，按自然日计数，同一日内最多 20 次（上限 200 分）
async function awardLogin(family_id, openid) {
  const day = localDay();
  const { data: today } = await db.from("points_transactions")
    .select("id").eq("family_id", family_id).eq("source", "login")
    .eq("ref_id", openid).gte("created_at", day + "T00:00:00").limit(25);
  const count = (today || []).length;
  if (count >= 20) return { credited: 0, balance: null, capped: true };
  return creditPoints({
    family_id, amount: 10, source: "login", ref_type: "openid", ref_id: openid,
    idempotency_key: `login:${openid}:${day}:${count + 1}`, remark: "登录奖励"
  });
}

async function getSummary(family_id) {
  const [{ data: accs }, { data: txns }, { data: invites }] = await Promise.all([
    db.from("points_accounts").select("balance,version,status").eq("family_id", family_id).limit(1),
    db.from("points_transactions").select("id,type,amount,balance_after,source,remark,created_at")
      .eq("family_id", family_id).order("created_at", { ascending: false }).limit(200),
    db.from("invite_relations").select("id,relation_type,status,reward_amount,created_at")
      .eq("inviter_family_id", family_id)
  ]);
  const month = localDay().slice(0, 7);
  const month_earned = (txns || []).filter((t) => t.created_at && String(t.created_at).slice(0, 7) === month)
    .reduce((s, t) => s + Math.abs(t.amount || 0), 0);
  return {
    balance: accs?.[0]?.balance ?? 0,
    month_earned,
    invited_count: (invites || []).filter((i) => i.status === "rewarded").length,
    transactions: txns || []
  };
}

export { creditPoints, awardBootstrap, awardInviteMember, awardInviteNewUser, awardLogin, getSummary };
