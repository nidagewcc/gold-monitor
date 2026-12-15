/* 补仓摊薄：计算补仓后的均价与所需上涨空间，不预测回本时间。 */
window.AvgDownPanel = {
  props: ["position", "sellPrice", "buyPrice", "privacy", "embedded"],
  data() {
    return { money: "5000", buy: "" };
  },
  computed: {
    g0() { return Number((this.position && this.position.grams) || 0); },
    cost0() { return Number((this.position && this.position.cost) || 0); },
    buyPx() {
      const v = Number(this.buy);
      if (v > 0) return v;
      return Number(this.buyPrice || 0);
    },
    sellPx() { return Number(this.sellPrice || 0); },
    addMoney() { return Number(this.money); },
    valid() { return this.g0 > 0 && this.addMoney > 0 && this.buyPx > 0; },
    addGrams() { return this.addMoney / this.buyPx; },
    newGrams() { return this.g0 + this.addGrams; },
    newCost() { return this.cost0 + this.addMoney; },
    avg() { return this.newGrams > 0 ? this.newCost / this.newGrams : 0; },
    avgOld() { return this.g0 > 0 ? this.cost0 / this.g0 : 0; },
    curSell() { return this.sellPx || this.buyPx; },
    spread() { return this.sellPx ? this.buyPx - this.sellPx : 0; },
    needGap() { return this.avg - this.curSell; },
    needPct() { return this.curSell > 0 ? (this.needGap / this.curSell) * 100 : 0; },
    plNow() { return this.g0 * this.curSell - this.cost0; },
    mask() { return !!this.privacy; },
  },
  methods: {
    money2(v) { return Number(v).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); },
    sign(v) { return v >= 0 ? "+" : ""; },
    useCurrent() {
      const p = Number(this.buyPrice || 0);
      if (p > 0) this.buy = String(p);
    },
  },
  template: `
    <div :class="embedded ? 'calc-embedded' : 'card panel'">
      <div v-if="!embedded" class="panel-head">
        <h3>补仓摊薄</h3>
        <span class="hint">补仓后的摊薄均价与所需上涨空间</span>
      </div>

      <div :class="embedded ? 'calc-fields' : 'form-row calc-fields'"
           :style="embedded ? '' : 'grid-template-columns:repeat(2,minmax(0,1fr))'">
        <div class="field calc-field">
          <label class="calc-label"><span>补仓金额（元）</span></label>
          <div class="input-wrap">
            <input class="input" type="number" step="100" min="0" v-model="money" placeholder="5000">
            <span class="unit">元</span>
          </div>
        </div>
        <div class="field calc-field">
          <label class="calc-label">
            <span>主动买入价（元/克）</span>
            <button v-if="embedded" type="button" class="link-btn" @click="useCurrent">用当前价</button>
          </label>
          <div class="input-wrap">
            <input class="input" type="number" step="0.01" min="0" v-model="buy"
                   :placeholder="Number(buyPrice) ? Number(buyPrice).toFixed(2) : '0.00'">
            <span class="unit">元/克</span>
          </div>
        </div>
      </div>

      <div v-if="g0 <= 0" class="empty calc-empty">先在「总览 → 我的持仓」录入持仓克数。</div>
      <div v-else-if="!valid" class="empty calc-empty">填入大于 0 的补仓金额与买入价即可测算。</div>
      <div v-else class="calc-result">
        <div class="line"><span>预计买入</span>
          <span class="v">{{ mask ? '****' : money2(addMoney) + ' 元 / ' + addGrams.toFixed(4) + ' 克' }}</span></div>
        <div class="line"><span>补仓后持仓</span>
          <span class="v">{{ mask ? '****' : newGrams.toFixed(4) + ' 克' }}</span></div>
        <div class="line"><span>补仓后总成本</span>
          <span class="v">{{ mask ? '****' : money2(newCost) + ' 元' }}</span></div>
        <div class="line emphasis"><span>新持仓成本价</span>
          <span class="v">{{ mask ? '****' : avg.toFixed(2) + ' 元/克' }}</span></div>
        <div class="line"><span>成本价变化</span>
          <span class="v">{{ mask ? '****' : avgOld.toFixed(2) + ' → ' + avg.toFixed(2) + '（降低 ' + (avgOld - avg).toFixed(2) + '）' }}</span></div>
        <div class="line"><span>当前赎回价 / 买卖点差</span>
          <span class="v">{{ curSell.toFixed(2) }} / {{ spread.toFixed(2) }}</span></div>
        <div class="line" v-if="needGap > 0">
          <span>按当前赎回价，回本还需上涨</span>
          <span class="v" :class="needGap >= 0 ? 'up' : 'down'">{{ needGap.toFixed(2) }} 元（{{ sign(needPct) }}{{ needPct.toFixed(2) }}%）</span>
        </div>
        <div class="line" v-else><span>回本状态</span><span class="v down">已高于摊薄均价（未计卖出费用）</span></div>
        <div class="line"><span>补仓前浮动盈亏</span>
          <span class="v" :class="plNow >= 0 ? 'up' : 'down'">{{ mask ? '****' : sign(plNow) + money2(plNow) + ' 元' }}</span></div>
      </div>
      <p :class="embedded ? 'calc-note' : 'hint'" :style="embedded ? '' : 'margin:auto 0 0;padding-top:12px'">
        回本价 = 新总成本 ÷ 新克数，未计未来卖出手续费；金价走势无法预测。
      </p>
    </div>`,
};
