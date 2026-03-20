Component({
  properties: {
    visible: {
      type: Boolean,
      value: false
    }
  },
  data: {

    masteryLevels: [
      { label: '未掌握', value: 1, selected: false },
      { label: '模糊', value: 3, selected: false },
      { label: '已掌握', value: 5, selected: false }
    ],
    timeRange: 'all'
  },
  methods: {
    close() {
      this.setData({ visible: false });
      this.triggerEvent('close');
    },

    toggleMastery(e) {
      const idx = e.currentTarget.dataset.index;
      const key = `masteryLevels[${idx}].selected`;
      this.setData({ [key]: !this.data.masteryLevels[idx].selected });
    },
    setTimeRange(e) {
      this.setData({ timeRange: e.currentTarget.dataset.range });
    },
    reset() {
      const masteryLevels = this.data.masteryLevels.map(item => ({ ...item, selected: false }));
      this.setData({ masteryLevels, timeRange: 'all' });
    },
    apply() {
      const selectedMastery = this.data.masteryLevels.filter(m => m.selected).map(m => m.value);
      this.triggerEvent('apply', {
        masteryLevels: selectedMastery,
        timeRange: this.data.timeRange
      });
      this.close();
    }
  }
});