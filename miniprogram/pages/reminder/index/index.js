// 提醒中心（PRD 4.11）：新建/编辑/暂停/跳过/结束、完成与漏做记录、监护测量提醒
const api = require("../../../utils/api.js");
const TYPE_MAP = {
  "用药提醒": "medication", "血压测量": "blood_pressure", "血糖测量": "blood_glucose",
  "体重测量": "weight", "饮水提醒": "water", "饮食记录提醒": "diet_log", "复诊提醒": "followup"
};
const TYPE_LABEL = Object.fromEntries(Object.entries(TYPE_MAP).map(([k, v]) => [v, k]));
const CYCLES = [
  { key: "daily", label: "每天" },
  { key: "weekly", label: "每周" },
  { key: "monthly", label: "每月" },
  { key: "quarterly", label: "每季" },
  { key: "once", label: "单次" }
];
const MEASURE_RE = /测量|血压|血糖|体重|血氧|体温/;

Page({
  data: {
    items: [], loading: true, showAdd: false, editingId: "",
    members: [], memberNames: [], memberIndex: 0,
    types: Object.keys(TYPE_MAP), typeIndex: 0,
    cycles: CYCLES, cycleNames: CYCLES.map((c) => c.label), cycleIndex: 0,
    time: "08:00", title: "", doseNote: "", guardianIndex: 0,
    showActions: "", actionId: ""
  },
  async onShow() { await this.loadList(); },
  async loadList() {
    try { const r = await api.get("/v1/reminders"); this.setData({ items: r.items || [], loading: false }); }
    catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
  },
  async loadMembers() {
    try {
      const profile = await api.get("/v1/profile/family");
      const members = profile.members || [];
      this.setData({ members, memberNames: members.map((m) => m.alias || "成员") });
      return members;
    } catch (e) { return []; }
  },
  async openAdd() {
    await this.loadMembers();
    this.setData({
      showAdd: true, editingId: "", memberIndex: 0, typeIndex: 0, cycleIndex: 0,
      time: "08:00", title: "", doseNote: "", guardianIndex: 0
    });
  },
  async openEdit(e) {
    const id = e.currentTarget.dataset.id;
    const it = this.data.items.find((x) => x.id === id);
    if (!it) return;
    const members = await this.loadMembers();
    const typeIdx = Math.max(0, this.data.types.indexOf(TYPE_LABEL[it.task_type] || it.title || "用药提醒"));
    const cycleIdx = Math.max(0, CYCLES.findIndex((c) => c.key === it.cycle));
    const mIdx = Math.max(0, members.findIndex((m) => m.id === it.member_id));
    const gIdx = members.findIndex((m) => m.id === it.guardian_member_id);
    this.setData({
      showAdd: true, editingId: id, typeIndex: typeIdx, cycleIndex: cycleIdx, memberIndex: mIdx,
      guardianIndex: gIdx < 0 ? 0 : gIdx,
      time: Array.isArray(it.time_points) && it.time_points[0] ? it.time_points[0] : "08:00",
      title: it.title || "", doseNote: it.dose_note || "", showActions: ""
    });
  },
  closeAdd() { this.setData({ showAdd: false }); },
  noop() {},
  onMember(e) { this.setData({ memberIndex: Number(e.detail.value) }); },
  onGuardian(e) { this.setData({ guardianIndex: Number(e.detail.value) }); },
  onType(e) { this.setData({ typeIndex: Number(e.detail.value) }); },
  onCycle(e) { this.setData({ cycleIndex: Number(e.detail.value) }); },
  onTime(e) { this.setData({ time: e.detail.value }); },
  onTitle(e) { this.setData({ title: e.detail.value }); },
  onDoseNote(e) { this.setData({ doseNote: e.detail.value }); },
  async add() {
    const member = this.data.members[this.data.memberIndex];
    if (!member || !member.id) { wx.showToast({ title: "请先完善家庭档案", icon: "none" }); return; }
    const taskType = TYPE_MAP[this.data.types[this.data.typeIndex]] || "medication";
    const cycle = (CYCLES[this.data.cycleIndex] || {}).key || "daily";
    const body = {
      task_type: taskType, cycle, time_points: [this.data.time || "08:00"],
      title: String(this.data.title || "").trim() || `${member.alias || "成员"}·${this.data.types[this.data.typeIndex]}`,
      dose_note: String(this.data.doseNote || "").trim() || null
    };
    if (MEASURE_RE.test(this.data.types[this.data.typeIndex]) && this.data.guardianIndex > 0) {
      body.guardian_member_id = (this.data.members[this.data.guardianIndex] || {}).id || null;
    }
    try {
      if (this.data.editingId) {
        await api.put("/v1/reminders/" + this.data.editingId, body);
        wx.showToast({ title: "已更新提醒" });
      } else {
        await api.post("/v1/reminders", Object.assign({ member_id: member.id }, body));
        wx.showToast({ title: "已创建定时提醒" });
      }
      this.setData({ showAdd: false, title: "", doseNote: "" });
      this.loadList();
    } catch (e) { wx.showToast({ title: e.message || "保存失败", icon: "none" }); }
  },
  toggleActions(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ showActions: this.data.showActions === id ? "" : id, actionId: id });
  },
  async record(e) {
    const id = e.currentTarget.dataset.id; const result = e.currentTarget.dataset.r;
    try { await api.post("/v1/reminders/" + id + "/record", { result }); wx.showToast({ title: "已记录" }); this.loadList(); }
    catch (err) { wx.showToast({ title: "操作失败", icon: "none" }); }
  },
  async skip(e) {
    const id = e.currentTarget.dataset.id;
    try { await api.post("/v1/reminders/" + id + "/skip", {}); wx.showToast({ title: "已跳过本次" }); this.loadList(); }
    catch (err) { wx.showToast({ title: "操作失败", icon: "none" }); }
  },
  async setStatus(e) {
    const id = e.currentTarget.dataset.id, status = e.currentTarget.dataset.s;
    try {
      await api.put("/v1/reminders/" + id, { status });
      wx.showToast({ title: status === "paused" ? "已暂停" : status === "ended" ? "已结束" : "已恢复" });
      this.setData({ showActions: "" });
      this.loadList();
    } catch (err) { wx.showToast({ title: "操作失败", icon: "none" }); }
  }
});
