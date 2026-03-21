Page({
  data: {
    statusBarHeight: 20,
    navBarHeight: 44,
    todayReviewCount: 0,
    totalCount: 0
  },
  onLoad() {
    this.initNavBar();
  },
  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }
    this.fetchHomeStats();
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
  },
  goToReview() {
    wx.navigateTo({ url: '/pages/review/index/index' });
  },
  async fetchHomeStats() {
    if (!wx.cloud) return;
    try {
      const res = await wx.cloud.callFunction({
        name: 'user',
        data: { action: 'getStats' }
      });
      if (res.result && res.result.code === 0) {
        const { totalCount, todayReviewCount } = res.result.data;
        this.setData({
          totalCount: totalCount || 0,
          todayReviewCount: todayReviewCount || 0
        });
      }
    } catch (err) {
      console.error('获取首页统计失败', err);
    }
  }
});
