// 对话主页：文字/语音/拍照提问、消息流与菜单卡；
// 首启完成（创建/加入家庭）后进入；中部按新/老用户显示一行问候 + 3 条快捷指引。
const { callAgent } = require("../../utils/agent.js");
const api = require("../../utils/api.js");
const subscribe = require("../../utils/subscribe.js");
const greeting = require("../../utils/greeting.js");
const voice = require("../../utils/voice.js");
const app = getApp();

// 消息时间（HH:mm，本地设备时间即北京时间）
const hhmm = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
// 消息流每条的稳定唯一键（wx:key 用；用自增 id 避免 wx:key="index" 时历史卡复用错位/不显示）
let msgSeq = 0;
const nid = () => `m${++msgSeq}`;

// 发送后立即显示的进度文案（不等服务端事件）：先给「正在…」小字，服务端真正出餐时再下发准确进度覆盖
const SWAP_TEXT_RE = /^(帮我|给我|再)?(换一换|换菜|换一批|换个菜|换几个菜|换一下|换换|重新推荐|重新配餐|重新来一桌|不想吃这些|都不要)/;
const MENU_TEXT_RE = /(吃什么|吃啥|推荐|菜谱|菜|早餐|午餐|晚餐|早饭|午饭|晚饭|夜宵|搭配|可以|好的?|行|生成|确认|换一换)/;
function initialProgress(text) {
  const t = String(text || "");
  if (SWAP_TEXT_RE.test(t)) return "正在为您换一换…";
  if (MENU_TEXT_RE.test(t)) return "正在为您配餐…";
  return "正在思考中…";
}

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
    messages: [], input: "", loading: false, menuCard: null, progressText: "",
    recorderActive: false, textMode: false, hasConversation: false,
    familyId: "", familyCode: "", quickPrompts: ["现在吃什么", "3个人清淡点", "帮我家搭配午餐"],
    heroTitle: "", heroSub: "", guides: [], isNewUser: true,
    features: FEATURES, allOpen: false, showInvite: false, swappingDish: ""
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
    // 节日/节气：新老用户都显示节日祝福语；平日新用户固定文案、老用户按时段问候
    const fest = greeting.festivalGreeting(new Date());
    const heroTitle = fest || (isNew ? "主人，我是您的饮食专属助理！" : greeting.oldUserGreeting(new Date()));
    const heroSub = isNew ? "先建立身体档案，再试试您的第一份专属菜谱" : "按当前时间与家庭状态，整理了 3 件可以马上做的事";
    this.setData({ isNewUser: isNew, heroTitle, heroSub, guides: isNew ? NEW_GUIDES : OLD_GUIDES });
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
      // 对话式一次一问建档：切到文字输入，逐题作答并自动入库
      this.setData({ textMode: true });
      this.sendText("我要创建第一份身体档案，请一次问我一个问题，我来说您来记。");
      return;
    }
    if (key === "new-menu") {
      this.sendText("快来帮我推荐第一份菜谱吧，现在吃什么？");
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
    if (key === "menu") { this.sendText("现在吃什么"); return; }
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

  // 微信好友转发：携带家庭 ID（invite），好友点开首启页后可直接申请加入该家庭
  onShareAppMessage() {
    const from = app.globalData.familyCode || wx.getStorageSync("familyCode") || "";
    return {
      title: "知食AI管家 · 吃出味道，吃到健康，邀您一起管理全家饮食",
      path: "/pages/welcome/index" + (from ? "?invite=" + encodeURIComponent(from) + "&from=" + encodeURIComponent(from) : "")
    };
  },

  toggleMode() { this.setData({ textMode: !this.data.textMode }); },

  pushWelcome() {
    this.setData({
      messages: [{
        id: nid(),
        role: "assistant",
        text: "你好，我是知食AI管家。告诉我这顿几个人、想吃什么口味，我来帮你搭配。",
        welcome: true
      }]
    });
  },

  onInput(e) { this.setData({ input: e.detail.value }); },

  async onSend() {
    const text = (this.data.input || "").trim();
    if (!text || this.data.loading) return;
    this.setData({ input: "" });
    await this._sendText(text, true);
  },

  // 失败提示里的「重试」：移除失败气泡，用同一句原话重新请求，不重复追加用户消息
  async onRetry(e) {
    const text = e.currentTarget.dataset.text;
    if (!text || this.data.loading) return;
    const remain = this.data.messages.filter((m) => !(m.error && m.retryText === text));
    this.setData({ messages: remain });
    await this._sendText(text, false);
  },

  async _sendText(text, echo) {
    if (!text || this.data.loading) return;
    // 静默累积订阅额度：用户已勾选「总是保持」时不弹窗、自动攒一条推送额度（无感）。
    subscribe.quietGrant().catch(() => {});
    wx.setStorageSync("everChatted", 1);
    // 上一张菜单卡归档进消息流保留（不再随新提问消失），当前最新卡片单独显示在底部
    const prevCard = this.data.menuCard;
    const archived = prevCard ? [{ id: nid(), role: "card", card: prevCard, time: hhmm() }] : [];
    const base = echo
      ? [...this.data.messages, ...archived, { id: nid(), role: "user", text, time: hhmm() }]
      : [...this.data.messages, ...archived];
    // 一发完消息就立即显示「正在…」进度小字，消除等待感
    this.setData({
      messages: base, input: "", loading: true, progressText: initialProgress(text),
      hasConversation: true, menuCard: null, swappingDish: ""
    });
    try {
      await app.ensureToken();
      const token = app.globalData.token || this.data.token;
      if (!token) { wx.showToast({ title: "登录中，请稍后再试", icon: "none" }); return; }
      const reply = await callAgent({
        text,
        conversation_id: app.globalData.conversationId,
        token,
        // 仅在真正出餐时服务端才下发进度提示，其它话题（查询/档案/无关闲聊）不显示配餐提示语
        onProgress: (t) => { if (t) this.setData({ progressText: t }); }
      });
      const msgs = [...this.data.messages];
      const card = reply.menu_card || null;
      // 出菜品时只展示菜单卡，不再显示菜单卡前的文本摘要气泡（如「午餐建议 · 1 人：共 2 道菜…」）
      if (reply.text && !(card && card.type === "menu_card")) msgs.push({ id: nid(), role: "assistant", text: reply.text, time: hhmm() });
      this.setData({ messages: msgs, menuCard: card });
      // 出卡后仅在极端情况（旧版缓存卡片缺说明/缺步骤）才向接口补齐；正常新菜全部字段均由 AI 实时生成随卡返回，不再二次覆盖
      if (card && card.type === "menu_card" && card.rec_id && this._cardNeedsEnrich(card)) this._enrichCard(card.rec_id);
    } catch (e) {
      console.warn("agent request failed:", e && (e.code || e.message));
      const msgs = [...this.data.messages, {
        id: nid(),
        role: "assistant",
        text: "抱歉目前访问人数多，请稍候重试！",
        retryText: text,
        error: true,
        time: hhmm()
      }];
      this.setData({ messages: msgs, menuCard: null });
    } finally {
      this.setData({ loading: false, progressText: "" });
    }
  },

  // 语音：按住说话（微信同声传译插件 0.3.10，按住开始识别，松开结束并自动发送）
  onRecordStart() {
    if (this.data.loading) return;
    if (this.data.recorderActive) return;
    if (!voice.isAvailable()) {
      wx.showToast({ title: "当前环境不支持语音识别，请切换文字输入", icon: "none" });
      return;
    }
    this._voiceHolding = true;
    this._voiceCancelled = false;
    voice.ensureRecordAuth(() => {
      if (!this._voiceHolding) return;
      this.setData({ recorderActive: true });
      voice.startRecording({
        onStart: () => { if (this._voiceHolding) this.setData({ recorderActive: true }); },
        onStop: (res) => {
          this.setData({ recorderActive: false });
          if (this._voiceCancelled) return;
          this.handleChatSpeech((res && res.result) || "");
        },
        onError: (err) => {
          this.setData({ recorderActive: false });
          if (this._voiceCancelled) return;
          wx.showToast({ title: voice.errorMessage(err), icon: "none" });
        }
      }, { duration: 60000, lang: "zh_CN" });
    }, () => {
      this._voiceHolding = false;
      this.setData({ recorderActive: false });
    });
  },
  onRecordEnd() {
    const wasHolding = !!this._voiceHolding;
    this._voiceHolding = false;
    if (!this.data.recorderActive) {
      if (wasHolding && !this.data.loading) wx.showToast({ title: "请按住说话，说完再松开", icon: "none" });
      return;
    }
    this.setData({ recorderActive: false });
    voice.stopRecording();
  },
  // 语音识别结果：非空直接作为用户消息发送
  handleChatSpeech(text) {
    const raw = String(text || "").trim();
    if (!raw) { wx.showToast({ title: "没有听清，请按住再说一次", icon: "none" }); return; }
    if (this.data.loading) return;
    this.setData({ input: "" });
    this._sendText(raw, true);
  },
  onHide() {
    if (this.data.recorderActive || this._voiceHolding) {
      this._voiceCancelled = true;
      this._voiceHolding = false;
      voice.stopRecording();
      this.setData({ recorderActive: false });
    }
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

  // 菜单卡下方小按钮：邀请（与邀请有礼一致）、换一桌、复制菜单（功能名常显在图标下方）
  onInvite() { this.setData({ showInvite: true }); },

  // 卡片是否确实缺少说明或做法步骤（仅历史/异常数据才需要向接口补齐）
  _cardNeedsEnrich(card) {
    const dishes = (card && card.dishes) || [];
    if (!dishes.length) return false;
    return dishes.some((d) => !d || !Array.isArray(d.steps) || !d.steps.length);
  },

  // 补全菜单卡里每道菜的说明文字（description）与做法步骤：仅在卡片缺字段时从已落库的菜单读取（不改写、不套模板）
  async _enrichCard(recId) {
    try {
      const m = await api.get("/v1/menu/" + recId);
      const cur = this.data.menuCard;
      const inCurrent = !!(cur && cur.rec_id === recId);
      const hist = (this.data.messages || []).find((x) => x.role === "card" && x.card && x.card.rec_id === recId);
      const target = inCurrent ? cur : (hist && hist.card);
      if (!target) return;
      const ns = m.nutrition_summary || {};
      const next = Object.assign({}, target, {
        dishes: (m.dishes && m.dishes.length) ? m.dishes : target.dishes,
        nutrition_summary: Object.assign({}, target.nutrition_summary || {}, ns),
        explanation: ns.explanation || target.explanation || ""
      });
      if (inCurrent) {
        this.setData({ menuCard: next });
      } else {
        const msgs = this.data.messages.map((x) => (x.role === "card" && x.card && x.card.rec_id === recId) ? Object.assign({}, x, { card: next }) : x);
        this.setData({ messages: msgs });
      }
    } catch (e) { /* 补全失败不影响已展示的菜单卡 */ }
  },

  // 点菜品（或「制作方法」）：进入这道菜的做法详情页（食材清单 / 做法步骤 / 制作视频）
  onOpenDish(e) {
    const d = e.detail || {};
    const hi = e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.hi : undefined;
    const card = (hi !== undefined && hi !== "") ? ((this.data.messages[Number(hi)] || {}).card) : this.data.menuCard;
    if (!card) return;
    const dish = (card.dishes || [])[Number(d.idx)] || null;
    if (!dish) return;
    const name = dish.name || d.name || "";
    try {
      wx.setStorageSync("dishDetail", {
        dish, menu_id: card.rec_id || "", idx: Number(d.idx) || 0,
        meal_type: card.meal_type || "", servings: card.servings || (card.nutrition_summary && card.nutrition_summary.servings) || 0
      });
    } catch (err) { /* 缓存失败不影响跳转，详情页会按菜单重新拉取 */ }
    wx.navigateTo({
      url: `/pages/dish/index?name=${encodeURIComponent(name)}&idx=${Number(d.idx) || 0}&menu_id=${encodeURIComponent(card.rec_id || "")}`
    });
  },

  // 换一下：只替换这一道菜，菜单卡原地刷新（菜名、做法、营养合计、营养配餐说明同步更新）
  async onSwapDish(e) {
    const d = e.detail || {};
    const hi = e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.hi : undefined;
    if (hi !== undefined && hi !== "") {
      wx.showToast({ title: "这是之前的推荐，请对最新菜单换菜", icon: "none" });
      return;
    }
    const card = this.data.menuCard;
    const name = d.name || "";
    if (!card || !name || this.data.swappingDish) return;
    const recId = card.rec_id;
    if (!recId) { wx.showToast({ title: "这道菜单还没保存，请重新生成", icon: "none" }); return; }
    // 单菜换菜同样由大模型实时推理生成（无预设菜库）：把请求交给 Agent，由 Agent 按 PRD 4.4.1~4.4.6 重新生成这一道菜并落库
    this.setData({ swappingDish: name, loading: true, progressText: "正在为您换一道菜…" });
    try {
      await app.ensureToken();
      const token = app.globalData.token || wx.getStorageSync("token") || "";
      const cid = app.globalData.conversationId || wx.getStorageSync("conversationId") || ("c_" + Date.now());
      const reply = await callAgent({
        text: `换一道菜：把「${name}」换掉（菜单 ${recId}）`,
        conversation_id: cid,
        token
      });
      const nextCard = reply && reply.menu_card && reply.menu_card.type === "menu_card" ? reply.menu_card : null;
      if (nextCard) {
        this.setData({ menuCard: nextCard, swappingDish: "", loading: false, progressText: "" });
        const to = nextCard.swapped && nextCard.swapped.to;
        wx.showToast({ title: to ? `已换成「${to}」` : "已换一道菜", icon: "none" });
      } else {
        this.setData({ swappingDish: "", loading: false, progressText: "" });
        wx.showToast({ title: String((reply && reply.text) || "换菜失败，请稍后再试").replace(/^[^：:]*[：:]/, "").slice(0, 30), icon: "none" });
      }
    } catch (err) {
      this.setData({ swappingDish: "", loading: false, progressText: "" });
      wx.showToast({ title: (err && err.message) || "换菜失败，请稍后再试", icon: "none" });
    }
  },

  // 换一桌：整桌重新配餐（排除本次已出现的菜），回到对话由助理重新出卡
  onSwap() {
    if (this.data.loading) return;
    this._sendText("换一换", true);
  },
  onCopyMenu() {
    const card = this.data.menuCard;
    if (!card) return;
    const mealMap = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "加餐" };
    const ns = card.nutrition_summary || {};
    const dishes = (card.dishes || []).map((d) => `· ${d.name}${d.kcal != null ? `（约 ${Math.round(Number(d.kcal))} kcal）` : ""}`);
    const lines = [
      `${mealMap[card.meal_type] || "本餐"}推荐 · ${card.servings || 1}人`,
      ...dishes,
      `合计约 ${ns.kcal != null ? Math.round(Number(ns.kcal)) : "--"} kcal`
    ];
    wx.setClipboardData({ data: lines.join("\n") });
  },

  onOpenMenu() {
    const card = this.data.menuCard;
    if (card && card.rec_id) wx.navigateTo({ url: `/pages/menu/detail?menu_id=${card.rec_id}` });
    else wx.showToast({ title: "暂无可查看的菜单", icon: "none" });
  },

  onShoppingList(e) {
    const hi = e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.hi : undefined;
    const card = (hi !== undefined && hi !== "") ? ((this.data.messages[Number(hi)] || {}).card) : this.data.menuCard;
    if (card && card.rec_id) wx.navigateTo({ url: `/pages/menu/detail?menu_id=${card.rec_id}&tab=shopping` });
    else wx.showToast({ title: "暂无食材清单", icon: "none" });
  }
});
