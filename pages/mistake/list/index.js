Page({
  data: {
    searchQuery: '',
    isBatchMode: false,
    isAllSelected: false,
    errorList: [],
    
    page: 1,
    pageSize: 20,
    total: 0,
    hasMore: true,
    loading: false,

    statusBarHeight: 20,
    navBarHeight: 44,
    headerHeight: 96,

    filterVisible: false,
    filterCount: 0,
    filters: {},
    
    subjectTabs: [
      { label: '语文', value: 'chinese' },
      { label: '数学', value: 'math' },
      { label: '英语', value: 'english' },
      { label: '物理', value: 'physics' },
      { label: '化学', value: 'chemistry' },
      { label: '生物', value: 'biology' }
    ],
    currentTab: 'all'
  },
  onLoad() {
    this.initNavBar();
    this.login().then(() => this.loadList());
  },
  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 });
    }
    if (this.data.errorList.length > 0) {
      this.setData({ page: 1, hasMore: true });
      this.loadList();
    }
  },
  onReady() {
    this.calcHeaderHeight();
  },
  calcHeaderHeight() {
    setTimeout(() => {
      wx.createSelectorQuery().select('.header-section').boundingClientRect((rect) => {
        if (rect) {
          this.setData({ headerHeight: rect.height });
        }
      }).exec();
    }, 100);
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
  onPullDownRefresh() {
    this.setData({ page: 1, hasMore: true });
    this.loadList().finally(() => wx.stopPullDownRefresh());
  },
  onReachBottom() {
    if (this.data.hasMore && !this.data.loading) {
      this.setData({ page: this.data.page + 1 });
      this.loadList(true);
    }
  },
  async login() {
    try {
      await wx.cloud.callFunction({ name: 'user', data: { action: 'login' } });
    } catch (err) {}
  },
  async loadList(append = false) {
    if (this.data.loading) return;
    this.setData({ loading: true });

    const params = {
      action: 'list',
      page: append ? this.data.page : 1,
      pageSize: this.data.pageSize,
    };

    if (this.data.searchQuery) params.keyword = this.data.searchQuery;
    
    const { masteryLevels, timeRange } = this.data.filters || {};
    
    if (this.data.currentTab !== 'all') {
      params.subjects = [this.data.currentTab];
    } else if (this.data.filters?.subjects && this.data.filters.subjects.length > 0) {
      params.subjects = this.data.filters.subjects;
    }
    
    if (masteryLevels && masteryLevels.length) params.masteryLevels = masteryLevels;
    if (timeRange && timeRange !== 'all') {
      const now = new Date();
      if (timeRange === 'recent7') {
        params.startDate = new Date(now.getTime() - 7 * 86400000).toISOString();
      } else if (timeRange === 'recent30') {
        params.startDate = new Date(now.getTime() - 30 * 86400000).toISOString();
      } else if (timeRange === 'thisMonth') {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        params.startDate = start.toISOString();
      }
      params.endDate = now.toISOString();
    }

    try {
      const res = await wx.cloud.callFunction({ name: 'errorQuestion', data: params });
      if (res.result.code === 0) {
        const { list, pagination } = res.result.data;
        const processed = list.map(item => this._formatItem(item));
        this.setData({
          errorList: append ? [...this.data.errorList, ...processed] : processed,
          total: pagination.total,
          hasMore: pagination.page < pagination.totalPages,
          page: append ? this.data.page : 1,
          isAnimating: !append // Trigger animation when not appending
        });
        
        if (!append) {
          setTimeout(() => {
            this.setData({ isAnimating: false });
          }, 600);
        }
      }
    } catch (err) {} finally {
      this.setData({ loading: false });
    }
  },
  _formatItem(item) {
    const m = item.mastery || 1;
    const stars = '★'.repeat(m) + '☆'.repeat(5 - m);
    let createTime = '';
    if (item.createdAt) {
      const d = new Date(item.createdAt);
      createTime = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    return { ...item, id: item._id, masteryStars: stars, createTime, selected: false };
  },
  onSearch(e) {
    this.setData({ searchQuery: e.detail.value });
    if (this._t) clearTimeout(this._t);
    this._t = setTimeout(() => {
      this.setData({ page: 1, hasMore: true });
      this.loadList();
    }, 300);
  },
  onClearSearch() {
    this.setData({ searchQuery: '', page: 1, hasMore: true });
    this.loadList();
  },
  openFilter() { this.setData({ filterVisible: true }); },
  closeFilter() { this.setData({ filterVisible: false }); },
  applyFilter(e) {
    const f = e.detail;
    let count = (f.subjects.length > 0 ? 1 : 0) + (f.masteryLevels.length > 0 ? 1 : 0) + (f.timeRange !== 'all' ? 1 : 0);
    this.setData({ filters: f, filterCount: count, page: 1, hasMore: true });
    this.loadList();
  },
  switchTab(e) {
    const val = e.currentTarget.dataset.val;
    if (this.data.currentTab === val) return;
    this.setData({ currentTab: val, page: 1, hasMore: true });
    this.loadList();
  },
  goToUpload() {
    wx.navigateTo({ url: '/pages/upload/index/index' });
  },
  toggleBatchMode() {
    const isBatch = !this.data.isBatchMode;
    const l = this.data.errorList.map(i => ({ ...i, selected: false }));
    this.setData({ isBatchMode: isBatch, errorList: l, isAllSelected: false });
  },
  onCardTap(e) {
    const id = e.detail.item.id;
    if (!this.data.isBatchMode) {
      wx.setStorageSync('current_mistake_detail', e.detail.item);
      wx.navigateTo({ url: `/pages/mistake/detail/index?id=${id}` });
      return;
    }
    const newList = this.data.errorList.map(item => {
      if (item.id === id) return { ...item, selected: !item.selected };
      return item;
    });
    this.setData({ errorList: newList, isAllSelected: newList.every(i => i.selected) && newList.length > 0 });
  },
  onSingleDelete(e) {
    const { id } = e.detail.item;
    wx.showModal({
      title: '删除错题', content: '确定完全移除这道题？', confirmColor: '#ff4d4f',
      success: async res => {
        if (res.confirm) {
          wx.showLoading({title: '删除中...'});
          try {
            await wx.cloud.callFunction({ name: 'errorQuestion', data: { action:'delete', id } });
            wx.hideLoading();
            this.setData({ errorList: this.data.errorList.filter(i => i.id !== id) });
            wx.showToast({ title: '已移除', icon: 'success' });
          } catch(err) { wx.hideLoading(); }
        }
      }
    });
  },
  toggleSelectAll() {
    const target = !this.data.isAllSelected;
    this.setData({ isAllSelected: target, errorList: this.data.errorList.map(i => ({ ...i, selected: target })) });
  },
  getSelectedIds() { return this.data.errorList.filter(i => i.selected).map(i => i.id); },
  async batchDelete() {
    const ids = this.getSelectedIds();
    if (!ids.length) return wx.showToast({ title: '未选择', icon: 'none' });
    wx.showModal({
      title: '批量删除', content: `确定清除这${ids.length}题？`, confirmColor: '#ff4d4f',
      success: async res => {
        if (res.confirm) {
          wx.showLoading({title:'删除中'});
          await wx.cloud.callFunction({name:'errorQuestion', data:{action:'batchDelete', ids}});
          wx.hideLoading();
          this.setData({ errorList: this.data.errorList.filter(i => !i.selected), isBatchMode: false });
        }
      }
    });
  },
  batchMove() {
    const ids = this.getSelectedIds();
    if (!ids.length) return;
    wx.showActionSheet({
      itemList: ['复习资料', '高频易错', '移出'],
      success: async res => {
        wx.showLoading({title:'移动中'});
        await wx.cloud.callFunction({name:'errorQuestion', data:{action:'batchMove', ids, folder:res.tapIndex}});
        wx.hideLoading();
        this.toggleBatchMode();
        this.loadList();
      }
    });
  },
  batchMark() {
    const ids = this.getSelectedIds();
    if (!ids.length) return;
    wx.showLoading({title:'标记中'});
    wx.cloud.callFunction({name:'errorQuestion', data:{action:'batchMark', ids, mastery:5}}).then(() => {
      wx.hideLoading();
      this.setData({
        errorList: this.data.errorList.map(i => i.selected ? {...i, mastery:5, masteryStars:'★★★★★', selected:false} : {...i, selected:false}),
        isBatchMode: false
      });
    });
  }
});