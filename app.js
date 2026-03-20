App({
  onLaunch() {
    // 初始化云开发环境
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
    } else {
      wx.cloud.init({
        // 自动使用当前绑定的云环境，无需手动填写 ID
        env: 'cloud1-0gwu3bf11c4b8a03',
        traceUser: true, // 是否在用户管理中显示用户访问记录
      });
    }
    console.log('App Launch');
  },
});
