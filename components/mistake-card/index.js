Component({
  properties: {
    item: Object,
    isBatchMode: Boolean
  },
  methods: {
    onTap() {
      this.triggerEvent('tapcard', { item: this.data.item });
    },
    onDelete() {
      this.triggerEvent('deletecard', { item: this.data.item });
    }
  }
});