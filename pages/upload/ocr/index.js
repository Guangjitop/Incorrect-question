Page({
  data: {
    tempFilePath: '',
    status: 'loading', // 'loading' | 'ready'
    loadingText: '正在提取文字...',
    ocrSuccess: true,
    content: '',
    subjects: [
      { label: '语文', type: 'chinese' },
      { label: '数学', type: 'math' },
      { label: '英语', type: 'english' },
      { label: '物理', type: 'physics' },
      { label: '化学', type: 'chemistry' },
      { label: '生物', type: 'biology' }
    ],
    subjectIndex: -1,
    masteryLevels: [
      { label: '未掌握 (1星)', value: 1 },
      { label: '模糊 (3星)', value: 3 },
      { label: '已掌握 (5星)', value: 5 }
    ],
    masteryIndex: 0,
    fileID: ''
  },
  onLoad(options) {
    if (options.filePath) {
      this.setData({ tempFilePath: decodeURIComponent(options.filePath) });
      this.processImage(this.data.tempFilePath);
    } else {
      wx.showToast({ title: '无图片参数，请手动输入', icon: 'none' });
      this.setData({ status: 'ready', ocrSuccess: false });
    }
  },
  async processImage(filePath) {
    this.setData({ status: 'loading', loadingText: '正在上传图片...' });
    try {
      // 1. Upload
      const uploadRes = await wx.cloud.uploadFile({
        cloudPath: `error_images/${Date.now()}-${Math.random().toString(36).slice(2)}.png`,
        filePath: filePath,
      });
      const fileID = uploadRes.fileID;
      this.setData({ fileID, loadingText: '正在提取题目文字...' });

      // 2. OCR
      const ocrRes = await wx.cloud.callFunction({
        name: 'upload',
        data: { action: 'ocr', fileID },
      });

      if (ocrRes.result && ocrRes.result.code === 0) {
        const fullText = (ocrRes.result.data && ocrRes.result.data.fullText) || '';
        if (fullText.trim()) {
          this.setData({ content: fullText, status: 'ready', ocrSuccess: true });
        } else {
          this.setData({ status: 'ready', ocrSuccess: false });
        }
      } else {
        this.setData({ status: 'ready', ocrSuccess: false });
        wx.showToast({ title: '识别失败，请手动输入', icon: 'none' });
      }
    } catch (err) {
      console.error(err);
      this.setData({ status: 'ready', ocrSuccess: false });
      wx.showToast({ title: '网络异常，请手动输入', icon: 'none' });
    }
  },
  previewImage() {
    wx.previewImage({ urls: [this.data.tempFilePath] });
  },
  onContentInput(e) {
    this.setData({ content: e.detail.value });
  },
  onSubjectChange(e) {
    this.setData({ subjectIndex: e.detail.value });
  },
  onMasteryChange(e) {
    this.setData({ masteryIndex: e.detail.value });
  },
  async submit() {
    const { content, subjectIndex, subjects, masteryLevels, masteryIndex, fileID } = this.data;
    if (subjectIndex < 0) return wx.showToast({ title: '请选择所属学科', icon: 'none' });
    if (!content.trim()) return wx.showToast({ title: '题目内容不能为空', icon: 'none' });

    wx.showLoading({ title: '保存中...' });
    try {
      const addRes = await wx.cloud.callFunction({
        name: 'errorQuestion',
        data: {
          action: 'add',
          subject: subjects[subjectIndex].label,
          subjectType: subjects[subjectIndex].type,
          content: content.trim(),
          imageFileID: fileID,
          mastery: masteryLevels[masteryIndex].value,
        },
      });
      wx.hideLoading();
      if (addRes.result && addRes.result.code === 0) {
        wx.showToast({ title: '保存成功', icon: 'success' });
        setTimeout(() => {
          wx.reLaunch({ url: '/pages/mistake/list/index' });
        }, 1500);
      } else {
        wx.showToast({ title: addRes.result.message || '保存失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  }
});