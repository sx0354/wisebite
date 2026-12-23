// 家庭档案：成员硬项、偏好、地域画像、纠错与身体信息采集
const api = require("../../../utils/api.js");
const app = getApp();
const GENDERS = ["未填", "男", "女"];
const emptyForm = () => ({ alias: "", gender: "", genderIndex: 0, birth_year: "", height_cm: "", weight_kg: "", native_place: "", staple_pref: "" });

Page({
  data: { family: null, members: [], rules: null, region: null, activeIndex: 0, activeMember: {}, visible: true, loading: true, showEdit: false, form: emptyForm(), genders: GENDERS },
  async onShow() {
    if (typeof this.getTabBar === "function" && this.getTabBar()) this.getTabBar().setData({ selected: 2 });
    try {
      const r = await api.get("/v1/profile/family");
      const members = (r.members || []).map(m => {
        const h = Number(m.height_cm), w = Number(m.weight_kg);
        return Object.assign({}, m, { bmi: (h > 0 && w > 0) ? (w / ((h / 100) * (h / 100))).toFixed(1) : "--" });
      });
      const ai = this.data.activeIndex < members.length ? this.data.activeIndex : 0;
      this.setData({
        family: r.family, members, rules: r.rules, region: r.region,
        activeIndex: ai, activeMember: members[ai] || {}, loading: false
      });
      // 从首页「建档：补充身体信息」引导进入时，自动打开采集表单
      if (wx.getStorageSync("openProfileEdit")) {
        wx.removeStorageSync("openProfileEdit");
        this.openEdit();
      }
    } catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
  },
  switchMember(e) {
    const i = Number(e.currentTarget.dataset.i);
    const m = this.data.members[i] || {};
    this.setData({ activeIndex: i, activeMember: m, visible: m.profile_visible !== false });
  },
  onVisible(e) { this.setData({ visible: e.detail.value }); },
  changePhoto() { wx.showToast({ title: "头像更换功能即将开放", icon: "none" }); },
  goFamily() { wx.navigateTo({ url: "/pages/family/index/index" }); },

  // 身体信息采集 / 建档表单
  openEdit() {
    const m = this.data.activeMember || {};
    const gi = GENDERS.indexOf(m.gender || "未填");
    this.setData({
      showEdit: true,
      form: {
        alias: m.alias || "",
        gender: m.gender || "",
        genderIndex: gi < 0 ? 0 : gi,
        birth_year: m.birth_year ? String(m.birth_year) : "",
        height_cm: m.height_cm ? String(m.height_cm) : "",
        weight_kg: m.weight_kg ? String(m.weight_kg) : "",
        native_place: m.native_place || "",
        staple_pref: m.staple_pref || ""
      }
    });
  },
  closeEdit() { this.setData({ showEdit: false }); },
  noop() {},
  onFormInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ ["form." + field]: e.detail.value });
  },
  onGender(e) {
    const i = Number(e.detail.value);
    this.setData({ "form.genderIndex": i, "form.gender": GENDERS[i] === "未填" ? "" : GENDERS[i] });
  },
  async saveEdit() {
    const m = this.data.activeMember || {};
    if (!m.id) { wx.showToast({ title: "未找到成员档案", icon: "none" }); return; }
    const f = this.data.form || {};
    const alias = String(f.alias || "").trim();
    if (!alias) { wx.showToast({ title: "请先填写称呼（如：爸爸）", icon: "none" }); return; }
    const h = f.height_cm === "" ? null : Number(f.height_cm);
    const w = f.weight_kg === "" ? null : Number(f.weight_kg);
    const y = f.birth_year === "" ? null : Number(f.birth_year);
    const year = new Date().getFullYear();
    if (h !== null && (!(h >= 80 && h <= 250))) { wx.showToast({ title: "身高请填 80～250 cm", icon: "none" }); return; }
    if (w !== null && (!(w >= 20 && w <= 300))) { wx.showToast({ title: "体重请填 20～300 kg", icon: "none" }); return; }
    if (y !== null && (!(y >= 1900 && y <= year))) { wx.showToast({ title: "出生年份请填 1900～" + year, icon: "none" }); return; }
    const patch = {
      alias,
      gender: f.gender || null,
      birth_year: y,
      height_cm: h,
      weight_kg: w,
      native_place: String(f.native_place || "").trim() || null,
      staple_pref: String(f.staple_pref || "").trim() || null
    };
    try {
      wx.showLoading({ title: "保存中…" });
      await api.put("/v1/profile/member/" + m.id, patch);
      wx.hideLoading();
      wx.showToast({ title: "已保存，档案已更新" });
      this.setData({ showEdit: false });
      this.onShow();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || "保存失败，请重试", icon: "none" });
    }
  }
});
