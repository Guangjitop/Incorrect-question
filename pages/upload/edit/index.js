Page({
  data: {
    imageFileID: '',
    overallConfidence: 100,
    needsReview: false,
    layoutBlocks: [],
    
    // 编辑交互状态
    editingIndex: -1,
    editingText: '',
    showEditModal: false,
    
    // 默认保存学科（后续可对接选择器）
    subject: '未分类',
    subjectType: 'other',
  },

  onLoad(options) {
    const eventChannel = this.getOpenerEventChannel && this.getOpenerEventChannel();
    if (eventChannel && eventChannel.on) {
      eventChannel.on('acceptDataFromOpenerPage', (data) => {
        if (data && data.ocrResult) {
          this.setData({
            imageFileID: data.imageFileID || '',
            overallConfidence: data.ocrResult.overallConfidence,
            needsReview: data.ocrResult.needsReview,
            layoutBlocks: data.ocrResult.layoutBlocks || []
          });
        }
      });
    }
  },

  onBlockClick(e) {
    const index = e.currentTarget.dataset.index;
    const block = this.data.layoutBlocks[index];
    this.setData({
      editingIndex: index,
      editingText: block.text,
      showEditModal: true
    });
  },

  onEditInput(e) {
    this.setData({
      editingText: e.detail.value
    });
  },

  confirmEdit() {
    const { editingIndex, editingText, layoutBlocks } = this.data;
    if (editingIndex > -1) {
      layoutBlocks[editingIndex].text = editingText;
      layoutBlocks[editingIndex].isLowConf = false; // 修改后取消低置信度或者错误标红
      this.setData({
        layoutBlocks,
        showEditModal: false,
        editingIndex: -1
      });
    }
  },

  cancelEdit() {
    this.setData({ showEditModal: false, editingIndex: -1 });
  },

  async onSave() {
    const { layoutBlocks, imageFileID, overallConfidence, subject, subjectType } = this.data;
    const raw_text = layoutBlocks.map(b => b.originalText).join('\n');
    const final_text = layoutBlocks.map(b => b.text).join('\n');
    
    wx.showLoading({ title: '保存中' });
    try {
      const res = await wx.cloud.callFunction({
        name: 'errorQuestion',
        data: {
          action: 'add',
          subject,
          subjectType,
          content: final_text, // 兼容老字段
          final_text,
          raw_text,
          confidence: overallConfidence,
          layout_blocks: layoutBlocks,
          imageFileID
        }
      });
      if (res.result.code === 0) {
        wx.showToast({ title: '保存成功', icon: 'success' });
        setTimeout(() => {
          wx.reLaunch({ url: '/pages/home/index' }); // 保存后返回首页或列表
        }, 1500);
      } else {
        wx.showToast({ title: res.result.message || '保存失败', icon: 'none' });
      }
    } catch (err) {
      wx.showToast({ title: '保存异常', icon: 'none' });
    } finally {
      wx.hideLoading();
    }
  }
});