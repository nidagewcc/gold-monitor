/* 行情卡：只展示积存金买入、赎回与真实的本地采集状态。 */
window.PriceCard = {
  props: ["prices", "time", "date", "high", "low", "stale", "localStats"],
  computed: {
    buy() { return this.prices ? this.prices.jicun_active : null; },
    sell() { return this.prices ? this.prices.jicun_sell : null; },
    localCount() { return Number((this.localStats && this.localStats.count) || 0); },
    localDay() { return (this.localStats && this.localStats.day) || ""; },
    localText() {
      if (!this.localStats) return "正在读取采集记录…";
      if (!this.localCount) return this.localDay ? `${this.localDay} 暂无记录` : "暂无本地采集记录";
      return `${this.localDay} · ${this.localCount} 个分钟点`;
    },
    localRange() {
      if (!this.localStats || !this.localCount) return "交易时段运行时按分钟记录赎回价";
      return `首次 ${this.localStats.first || "--:--"} · 最近 ${this.localStats.last || "--:--"}`;
    },
  },
  methods: {
    fmt(v) {
      return v === null || v === undefined || v === "" ? "--" : Number(v).toFixed(2);
    },
  },
  template: `
    <div class="card price-card">
      <div class="price-head">
        <div class="price-name">
          积存金 · 主动买入价
          <span class="price-tag">买入 / 补仓参考</span>
          <span v-if="stale" class="muted">· 离线缓存</span>
        </div>
      </div>
      <div class="price-main">
        <span class="price-value num">{{ fmt(buy) }}</span>
        <span class="price-unit">元/克</span>
      </div>
      <div class="price-meta">
        更新于 {{ time || '--' }}<span v-if="date"> · {{ date }}</span>
        <span v-if="high"> · 日内最高 {{ fmt(high) }}</span>
        <span v-if="low"> · 日内最低 {{ fmt(low) }}</span>
      </div>
      <div class="price-grid">
        <div class="price-cell">
          <div class="k">积存金赎回价</div>
          <div class="v num">{{ fmt(sell) }} <small>元/克</small></div>
          <div class="cell-sub">持仓估值与卖出测算</div>
        </div>
        <div class="price-cell">
          <div class="k">本地行情采集 · 赎回价</div>
          <div class="v local-count" :class="{ muted: !localCount }">{{ localText }}</div>
          <div class="cell-sub">{{ localRange }}</div>
        </div>
      </div>
    </div>`,
};
