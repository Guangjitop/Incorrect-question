Page({
  data: {
    loading: true,
    totalCount: 0,
    masteredRate: 0,
    bySubject: [],
    byMastery: [],
    recentDays: [],
  },

  onLoad() {
    this.loadStats();
  },

  async loadStats() {
    this.setData({ loading: true });
    try {
      const res = await wx.cloud.callFunction({
        name: 'user',
        data: { action: 'getStats' },
      });
      if (res.result && res.result.code === 0) {
        const d = res.result.data;
        // 计算趋势图最大值（用于柱状图高度比例）
        const maxDayCount = Math.max(...d.recentDays.map((i) => i.count), 1);
        const recentDays = d.recentDays.map((item) => ({
          ...item,
          barHeight: Math.max((item.count / maxDayCount) * 100, 4),
          weekday: this.getWeekday(item.date),
        }));

        this.setData({
          totalCount: d.totalCount,
          masteredRate: d.masteredRate,
          bySubject: d.bySubject,
          byMastery: d.byMastery,
          recentDays,
          loading: false,
        });
      } else {
        this.setData({ loading: false });
      }
    } catch (err) {
      console.error('加载统计失败', err);
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  getWeekday(dateStr) {
    const days = ['日', '一', '二', '三', '四', '五', '六'];
    const d = new Date(dateStr);
    return days[d.getDay()];
  },

  onRefresh() {
    this.loadStats();
  },
});
