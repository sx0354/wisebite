// 首页问候语：按当前时间 + 节日 / 二十四节气 生成老用户标题
// 规则（2026-12-23）：早上好 / 上午好 / 中午好 / 下午好 / 晚上好；
// 当天为节日或节气时优先显示「今天{节日/节气名称}」。
const SOLAR_TERMS = [
  "小寒", "大寒", "立春", "雨水", "惊蛰", "春分", "清明", "谷雨",
  "立夏", "小满", "芒种", "夏至", "小暑", "大暑", "立秋", "处暑",
  "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至"
];
// 二十四节气分钟偏移（1900 年起算的通用算法，2026-2027 已核对）
const S_TERM_INFO = [
  0, 21208, 42467, 63836, 85337, 107014, 128867, 150921,
  173149, 195551, 218072, 240693, 263343, 285989, 308563, 331033,
  353350, 375494, 397447, 419210, 440795, 462224, 483532, 504758
];

// 公历固定节日
const SOLAR_FESTIVALS = {
  "01-01": "元旦",
  "05-01": "劳动节",
  "10-01": "国庆节"
};
// 农历节日（2026-2027 公历日期，后续年度可继续补充）
const LUNAR_FESTIVALS = {
  "2026-01-26": "腊八节",
  "2026-02-16": "除夕",
  "2026-02-17": "春节",
  "2026-03-03": "元宵节",
  "2026-06-19": "端午节",
  "2026-08-19": "七夕",
  "2026-09-25": "中秋节",
  "2026-10-18": "重阳节",
  "2027-01-15": "腊八节",
  "2027-02-05": "除夕",
  "2027-02-06": "春节",
  "2027-02-20": "元宵节",
  "2027-06-09": "端午节",
  "2027-08-08": "七夕",
  "2027-09-15": "中秋节",
  "2027-10-08": "重阳节"
};

function pad(n) { return n < 10 ? "0" + n : "" + n; }

function termDay(year, index) {
  const d = new Date((31556925974.7 * (year - 1900) + S_TERM_INFO[index] * 60000) + Date.UTC(1900, 0, 6, 2, 5));
  return d.getUTCDate();
}

// 返回节日/节气名称（无则返回空字符串）
function festivalOf(date) {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const md = pad(m) + "-" + pad(d);
  const ymd = y + "-" + md;
  if (LUNAR_FESTIVALS[ymd]) return LUNAR_FESTIVALS[ymd];
  if (SOLAR_FESTIVALS[md]) return SOLAR_FESTIVALS[md];
  const i1 = (m - 1) * 2;
  if (d === termDay(y, i1)) return SOLAR_TERMS[i1];
  if (d === termDay(y, i1 + 1)) return SOLAR_TERMS[i1 + 1];
  return "";
}

// 时段问候
function timeGreeting(date) {
  const h = date.getHours();
  if (h >= 5 && h < 9) return "早上好";
  if (h >= 9 && h < 12) return "上午好";
  if (h >= 12 && h < 14) return "中午好";
  if (h >= 14 && h < 18) return "下午好";
  return "晚上好";
}

// 首页老用户标题：{问候或今天节日}，我是您的专属饮食助理！健康饮食交给我！
function oldUserGreeting(date) {
  const now = date || new Date();
  const fest = festivalOf(now);
  const hello = fest ? "今天" + fest : timeGreeting(now);
  return hello + "，我是您的专属饮食助理！健康饮食交给我！";
}

module.exports = { oldUserGreeting, festivalOf, timeGreeting };
