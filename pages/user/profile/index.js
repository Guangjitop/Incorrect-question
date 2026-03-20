Page({
  data: {
    statusBarHeight: 20,
    navBarHeight: 44,
    nickName: '求知若渴的学子',
    studentId: '',
    avatarUrl: '',
    loading: true,
  },

  onLoad() {
    this.initNavBar();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 });
    }
    this.loadProfile();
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

  async loadProfile() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'user',
        data: { action: 'getProfile' },
      });
      if (res.result && res.result.code === 0) {
        const d = res.result.data;
        this.setData({
          nickName: d.nickName || '求知若渴的学子',
          studentId: d.studentId || '',
          avatarUrl: d.avatarUrl || '',
          loading: false,
        });
      } else {
        this.setData({ loading: false });
      }
    } catch (err) {
      console.error('加载资料失败', err);
      this.setData({ loading: false });
    }
  },

  goToAccount() {
    wx.navigateTo({ url: '/pages/user/account/index' });
  },

  goToStats() {
    wx.navigateTo({ url: '/pages/user/stats/index' });
  },

  goToFeedback() {
    wx.navigateTo({ url: '/pages/user/feedback/index' });
  },
});
