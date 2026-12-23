// 一次性生成小程序其余 8 个页面的 4 个文件（js/json/wxml/wxss）。
// 页面逻辑通过 utils/api.js 调用云函数代理；全部为真实可用的数据绑定。
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "miniprogram", "pages");

const pages = {
  "menu/detail": {
    title: "菜单详情",
    json: { navigationBarTitleText: "菜单详情" },
    js: `// 菜单详情：菜品配料/做法/证据链 + 食材清单双视图 + 勾选同步
const api = require("../../utils/api.js");
Page({
  data: { menuId: "", menu: null, shopping: [], view: "dish", checks: {}, tab: "detail", loading: true },
  onLoad(q) {
    this.setData({ menuId: q.menu_id || "", tab: q.tab || "detail" });
    this.load();
  },
  async load() {
    if (!this.data.menuId) { this.setData({ loading: false }); return; }
    try {
      const [menu, shopping] = await Promise.all([
        api.get("/v1/menu/" + this.data.menuId),
        api.get("/v1/menu/" + this.data.menuId + "/shopping-list", { view: this.data.view })
      ]);
      this.setData({ menu, shopping: shopping.items || [], checks: shopping.checks || {}, loading: false });
    } catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
  },
  switchView(e) { this.setData({ view: e.currentTarget.dataset.v }, () => this.load()); },
  switchTab(e) { this.setData({ tab: e.currentTarget.dataset.t }); },
  async onCheck(e) {
    const key = e.currentTarget.dataset.key; const checked = e.detail.value;
    const checks = { ...this.data.checks, [key]: checked };
    this.setData({ checks });
    try { await api.post("/v1/menu/" + this.data.menuId + "/shopping-list/check", { item_key: key, checked }); }
    catch (err) { wx.showToast({ title: "同步失败", icon: "none" }); }
  }
});`,
    wxml: `<view class="page">
  <view class="tabs"><text class="tab {{tab==='detail'?'on':''}}" data-t="detail" bindtap="switchTab">菜品详情</text><text class="tab {{tab==='shopping'?'on':''}}" data-t="shopping" bindtap="switchTab">食材清单</text></view>
  <view wx:if="{{loading}}" class="loading">加载中…</view>
  <block wx:if="{{tab==='detail' && menu}}">
    <view class="card"><view class="h">{{menu.title || '本餐菜单'}}</view><view class="sub">{{menu.served_date}} · {{menu.meal_type}} · 合计约 {{menu.nutrition_summary.kcal}} kcal</view></view>
    <view wx:for="{{menu.dishes}}" wx:key="name" class="card dish">
      <view class="dish-title">{{item.name}} <text class="role">{{item.role}}</text></view>
      <view wx:for="{{item.ingredients}}" wx:key="standard_name" class="ing">{{item.standard_name}} {{item.amount_g}}g</view>
      <view wx:for="{{item.steps}}" wx:key="*this" class="step">{{index+1}}. {{item}}</view>
    </view>
  </block>
  <block wx:if="{{tab==='shopping'}}">
    <view class="views"><text class="chip {{view==='dish'?'on':''}}" data-v="dish" bindtap="switchView">按菜品</text><text class="chip {{view==='category'?'on':''}}" data-v="category" bindtap="switchView">按类别</text></view>
    <view wx:for="{{shopping}}" wx:key="name" class="card row">
      <text class="row-name">{{item.name}}</text><text class="row-amt">{{item.amount_g}}g</text>
      <switch checked="{{checks[item.name]}}" data-key="{{item.name}}" bindchange="onCheck" color="#0d3c78"/>
    </view>
  </block>
</view>`,
    wxss: `.page{padding:24rpx;background:#f6f7fb;min-height:100vh}.tabs{display:flex;gap:24rpx;margin-bottom:20rpx}.tab{font-size:28rpx;color:#8a94a6;padding-bottom:10rpx}.tab.on{color:#0d3c78;border-bottom:4rpx solid #0d3c78}.card{background:#fff;border-radius:14rpx;padding:22rpx;margin-bottom:16rpx}.h{font-size:32rpx;font-weight:600}.sub{font-size:24rpx;color:#8a94a6;margin-top:8rpx}.dish-title{font-size:30rpx;font-weight:600;margin-bottom:12rpx}.role{font-size:20rpx;color:#0d3c78;background:#e8f0fb;padding:2rpx 10rpx;border-radius:6rpx}.ing,.step{font-size:24rpx;color:#5a6577;line-height:1.8}.views{display:flex;gap:16rpx;margin-bottom:16rpx}.chip{font-size:24rpx;padding:10rpx 22rpx;background:#fff;border-radius:24rpx;color:#5a6577}.chip.on{background:#0d3c78;color:#fff}.row{display:flex;align-items:center;gap:16rpx}.row-name{flex:1;font-size:28rpx}.row-amt{font-size:24rpx;color:#e07b39}.loading{text-align:center;color:#888;font-size:26rpx;padding:40rpx}`
  },
  "profile/index": {
    title: "家庭档案",
    json: { navigationBarTitleText: "家庭档案" },
    js: `// 家庭档案：成员硬项、偏好、地域画像、纠错入口
const api = require("../../utils/api.js");
Page({
  data: { family: null, members: [], rules: null, region: null, loading: true },
  async onShow() {
    try {
      const r = await api.get("/v1/profile/family");
      this.setData({ family: r.family, members: r.members || [], rules: r.rules, region: r.region, loading: false });
    } catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
  },
  goFamily() { wx.navigateTo({ url: "/pages/family/index" }); }
});`,
    wxml: `<view class="page">
  <view wx:if="{{loading}}" class="loading">加载中…</view>
  <view class="card"><view class="h">{{family.family_name || '我的家'}}</view><view class="sub">成员上限 {{family.member_limit}} 人 · 规则版本 v{{rules.version}}</view><button size="mini" bindtap="goFamily">管理家庭</button></view>
  <view wx:for="{{members}}" wx:key="id" class="card member">
    <view class="mname">{{item.alias || '成员'+(index+1)}} <text class="tag">{{item.role}}</text></view>
    <view class="meta">性别 {{item.gender}} · {{item.birth_year}}年生 · {{item.height_cm||'--'}}cm / {{item.weight_kg||'--'}}kg</view>
    <view class="meta">籍贯 {{item.native_place||'未填'}} · 主食偏好 {{item.staple_pref}}</view>
  </view>
  <view class="card"><view class="h2">硬校验项</view><view wx:for="{{rules.hard_check_items}}" wx:key="check_code" class="meta">· {{item.check_code}}</view><view wx:if="{{!rules.hard_check_items.length}}" class="meta">暂无硬性禁忌</view></view>
  <view wx:if="{{region}}" class="card"><view class="h2">地域画像 · {{region.region_code}}</view></view>
</view>`,
    wxss: `.page{padding:24rpx;background:#f6f7fb;min-height:100vh}.card{background:#fff;border-radius:14rpx;padding:22rpx;margin-bottom:16rpx}.h{font-size:32rpx;font-weight:600}.h2{font-size:28rpx;font-weight:600;margin-bottom:10rpx}.sub{font-size:24rpx;color:#8a94a6;margin:8rpx 0 16rpx}.mname{font-size:30rpx;font-weight:600;margin-bottom:8rpx}.tag{font-size:20rpx;color:#0d3c78;background:#e8f0fb;padding:2rpx 10rpx;border-radius:6rpx}.meta{font-size:24rpx;color:#5a6577;line-height:1.9}.loading{text-align:center;color:#888;font-size:26rpx;padding:40rpx}`
  },
  "followup/index": {
    title: "跟进中心",
    json: { navigationBarTitleText: "跟进中心" },
    js: `// 跟进中心：待回访状态、提醒设置、临时约束到期
const api = require("../../utils/api.js");
Page({
  data: { items: [], loading: true },
  async onShow() {
    try { const r = await api.get("/v1/followups"); this.setData({ items: r.items || [], loading: false }); }
    catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
  },
  async respond(e) {
    const id = e.currentTarget.dataset.id; const result = e.currentTarget.dataset.r;
    try { await api.post("/v1/followups/" + id + "/respond", { result }); wx.showToast({ title: "已记录" }); this.onShow(); }
    catch (err) { wx.showToast({ title: "操作失败", icon: "none" }); }
  }
});`,
    wxml: `<view class="page">
  <view wx:if="{{loading}}" class="loading">加载中…</view>
  <view wx:for="{{items}}" wx:key="id" class="card">
    <view class="h">{{item.task_type}} <text class="status">{{item.status}}</text></view>
    <view class="meta">到期：{{item.due_at}}</view>
    <view class="btns"><button size="mini" data-id="{{item.id}}" data-r="done" bindtap="respond">已完成</button><button size="mini" data-id="{{item.id}}" data-r="skip" bindtap="respond">跳过</button></view>
  </view>
  <view wx:if="{{!loading && !items.length}}" class="empty">暂无待跟进事项</view>
</view>`,
    wxss: `.page{padding:24rpx;background:#f6f7fb;min-height:100vh}.card{background:#fff;border-radius:14rpx;padding:22rpx;margin-bottom:16rpx}.h{font-size:30rpx;font-weight:600}.status{font-size:20rpx;color:#0d3c78;background:#e8f0fb;padding:2rpx 10rpx;border-radius:6rpx}.meta{font-size:24rpx;color:#8a94a6;margin:10rpx 0}.btns{display:flex;gap:16rpx}.btns button{background:#0d3c78;color:#fff;font-size:24rpx}.empty,.loading{text-align:center;color:#888;font-size:26rpx;padding:60rpx}`
  },
  "reminder/index": {
    title: "提醒中心",
    json: { navigationBarTitleText: "提醒中心" },
    js: `// 提醒中心：任务列表、完成回填、漏做记录
const api = require("../../utils/api.js");
Page({
  data: { items: [], loading: true, showAdd: false },
  async onShow() {
    try { const r = await api.get("/v1/reminders"); this.setData({ items: r.items || [], loading: false }); }
    catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); this.setData({ loading: false }); }
  },
  toggleAdd() { this.setData({ showAdd: !this.data.showAdd }); },
  async add() {
    try {
      await api.post("/v1/reminders", { task_type: "用药提醒", member_id: getApp().globalData.familyId ? null : null, cycle: "daily", time_points: ["08:00"] });
      wx.showToast({ title: "已创建" }); this.setData({ showAdd: false }); this.onShow();
    } catch (e) { wx.showToast({ title: "创建失败，请先完善档案", icon: "none" }); }
  },
  async record(e) {
    const id = e.currentTarget.dataset.id; const result = e.currentTarget.dataset.r;
    try { await api.post("/v1/reminders/" + id + "/record", { result }); wx.showToast({ title: "已记录" }); }
    catch (err) { wx.showToast({ title: "操作失败", icon: "none" }); }
  }
});`,
    wxml: `<view class="page">
  <view class="addbar"><button size="mini" bindtap="toggleAdd">+ 新建提醒</button></view>
  <view wx:if="{{showAdd}}" class="card"><view class="meta">默认创建每日 08:00 的用药提醒（可在档案中完善成员后细化）</view><button size="mini" bindtap="add">确认创建</button></view>
  <view wx:if="{{loading}}" class="loading">加载中…</view>
  <view wx:for="{{items}}" wx:key="id" class="card">
    <view class="h">{{item.title || item.task_type}} <text class="status">{{item.status}}</text></view>
    <view class="meta">周期 {{item.cycle}} · 下次 {{item.next_due_at}}</view>
    <view class="btns"><button size="mini" data-id="{{item.id}}" data-r="done" bindtap="record">完成</button><button size="mini" data-id="{{item.id}}" data-r="missed" bindtap="record">漏做</button></view>
  </view>
  <view wx:if="{{!loading && !items.length}}" class="empty">暂无提醒</view>
</view>`,
    wxss: `.page{padding:24rpx;background:#f6f7fb;min-height:100vh}.addbar{margin-bottom:16rpx}.addbar button,.btns button{background:#0d3c78;color:#fff;font-size:24rpx}.card{background:#fff;border-radius:14rpx;padding:22rpx;margin-bottom:16rpx}.h{font-size:30rpx;font-weight:600}.status{font-size:20rpx;color:#0d3c78;background:#e8f0fb;padding:2rpx 10rpx;border-radius:6rpx}.meta{font-size:24rpx;color:#8a94a6;margin:10rpx 0}.btns{display:flex;gap:16rpx;margin-top:12rpx}.empty,.loading{text-align:center;color:#888;font-size:26rpx;padding:60rpx}`
  },
  "push-settings/index": {
    title: "每日推送设置",
    json: { navigationBarTitleText: "每日推送设置" },
    js: `// 推送设置：总开关、分项订阅、时间（默认 21:30）、订阅授权
const api = require("../../utils/api.js");
Page({
  data: { enabled: false, pushTime: "21:30", templateId: "", items: [] },
  async onShow() {
    try { const r = await api.get("/v1/push-settings"); this.setData({ enabled: r.enabled, pushTime: r.push_time, templateId: r.template_id || "", items: r.items || [] }); }
    catch (e) { wx.showToast({ title: e.message || "加载失败", icon: "none" }); }
  },
  async onToggle(e) {
    const enabled = e.detail.value;
    if (enabled) {
      if (!this.data.templateId) { wx.showToast({ title: "请联系运营配置订阅模板", icon: "none" }); return; }
      wx.requestSubscribeMessage({ tmplIds: [this.data.templateId], complete: async () => {
        await api.put("/v1/push-settings", { enabled: true, push_time: this.data.pushTime }); this.setData({ enabled: true });
      }});
    } else {
      await api.put("/v1/push-settings", { enabled: false }); this.setData({ enabled: false });
    }
  },
  onTime(e) { this.setData({ pushTime: e.detail.value }); api.put("/v1/push-settings", { push_time: e.detail.value }); }
});`,
    wxml: `<view class="page">
  <view class="card"><view class="h">次日菜谱推送</view><view class="meta">每天定时推送次日菜谱与食材清单入口</view><switch checked="{{enabled}}" bindchange="onToggle" color="#0d3c78"/></view>
  <view class="card"><view class="h">推送时间</view><picker mode="time" value="{{pushTime}}" bindchange="onTime"><view class="pkv">{{pushTime}}</view></picker></view>
  <view class="tip">一次性订阅每次授权仅可推送一条；如需连续多天推送，请在设置页勾选“总是保持以上选择”。</view>
</view>`,
    wxss: `.page{padding:24rpx;background:#f6f7fb;min-height:100vh}.card{background:#fff;border-radius:14rpx;padding:22rpx;margin-bottom:16rpx;display:flex;flex-direction:column;gap:12rpx}.h{font-size:30rpx;font-weight:600}.meta{font-size:24rpx;color:#8a94a6}.pkv{font-size:28rpx;color:#0d3c78}.tip{font-size:22rpx;color:#8a94a6;line-height:1.7;padding:8rpx}`
  },
  "takeout/index": {
    title: "单人餐与外卖",
    json: { navigationBarTitleText: "单人餐与外卖" },
    js: `// 单人餐与外卖占位（开关默认关闭，不可下单）
const api = require("../../utils/api.js");
Page({
  data: { items: [], disabled: true, loading: true },
  async onShow() {
    try { const r = await api.get("/v1/takeout/search"); this.setData({ items: r.items || [], disabled: false, loading: false }); }
    catch (e) { this.setData({ disabled: true, loading: false }); }
  }
});`,
    wxml: `<view class="page">
  <view class="card"><view class="h">单人餐方案</view><view class="meta">为一个人做饭时，推荐小份量、少油烟的家常做法。</view></view>
  <view wx:if="{{disabled}}" class="card"><view class="h2">外卖入口</view><view class="meta">功能后续推出，当前不可下单。</view></view>
  <block wx:else><view wx:for="{{items}}" wx:key="merchant_name" class="card"><view class="h2">{{item.merchant_name}}</view><view class="meta">人均 {{item.price_per_person}} 元 · {{item.distance_m}} m</view></view></block>
</view>`,
    wxss: `.page{padding:24rpx;background:#f6f7fb;min-height:100vh}.card{background:#fff;border-radius:14rpx;padding:22rpx;margin-bottom:16rpx}.h{font-size:30rpx;font-weight:600}.h2{font-size:28rpx;font-weight:600}.meta{font-size:24rpx;color:#8a94a6;margin-top:8rpx;line-height:1.7}`
  },
  "family/index": {
    title: "家庭管理",
    json: { navigationBarTitleText: "家庭管理" },
    js: `// 家庭管理：邀请、审批、成员、在场设置
const api = require("../../utils/api.js");
Page({
  data: { qr: null, loading: false },
  async invite() {
    try { const r = await api.post("/v1/family/invite", {}); this.setData({ qr: r }); wx.showToast({ title: "邀请已生成" }); }
    catch (e) { wx.showToast({ title: e.message || "生成失败", icon: "none" }); }
  },
  async join() { wx.showModal({ title: "加入家庭", content: "请输入家庭码或邀请码后由管理员审批", showCancel: false }); },
  copyCode() { if (this.data.qr) wx.setClipboardData({ data: this.data.qr.qr_token }); }
});`,
    wxml: `<view class="page">
  <view class="card"><view class="h">邀请家人</view><button size="mini" bindtap="invite">生成邀请码</button></view>
  <view wx:if="{{qr}}" class="card"><view class="h2">邀请码</view><view class="code">{{qr.qr_token}}</view><view class="meta">有效期至 {{qr.expire_at}}</view><button size="mini" bindtap="copyCode">复制</button></view>
  <view class="card"><view class="h">加入其他家庭</view><button size="mini" bindtap="join">申请加入</button></view>
</view>`,
    wxss: `.page{padding:24rpx;background:#f6f7fb;min-height:100vh}.card{background:#fff;border-radius:14rpx;padding:22rpx;margin-bottom:16rpx}.h{font-size:30rpx;font-weight:600;margin-bottom:12rpx}.h2{font-size:28rpx;font-weight:600}.code{font-size:36rpx;color:#0d3c78;letter-spacing:4rpx;margin:12rpx 0}.meta{font-size:24rpx;color:#8a94a6;margin-bottom:12rpx}`
  },
  "settings/index": {
    title: "设置",
    json: { navigationBarTitleText: "设置" },
    js: `// 设置：隐私、可见性、数据删除、免责声明
const api = require("../../utils/api.js");
Page({
  data: { profileVisible: true, consentVersion: "1.0" },
  async onShow() {
    try { const r = await api.get("/v1/settings/privacy"); this.setData({ profileVisible: r.profile_visible, consentVersion: r.consent_version }); }
    catch (e) {}
  },
  async onVisible(e) {
    const v = e.detail.value; this.setData({ profileVisible: v });
    try { await api.put("/v1/settings/privacy", { profile_visible: v }); } catch (err) {}
  },
  async deleteAccount() {
    const r = await wx.showModal({ title: "删除账号", content: "确认后 24 小时内生效，健康数据将按隐私政策删除。", editable: false });
    if (!r.confirm) return;
    const c = await wx.showModal({ title: "再次确认", content: "此操作不可撤销，请输入确认后继续。", editable: true, placeholderText: "输入 删除 确认" });
    if (c.confirm && c.content === "删除") {
      try { await api.del("/v1/settings/account", { confirm: true }); wx.showToast({ title: "已提交删除申请" }); }
      catch (e) { wx.showToast({ title: e.message || "操作失败", icon: "none" }); }
    }
  },
  showDisclaimer() { wx.showModal({ title: "免责声明", content: "本建议为生活参考，不构成医疗诊断或治疗建议。出现明显不适或症状加重，请及时就医。", showCancel: false }); }
});`,
    wxml: `<view class="page">
  <view class="card"><view class="h">档案可见性</view><view class="meta">关闭后其他成员不可见你的详细档案</view><switch checked="{{profileVisible}}" bindchange="onVisible" color="#0d3c78"/></view>
  <view class="card" bindtap="showDisclaimer"><view class="h">免责声明</view><view class="arrow">›</view></view>
  <view class="card"><view class="h">用户协议与隐私政策</view><view class="meta">请在公众平台配置已备案域名下的 HTTPS 链接</view></view>
  <button class="danger" bindtap="deleteAccount">删除账号与数据</button>
  <view class="ver">知食AI管家 · consent v{{consentVersion}}</view>
</view>`,
    wxss: `.page{padding:24rpx;background:#f6f7fb;min-height:100vh}.card{background:#fff;border-radius:14rpx;padding:22rpx;margin-bottom:16rpx;position:relative}.h{font-size:30rpx;font-weight:600}.meta{font-size:24rpx;color:#8a94a6;margin-top:8rpx}.arrow{position:absolute;right:22rpx;top:20rpx;font-size:36rpx;color:#c0c8d4}.danger{background:#fff;color:#c0392b;border:1rpx solid #f0c0b8;font-size:28rpx;margin-top:20rpx}.ver{text-align:center;font-size:20rpx;color:#a0a8b5;margin-top:32rpx}`
  }
};

for (const [dir, p] of Object.entries(pages)) {
  // pages/menu/detail 走 "<dir>.js" 形态；其余 pages/xxx/index 走 "<dir>/index.js" 形态。
  // 两形态相对 utils 的深度不同，统一修正 require 路径。
  const isIndexForm = dir.endsWith("/index");
  const js = isIndexForm ? p.js.replace(/require\("\.\.\/\.\.\/utils\//g, 'require("../../../utils/') : p.js;
  let d, base;
  if (dir === "menu/detail") { d = ROOT; base = "detail"; }
  else { d = path.join(ROOT, dir); base = "index"; }
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, base + ".js"), js, "utf8");
  fs.writeFileSync(path.join(d, base + ".json"), JSON.stringify(p.json, null, 2), "utf8");
  fs.writeFileSync(path.join(d, base + ".wxml"), p.wxml, "utf8");
  fs.writeFileSync(path.join(d, base + ".wxss"), p.wxss, "utf8");
  console.log("generated", dir);
}
