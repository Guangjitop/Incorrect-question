Page({
  data: {
    detail: null
  },
  onLoad(options) {
    const item = wx.getStorageSync('current_mistake_detail');
    if (item) {
      this.setData({ detail: item });
    } else {
      wx.showToast({ title: '获取详情失败', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
    }
  },
  previewImage() {
    if (this.data.detail && this.data.detail.imageFileID) {
      wx.previewImage({
        urls: [this.data.detail.imageFileID],
      });
    }
  },
  goBack() {
    wx.navigateBack();
  }
});