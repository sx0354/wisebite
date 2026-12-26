// 家庭管理：家庭 ID、邀请二维码（可发送给微信好友）、成员与加入申请审批
const api = require("../../../utils/api.js");
const qrcode = require("../../../utils/qrcode.js");
const memberSort = require("../../../utils/member-sort.js");
const app = getApp();

Page({
  data: { qr: null, qrImg: "", loading: false, familyId: "", familyCode: "", familyInfo: {}, members: [], canManage: false, joinRequests: [], points: { balance: 0, invited_count: 0 } },

  async onShow() {
    if (typeof this.getTabBar === "function" && this.getTabBar()) this.getTabBar().setData({ selected: 3 });
    this.setData({
      familyId: app.globalData.familyId || wx.getStorageSync("familyId") || "未获取",
      familyCode: app.globalData.familyCode || wx.getStorageSync("familyCode") || ""
    });
    try {
      const r = await api.get("/v1/profile/family");
      const nowYear = new Date().getFullYear();
      const myAdmin = ["owner", "admin"].includes(String(r.my_role || ""));
      // 管理员放前，其余按「老人 → 夫妻 → 小孩子」顺序展示
      const members = memberSort.sortFamilyMembers((r.members || []).map((m) => {
        const isAdmin = m.role === "owner" || m.role === "admin";
        return Object.assign({}, m, {
          age: m.birth_year ? Math.max(1, nowYear - Number(m.birth_year)) : null,
          avatar_url: (m.profile && m.profile.avatar_url) || "",
          relation: (m.profile && m.profile.relation) || "",
          // 面向中国家庭用户：只显示中文角色（不显示 owner/admin/member）
          role_label: isAdmin ? "家庭管理员" : "家庭成员",
          is_admin: isAdmin,
          is_me: !!m.is_me,
          can_remove: myAdmin && !m.is_me && m.role !== "owner"
        });
      }));
      this.setData({ familyInfo: r.family || {}, members, canManage: myAdmin });
      if (r.family && r.family.family_code) {
        app.globalData.familyCode = r.family.family_code;
        wx.setStorageSync("familyCode", r.family.family_code);
        this.setData({ familyCode: r.family.family_code });
      }
    } catch (e) { /* 未登录或加载失败时保留空态 */ }
    try {
      const pts = await api.get("/v1/points/summary");
      this.setData({ points: pts });
    } catch (e) { /* 积分加载失败时保留空态 */ }
    try {
      const jr = await api.get("/v1/family/join-requests");
      this.setData({ joinRequests: (jr && jr.items) || [] });
    } catch (e) { this.setData({ joinRequests: [] }); }
    // 从首页「邀请家人」引导进入时，自动生成邀请码与二维码
    if (wx.getStorageSync("familyAutoInvite")) {
      wx.removeStorageSync("familyAutoInvite");
      this.invite();
    }
  },

  memberLimit() { return Number(this.data.familyInfo.member_limit || 8); },
  // 上限 8 人只在增加成员时提示，不在页面常驻展示
  async invite() {
    try {
      const r = await api.post("/v1/family/invite", {});
      this.setData({ qr: r });
      wx.showToast({ title: "邀请已生成" });
      this.renderQr(r.qr_token);
    } catch (e) {
      wx.showToast({ title: e.message || "生成失败", icon: "none" });
    }
  },

  // 把邀请码画成二维码（canvas 2d，本地生成，不依赖网络）
  renderQr(text) {
    const px = 400;
    setTimeout(() => {
      const query = this.createSelectorQuery();
      query.select("#inviteQr").fields({ node: true, size: true }).exec((res) => {
        if (!res || !res[0] || !res[0].node) return;
        const canvas = res[0].node;
        const ctx = canvas.getContext("2d");
        const dpr = (wx.getSystemInfoSync().pixelRatio) || 2;
        canvas.width = px * dpr;
        canvas.height = px * dpr;
        ctx.scale(dpr, dpr);
        let qr;
        try {
          qr = qrcode(0, "M");
          qr.addData(String(text));
          qr.make();
        } catch (e) { return; }
        const n = qr.getModuleCount();
        const margin = 4;
        const total = n + margin * 2;
        const cell = px / total;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, px, px);
        ctx.fillStyle = "#111111";
        for (let row = 0; row < n; row++) {
          for (let col = 0; col < n; col++) {
            if (qr.isDark(row, col)) {
              ctx.fillRect(Math.floor((col + margin) * cell), Math.floor((row + margin) * cell), Math.ceil(cell), Math.ceil(cell));
            }
          }
        }
        wx.canvasToTempFilePath({
          canvas,
          x: 0, y: 0, width: px, height: px,
          destWidth: px * 2, destHeight: px * 2,
          success: (r) => this.setData({ qrImg: r.tempFilePath }),
          fail: () => {}
        });
      });
    }, 120);
  },

  // 直接调起微信好友转发（button open-type="share" 触发页面 onShareAppMessage）
  onShareTap() {
    if (this.data.members.length >= this.memberLimit()) {
      wx.showToast({ title: `家庭成员已达上限 ${this.memberLimit()} 人`, icon: "none" });
    }
  },

  async approve(e) {
    const id = e.currentTarget.dataset.id;
    const approve = String(e.currentTarget.dataset.ok) === "1";
    if (approve && this.data.members.length >= this.memberLimit()) {
      wx.showToast({ title: `家庭成员已达上限 ${this.memberLimit()} 人`, icon: "none" });
      return;
    }
    try {
      await api.post("/v1/family/approve", { request_id: id, approve });
      wx.showToast({ title: approve ? "已同意" : "已拒绝" });
      this.onShow();
    } catch (err) {
      wx.showToast({ title: err.message || "操作失败", icon: "none" });
    }
  },

  copyFamilyId() {
    const code = this.data.familyCode || this.data.familyId;
    if (code && code !== "未获取") wx.setClipboardData({ data: code });
    else wx.showToast({ title: "家庭 ID 尚未获取", icon: "none" });
  },
  // 家庭初始化自检：核对家庭、规则集、积分账户、推送订阅是否就绪，并给出结果说明
  async selfCheck() {
    try {
      const r = await api.get("/v1/family/self-check");
      const lines = [
        (r.family ? "✅" : "❌") + " 家庭档案",
        (r.rules ? "✅" : "❌") + " 饮食规则集",
        (r.points_account ? "✅" : "❌") + " 积分账户",
        (r.push_subscription ? "✅" : "⭕ 未开启") + " 次日推送订阅"
      ];
      wx.showModal({
        title: r.family && r.rules && r.points_account ? "自检通过" : "自检待完善",
        content: lines.join("\n") + "\n\n用于检查新家庭初始化数据是否齐全；标 ❌ 的可回到对应页面重新保存一次。",
        showCancel: false
      });
    } catch (e) { wx.showToast({ title: e.message || "自检失败", icon: "none" }); }
  },
  // 改称谓：如 爸爸 / 妈妈 / 爷爷（写回 members.profile.relation，与档案页称谓一致）
  editRelation(e) {
    const id = e.currentTarget.dataset.id;
    const m = this.data.members.find((x) => x.id === id);
    if (!m) return;
    wx.showModal({
      title: `改称谓 · ${m.alias || "成员"}`,
      editable: true,
      placeholderText: "如：爸爸、妈妈、爷爷、奶奶",
      content: m.relation || "",
      success: async (res) => {
        if (!res.confirm) return;
        const relation = String(res.content || "").trim();
        if (relation === (m.relation || "")) return;
        try {
          await api.put("/v1/profile/member/" + id, { profile: Object.assign({}, m.profile || {}, { relation }) });
          wx.showToast({ title: "称谓已更新" });
          this.onShow();
        } catch (err) { wx.showToast({ title: err.message || "保存失败", icon: "none" }); }
      }
    });
  },

  // 移除成员：仅管理员可操作，二次确认后软删除（历史记录保留）
  removeMember(e) {
    const id = e.currentTarget.dataset.id;
    const name = e.currentTarget.dataset.name || "该成员";
    wx.showModal({
      title: "移除家庭成员",
      content: `确定把「${name}」移出家庭吗？移出后对方将看不到本家庭的档案与菜谱，历史记录仍会保留。`,
      confirmText: "移除",
      confirmColor: "#c0392b",
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await api.post("/v1/family/member/" + id + "/remove", {});
          wx.showToast({ title: "已移除" });
          this.onShow();
        } catch (err) { wx.showToast({ title: err.message || "移除失败", icon: "none" }); }
      }
    });
  },

  // 加入其他家庭：输入对方家庭 ID（家庭管理页显示的 JTxxxxxx），提交后由对方管理员审批
  join() {
    wx.showModal({
      title: "加入其他家庭",
      editable: true,
      placeholderText: "输入对方的家庭 ID，如 JTAB12CD",
      content: "",
      success: async (res) => {
        if (!res.confirm) return;
        const code = String(res.content || "").trim().toUpperCase();
        if (!code) { wx.showToast({ title: "请输入家庭 ID", icon: "none" }); return; }
        if (code === String(this.data.familyCode || "").toUpperCase()) {
          wx.showToast({ title: "这已经是您当前的家庭 ID", icon: "none" });
          return;
        }
        try {
          await api.post("/v1/family/join", { family_code: code });
          wx.showModal({ title: "申请已提交", content: "已向对方家庭发送加入申请，管理员同意后即可加入。", showCancel: false });
        } catch (err) { wx.showToast({ title: err.message || "申请失败，请核对家庭 ID", icon: "none" }); }
      }
    });
  },
  copyCode() { if (this.data.qr) wx.setClipboardData({ data: this.data.qr.qr_token }); },
  goPoints() { wx.navigateTo({ url: "/pages/points/index" }); },
  // 微信好友转发卡片：带家庭 ID 或邀请码，好友点开即进入首启页并预填加入信息
  onShareAppMessage() {
    const token = (this.data.qr && this.data.qr.qr_token) || "";
    const inv = token || this.data.familyCode || "";
    const name = this.data.familyInfo.family_name || "我的家";
    return {
      title: `邀请您加入「${name}」· 知食AI管家，一起守护全家健康`,
      path: "/pages/welcome/index" + (inv ? `?invite=${encodeURIComponent(inv)}&from=${encodeURIComponent(this.data.familyCode || "")}` : "")
    };
  }
});
