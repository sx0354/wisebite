// 菜单推荐 / 食材清单：菜品做法与视频链接、双视图采购清单与勾选同步（PRD 4.7 / 4.8 / 4.17 / 图 9-6~9-8）
const api = require("../../utils/api.js");
const { callAgent } = require("../../utils/agent.js");
const ROLE_LABEL = { meat: "荤菜", vegetable: "素菜", soup: "汤品", staple: "主食", side: "配菜" };
const MEAL_LABEL = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "加餐" };
const CATEGORY_ORDER = ["粮油主食", "肉禽蛋", "水产海鲜", "蔬菜菌菇", "奶豆制品", "调味干货", "其他食材"];

function fmtDate(s) {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return s || "";
  return `${Number(m[2])}月${Number(m[3])}日`;
}

// 食材归类（与服务端 shopping.js 同口径），兼容旧版菜单未带 category 字段
function foodCategory(name) {
  const s = String(name || "");
  const rules = [
    ["粮油主食", /大米|小米|燕麦|全麦面包|红薯|土豆|面粉|面条|米饭|玉米|杂粮/],
    ["肉禽蛋", /鸡胸肉|鸡肉|瘦猪肉|猪肉|牛肉|排骨|羊肉|鸡蛋|鸭蛋|鸭肉/],
    ["水产海鲜", /三文鱼|虾|鲈鱼|带鱼|鲫鱼|蟹|贝|鱿鱼|海带/],
    ["蔬菜菌菇", /西兰花|菠菜|番茄(?!酱)|黄瓜|白菜|胡萝卜|冬瓜|茄子|生菜|芹菜|蘑菇|香菇|青椒|豆角|山药|莲藕|香菜/],
    ["奶豆制品", /牛奶|豆腐|豆浆|酸奶|豆干|腐竹|奶酪/],
    ["调味干货", /蒜|姜|葱|盐|油|酱油|生抽|老抽|醋|糖|花椒|胡椒|料酒|芝麻|淀粉|八角|桂皮|干辣椒|蚝油|番茄酱|蜂蜜/]
  ];
  for (const [label, re] of rules) if (re.test(s)) return label;
  return "其他食材";
}

// 按视图把清单分组：按菜品 → 每道菜一组；按采购类别 → 按采购类别分组，同名合并
function buildGroups(items, view) {
  const map = new Map();
  for (const it of items) {
    const title = view === "dish"
      ? (it.dish_group || (it.dishes && it.dishes[0]) || "本餐菜品")
      : (it.category_label || it.category || foodCategory(it.name));
    if (!map.has(title)) map.set(title, []);
    map.get(title).push(it);
  }
  const keys = view === "dish" ? [...map.keys()]
    : CATEGORY_ORDER.filter((k) => map.has(k)).concat([...map.keys()].filter((k) => !CATEGORY_ORDER.includes(k)));
  return keys.map((title) => ({ title, items: map.get(title) }));
}

Page({
  data: {
    menuId: "", menu: null, shopping: [], shopGroups: [], missingDishes: [], view: "dish", viewHint: "",
    checks: {}, checkedCount: 0, allChecked: false, tab: "detail", loading: true,
    fromPush: false, shopHead: "", mode: "self", swappingDish: "",
    loadError: ""
  },
  onLoad(q) {
    const fromPush = q.from === "push";
    // PRD 4.17.5#6：21:30 推送直达「按采购类别」视图
    const view = fromPush || q.view === "category" ? "category" : "dish";
    this.setData({
      menuId: q.menu_id || "",
      tab: q.tab === "shopping" || fromPush ? "shopping" : "detail",
      view,
      fromPush,
      mode: q.mode === "takeout" ? "takeout" : "self"
    });
    this.applyNavTitle();
    this.load();
  },
  applyNavTitle() {
    wx.setNavigationBarTitle({ title: this.data.tab === "shopping" ? "食材清单" : "菜单推荐" });
  },
  onPageScroll(e) { this._scrollTop = e.scrollTop; },
  async load(keepScroll = false) {
    // 推送订阅消息解法：21:30 推送无法预知 menu_id，点进来时补查最近一餐，避免落在「暂无食材」的假空状态
    try {
      let id = this.data.menuId;
      if (!id || id === "undefined" || id === "null") {
        const r = await api.get("/v1/menus", { days: 7 });
        const latest = (r.items || [])[0];
        id = (latest && (latest.rec_id || latest.id)) || "";
        if (id) this.setData({ menuId: id });
      }
      if (!id) {
        this.setData({ loading: false, loadError: "暂无菜单记录，请先在对话页生成一餐" });
        return;
      }
      const [menu, shopping] = await Promise.all([
        api.get("/v1/menu/" + id),
        api.get("/v1/menu/" + id + "/shopping-list", { view: this.data.view })
      ]);
      this.setData({ loadError: "" });
      const view = this.data.view;
      const rawChecks = shopping.checks || {};
      const items = (shopping.items || []).map((it) => {
        const name = it.name || "";
        const useText = view === "dish"
          ? (it.dish_group || (it.dishes && it.dishes[0]) || "本餐")
          : ((it.dishes_display && it.dishes_display.length ? it.dishes_display.join("、") : name)
            + (it.folded_count > 0 ? ` 等 ${it.dish_count} 道` : ""));
        return Object.assign({}, it, {
          check_key: name, // 按食材名归一化，切换视图时勾选状态保持一致
          category_label: it.category_label || foodCategory(name),
          use_text: useText,
          checked: !!(rawChecks[it.key] || rawChecks[name])
        });
      });
      const checks = {};
      for (const i of items) checks[i.check_key] = i.checked;
      const checkedCount = items.filter((i) => checks[i.check_key]).length;
      const allChecked = items.length > 0 && checkedCount === items.length;
      const shopGroups = buildGroups(items, view);
      const viewHint = view === "dish"
        ? "按菜品分组，查看每道菜所需食材；"
        : "按采购类别合并同名食材，用量含 5% 采购损耗；";

      let menuView = null;
      let shopHead = "本餐";
      if (menu) {
        const ns = menu.nutrition_summary || {};
        const mealLabel = MEAL_LABEL[menu.meal_type] || "本餐";
        const servings = Number(ns.servings || menu.servings || 0) || 0;
        const kcal = ns.kcal != null && ns.kcal !== "" ? Math.round(Number(ns.kcal)) : null;
        const dishes = (menu.dishes || []).map((d) => Object.assign({}, d, {
          role_label: ROLE_LABEL[d.role] || "菜品",
          role_cls: d.role || "side",
          kcal: d.kcal != null && d.kcal !== "" ? Math.round(Number(d.kcal)) : null,
          // 单品不展示理由，推荐理由统一在「营养配餐说明」中
          ingredients: (d.ingredients || []).map((ing) => Object.assign({}, ing, {
            display_name: ing.shop_name || ing.standard_name,
            display_amount: ing.shop_amount_g != null ? ing.shop_amount_g : ing.amount_g
          })),
          steps: d.steps || [],
          duration: d.duration || "",
          difficulty: d.difficulty || "",
          video_url: d.video_url || null,
          video_title: d.video_title || null,
          cook_hint: d.cooking_method || ""
        }));
        let takeout = ns.takeout && ns.takeout.dish ? Object.assign({}, ns.takeout, {
          dish: Object.assign({}, ns.takeout.dish, {
            kcal: ns.takeout.dish.kcal != null && ns.takeout.dish.kcal !== "" ? Math.round(Number(ns.takeout.dish.kcal)) : null,
            flavor_options: Array.isArray(ns.takeout.dish.flavor_options) ? ns.takeout.dish.flavor_options : [],
            steps: Array.isArray(ns.takeout.dish.steps) ? ns.takeout.dish.steps : []
          })
        }) : null;
        const explain = ns.explanation || menu.explanation || "按在场成员的硬约束与目标配餐，用量按人数换算，营养为按配料估算值。";
        menuView = Object.assign({}, menu, {
          dishes,
          _meal: mealLabel,
          _kcal: kcal != null ? String(kcal) : "",
          _servings: servings || "—",
          _date: fmtDate(menu.served_date),
          _head: mealLabel + (servings ? ` · ${servings}人` : ""),
          _explain: explain,
          _takeout: takeout
        });
        shopHead = `${mealLabel} · ${servings ? servings + "人" : "—"} · 约 ${kcal != null ? kcal + " kcal" : "--"}`;
      }

      const mode = this.data.mode === "takeout" && !(menuView && menuView._takeout) ? "self" : this.data.mode;
      this.setData({
        menu: menuView,
        shopping: items,
        shopGroups,
        viewHint,
        missingDishes: shopping.missing_dishes || [],
        checks,
        checkedCount,
        allChecked,
        shopHead,
        mode,
        loading: false
      }, () => {
        if (keepScroll && this._scrollTop) wx.pageScrollTo({ scrollTop: this._scrollTop, duration: 0 });
      });
    } catch (e) {
      wx.showToast({ title: e.message || "加载失败", icon: "none" });
      this.setData({ loading: false, loadError: e.message || "菜单加载失败，请重试" });
    }
  },
  retryLoad() {
    this.setData({ loading: true, loadError: "" }, () => this.load(false));
  },
  goChat() {
    wx.switchTab({ url: "/pages/chat/index" });
  },
  // 点菜品 / 点「制作方法」：进入这道菜的做法详情页（食材清单 + 做法步骤 + 制作视频）
  openDish(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const dish = this.data.menu && this.data.menu.dishes && this.data.menu.dishes[idx];
    if (!dish) return;
    try {
      wx.setStorageSync("dishDetail", {
        dish, menu_id: this.data.menuId || "", idx,
        meal_type: (this.data.menu && this.data.menu.meal_type) || "",
        servings: (this.data.menu && this.data.menu._servings) || 0
      });
    } catch (err) { /* ignore */ }
    wx.navigateTo({
      url: `/pages/dish/index?name=${encodeURIComponent(dish.name)}&idx=${idx}&menu_id=${encodeURIComponent(this.data.menuId || "")}`
    });
  },
  // 换一下：只替换这一道菜，原地刷新菜单（含营养合计、配餐说明、食材清单）
  async onSwapDish(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const dish = this.data.menu && this.data.menu.dishes && this.data.menu.dishes[idx];
    const name = (dish && dish.name) || "";
    if (!name || this.data.swappingDish) return;
    if (!this.data.menuId) { wx.showToast({ title: "菜单尚未保存，无法换菜", icon: "none" }); return; }
    // 由 Agent 大模型按全部规则实时生成替换菜（无预设菜库），完成后重新拉取菜单
    this.setData({ swappingDish: name });
    try {
      const app = getApp();
      if (app && app.ensureToken) await app.ensureToken();
      const token = (app && app.globalData && app.globalData.token) || wx.getStorageSync("token") || "";
      const cid = wx.getStorageSync("conversationId") || "c_" + Date.now();
      const reply = await callAgent({
        text: `换一道菜：把「${name}」换掉（菜单 ${this.data.menuId}）`,
        conversation_id: cid,
        token
      });
      const card = reply && reply.menu_card && reply.menu_card.type === "menu_card" ? reply.menu_card : null;
      const to = card && card.swapped && card.swapped.to;
      wx.showToast({ title: to ? `已换成「${to}」` : (card ? "已换一道菜" : String((reply && reply.text) || "换菜失败，请稍后再试").slice(0, 30)), icon: "none" });
      this.setData({ swappingDish: "" });
      if (card) await this.load(true);
    } catch (err) {
      this.setData({ swappingDish: "" });
      wx.showToast({ title: (err && err.message) || "换菜失败，请稍后再试", icon: "none" });
    }
  },
  noop() {},
  openVideo(e) {
    const url = e.currentTarget.dataset.url;
    const title = e.currentTarget.dataset.title || "制作视频";
    if (!url) { wx.showToast({ title: "暂无匹配视频", icon: "none" }); return; }
    wx.navigateTo({
      url: "/pages/webview/index?url=" + encodeURIComponent(url) + "&title=" + encodeURIComponent(title),
      fail: () => {
        wx.setClipboardData({ data: url });
        wx.showToast({ title: "视频链接已复制，请在浏览器打开", icon: "none" });
      }
    });
  },
  copyVideoUrl(e) {
    const url = e.currentTarget.dataset.url;
    if (!url) return;
    wx.setClipboardData({ data: url });
    wx.showToast({ title: "视频链接已复制", icon: "none" });
  },
  switchMode(e) {
    const m = e.currentTarget.dataset.m === "takeout" ? "takeout" : "self";
    if (m === "takeout" && !(this.data.menu && this.data.menu._takeout)) return;
    this.setData({ mode: m });
  },
  switchView(e) {
    const v = e.currentTarget.dataset.v;
    if (v === this.data.view) return;
    this.setData({ view: v }, () => this.load(true));
  },
  // 换一桌（PRD 4.5.7）：整桌重新配餐（排除本次已出现的菜），回到对话页由助理重新出卡
  onSwap() {
    if (this.data.loading) return;
    wx.setStorageSync("pendingQuery", "换一换");
    wx.switchTab({ url: "/pages/chat/index" });
  },
  switchTab(e) {
    const tab = e.currentTarget.dataset.t;
    if (tab === this.data.tab) return;
    this.setData({ tab }, () => this.applyNavTitle());
  },
  goShopping() {
    if (this.data.mode === "takeout") {
      wx.showToast({ title: "外卖不需要采购，切回「大厨」可看食材清单", icon: "none" });
      return;
    }
    this.setData({ tab: "shopping" }, () => this.applyNavTitle());
  },
  takeoutHint() { wx.showToast({ title: "外卖功能近期推出，敬请期待", icon: "none" }); },
  onCheckTap(e) {
    const key = e.currentTarget.dataset.key;
    if (!key) return;
    const checked = !this.data.checks[key];
    const checks = Object.assign({}, this.data.checks, { [key]: checked });
    const checkedCount = this.data.shopping.filter((i) => checks[i.check_key]).length;
    const allChecked = this.data.shopping.length > 0 && checkedCount === this.data.shopping.length;
    this.setData({ checks, checkedCount, allChecked });
    const item = this.data.shopping.find((i) => i.check_key === key);
    if (item) this.persistChecks({ [item.key]: checked });
  },
  toggleAll() {
    if (this.data.allChecked) { this.clearAll(); return; }
    this.selectAll();
  },
  selectAll() {
    const checks = {};
    const patch = {};
    for (const i of this.data.shopping) { checks[i.check_key] = true; patch[i.key] = true; }
    this.setData({ checks, checkedCount: this.data.shopping.length, allChecked: this.data.shopping.length > 0 });
    this.persistChecks(patch);
  },
  clearAll() {
    const checks = {};
    const patch = {};
    for (const i of this.data.shopping) { checks[i.check_key] = false; patch[i.key] = false; }
    this.setData({ checks, checkedCount: 0, allChecked: false });
    this.persistChecks(patch);
  },
  copyList() {
    const selected = this.data.shopping.filter((i) => this.data.checks[i.check_key]);
    const lines = (selected.length ? selected : this.data.shopping)
      .map((i) => `${i.name} ${i.amount_text || (i.amount_g + "克")}`);
    if (!lines.length) { wx.showToast({ title: "暂无食材，先生成菜单", icon: "none" }); return; }
    wx.setClipboardData({ data: "食材清单：\n" + lines.join("\n") });
  },
  async persistChecks(patch) {
    for (const [item_key, checked] of Object.entries(patch)) {
      try { await api.post("/v1/menu/" + this.data.menuId + "/shopping-list/check", { item_key, checked }); }
      catch (err) { wx.showToast({ title: "勾选同步失败", icon: "none" }); }
    }
  }
});
