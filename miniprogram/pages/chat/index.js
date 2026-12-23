// 对话主页：文字/语音/拍照提问、消息流与菜单卡；
// 首启完成（创建/加入家庭）后进入；中部按新/老用户显示一行问候 + 3 条快捷指引。
const { callAgent } = require("../../utils/agent.js");
const subscribe = require("../../utils/subscribe.js");
const greeting = require("../../utils/greeting.js");
const app = getApp();

// 系统全部功能入口（“查看全部功能”网格）
const FEATURES = [
  { key: "profile", icon: "/assets/icons/health.png", short: "建档" },
  { key: "family", icon: "/assets/icons/invite.png", short: "家庭成员" },
  { key: "menu", icon: "/assets/icons/spark.png", short: "AI 配餐" },
  { key: "photo", icon: "/assets/icons/camera.png", short: "拍照识别" },
  { key: "reminder", icon: "/assets/icons/bell.png", short: "提醒" },
  { key: "push", icon: "/assets/icons/calendar.png", short: "菜谱推送" },
  { key: "record", icon: "/assets/icons/list.png", short: "记录" },
  { key: "takeout", icon: "/assets/icons/bowl.png", short: "单人餐" },
  { key: "settings", icon: "/assets/icons/gear.png", short: "设置" }
];

// 新用户：三条快捷指引
const NEW_GUIDES = [
  { key: "new-profile", icon: "/assets/icons/health.png", title: "创建第一份身体档案" },
  { key: "new-menu", icon: "/assets/icons/spark.png", title: "快来试试您的第一份菜谱" },
  { key: "new-family", icon: "/assets/icons/invite.png", title: "邀请家人，守护全家健康" }
];

// 老用户：三条快捷指引
const OLD_GUIDES = [
  { key: "invite-reward", icon: "/assets/icons/invite.png", title: "邀请他人获得积分好礼" },
  { key: "quick-reminder", icon: "/assets/icons/bell.png", title: "快速设置提醒" },
  { key: "week-menu", icon: "/assets/icons/calendar.png", title: "查下我过去一周的菜谱" }
];

Page({
  data: {
    messages: [], input: "", loading: false, menuCard: null,
    recorderActive: false, textMode: false, hasConversation: false,
    familyId: "", familyCode: "", quickPrompts: ["今晚吃什么", "3个人清淡点", "帮我家搭配午餐"],
    heroTitle: "", guides: [], isNewUser: true,
    features: FEATURES, allOpen: false, showInvite: false
  },

  onLoad() {
    const tok = wx.getStorageSync("token");
    if (tok) this.setData({ token: tok });
    this.setData({
      familyId: app.globalData.familyId || wx.getStorageSync("familyId") || "",
      familyCode: app.globalData.familyCode || wx.getStorageSync("familyCode") || ""
    });
    this.pushWelcome();
  },

  onShow() {
    if (typeof this.getTabBar === "function" && this.getTabBar()) this.getTabBar().setData({ selected: 0 });
    const fid = app.globalData.familyId || wx.getStorageSync("familyId");
    // 未完成首启（创建/加入家庭）不允许进入对话首页
    if (!fid) { wx.reLaunch({ url: "/pages/welcome/index" }); return; }
    const fidShow = fid;
    const code = app.globalData.familyCode || wx.getStorageSync("familyCode") || "";
    this.setData({ familyId: fidShow, familyCode: code });
    this.updateHero();
    const q = wx.getStorageSync("pendingQuery");
    if (q) {
      wx.removeStorageSync("pendingQuery");
      this.setData({ input: q }, () => this.onSend());
    }
  },

  // 中部内容：新用户固定 3 条；老用户按当前时间/节日节气生成问候 + 3 条
  updateHero() {
    const chatted = !!wx.getStorageSync("everChatted");
    const isNew = !chatted;
    const heroTitle = isNew ? "欢迎新朋友，让我们快速开始！" : greeting.oldUserGreeting(new Date());
    this.setData({ isNewUser: isNew, heroTitle, guides: isNew ? NEW_GUIDES : OLD_GUIDES });
  },

  sendText(text) {
    if (this.data.loading) return;
    this.setData({ input: text }, () => this.onSend());
  },

  // 引导项 / 全部功能统一入口
  onGuide(e) {
    const key = e.currentTarget.dataset.key;
    // 新用户三条指引
    if (key === "new-profile") {
      // 语音采集建档：进入对话式一次一问答采集
      this.setData({ textMode: false });
      this.sendText("我要创建第一份身体档案，请一次问我一个问题，我来说您来记。");
      return;
    }
    if (key === "new-menu") {
      this.sendText("快来帮我推荐第一份菜谱吧，今晚吃什么？");
      return;
    }
    if (key === "new-family") {
      wx.setStorageSync("familyAutoInvite", 1);
      wx.switchTab({ url: "/pages/family/index/index" });
      return;
    }
    // 老用户三条指引
    if (key === "invite-reward") { this.setData({ showInvite: true }); return; }
    if (key === "quick-reminder") { wx.navigateTo({ url: "/pages/reminder/index/index" }); return; }
    if (key === "week-menu") {
      wx.setStorageSync("recordAutoQuery", 1);
      wx.switchTab({ url: "/pages/followup/index/index" });
      return;
    }
    // “查看全部功能”九宫格
    if (key === "menu") { this.sendText("今晚吃什么"); return; }
    if (key === "photo") { this.onTakePhoto(); return; }
    if (key === "profile") {
      wx.setStorageSync("openProfileEdit", 1);
      wx.switchTab({ url: "/pages/profile/index/index" });
      return;
    }
    if (key === "family") {
      wx.setStorageSync("familyAutoInvite", 1);
      wx.switchTab({ url: "/pages/family/index/index" });
      return;
    }
    if (key === "record") { wx.switchTab({ url: "/pages/followup/index/index" }); return; }
    const pages = {
      reminder: "/pages/reminder/index/index",
      push: "/pages/push-settings/index/index",
      takeout: "/pages/takeout/index/index",
      settings: "/pages/settings/index/index"
    };
    if (pages[key]) wx.navigateTo({ url: pages[key] });
  },

  toggleAll() { this.setData({ allOpen: !this.data.allOpen }); },
  closeInvite() { this.setData({ showInvite: false }); },
  noop() {},

  // 老用户「邀请他人获得积分好礼」：发送小程序码图片给微信好友
  sendInviteImage() {
    const src = "/assets/miniprogram-code/invite-code.jpg";
    wx.getImageInfo({
      src,
      success: (info) => {
        const path = info.path || src;
        if (wx.canIUse && wx.canIUse("showShareImageMenu")) {
          wx.showShareImageMenu({
            path,
            fail: () => { wx.previewImage({ urls: [path] }); }
          });
        } else {
          wx.previewImage({ urls: [path] });
        }
      },
      fail: () => { wx.showToast({ title: "小程序码加载失败", icon: "none" }); }
    });
  },

  onShareAppMessage() {
    const from = app.globalData.familyCode || wx.getStorageSync("familyCode") || app.globalData.familyId || wx.getStorageSync("familyId") || "";
    return {
      title: "知食AI管家 · 健康饮食，一句话就办",
      path: "/pages/welcome/index" + (from ? "?from=" + encodeURIComponent(from) : "")
    };
  },

  toggleMode() { this.setData({ textMode: !this.data.textMode }); },

  pushWelcome() {
    this.setData({
      messages: [{
        role: "assistant",
        text: "你好，我是知食AI管家。告诉我这顿几个人、想吃什么口味，我来帮你搭配。\n（本建议为生活参考，不构成医疗诊断或治疗建议）",
        welcome: true
      }]
    });
  },

  onInput(e) { this.setData({ input: e.detail.value }); },

  async onSend() {
    const text = (this.data.input || "").trim();
    if (!text || this.data.loading) return;
    // 静默累积订阅额度：用户已勾选「总是保持」时不弹窗、自动攒一条推送额度（无感）。
    subscribe.quietGrant().catch(() => {});
    await app.ensureToken();
    const token = app.globalData.token || this.data.token;
    if (!token) { wx.showToast({ title: "登录中，请稍后再试", icon: "none" }); return; }
    wx.setStorageSync("everChatted", 1);
    this.setData({
      messages: [...this.data.messages, { role: "user", text }],
      input: "", loading: true, hasConversation: true
    });
    try {
      const reply = await callAgent({
        text,
        conversation_id: app.globalData.conversationId,
        token
      });
      const msgs = [...this.data.messages];
      if (reply.text) msgs.push({ role: "assistant", text: reply.text });
      this.setData({ messages: msgs, menuCard: reply.menu_card || null });
    } catch (e) {
      wx.showToast({ title: e.message || "发送失败，请重试", icon: "none" });
      this.setData({ messages: [...this.data.messages, { role: "assistant", text: "抱歉，生成失败，请稍后再试。" }] });
    } finally {
      this.setData({ loading: false });
    }
  },

  // 语音：按住录音（语音识别走微信同声传译插件，本期留接口）
  onRecordStart() {
    this.setData({ recorderActive: true });
    wx.showToast({ title: "录音中…", icon: "none", duration: 600000 });
  },
  async onRecordEnd() {
    this.setData({ recorderActive: false });
    wx.hideToast();
    wx.showToast({ title: "语音识别需接入同声传译插件，暂请用文字输入", icon: "none" });
  },

  // 拍照识菜：chooseMedia 上传后由 tools 层识别（本期占位）
  onTakePhoto() {
    wx.chooseMedia({
      count: 1, mediaType: ["image"], sourceType: ["camera", "album"],
      success: () => {
        wx.showToast({ title: "图片已选择，识别功能后续开放", icon: "none" });
        this.setData({ input: "帮我看看这张图里的食材" });
      }
    });
  },

  onOpenMenu() {
    const card = this.data.menuCard;
    if (card && card.rec_id) wx.navigateTo({ url: `/pages/menu/detail?menu_id=${card.rec_id}` });
    else wx.showToast({ title: "暂无可查看的菜单", icon: "none" });
  },

  onShoppingList() {
    const card = this.data.menuCard;
    if (card && card.rec_id) wx.navigateTo({ url: `/pages/menu/detail?menu_id=${card.rec_id}&tab=shopping` });
    else wx.showToast({ title: "暂无食材清单", icon: "none" });
  }
});
