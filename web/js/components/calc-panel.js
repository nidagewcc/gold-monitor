/* 卖出赎回：手续费与净盈亏测算；embedded 时嵌入统一的交易测算卡。 */
window.CalcPanel = {
  props: ["sellPrice", "position", "privacy", "embedded"],
  data() {
    return { grams: "", price: "" };
  },
  computed: {
    holdG() { return Number((this.position && this.position.grams) || 0); },
    holdCost() { return Number((this.position && this.position.cost) || 0); },
    px() {
      const p = Number(this.price);
      if (p > 0) return p;
      const s = Number(this.sellPrice || 0);
      return s > 0 ? s : 0;
    },
    g() { return Number(this.grams); },
    redeem() { return this.g * this.px; },
    fee() { return this.redeem * 0.005; },
    arrived() { return this.redeem - this.fee; },
    costPart() { return this.holdG > 0 ? this.holdCost * this.g / this.holdG : 0; },
    pl() { return this.arrived - this.costPart; },
    feeEff() { return this.g > 0 ? this.fee / this.g : 0; },
    restG() { return Math.max(this.holdG - this.g, 0); },
    restCost() { return Math.max(this.holdCost - this.costPart, 0); },
    maskComputed() { return !!this.privacy; },
  },
  methods: {
    money(v) { return Number(v).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); },
    sign(v) { return v >= 0 ? "+" : ""; },
    preset(ratio) {
      if (this.holdG > 0) this.grams = String(this.holdG * ratio);
    },
    useCurrent() {
      const p = Number(this.sellPrice || 0);
      if (p > 0) this.price = String(p);
    },
  },
  template: `
    <div :class="embedded ? 'calc-embedded' : 'card panel'">
      <div v-if="!embedded" class="panel-head">
        <h3>卖出赎回</h3>
        <span class="hint">按赎回金额 0.5% 估算手续费</span>
      </div>

      <div :class="embedded ? 'calc-fields' : 'form-row calc-fields'"
           :style="embedded ? '' : 'grid-template-columns:repeat(2,minmax(0,1fr))'">
        <div class="field calc-field">
          <label class="calc-label">
            <span>卖出克数（克）</span>
            <span v-if="holdG" class="hint">可卖 {{ holdG.toFixed(4) }} 克</span>
          </label>
          <div class="input-wrap">
            <input class="input" type="number" step="0.0001" min="0" v-model="grams"
                   :placeholder="holdG ? holdG.toFixed(4) : '0.0000'">
            <span class="unit">克</span>
          </div>
          <div v-if="embedded && holdG" class="preset">
            <button type="button" @click="preset(0.25)">¼ 仓</button>
            <button type="button" @click="preset(0.5)">½ 仓</button>
            <button type="button" @click="preset(1)">全部</button>
          </div>
        </div>
        <div class="field calc-field">
          <label class="calc-label">
            <span>赎回价（元/克）</span>
            <button v-if="embedded" type="button" class="link-btn" @click="useCurrent">用当前价</button>
          </label>
          <div class="input-wrap">
            <input class="input" type="number" step="0.01" min="0" v-model="price"
                   :placeholder="px ? px.toFixed(2) : '0.00'">
            <span class="unit">元/克</span>
          </div>
        </div>
      </div>

      <div v-if="holdG <= 0" class="empty calc-empty">先在「总览 → 我的持仓」录入持仓克数。</div>
      <div v-else-if="g <= 0" class="empty calc-empty">填入卖出克数即可测算；价格留空时使用实时赎回价。</div>
      <div v-else-if="g > holdG + 1e-9" class="empty calc-empty">卖出克数不能超过当前持仓 {{ holdG.toFixed(4) }} 克。</div>
      <div v-else-if="!(px > 0)" class="empty calc-empty">请填写赎回价，或等待实时赎回价。</div>
      <div v-else class="calc-result">
        <div class="line"><span>赎回金额（扣费前）</span>
          <span class="v">{{ maskComputed ? '****' : money(redeem) + ' 元' }}</span></div>
        <div class="line"><span>手续费 · 估算 0.5%</span>
          <span class="v">{{ maskComputed ? '****' : money(fee) + ' 元' }}</span></div>
        <div class="line emphasis"><span>预计净到账</span>
          <span class="v">{{ maskComputed ? '****' : money(arrived) + ' 元' }}</span></div>
        <div class="line"><span>对应成本</span>
          <span class="v">{{ maskComputed ? '****' : money(costPart) + ' 元' }}</span></div>
        <div class="line"><span>该笔卖出已实现盈亏</span>
          <span class="v" :class="pl >= 0 ? 'up' : 'down'">{{ maskComputed ? '****' : sign(pl) + money(pl) + ' 元' }}</span></div>
        <div class="line" v-if="g < holdG - 1e-9">
          <span>部分卖出后剩余</span>
          <span class="v">{{ maskComputed ? '****' : restG.toFixed(4) + ' 克 / ' + money(restCost) + ' 元' }}</span>
        </div>
      </div>
      <p :class="embedded ? 'calc-note' : 'hint'" :style="embedded ? '' : 'margin:auto 0 0;padding-top:12px'">
        按成交时持仓均价结转成本，费率仅为估算；实际费用和到账时间以支付宝或工行订单为准。
      </p>
    </div>`,
};
