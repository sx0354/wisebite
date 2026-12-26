// 记录与查询：所有历史查询都在本页直接展示，不跳转对话页；支持查询系统内所有记录（成员/档案/指标/菜谱/提醒/计划/积分/家庭/设置）
// 身体指标支持三种录入：手写输入（血压：高压/低压/脉搏）、语音记录（识别并提取指标，确认后入档）、测量图拍照（拍照后确认读数入档）
const api = require("../../../utils/api.js");
const voice = require("../../../utils/voice.js");
const MEALS = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "加餐", 早餐: "早餐", 午餐: "午餐", 晚餐: "晚餐", 加餐: "加餐" };
const METRIC_LABEL = { blood_pressure: "血压", blood_pressure_dia: "舒张压", pulse: "脉搏", blood_glucose: "血糖", weight: "体重", oxygen: "血氧", temperature: "体温" };
const METRIC_UNIT = { blood_pressure: "mmHg", blood_glucose: "mmol/L", weight: "kg", oxygen: "%", temperature: "℃", pulse: "次/分" };
const VITAL_METRICS = [
  { re: /血压/, metric: "blood_pressure", label: "血压", unitText: "" },
  { re: /血糖/, metric: "blood_glucose", label: "血糖", unitText: "mmol/L" },
  { re: /体重/, metric: "weight", label: "体重", unitText: "kg" },
  { re: /血氧|氧饱和/, metric: "oxygen", label: "血氧", unitText: "%" },
  { re: /体温/, metric: "temperature", label: "体温", unitText: "℃" }
];
const UNIT_TEXT = { blood_glucose: "mmol/L", weight: "kg", oxygen: "%", temperature: "℃" };
// 对话记录示例值（无记录时引导用户直接对话输入）
const EXAMPLE_TEXT = { blood_glucose: "5.6", weight: "68.5", oxygen: "98", temperature: "36.5" };
// 默认查询提示（没有查询记录时显示 3 条；查询过则把上次查询放最下面，总数不超过 3 条）
const DEFAULT_TAGS = ["过去一周的菜谱", "最近检查记录", "最近提醒"];
const HISTORY_KEY = "recordQueryHistory";
const RECENT_DAYS = 5;
const pad2 = (n) => String(n).padStart(2, "0");
const monthStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
// 本地设备时间（北京时间）
const fmtDay = (iso) => {
  if (/^\d{4}-\d{2}-\d{2}/.test(String(iso || ""))) return String(iso).slice(5, 10);
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso || "");
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
const fmtTime = (iso) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso || "");
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
// 中文数字转阿拉伯数字（语音识别常返回「一百二十八」）
function cnToNum(str) {
  if (/^\d+$/.test(str)) return Number(str);
  const digits = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  let total = 0, section = 0, num = 0;
  for (const ch of str) {
    if (ch in digits) { num = digits[ch]; }
    else if (ch === "十") { section += (num || 1) * 10; num = 0; }
    else if (ch === "百") { section += (num || 1) * 100; num = 0; }
    else if (ch === "千") { section += (num || 1) * 1000; num = 0; }
    else return NaN;
  }
  total += section + num;
  return total || NaN;
}
function normalizeSpeechText(text) {
  return String(text || "").replace(/[零一二两三四五六七八九十百千]+/g, (m) => {
    const n = cnToNum(m);
    return Number.isFinite(n) ? String(n) : m;
  });
}
// 从语音文本提取指标：血压取高压/低压/脉搏，其它取单个数值
function parseVitalSpeech(text, metric) {
  const t = normalizeSpeechText(text).replace(/[，,。.、；;：:\s]/g, " ");
  if (metric === "blood_pressure") {
    const pick = (re) => { const m = t.match(re); return m ? Number(m[1]) : null; };
    let sys = pick(/(?:高压|收缩压)[^\d]{0,4}(\d{2,3})/);
    let dia = pick(/(?:低压|舒张压)[^\d]{0,4}(\d{2,3})/);
    let pulse = pick(/(?:脉搏|心率|心跳)[^\d]{0,4}(\d{2,3})/);
    if (sys === null || dia === null) {
      const pair = t.match(/(\d{2,3})\s*[\/／]\s*(\d{2,3})/);
      if (pair) { sys = sys !== null ? sys : Number(pair[1]); dia = dia !== null ? dia : Number(pair[2]); }
    }
    if (sys === null || dia === null) {
      const nums = (t.match(/\d{2,3}/g) || []).map(Number);
      if (sys === null && nums.length) sys = nums[0];
      if (dia === null && nums.length > 1) dia = nums[1];
      if (pulse === null && nums.length > 2) pulse = nums[2];
    }
    if (sys === null && dia === null) return null;
    return { sys, dia, pulse };
  }
  const m = t.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  return { value: m[1] };
}

const STAT_ORDER = ["blood_pressure", "blood_glucose", "weight", "oxygen", "temperature"];
const STAT_LABEL = { blood_pressure: "血压", blood_glucose: "血糖", weight: "体重", oxygen: "血氧", temperature: "体温" };
const UNIT_FALLBACK = { blood_pressure: "mmHg", blood_glucose: "mmol/L", weight: "kg", oxygen: "%", temperature: "℃" };

// 解析测量时间：不带时区的字符串按本地时间原样解析，带 Z/偏移的交给 Date
function parseTimeMs(iso) {
  const s = String(iso || "");
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?(\.\d+)?$/.test(s)) {
    const [d, t] = s.split(/[ T]/);
    const [Y, M, D] = d.split("-").map(Number);
    const [h, mi, se] = t.split(":").map(Number);
    return new Date(Y, M - 1, D, h, mi, se || 0).getTime();
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : 0;
}
// 行内时间：YYYY/MM/DD HH:mm:ss（与原型一致）
function fmtFullTime(ms) {
  const d = new Date(ms);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}
function fmtNum10(v) {
  const x = Number(v);
  return Number.isFinite(x) ? String(Math.round(x * 10) / 10) : "";
}
function numsOf(arr) {
  return arr.map((v) => (v === null || v === undefined || v === "" ? NaN : Number(v))).filter((x) => Number.isFinite(x));
}
function minMax(arr) {
  let min = null, max = null;
  for (const v of arr) {
    if (min === null || v < min) min = v;
    if (max === null || v > max) max = v;
  }
  return { min, max };
}
function shortTime(ms) {
  const d = new Date(ms);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
// 行内值：血压 = 高压 / 低压 / 脉搏；其它指标 = 数值 + 单位
function rowValueText(rec) {
  if (rec.metric === "blood_pressure") {
    const parts = [`高压 ${fmtNum10(rec.sys)}`];
    if (rec.dia !== null && rec.dia !== undefined && Number.isFinite(Number(rec.dia))) parts.push(`低压 ${fmtNum10(rec.dia)}`);
    if (rec.pulse !== null && rec.pulse !== undefined && Number.isFinite(Number(rec.pulse))) parts.push(`脉搏 ${fmtNum10(rec.pulse)}`);
    return parts.join(" ");
  }
  const unit = rec.unit || UNIT_FALLBACK[rec.metric] || "";
  return `${fmtNum10(rec.value)} ${unit}`.trim();
}
// 统一输出行：指标类（绿）+ 日期时间（灰）+ 值（黑粗），一行能放下
function toVitalRow(rec) {
  const timeText = fmtFullTime(rec.time);
  return {
    key: rec.key, id: rec.key, metric: rec.metric, label: rec.label,
    time_text: timeText, value_text: rowValueText(rec),
    measured_at: rec.measured_at, measured_at_text: timeText,
    systolic: rec.sys, diastolic: rec.dia, pulse: rec.pulse, value: rec.value
  };
}
function groupByStat(recs) {
  const g = {};
  for (const r of recs) {
    if (!STAT_LABEL[r.metric]) continue;
    (g[r.metric] = g[r.metric] || []).push(r);
  }
  return g;
}
// 动态统计块：每个查到的指标分类一个「N 血压记录 / N 血糖记录」，最后「指标种类」= 分类数
function buildStatList(groups) {
  const list = [];
  for (const m of STAT_ORDER) {
    const n = (groups[m] || []).length;
    if (n) list.push({ num: n, label: `${STAT_LABEL[m]}记录` });
  }
  if (list.length) list.push({ num: list.length, label: "指标种类" });
  return list;
}
function bpLatestText(r) {
  const parts = [`高压 ${fmtNum10(r.sys)}`];
  if (r.dia !== null && r.dia !== undefined) parts.push(`低压 ${fmtNum10(r.dia)}`);
  if (r.pulse !== null && r.pulse !== undefined) parts.push(`脉搏 ${fmtNum10(r.pulse)}`);
  return parts.join("、");
}
// 单类指标小结片段：包含查到条数、最近一次、最高/最低与范围判断
function metricSegment(metric, list, withCount) {
  const latest = list[0];
  const label = STAT_LABEL[metric] || METRIC_LABEL[metric] || metric;
  const sep = withCount ? "；" : "，";
  if (metric === "blood_pressure") {
    const sv = numsOf(list.map((r) => r.sys));
    const dv = numsOf(list.map((r) => r.dia));
    const s = minMax(sv), d = minMax(dv);
    const high = (s.max !== null && s.max >= 140) || (d.max !== null && d.max >= 90);
    const low = (s.min !== null && s.min < 90) || (d.min !== null && d.min < 60);
    const urgent = (s.max !== null && s.max >= 180) || (d.max !== null && d.max >= 120) || (s.min !== null && s.min < 80) || (d.min !== null && d.min < 50);
    const ext = [];
    if (s.max !== null) ext.push(`最高高压 ${fmtNum10(s.max)}`);
    if (d.max !== null) ext.push(`最高低压 ${fmtNum10(d.max)}`);
    let seg = withCount
      ? `共查到 ${list.length} 条血压记录：最近一次（${shortTime(latest.time)}）${bpLatestText(latest)}`
      : `血压 ${list.length} 条，最近一次${bpLatestText(latest)}`;
    if (list.length > 1 && ext.length) seg += (withCount ? "；多次测量" : "，") + ext.join("、");
    if (high) seg += "，高于常见参考上限 140/90 mmHg，整体偏高";
    else if (low) seg += "，低于常见参考下限 90/60 mmHg，整体偏低";
    else seg += "，在常见参考范围内";
    return { seg, abnormal: high || low, urgent, note: "" };
  }
  if (metric === "blood_glucose") {
    const mm = minMax(numsOf(list.map((r) => r.value)));
    const latestTxt = `${fmtNum10(latest.value)} mmol/L`;
    let seg = withCount
      ? `共查到 ${list.length} 条血糖记录：最近一次（${shortTime(latest.time)}）${latestTxt}`
      : `血糖 ${list.length} 条，最近一次 ${latestTxt}`;
    if (list.length > 1 && mm.max !== null) seg += sep + `最高 ${fmtNum10(mm.max)}、最低 ${fmtNum10(mm.min)} mmol/L`;
    const high = mm.max !== null && mm.max > 7.8;
    const low = mm.min !== null && mm.min < 3.9;
    if (high && low) seg += "，最高高于 7.8、最低低于 3.9 mmol/L，需注意";
    else if (high) seg += "，最高高于餐后常见参考上限 7.8 mmol/L，偏高";
    else if (low) seg += "，最低低于 3.9 mmol/L，偏低";
    else seg += "，在常见参考范围内";
    return { seg, abnormal: high || low, urgent: mm.min !== null && mm.min < 3.0, note: "血糖需结合空腹或餐后状态判断" };
  }
  if (metric === "weight") {
    const mm = minMax(numsOf(list.map((r) => r.value)));
    const latestTxt = `${fmtNum10(latest.value)} kg`;
    let seg = withCount
      ? `共查到 ${list.length} 条体重记录：最近一次（${shortTime(latest.time)}）${latestTxt}`
      : `体重 ${list.length} 条，最近一次 ${latestTxt}`;
    if (list.length > 1 && mm.max !== null) seg += sep + `最高 ${fmtNum10(mm.max)}、最低 ${fmtNum10(mm.min)} kg`;
    return { seg, abnormal: false, urgent: false, note: "" };
  }
  if (metric === "oxygen") {
    const mm = minMax(numsOf(list.map((r) => r.value)));
    let seg = withCount
      ? `共查到 ${list.length} 条血氧记录：最近一次（${shortTime(latest.time)}）${fmtNum10(latest.value)}%`
      : `血氧 ${list.length} 条，最近一次 ${fmtNum10(latest.value)}%`;
    if (list.length > 1 && mm.min !== null) seg += sep + `最高 ${fmtNum10(mm.max)}%、最低 ${fmtNum10(mm.min)}%`;
    const low = mm.min !== null && mm.min < 95;
    if (mm.min !== null && mm.min < 90) seg += "，最低低于 90%，明显偏低";
    else if (low) seg += "，最低低于 95%，偏低";
    else seg += "，在常见参考范围（95%–100%）内";
    return { seg, abnormal: low, urgent: mm.min !== null && mm.min < 90, note: "" };
  }
  if (metric === "temperature") {
    const mm = minMax(numsOf(list.map((r) => r.value)));
    let seg = withCount
      ? `共查到 ${list.length} 条体温记录：最近一次（${shortTime(latest.time)}）${fmtNum10(latest.value)} ℃`
      : `体温 ${list.length} 条，最近一次 ${fmtNum10(latest.value)} ℃`;
    if (list.length > 1 && mm.max !== null) seg += sep + `最高 ${fmtNum10(mm.max)} ℃、最低 ${fmtNum10(mm.min)} ℃`;
    const high = mm.max !== null && mm.max > 37.3;
    const low = mm.min !== null && mm.min < 36;
    if (mm.max !== null && mm.max >= 38.5) seg += `，最高达 ${fmtNum10(mm.max)} ℃，发热`;
    else if (high) seg += "，最高高于 37.3 ℃，偏高";
    else if (low) seg += "，最低低于 36 ℃，偏低";
    else seg += "，在常见参考范围（36–37.3 ℃）内";
    return { seg, abnormal: high || low, urgent: (mm.max !== null && mm.max >= 39.5) || (mm.min !== null && mm.min < 35), note: "" };
  }
  // 其它指标兜底
  const unit = latest.unit || UNIT_FALLBACK[metric] || "";
  const head = withCount
    ? `共查到 ${list.length} 条${label}记录：最近一次（${shortTime(latest.time)}）`
    : `${label} ${list.length} 条，最近一次 `;
  return { seg: head + `${fmtNum10(latest.value)} ${unit}`.trim(), abnormal: false, urgent: false, note: "" };
}
// 单指标查询的结论小结（仅保留前半部分总结）
function buildSingleSummary(metric, recs) {
  const seg = metricSegment(metric, recs, true);
  return seg.seg + "。";
}
// 「最近检查」等多指标查询的结论小结：每个查到的分类给出条数与最高值
function buildRecentSummary(recs) {
  const groups = groupByStat(recs);
  const present = STAT_ORDER.filter((m) => (groups[m] || []).length);
  if (!present.length) return "";
  const segs = present.map((m) => metricSegment(m, groups[m], false));
  const total = present.reduce((n, m) => n + groups[m].length, 0);
  return `共查到 ${total} 条检查记录，包含 ${present.length} 类指标：` + segs.map((s) => s.seg).join("；") + "。";
}

Page({
  data: {
    items: [], loading: true, query: "",
    quickTags: DEFAULT_TAGS.slice(),
    active: "", // "" | body | menus | vitals | recent | reminders | plans | family | points | settings | unknown
    bodyLoading: false, bodyMembers: [],
    menuTitle: "", menuLoading: false, menuItems: [], menuWhen: "past7",
    vitalLoading: false, vitalMetric: "", vitalLabel: "", vitalUnit: "", vitalIsBP: false, vitalItems: [], vitalCount: 0, vitalMemberCount: 0, vitalExample: "", vitalSummary: "", vitalStatList: [],
    recentLoading: false, recentItems: [], recentEmptyTip: "", recentDays: RECENT_DAYS, recentSummary: "", recentStatList: [],
    reminderLoading: false, reminderTitle: "", reminderItems: [],
    planLoading: false, planItems: [],
    familyInfo: null, pointsInfo: null, settingsInfo: null,
    unknown: false,
    voiceState: "idle", // idle | recording
    dlg: { show: false, metric: "", label: "", isBP: false, unitText: "", sys: "", dia: "", pulse: "", value: "", photo: "", hint: "", source: "" }
  },

  onLoad() { this.buildTags(); },
  onHide() { this.stopVoice(); },
  onUnload() { this.stopVoice(); },

  // 提示语：无查询记录 → 默认 3 条；查询过 → 上次查询放最下面，总数不超过 3 条
  buildTags() {
    let hist = wx.getStorageSync(HISTORY_KEY);
    if (!Array.isArray(hist)) hist = [];
    hist = hist.filter(Boolean);
    const last = hist[0] || "";
    let tags;
    if (last) {
      tags = DEFAULT_TAGS.filter((t) => t !== last).slice(0, 2);
      tags.push(last);
    } else {
      tags = DEFAULT_TAGS.slice();
    }
    this.setData({ quickTags: tags.slice(0, 3) });
  },
  saveHistory(q) {
    let hist = wx.getStorageSync(HISTORY_KEY);
    if (!Array.isArray(hist)) hist = [];
    hist = [q].concat(hist.filter((x) => x !== q)).slice(0, 8);
    wx.setStorageSync(HISTORY_KEY, hist);
    this.buildTags();
  },

  // 停止正在进行的语音识别
  stopVoice() {
    if (this.data.voiceState === "recording") {
      this._voiceCancelled = true;
      voice.stopRecording();
      this.setData({ voiceState: "idle" });
    }
  },

  async onShow() {
    if (typeof this.getTabBar === "function" && this.getTabBar()) this.getTabBar().setData({ selected: 1 });
    this.buildTags();
    try { const r = await api.get("/v1/followups"); this.setData({ items: r.items || [], loading: false }); }
    catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
    // 从首页「查下我过去一周的菜谱」进入：自动完成一周菜谱查询
    if (wx.getStorageSync("recordAutoQuery")) {
      wx.removeStorageSync("recordAutoQuery");
      this.setData({ query: "过去一周的菜谱" });
      this.submitQuery("过去一周的菜谱");
    } else if (this.data.active === "vitals" && this.data.vitalMetric) {
      // 返回记录页时刷新当前查看的指标（对话里说过「记一下血压…」后回来即可看到）
      this.loadVitals(this.data.vitalMetric, this.data.vitalLabel, true);
    } else if (this.data.active === "recent") {
      this.loadRecentVitals(RECENT_DAYS, true);
    }
  },

  onQueryInput(e) { this.setData({ query: e.detail.value }); },
  onTag(e) { this.setData({ query: e.currentTarget.dataset.q || "" }); this.submitQuery(e.currentTarget.dataset.q); },
  onQuery() { this.submitQuery(this.data.query); },
  noop() {},

  resetResult() {
    this.setData({
      active: "", bodyMembers: [], menuItems: [], menuTitle: "",
      vitalItems: [], vitalMetric: "", vitalLabel: "", vitalUnit: "", vitalIsBP: false, vitalExample: "", vitalSummary: "", vitalStatList: [],
      recentItems: [], recentEmptyTip: "", recentSummary: "", recentStatList: [], reminderItems: [], reminderTitle: "",
      planItems: [], familyInfo: null, pointsInfo: null, settingsInfo: null, unknown: false,
      bodyLoading: false, menuLoading: false, vitalLoading: false, recentLoading: false, reminderLoading: false, planLoading: false
    });
  },

  // 统一查询入口：覆盖系统内所有可查询数据（档案/成员/指标/检查/菜谱/提醒/计划/积分/家庭/设置）
  submitQuery(q) {
    const text = (q || "").trim();
    if (!text) { wx.showToast({ title: "请输入查询内容", icon: "none" }); return; }
    this.setData({ query: text });
    this.resetResult();
    this.saveHistory(text);

    const recent = /最近|近\s*5\s*天|近五天|这\s*5\s*天|五天/.test(text);

    // 1) 家庭 ID / 邀请码
    if (/家庭\s*id|家庭码|家庭编号|邀请码|邀请二维码|qr/i.test(text)) { this.loadFamilyOverview(); return; }
    // 2) 提醒 / 闹钟
    if (/提醒|闹钟/.test(text)) { this.loadReminders(recent ? RECENT_DAYS : 0); return; }
    // 3) 健康计划
    if (/计划|打卡|坚持|完成率|里程碑/.test(text)) { this.loadPlans(); return; }
    // 4) 积分
    if (/积分/.test(text)) { this.loadPoints(); return; }
    // 5) 推送 / 设置 / 隐私
    if (/设置|推送|订阅|隐私|可见/.test(text)) { this.loadSettings(); return; }
    // 6) 最近检查/测量记录（5 天内全部指标）
    if (/(最近|近\s*5\s*天|近五天).*(检查|测量|体检|指标|记录)|(检查|测量|体检).*记录/.test(text)) {
      this.loadRecentVitals(RECENT_DAYS);
      return;
    }
    // 7) 家庭成员与档案（含「档案里我的家庭成员有几名」「我记录了哪些身体信息」「过敏」等）
    if (/身体信息|身体档案|记录了哪些|哪些信息|身体记录|家庭成员|成员|几口人|几个人|几名|几位|家里有|家人|家庭档案|我的档案|档案|过敏|疾病|慢性病|用药|禁忌|目标|谁/.test(text)) {
      this.loadBodyInfo();
      return;
    }
    // 8) 菜谱类：上月 / 本月 / 近 7 天（均在下方直接展示）
    const now = new Date();
    if (/上月|上个月/.test(text)) {
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      this.loadMenus({ month: monthStr(prev) }, `上月（${prev.getMonth() + 1} 月）菜谱`);
      return;
    }
    if (/本月|这个月/.test(text)) {
      this.loadMenus({ month: monthStr(now) }, `本月（${now.getMonth() + 1} 月）菜谱`);
      return;
    }
    if (/一周|近\s*7\s*天|过去\s*7\s*天|这周|本周|菜谱|菜单|吃了什么|吃过什么|吃啥了/.test(text)) {
      this.loadMenus({ days: 7 }, "过去一周的菜谱（近 7 天）");
      return;
    }
    // 9) 身体指标类：血压 / 血糖 / 体重 / 血氧 / 体温
    const vital = VITAL_METRICS.find((v) => v.re.test(text));
    if (vital) {
      this.loadVitals(vital.metric, vital.label);
      return;
    }
    // 10) 其它：不跳对话页，直接提示可查询范围
    this.setData({ active: "unknown", unknown: true });
  },

  // 直接读取家庭档案，列出成员数量与每位成员已记录的身体信息与硬约束
  async loadBodyInfo() {
    this.setData({ active: "body", bodyLoading: true, bodyMembers: [] });
    try {
      const r = await api.get("/v1/profile/family");
      const nowYear = new Date().getFullYear();
      const items = r.rules?.hard_check_items || [];
      const list = (r.members || []).map((m) => {
        const h = Number(m.height_cm), w = Number(m.weight_kg);
        const hard = items
          .filter((it) => !it.member_id || it.member_id === m.id)
          .map((it) => it.fact_key || it.check_code)
          .filter(Boolean);
        return {
          id: m.id,
          alias: m.alias || "成员",
          role: m.role || "member",
          role_label: m.role === "owner" || m.role === "admin" ? "家庭管理员" : "家庭成员",
          relation: m.profile?.relation || "",
          gender: m.gender && m.gender !== "unknown" ? m.gender : "未填",
          age: m.birth_year ? String(Math.max(1, nowYear - Number(m.birth_year))) + " 岁" : "未填",
          height: h > 0 ? String(m.height_cm) + " cm" : "未填",
          weight: w > 0 ? String(m.weight_kg) + " kg" : "未填",
          bmi: (h > 0 && w > 0) ? (w / ((h / 100) * (h / 100))).toFixed(1) : "未填",
          native_place: m.native_place || "未填",
          staple_pref: m.staple_pref || "未填",
          residence_city: m.residence_city || "未填",
          goal: m.profile?.goal || "未填",
          hard: hard.length ? hard : ["无"],
          hard_text: hard.length ? hard.join("、") : "无"
        };
      });
      this.setData({ bodyMembers: list, bodyLoading: false });
    } catch (e) {
      this.setData({ bodyLoading: false, bodyMembers: [] });
      wx.showToast({ title: e.message || "加载失败，请重试", icon: "none" });
    }
  },

  // 菜谱记录：days=N 或 month=YYYY-MM
  async loadMenus(params, title) {
    this.setData({ active: "menus", menuTitle: title, menuLoading: true, menuItems: [] });
    try {
      const r = await api.get("/v1/menus", params);
      const list = (r.items || []).map((it) => {
        const dishes = Array.isArray(it.dishes) ? it.dishes : [];
        const names = dishes.map((d) => d.name || d.dish_name || "").filter(Boolean).join("、");
        const ns = it.nutrition_summary || {};
        const kcal = ns.kcal || ns.energy_kcal || ns.total_kcal || "";
        return {
          rec_id: it.rec_id || it.id,
          served_date: it.served_date || "",
          meal: MEALS[it.meal_type] || it.meal_type || "餐次",
          dishNames: names || "暂无菜品明细",
          explanation: ns.explanation || it.explanation || "",
          kcal: kcal ? Math.round(Number(kcal)) : ""
        };
      });
      this.setData({ menuItems: list, menuLoading: false });
    } catch (e) {
      this.setData({ menuLoading: false });
      wx.showToast({ title: e.message || "查询失败，请重试", icon: "none" });
    }
  },

  // 身体指标记录：只查本人（self=1），无记录时展示对应记录入口
  async loadVitals(metric, label, keepList = false) {
    const unitText = UNIT_TEXT[metric] || "";
    this.setData({
      active: "vitals", vitalMetric: metric, vitalLabel: label, vitalUnit: unitText,
      vitalIsBP: metric === "blood_pressure", vitalExample: EXAMPLE_TEXT[metric] || "", vitalLoading: true
    });
    if (!keepList) this.setData({ vitalItems: [], vitalCount: 0, vitalMemberCount: 0, vitalSummary: "", vitalStatList: [] });
    try {
      const r = await api.get("/v1/measurements", { metric, self: 1 });
      const raw = r.items || [];
      const recs = raw.map((it) => {
        const time = parseTimeMs(it.measured_at);
        if (it.metric === "blood_pressure") {
          const sys = it.systolic !== undefined && it.systolic !== null ? Number(it.systolic) : Number(it.value);
          return {
            key: String(it.id || `${it.measured_at}_bp`), metric: "blood_pressure", label: "血压", time,
            sys, dia: it.diastolic !== null && it.diastolic !== undefined ? Number(it.diastolic) : null,
            pulse: it.pulse !== null && it.pulse !== undefined ? Number(it.pulse) : null,
            measured_at: it.measured_at
          };
        }
        return {
          key: String(it.id || `${it.measured_at}_${it.metric}`), metric: it.metric,
          label: METRIC_LABEL[it.metric] || label, time, value: Number(it.value),
          unit: it.unit || UNIT_TEXT[it.metric] || "", measured_at: it.measured_at
        };
      }).sort((a, b) => b.time - a.time);
      const groups = groupByStat(recs);
      this.setData({
        vitalItems: recs.map(toVitalRow), vitalLoading: false,
        vitalCount: recs.length,
        vitalMemberCount: raw.length ? 1 : 0,
        vitalSummary: recs.length ? buildSingleSummary(metric, recs) : "",
        vitalStatList: buildStatList(groups)
      });
    } catch (e) {
      this.setData({ vitalLoading: false });
      wx.showToast({ title: e.message || "查询失败，请重试", icon: "none" });
    }
  },

  // 最近 N 天检查记录：只查本人（self=1），合并全部指标（血压合并收缩压/舒张压/脉搏）
  async loadRecentVitals(days = RECENT_DAYS, keepList = false) {
    this.setData({ active: "recent", recentDays: days, recentLoading: true, recentEmptyTip: `最近 ${days} 天没有检查记录` });
    if (!keepList) this.setData({ recentItems: [], recentSummary: "", recentStatList: [] });
    try {
      const r = await api.get("/v1/measurements", { self: 1 });
      const raw = r.items || [];
      const since = Date.now() - days * 86400000;
      const dia = new Map(), pulse = new Map();
      for (const x of raw) {
        const k = `${x.member_id || x.member_alias || ""}|${x.measured_at}`;
        if (x.metric === "blood_pressure_dia") dia.set(k, Number(x.value));
        if (x.metric === "pulse") pulse.set(k, Number(x.value));
      }
      const recs = [];
      for (const x of raw) {
        if (x.metric === "blood_pressure_dia" || x.metric === "pulse") continue;
        const time = parseTimeMs(x.measured_at);
        if (!(time >= since)) continue;
        const k = `${x.member_id || x.member_alias || ""}|${x.measured_at}`;
        if (x.metric === "blood_pressure") {
          recs.push({
            key: String(x.id || `${x.measured_at}_bp`), metric: "blood_pressure", label: "血压", time,
            sys: Number(x.value), dia: dia.has(k) ? dia.get(k) : null, pulse: pulse.has(k) ? pulse.get(k) : null,
            measured_at: x.measured_at
          });
        } else {
          recs.push({
            key: String(x.id || `${x.measured_at}_${x.metric}`), metric: x.metric,
            label: METRIC_LABEL[x.metric] || x.metric, time, value: Number(x.value),
            unit: x.unit || UNIT_TEXT[x.metric] || "", measured_at: x.measured_at
          });
        }
      }
      recs.sort((a, b) => b.time - a.time);
      const groups = groupByStat(recs);
      this.setData({
        recentItems: recs.map(toVitalRow), recentLoading: false,
        recentSummary: buildRecentSummary(recs),
        recentStatList: buildStatList(groups)
      });
    } catch (e) {
      this.setData({ recentLoading: false, recentItems: [], recentSummary: "", recentStatList: [] });
      wx.showToast({ title: e.message || "查询失败，请重试", icon: "none" });
    }
  },

  // 提醒：days=0 全部进行中；days=5 只显示 5 天内到期/临近的提醒
  async loadReminders(days = 0) {
    this.setData({ active: "reminders", reminderLoading: true, reminderItems: [], reminderTitle: days ? `最近 ${days} 天提醒` : "我的提醒" });
    try {
      const r = await api.get("/v1/reminders");
      const nowMs = Date.now();
      const list = (r.items || []).map((x) => {
        const dueMs = Date.parse(x.next_due_at);
        const cycleMap = { daily: "每天", weekly: "每周", monthly: "每月", quarterly: "每季", once: "单次", custom_days: "自定义" };
        const typeMap = { blood_pressure: "量血压", blood_glucose: "测血糖", weight: "称体重", medication: "服药", water: "喝水", diet_log: "记饮食", followup: "复诊" };
        return {
          id: x.id,
          title: x.title || typeMap[x.task_type] || x.task_type || "提醒",
          who: x.member_alias || "成员",
          cycle_text: `${cycleMap[x.cycle] || x.cycle || "每天"} ${(x.time_points || []).join("、")}`,
          due_text: x.next_due_at ? `${fmtDay(x.next_due_at)} ${fmtTime(x.next_due_at)}` : "",
          due_ms: isNaN(dueMs) ? 0 : dueMs,
          status: x.status,
          status_label: x.status === "paused" ? "已暂停" : "进行中"
        };
      }).filter((x) => !days || Math.abs(x.due_ms - nowMs) <= days * 86400000);
      list.sort((a, b) => a.due_ms - b.due_ms);
      this.setData({ reminderItems: list, reminderLoading: false });
    } catch (e) {
      this.setData({ reminderLoading: false });
      wx.showToast({ title: e.message || "查询失败，请重试", icon: "none" });
    }
  },

  // 健康计划
  async loadPlans() {
    this.setData({ active: "plans", planLoading: true, planItems: [] });
    try {
      const [plans, profile] = await Promise.all([api.get("/v1/plans"), api.get("/v1/profile/family")]);
      const nameOf = (id) => (profile.members || []).find((m) => m.id === id)?.alias || "成员";
      const list = (plans.items || []).map((p) => ({
        id: p.id,
        title: `${p.plan_type || "健康"}计划 · ${nameOf(p.member_id)}`,
        period: `${p.start_date || ""} 至 ${p.end_date || ""}`,
        goal: (p.goal && (p.goal.target || p.goal.core_goal)) || "",
        direction: (p.goal && p.goal.meal_direction) || "",
        status: p.status,
        status_label: p.status === "active" ? "进行中" : (p.status === "paused" ? "已暂停" : "已结束"),
        adherence_days: p.adherence_days || 0,
        streak_days: p.streak_days || 0,
        completion_rate: p.completion_rate || 0
      }));
      this.setData({ planItems: list, planLoading: false });
    } catch (e) {
      this.setData({ planLoading: false });
      wx.showToast({ title: e.message || "查询失败，请重试", icon: "none" });
    }
  },

  // 家庭概要（家庭 ID / 成员数）
  async loadFamilyOverview() {
    this.setData({ active: "family", bodyLoading: true, familyInfo: null });
    try {
      const r = await api.get("/v1/profile/family");
      const members = r.members || [];
      this.setData({
        bodyLoading: false,
        familyInfo: {
          name: r.family?.family_name || "我的家",
          code: r.family?.family_code || "未生成",
          count: members.length,
          limit: r.family?.member_limit || 8,
          names: members.map((m) => m.alias || "成员").join("、") || "暂无成员"
        }
      });
    } catch (e) {
      this.setData({ bodyLoading: false });
      wx.showToast({ title: e.message || "查询失败，请重试", icon: "none" });
    }
  },

  // 积分
  async loadPoints() {
    this.setData({ active: "points", pointsInfo: null });
    try {
      const r = await api.get("/v1/points/summary");
      this.setData({
        pointsInfo: {
          balance: r.balance != null ? r.balance : 0,
          month_earned: r.month_earned != null ? r.month_earned : 0,
          total_earned: r.total_earned != null ? r.total_earned : null
        }
      });
    } catch (e) {
      wx.showToast({ title: e.message || "查询失败，请重试", icon: "none" });
      this.setData({ active: "points", pointsInfo: { balance: 0, month_earned: 0 } });
    }
  },

  // 推送与隐私设置
  async loadSettings() {
    this.setData({ active: "settings", settingsInfo: null });
    try {
      const [push, privacy] = await Promise.all([
        api.get("/v1/push-settings"),
        api.get("/v1/settings/privacy")
      ]);
      this.setData({
        settingsInfo: {
          push_enabled: !!push.enabled,
          push_time: push.push_time || "21:30",
          subscribed: push.enabled ? "已订阅" : "未订阅",
          profile_visible: privacy.profile_visible !== false
        }
      });
    } catch (e) {
      wx.showToast({ title: e.message || "查询失败，请重试", icon: "none" });
      this.setData({ active: "settings", settingsInfo: { push_enabled: false, push_time: "21:30", profile_visible: true } });
    }
  },

  // 打开录入窗口（手写 / 语音识别结果确认 / 拍照后确认读数）
  openDlg(metric, label, preset) {
    const isBP = metric === "blood_pressure";
    const p = preset || {};
    this.setData({
      dlg: {
        show: true, metric, label, isBP, unitText: UNIT_TEXT[metric] || "",
        sys: p.sys != null ? String(p.sys) : "", dia: p.dia != null ? String(p.dia) : "",
        pulse: p.pulse != null ? String(p.pulse) : "", value: p.value != null ? String(p.value) : "",
        photo: p.photo || "", hint: p.hint || "", source: p.source || "manual"
      }
    });
  },
  closeDlg() { this.setData({ "dlg.show": false }); },
  onDlgInput(e) {
    const f = e.currentTarget.dataset.f;
    this.setData({ [`dlg.${f}`]: e.detail.value });
  },

  // 手写输入：点击按钮弹出窗口，只输入数字
  onInputVital(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {};
    const metric = ds.m || this.data.vitalMetric || "blood_pressure";
    const label = ds.l || this.data.vitalLabel || "血压";
    this.openDlg(metric, label, { source: "manual" });
  },

  // 语音记录：点击开始收音，再点结束；识别后提取指标并弹窗确认
  onVoiceVital(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {};
    const metric = ds.m || this.data.vitalMetric || "blood_pressure";
    const label = ds.l || this.data.vitalLabel || "血压";
    if (this.data.voiceState === "recording") {
      voice.stopRecording();
      return;
    }
    if (!voice.isAvailable()) {
      wx.showModal({
        title: "语音识别不可用", content: "当前环境未装载语音识别插件，请先手写输入或拍照记录。", showCancel: false
      });
      return;
    }
    this._voiceMetric = metric;
    this._voiceLabel = label;
    this._voiceCancelled = false;
    voice.ensureRecordAuth(() => {
      this.setData({ voiceState: "recording" });
      voice.startRecording({
        onStart: () => { this.setData({ voiceState: "recording" }); },
        onStop: (res) => {
          this.setData({ voiceState: "idle" });
          if (this._voiceCancelled) return;
          this.handleSpeechResult((res && res.result) || "");
        },
        onError: (err) => {
          this.setData({ voiceState: "idle" });
          if (this._voiceCancelled) return;
          wx.showToast({ title: voice.errorMessage(err), icon: "none" });
        }
      }, { duration: 20000, lang: "zh_CN" });
    });
  },
  handleSpeechResult(text) {
    const metric = this._voiceMetric || this.data.vitalMetric || "blood_pressure";
    const label = this._voiceLabel || this.data.vitalLabel || "血压";
    const raw = String(text || "").trim();
    if (!raw) { wx.showToast({ title: "没有听清，请再说一次", icon: "none" }); return; }
    const parsed = parseVitalSpeech(raw, metric);
    if (!parsed) { wx.showToast({ title: "未识别到数值，请再说一次或手写输入", icon: "none" }); return; }
    if (metric === "blood_pressure") {
      if (parsed.sys == null || parsed.dia == null) { wx.showToast({ title: "未识别到完整的血压数值，请再说一次", icon: "none" }); return; }
      this.openDlg(metric, label, { sys: parsed.sys, dia: parsed.dia, pulse: parsed.pulse, source: "voice", hint: `语音识别：${raw}` });
    } else {
      this.openDlg(metric, label, { value: parsed.value, source: "voice", hint: `语音识别：${raw}` });
    }
  },

  // 测量图拍照：打开相机 → 确认读数入档
  onPhotoVital(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {};
    const metric = ds.m || this.data.vitalMetric || "blood_pressure";
    const label = ds.l || this.data.vitalLabel || "血压";
    wx.chooseMedia({
      count: 1, mediaType: ["image"], sourceType: ["camera"], camera: "back",
      success: (res) => {
        const photo = res.tempFiles && res.tempFiles[0] ? res.tempFiles[0].tempFilePath : "";
        this.openDlg(metric, label, { photo, source: "photo", hint: `请核对测量图上的${label}读数后确认入档` });
      },
      fail: () => { /* 用户取消拍照 */ }
    });
  },

  // 确认保存：校验数值 → POST /v1/measurements → 立即回显在查询结果位置
  async saveDlg() {
    const d = this.data.dlg;
    const metric = d.metric || this.data.vitalMetric || "blood_pressure";
    const label = d.label || this.data.vitalLabel || "血压";
    let payload;
    if (d.isBP) {
      const sys = Number(d.sys), dia = Number(d.dia), pulse = d.pulse === "" ? null : Number(d.pulse);
      if (!Number.isFinite(sys) || sys < 50 || sys > 260) { wx.showToast({ title: "高压请输入 50–260 的数字", icon: "none" }); return; }
      if (!Number.isFinite(dia) || dia < 30 || dia > 200) { wx.showToast({ title: "低压请输入 30–200 的数字", icon: "none" }); return; }
      if (pulse !== null && (!Number.isFinite(pulse) || pulse < 30 || pulse > 220)) { wx.showToast({ title: "脉搏请输入 30–220 的数字", icon: "none" }); return; }
      payload = { metric, systolic: sys, diastolic: dia };
      if (pulse !== null) payload.pulse = pulse;
    } else {
      const value = Number(d.value);
      const ranges = { weight: [20, 300], blood_glucose: [0.5, 40], oxygen: [50, 100], temperature: [30, 45] };
      const rg = ranges[metric] || [0.1, 9999];
      if (!Number.isFinite(value) || value < rg[0] || value > rg[1]) {
        wx.showToast({ title: `${label}请输入 ${rg[0]}–${rg[1]} 之间的数字`, icon: "none" }); return;
      }
      payload = { metric, value };
    }
    try {
      wx.showLoading({ title: "保存中…" });
      const r = await api.post("/v1/measurements", payload);
      wx.hideLoading();
      this.setData({ "dlg.show": false });
      wx.showToast({ title: "已记录" });
      // 先即时回显本次记录，再以服务端列表为准刷新（避免查询仍显示无记录）
      const nowIso = (r && r.measured_at) || new Date().toISOString();
      const optimistic = toVitalRow(metric === "blood_pressure"
        ? { key: "tmp-" + Date.now(), metric, label, time: parseTimeMs(nowIso), sys: payload.systolic, dia: payload.diastolic, pulse: payload.pulse !== undefined ? payload.pulse : null, measured_at: nowIso }
        : { key: "tmp-" + Date.now(), metric, label, time: parseTimeMs(nowIso), value: payload.value, unit: UNIT_TEXT[metric] || "", measured_at: nowIso });
      const list = [optimistic].concat(this.data.vitalItems.filter((x) => !String(x.id).startsWith("tmp-")));
      this.setData({ active: "vitals", vitalMetric: metric, vitalLabel: label, vitalUnit: UNIT_TEXT[metric] || "", vitalIsBP: metric === "blood_pressure", vitalItems: list });
      await this.loadVitals(metric, label, true);
    } catch (e) {
      wx.hideLoading();
      wx.showToast({ title: e.message || "保存失败，请重试", icon: "none" });
    }
  },

  goProfile() { wx.switchTab({ url: "/pages/profile/index/index" }); },
  goChat() { wx.switchTab({ url: "/pages/chat/index" }); },
  goFamily() { wx.switchTab({ url: "/pages/family/index/index" }); },
  goReminder() { wx.navigateTo({ url: "/pages/reminder/index/index" }); },
  goPlans() { wx.navigateTo({ url: "/pages/plan/index/index" }); },
  goPoints() { wx.navigateTo({ url: "/pages/points/index" }); },
  goPush() { wx.navigateTo({ url: "/pages/push-settings/index/index" }); },

  onOpenMenu(e) {
    const id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: "/pages/menu/detail?menu_id=" + id });
  },

  async respond(e) {
    const id = e.currentTarget.dataset.id; const result = e.currentTarget.dataset.r;
    try { await api.post("/v1/followups/" + id + "/respond", { result }); wx.showToast({ title: "已记录" }); this.onShow(); }
    catch (err) { wx.showToast({ title: "操作失败", icon: "none" }); }
  }
});
