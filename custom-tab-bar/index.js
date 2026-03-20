Component({
  data: {
    selected: 0,
    color: "#a0a4a8",
    selectedColor: "#1a1e24",
    list: [{
      pagePath: "/pages/home/index/index",
      text: "首页"
    }, {
      pagePath: "/pages/mistake/list/index",
      text: "错题"
    }, {
      pagePath: "/pages/user/profile/index",
      text: "我的"
    }]
  },
  attached() {
  },
  methods: {
    switchTab(e) {
      const data = e.currentTarget.dataset
      const url = data.path
      wx.switchTab({ url })
      this.setData({
        selected: data.index
      })
    }
  }
})
