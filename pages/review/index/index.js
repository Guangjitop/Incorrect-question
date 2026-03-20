Page({
  data: {
    statusBarHeight: 20,
    navBarHeight: 44,
    loading: true,
    reviewList: [],
    currentIndex: 0,
    totalReviewSize: 0,
    currentQuestion: null
  },

  onLoad() {
    this.initNavBar();
    this.fetchReviewList();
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

  goBack() {
    wx.navigateBack({ delta: 1 });
  },

  async fetchReviewList() {
    this.setData({ loading: true });
    try {
      const res = await wx.cloud.callFunction({
        name: 'errorQuestion',
        data: { action: 'getReviewList', limit: 20 }
      });
      if (res.result && res.result.code === 0) {
        const list = res.result.data.list || [];
        this.setData({
          reviewList: list,
          totalReviewSize: list.length,
          currentIndex: 0,
          currentQuestion: list.length > 0 ? list[0] : null,
          loading: false
        });
      } else {
        wx.showToast({ title: '获取复习列表失败', icon: 'none' });
        this.setData({ loading: false });
      }
    } catch (err) {
      console.error('fetchReviewList err', err);
      wx.showToast({ title: '网络请求异常', icon: 'none' });
      this.setData({ loading: false });
    }
  },

  async markStatus(e) {
    const mastery = e.currentTarget.dataset.mastery;
    const item = this.data.currentQuestion;
    if (!item) return;

    // 简单过渡动画或者直接切换下一题
    wx.showLoading({ title: '提交中', mask: true });
    try {
      const res = await wx.cloud.callFunction({
        name: 'errorQuestion',
        data: {
          action: 'updateReviewStatus',
          id: item._id,
          mastery: Number(mastery)
        }
      });
      wx.hideLoading();
      
      if (res.result && res.result.code === 0) {
        this.moveToNext();
      } else {
        wx.showToast({ title: res.result ? res.result.message : '更新状态失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      console.error('markStatus err', err);
      wx.showToast({ title: '网络请求异常', icon: 'none' });
    }
  },

  moveToNext() {
    const nextIndex = this.data.currentIndex + 1;
    if (nextIndex < this.data.reviewList.length) {
      this.setData({
        currentIndex: nextIndex,
        currentQuestion: this.data.reviewList[nextIndex]
      });
    } else {
      // 达到末尾
      this.setData({
        reviewList: [],
        currentQuestion: null
      });
      wx.showToast({ title: '这批复习完成啦！', icon: 'success' });
    }
  },

  previewImage() {
    if (this.data.currentQuestion) {
      const url = this.data.currentQuestion.croppedFileID || this.data.currentQuestion.imageFileID;
      if (url) {
        wx.previewImage({ urls: [url] });
      }
    }
  }
});
