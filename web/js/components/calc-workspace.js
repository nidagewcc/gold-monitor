/* 交易测算：卖出赎回与补仓摊薄共用一张卡，仅做计算，不触发交易。 */
window.CalcWorkspace = {
  props: ["sellPrice", "buyPrice", "position", "privacy"],
  data() {
    return { tab: "sell" };
  },
  computed: {
    activeLabel() { return this.tab === "sell" ? "calc-sell-tab" : "calc-buy-tab"; },
  },
  methods: {
    choose(tab) { this.tab = tab; },
    onKeydown(e) {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      this.tab = this.tab === "sell" ? "buy" : "sell";
    },
  },
  template: `
    <section class="card calc-workspace">
      <div class="calc-head">
        <div>
          <h3>交易测算</h3>
          <p>只计算，不会自动下单</p>
        </div>
        <span class="calc-manual">手动</span>
      </div>
      <div class="calculator-tabs" role="tablist" aria-label="交易测算类型" @keydown="onKeydown">
        <button id="calc-sell-tab" type="button" role="tab"
                :aria-selected="tab === 'sell'" :tabindex="tab === 'sell' ? 0 : -1"
                :class="{ on: tab === 'sell' }" @click="choose('sell')">卖出赎回</button>
        <button id="calc-buy-tab" type="button" role="tab"
                :aria-selected="tab === 'buy'" :tabindex="tab === 'buy' ? 0 : -1"
                :class="{ on: tab === 'buy' }" @click="choose('buy')">补仓摊薄</button>
      </div>
      <div id="calc-panel" role="tabpanel" :aria-labelledby="activeLabel">
        <calc-panel v-show="tab === 'sell'" :embedded="true"
                    :sell-price="sellPrice" :position="position" :privacy="privacy"></calc-panel>
        <avg-down-panel v-show="tab === 'buy'" :embedded="true"
                        :sell-price="sellPrice" :buy-price="buyPrice"
                        :position="position" :privacy="privacy"></avg-down-panel>
      </div>
    </section>`,
};
