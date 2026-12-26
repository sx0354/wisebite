// 制作视频外部链接页：仅跳转白名单域名，不内嵌预览、不转码、不存储（PRD 4.7 / 7.9#19）
const ALLOW = /^https:\/\/(search\.bilibili\.com|www\.bilibili\.com|bilibili\.com|www\.xiachufang\.com|shipu\.hao86\.com)(\/|$)/;
Page({
  data: { url: "", allowed: false },
  onLoad(q) {
    const url = decodeURIComponent(q.url || "");
    const allowed = ALLOW.test(url);
    const title = decodeURIComponent(q.title || "制作视频");
    wx.setNavigationBarTitle({ title: title.slice(0, 16) });
    this.setData({ url, allowed });
    if (!allowed) {
      wx.showToast({ title: "视频链接不可用", icon: "none" });
    }
  },
  copyUrl() {
    if (!this.data.url) return;
    wx.setClipboardData({ data: this.data.url });
    wx.showToast({ title: "链接已复制", icon: "none" });
  }
});
