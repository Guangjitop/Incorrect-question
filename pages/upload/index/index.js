Page({
  onLoad() {},
  chooseImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempPath = res.tempFiles[0].tempFilePath;
        if (typeof wx.cropImage === 'function') {
          wx.cropImage({
            src: tempPath,
            success: (cropRes) => {
              this.goOcr(cropRes.tempFilePath || tempPath);
            },
            fail: (err) => {
              if (err.errMsg && err.errMsg.includes('cancel')) return;
              this.goOcr(tempPath);
            }
          });
        } else {
          this.goOcr(tempPath);
        }
      }
    });
  },
  goOcr(path) {
    wx.navigateTo({
      url: `/pages/upload/ocr/index?filePath=${encodeURIComponent(path)}`
    });
  }
});