// 悬浮胶囊一级导航：图标在上、文字在下，固定在页面底部，不随内容滚动
Component({
  data: {
    selected: 0,
    list: [
      { pagePath: "/pages/chat/index", text: "对话", icon: "/assets/icons/chat.png" },
      { pagePath: "/pages/followup/index/index", text: "记录", icon: "/assets/icons/calendar.png" },
      { pagePath: "/pages/profile/index/index", text: "档案", icon: "/assets/icons/report.png" },
      { pagePath: "/pages/family/index/index", text: "家庭", icon: "/assets/icons/family.png" }
    ]
  },
  methods: {
    switchTab(e) {
      const { path, index } = e.currentTarget.dataset;
      if (Number(index) === Number(this.data.selected)) return;
      wx.switchTab({ url: path });
    }
  }
});
