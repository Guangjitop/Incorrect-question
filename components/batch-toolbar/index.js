Component({
  properties: {
    visible: Boolean,
    isAllSelected: Boolean
  },
  methods: {
    toggleSelectAll() {
      this.triggerEvent('toggleall');
    },
    mark() {
      this.triggerEvent('mark');
    },
    move() {
      this.triggerEvent('move');
    },
    remove() {
      this.triggerEvent('remove');
    }
  }
});