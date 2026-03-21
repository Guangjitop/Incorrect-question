App({
  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
      return;
    }

    try {
      wx.cloud.init({
        env: 'cloud1-0gwu3bf11c4b8a03',
        traceUser: true,
      });
      console.log('云环境初始化成功');
    } catch (err) {
      console.error('云环境初始化失败：', JSON.stringify(err));
    }

    console.log('App Launch');
  },
});
