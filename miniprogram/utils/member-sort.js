// 家庭成员展示排序（稳定排序，同组保持接口原顺序）
// 档案页：当前登录用户放最前
// 家庭页：管理员放最前，其余按「老人 → 夫妻 → 小孩子」排列
function aliasText(m) {
  const a = m && m.alias;
  if (Array.isArray(a)) return a.join("");
  return String(a || "");
}

// 0 老人 / 1 夫妻 / 2 小孩子 / 3 未识别（置后）
function generationRank(m) {
  if (!m) return 3;
  const rel = String(m.relation || (m.profile && m.profile.relation) || "");
  const text = rel + " " + aliasText(m);
  const age = Number(m.age);
  if (/爷爷|奶奶|外公|外婆|姥爷|姥姥|太爷|太奶|老人|长辈|公公|婆婆|岳父|岳母|叔|伯|姑|姨|舅/.test(text)) return 0;
  if (/小孩|孩子|儿子|女儿|闺女|宝宝|宝贝|孙子|孙女|外孙|小朋友|儿童|学生|丫头|小子/.test(text)) return 2;
  if (/老公|老婆|丈夫|妻子|爱人|配偶|夫妻|爸爸|妈妈|父亲|母亲/.test(text)) return 1;
  if (Number.isFinite(age) && age >= 60) return 0;
  if (Number.isFinite(age) && age < 18) return 2;
  if (Number.isFinite(age) && age > 0) return 1;
  return 3;
}

function sortProfileMembers(members) {
  return (members || [])
    .map((m, i) => ({ m, i, me: m && m.is_me ? 0 : 1 }))
    .sort((a, b) => a.me - b.me || a.i - b.i)
    .map((x) => x.m);
}

function sortFamilyMembers(members) {
  return (members || [])
    .map((m, i) => ({
      m,
      i,
      admin: m && (m.role === "owner" || m.role === "admin") ? 0 : 1,
      rank: generationRank(m)
    }))
    .sort((a, b) => a.admin - b.admin || a.rank - b.rank || a.i - b.i)
    .map((x) => x.m);
}

module.exports = { generationRank, sortProfileMembers, sortFamilyMembers };
