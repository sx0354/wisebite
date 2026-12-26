// 家庭档案：成员硬项、偏好、地域画像、纠错与身体信息采集
const api = require("../../../utils/api.js");
const location = require("../../../utils/location.js");
const memberSort = require("../../../utils/member-sort.js");
const app = getApp();
const GENDERS = ["未填", "男", "女"];
const emptyForm = () => ({ alias: "", gender: "", genderIndex: 0, birth_year: "", height_cm: "", weight_kg: "", native_place: "", staple_pref: "" });

Page({
  data: { family: null, members: [], rules: null, region: null, points: { balance: 0, month_earned: 0 }, activeIndex: 0, activeMember: {}, visible: true, loading: true, showEdit: false, form: emptyForm(), genders: GENDERS },
  async onShow() {
    if (typeof this.getTabBar === "function" && this.getTabBar()) this.getTabBar().setData({ selected: 2 });
    try {
      const [r, pts] = await Promise.all([
        api.get("/v1/profile/family"),
        api.get("/v1/points/summary").catch(() => ({ balance: 0, month_earned: 0 }))
      ]);
      const nowYear = new Date().getFullYear();
      const members = (r.members || []).map(m => {
        const h = Number(m.height_cm), w = Number(m.weight_kg);
        const age = m.birth_year ? (nowYear - Number(m.birth_year)) : null;
        return Object.assign({}, m, {
          bmi: (h > 0 && w > 0) ? (w / ((h / 100) * (h / 100))).toFixed(1) : "--",
          age: age && age > 0 ? age : null,
          // 头像存云存储对象 key，接口已批量换成 24h 签名链接 avatar_display；旧 base64 头像直接兼容
          avatar_url: m.avatar_display || (m.profile && m.profile.avatar_url) || "",
          // 面向中国家庭用户：角色只用中文展示（不显示 owner/admin/member 英文）
          role_label: m.role === "owner" || m.role === "admin" ? "家庭管理员" : "家庭成员"
        });
      });
      // 档案标签：当前用户放最前，默认展示本人，需查看其他成员时点成员标签切换
      const sortedMembers = memberSort.sortProfileMembers(members);
      const meIdx = sortedMembers.findIndex(m => m.is_me);
      const ai = meIdx >= 0 ? meIdx : 0;
      const rules = Object.assign({}, r.rules, {
        hard_check_items: (r.rules?.hard_check_items || []).map((it, i) => ({
          ...it, key: it.id || `${it.check_code}|${it.member_id || ""}|${i}`,
          item_key: `${it.check_code}|${it.member_id || ""}`
        }))
      });
      this.setData({
        family: r.family, members: sortedMembers, rules, region: r.region, points: pts,
        activeIndex: ai, activeMember: sortedMembers[ai] || {}, visible: sortedMembers[ai]?.profile_visible !== false, loading: false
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
  async onVisible(e) {
    const visible = e.detail.value;
    this.setData({ visible });
    try { await api.put("/v1/settings/privacy", { profile_visible: visible }); }
    catch (err) { this.setData({ visible: !visible }); wx.showToast({ title: err.message || "保存失败", icon: "none" }); }
  },
  // 换照片：选图 → 压缩转 base64 → 交给 api 云函数上传 CloudBase 云存储 wisebite-files/avatars/<family>/<member>/<ts>.jpg，库里只存对象 key
  async changePhoto() {
    const m = this.data.activeMember || {};
    if (!m.id) { wx.showToast({ title: "未找到成员档案", icon: "none" }); return; }
    wx.chooseMedia({
      count: 1, mediaType: ["image"], sizeType: ["compressed"],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file || !file.tempFilePath) return;
        wx.showLoading({ title: "处理中…" });
        try {
          const compressed = await new Promise((resolve) => {
            wx.compressImage({
              src: file.tempFilePath, quality: 20,
              success: (r) => resolve(r.tempFilePath),
              fail: () => resolve(file.tempFilePath)
            });
          });
          const base64 = await new Promise((resolve, reject) => {
            wx.getFileSystemManager().readFile({
              filePath: compressed, encoding: "base64",
              success: (r) => resolve(r.data), fail: reject
            });
          });
          const sizeKb = Math.round((String(base64).length * 3) / 4 / 1024);
          if (sizeKb > 700) throw new Error("图片较大（约 " + sizeKb + "KB），请换一张小一点的照片");
          const avatar_url = "data:image/jpeg;base64," + base64;
          const r = await api.put("/v1/profile/member/" + m.id, { profile: Object.assign({}, m.profile || {}, { avatar_url }) });
          // 接口已把头像写入云存储并返回签名链接，先即时刷新当前头像，再拉一次档案
          if (r && r.avatar_url) {
            const am = Object.assign({}, this.data.activeMember, { avatar_url: r.avatar_url });
            const members = (this.data.members || []).map((x) => (x.id === m.id ? Object.assign({}, x, { avatar_url: r.avatar_url }) : x));
            this.setData({ activeMember: am, members });
          }
          wx.hideLoading();
          wx.showToast({ title: "照片已更新" });
          await this.onShow();
        } catch (e) {
          wx.hideLoading();
          wx.showToast({ title: (e && e.message) || "上传失败，请重试", icon: "none" });
        }
      }
    });
  },
  goFamily() { wx.switchTab({ url: "/pages/family/index/index" }); },
  goPoints() { wx.navigateTo({ url: "/pages/points/index" }); },
  goPlan() { wx.navigateTo({ url: "/pages/plan/index/index" }); },
  async onCorrectRule(e) {
    const { item, action } = e.currentTarget.dataset;
    const label = action === "to_preference" ? "改为方向性偏好" : "撤销该硬约束";
    const r = await wx.showModal({ title: "规则纠错", content: `确认${label}？保存后当天生效。` });
    if (!r.confirm) return;
    try {
      await api.post("/v1/profile/rules/correct", { item_key: item, action });
      wx.showToast({ title: "已纠正，当天生效" });
      await this.onShow();
    } catch (err) { wx.showToast({ title: err.message || "纠正失败", icon: "none" }); }
  },

  // 授权定位获取当前城市（仅用于可得食材与本地菜系，不推断籍贯）
  async onDetectLocation() {
    if (this.data.locating) return;
    this.setData({ locating: true });
    try {
      const r = await location.detectCity();
      if (r.ok) {
        wx.showToast({ title: "已定位：" + r.city });
        await this.onShow();
      } else if (r.reason === "denied") {
        wx.showModal({
          title: "需要定位授权",
          content: r.message,
          confirmText: "去设置",
          cancelText: "手动填写",
          success: async (m) => {
            if (m.confirm) wx.openSetting({ success: () => this.onShow() });
            else this.onManualCity();
          }
        });
      } else {
        wx.showToast({ title: r.message || "定位失败，请手动填写", icon: "none" });
        this.onManualCity();
      }
    } finally { this.setData({ locating: false }); }
  },
  onManualCity() {
    wx.showModal({
      title: "手动填写现居城市",
      editable: true,
      placeholderText: "如 广东珠海",
      success: async (r) => {
        if (!r.confirm) return;
        try {
          await location.saveManualCity(r.content);
          wx.showToast({ title: "已保存现居城市" });
          await this.onShow();
        } catch (e) { wx.showToast({ title: e.message || "保存失败", icon: "none" }); }
      }
    });
  },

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
