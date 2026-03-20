Page({
  data: {
    feedbackType: 'other',
    typeOptions: [
      { value: 'bug', label: '功能异常' },
      { value: 'feature', label: '功能建议' },
      { value: 'other', label: '其他' },
    ],
    content: '',
    contact: '',
    submitting: false,
    // 历史反馈
    feedbackList: [],
    listLoading: true,
    page: 1,
    hasMore: true,
  },

  onLoad() {
    this.loadFeedbackList();
  },

  onTypeChange(e) {
    this.setData({ feedbackType: this.data.typeOptions[e.detail.value].value });
  },

  onContentInput(e) {
    this.setData({ content: e.detail.value });
  },

  onContactInput(e) {
    this.setData({ contact: e.detail.value });
  },

  async onSubmit() {
    const { content, feedbackType, contact } = this.data;
    if (!content || content.trim().length === 0) {
      return wx.showToast({ title: '请填写反馈内容', icon: 'none' });
    }

    this.setData({ submitting: true });
    try {
      const res = await wx.cloud.callFunction({
        name: 'user',
        data: {
          action: 'submitFeedback',
          content,
          type: feedbackType,
          contact,
        },
      });

      this.setData({ submitting: false });

      if (res.result && res.result.code === 0) {
        wx.showToast({ title: '飞鸽已发出', icon: 'success' });
        this.setData({ content: '', contact: '' });
        // 刷新列表
        this.setData({ page: 1, feedbackList: [], hasMore: true });
        this.loadFeedbackList();
      } else {
        wx.showToast({ title: res.result?.message || '提交失败', icon: 'none' });
      }
    } catch (err) {
      this.setData({ submitting: false });
      wx.showToast({ title: '提交失败', icon: 'none' });
    }
  },

  async loadFeedbackList() {
    if (!this.data.hasMore) return;
    this.setData({ listLoading: true });

    try {
      const res = await wx.cloud.callFunction({
        name: 'user',
        data: {
          action: 'getFeedbackList',
          page: this.data.page,
          pageSize: 10,
        },
      });

      if (res.result && res.result.code === 0) {
        const { list, pagination } = res.result.data;
        const typeLabels = { bug: '功能异常', feature: '功能建议', other: '其他' };
        const formatted = list.map((item) => ({
          ...item,
          typeLabel: typeLabels[item.type] || '其他',
          dateStr: this.formatDate(item.createdAt),
        }));

        this.setData({
          feedbackList: [...this.data.feedbackList, ...formatted],
          hasMore: this.data.page < pagination.totalPages,
          listLoading: false,
        });
      } else {
        this.setData({ listLoading: false });
      }
    } catch (err) {
      console.error('加载反馈列表失败', err);
      this.setData({ listLoading: false });
    }
  },

  formatDate(date) {
    if (!date) return '';
    const d = new Date(date);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.listLoading) {
      this.setData({ page: this.data.page + 1 });
      this.loadFeedbackList();
    }
  },
});
