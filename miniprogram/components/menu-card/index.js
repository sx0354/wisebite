Component({
  properties: { card: { type: Object, value: null } },
  methods: {
    onOpenMenu() { this.triggerEvent("openmenu", { rec_id: this.data.card?.rec_id }); },
    onShoppingList() { this.triggerEvent("shopping", { rec_id: this.data.card?.rec_id }); }
  }
});
