// 健康计划（PRD 4.14）：3 类模板 + 自定义、坚持度/连续天数/完成率、3/7/14/30 天里程碑、到期与终止
const api = require("../../../utils/api.js");
const MEALS = [{ key: "breakfast", label: "早餐" }, { key: "lunch", label: "午餐" }, { key: "dinner", label: "晚餐" }];
const END_REASONS = ["太难", "无效", "医生建议", "其他"];

function bjDate(offset = 0) {
  return new Date(Date.now() + 8 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
}
function addDays(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}

Page({
  data: {
    loading: true, items: [], templates: [], milestones: [3, 7, 14, 30],
    showAdd: false, members: [], memberNames: [], memberIndex: 0,
    templateIndex: 0, startDate: bjDate(), endDate: addDays(bjDate(), 30),
    target: "", note: "", meals: MEALS, selectedMeals: ["breakfast", "lunch", "dinner"],
    activePlanId: "", checkMeals: [], reasonIndex: 0, endReasons: END_REASONS,
    showEnd: false
  },
  async onShow() { await this.load(); },
  async load() {
    try {
      const [plans, tpls, profile] = await Promise.all([
        api.get("/v1/plans"), api.get("/v1/plans/templates"), api.get("/v1/profile/family")
      ]);
      const members = profile.members || [];
      const nameOf = (id) => members.find((m) => m.id === id)?.alias || "成员";
      const todayStr = bjDate();
      const items = (plans.items || []).map((p) => Object.assign({}, p, {
        member_alias: nameOf(p.member_id),
        status_label: p.status === "active" ? "进行中" : (p.status === "paused" ? "已暂停" : "已结束"),
        period_text: (p.start_date || "").slice(5) + ' 至 ' + (p.end_date || "").slice(5),
        direction_text: (p.goal && p.goal.meal_direction) || "",
        goal_text: (p.goal && (p.goal.target || p.goal.core_goal)) || "",
        days_left: p.end_date ? Math.max(0, Math.round((new Date(p.end_date + "T00:00:00Z") - new Date(todayStr + "T00:00:00Z")) / 86400000)) : null,
        milestone_hit: (p.milestone || []).map((m) => m + " 天")
      }));
      const active = items.find((p) => p.status === "active");
      let checkMeals = [];
      if (active) {
        try {
          const detail = await api.get("/v1/plans/" + active.id);
          const today = (detail.day_logs || []).find((l) => l.log_date === bjDate());
          checkMeals = today ? (today.completed_meals || []) : [];
        } catch { /* ignore */ }
      }
      this.setData({
        items, templates: tpls.templates || [], members,
        memberNames: members.map((m) => m.alias || "成员"),
        activePlanId: active ? active.id : "", checkMeals,
        loading: false
      });
    } catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
  },
  noop() {},
  openAddTpl(e) { this.openAdd(Number(e.currentTarget.dataset.i) || 0); },
  async openAdd(tplIdx) {
    if (!this.data.members.length) {
      try { const p = await api.get("/v1/profile/family"); this.setData({ members: p.members || [], memberNames: (p.members || []).map((m) => m.alias || "成员") }); }
      catch { /* ignore */ }
    }
    const ti = typeof tplIdx === "number" && this.data.templates[tplIdx] ? tplIdx : 0;
    const tpl = this.data.templates[ti] || {};
    const start = bjDate();
    this.setData({
      showAdd: true, templateIndex: ti, memberIndex: 0,
      startDate: start, endDate: addDays(start, tpl.default_days || 30),
      target: "", note: "", selectedMeals: ["breakfast", "lunch", "dinner"]
    });
  },
  closeAdd() { this.setData({ showAdd: false }); },
  onMember(e) { this.setData({ memberIndex: Number(e.detail.value) }); },
  onTemplate(e) {
    const i = Number(e.detail.value);
    const tpl = this.data.templates[i] || {};
    this.setData({ templateIndex: i, endDate: addDays(this.data.startDate, tpl.default_days || 30) });
  },
  onStart(e) { const s = e.detail.value; this.setData({ startDate: s, endDate: s > this.data.endDate ? addDays(s, 30) : this.data.endDate }); },
  onEnd(e) { this.setData({ endDate: e.detail.value }); },
  onTarget(e) { this.setData({ target: e.detail.value }); },
  onNote(e) { this.setData({ note: e.detail.value }); },
  toggleMeal(e) {
    const k = e.currentTarget.dataset.k;
    const set = new Set(this.data.selectedMeals);
    if (set.has(k)) set.delete(k); else set.add(k);
    this.setData({ selectedMeals: [...set] });
  },
  async createPlan() {
    const tpl = this.data.templates[this.data.templateIndex];
    if (!tpl) { wx.showToast({ title: "请选择计划模板", icon: "none" }); return; }
    const member = this.data.members[this.data.memberIndex];
    if (!member) { wx.showToast({ title: "请先完善家庭档案", icon: "none" }); return; }
    try {
      await api.post("/v1/plans", {
        member_id: member.id, template_id: tpl.template_id,
        start_date: this.data.startDate, end_date: this.data.endDate,
        goal: { target: this.data.target || tpl.core_goal, note: this.data.note, meals: this.data.selectedMeals }
      });
      wx.showToast({ title: "已创建健康计划" });
      this.setData({ showAdd: false });
      this.load();
    } catch (e) { wx.showToast({ title: e.message || "创建失败", icon: "none" }); }
  },
  toggleCheck(e) {
    const k = e.currentTarget.dataset.k;
    const set = new Set(this.data.checkMeals);
    if (set.has(k)) set.delete(k); else set.add(k);
    this.setData({ checkMeals: [...set] });
  },
  async saveCheck() {
    if (!this.data.activePlanId) return;
    try {
      await api.post("/v1/plans/" + this.data.activePlanId + "/log", { log_date: bjDate(), completed_meals: this.data.checkMeals });
      wx.showToast({ title: "今日打卡已保存" });
      this.load();
    } catch (e) { wx.showToast({ title: e.message || "保存失败", icon: "none" }); }
  },
  async setStatus(e) {
    const id = e.currentTarget.dataset.id, status = e.currentTarget.dataset.s;
    if (status === "ended") { this.setData({ showEnd: true, activePlanId: id, reasonIndex: 0 }); return; }
    try {
      await api.put("/v1/plans/" + id, { status });
      wx.showToast({ title: status === "paused" ? "已暂停计划" : "已恢复计划" });
      this.load();
    } catch (err) { wx.showToast({ title: "操作失败", icon: "none" }); }
  },
  onReason(e) { this.setData({ reasonIndex: Number(e.detail.value) }); },
  closeEnd() { this.setData({ showEnd: false }); },
  async confirmEnd() {
    try {
      await api.put("/v1/plans/" + this.data.activePlanId, { status: "ended", terminated_reason: this.data.endReasons[this.data.reasonIndex] });
      wx.showToast({ title: "计划已结束，记录已保留" });
      this.setData({ showEnd: false });
      this.load();
    } catch (e) { wx.showToast({ title: e.message || "操作失败", icon: "none" }); }
  }
});
