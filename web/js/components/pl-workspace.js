/* 盈亏与交易：共享最近卖出记录，并在流水变化后刷新日历与全局持仓。 */
window.PlWorkspace = {
  emits: ["changed"],
  data() {
    return { tradeRows: [] };
  },
  computed: {
    latestSell() {
      const sells = this.tradeRows.filter((r) => r.kind === "sell");
      if (!sells.length) return null;
      return sells.slice().sort((a, b) => {
        const at = String(a.ts || a.date || "");
        const bt = String(b.ts || b.date || "");
        return bt.localeCompare(at) || Number(b.id || 0) - Number(a.id || 0);
      })[0];
    },
  },
  methods: {
    onLoaded(rows) { this.tradeRows = rows || []; },
    onChanged(rows) {
      this.tradeRows = rows || [];
      if (this.$refs.calendar) this.$refs.calendar.load(true);
      this.$emit("changed");
    },
    openEntry() {
      if (this.$refs.trades) return this.$refs.trades.openEntry();
    },
  },
  template: `
    <div class="workspace-stack">
      <pl-calendar ref="calendar" :latest-sell="latestSell"></pl-calendar>
      <trades-panel ref="trades" @loaded="onLoaded" @changed="onChanged"></trades-panel>
    </div>`,
};
