Page({
  data: {
    nickName: '',
    email: '',
    phone: '',
    maskedPhone: '',
    loading: true,
  },

  onLoad() {
    this.loadProfile();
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
          email: d.email || '',
          phone: d.phone || '',
          maskedPhone: d.maskedPhone || '',
          loading: false,
        });
      } else {
        this.setData({ loading: false });
      }
    } catch (err) {
      console.error('加载账号信息失败', err);
      this.setData({ loading: false });
    }
  },

  onBindEmail() {
    wx.showModal({
      title: '绑定书信（邮箱）',
      editable: true,
      placeholderText: '请输入邮箱地址',
      confirmColor: '#455d7a',
      success: async (res) => {
        if (res.confirm && res.content) {
          wx.showLoading({ title: '绑定中...' });
          try {
            const result = await wx.cloud.callFunction({
              name: 'user',
              data: {
                action: 'bindContact',
                type: 'email',
                value: res.content.trim(),
              },
            });
            wx.hideLoading();
            if (result.result && result.result.code === 0) {
              this.setData({ email: result.result.data.email });
              wx.showToast({ title: '绑定成功', icon: 'success' });
            } else {
              wx.showToast({
                title: result.result?.message || '绑定失败',
                icon: 'none',
              });
            }
          } catch (err) {
            wx.hideLoading();
            wx.showToast({ title: '绑定失败', icon: 'none' });
          }
        }
      },
    });
  },

  onBindPhone() {
    wx.showModal({
      title: '绑定飞鸽（手机）',
      editable: true,
      placeholderText: '请输入手机号码',
      confirmColor: '#455d7a',
      success: async (res) => {
        if (res.confirm && res.content) {
          wx.showLoading({ title: '绑定中...' });
          try {
            const result = await wx.cloud.callFunction({
              name: 'user',
              data: {
                action: 'bindContact',
                type: 'phone',
                value: res.content.trim(),
              },
            });
            wx.hideLoading();
            if (result.result && result.result.code === 0) {
              const d = result.result.data;
              this.setData({
                phone: d.phone,
                maskedPhone: d.maskedPhone,
              });
              wx.showToast({ title: '绑定成功', icon: 'success' });
            } else {
              wx.showToast({
                title: result.result?.message || '绑定失败',
                icon: 'none',
              });
            }
          } catch (err) {
            wx.hideLoading();
            wx.showToast({ title: '绑定失败', icon: 'none' });
          }
        }
      },
    });
  },

  onLogout() {
    wx.showModal({
      title: '退隐居室',
      content: '确定要退出当前账号吗？',
      confirmColor: '#c04851',
      success: (res) => {
        if (res.confirm) {
          // 清理本地缓存
          try { wx.clearStorageSync(); } catch (e) { /* ignore */ }
          wx.showToast({ title: '已退出', icon: 'success' });
          setTimeout(() => {
            wx.reLaunch({ url: '/pages/home/index/index' });
          }, 1500);
        }
      },
    });
  },
});
