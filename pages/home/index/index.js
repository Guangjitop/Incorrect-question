Page({
  data: {
    statusBarHeight: 20,
    navBarHeight: 44
  },
  onLoad() {
    this.initNavBar();
  },
  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }
  },
  initNavBar() {
    try {
      const sysInfo = wx.getSystemInfoSync();
      const rect = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      const sbh = sysInfo.statusBarHeight || 20;
      let nbh = 44;
      if (rect && rect.height) {
        nbh = (rect.top - sbh) * 2 + rect.height;
      }
      this.setData({ statusBarHeight: sbh, navBarHeight: nbh });
    } catch (e) {
      this.setData({ statusBarHeight: 20, navBarHeight: 44 });
    }
  },
  goToUpload() {
    wx.navigateTo({ url: '/pages/upload/index/index' });
  },
  goToList() {
    wx.switchTab({ url: '/pages/mistake/list/index' });
  }
});
