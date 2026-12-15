/* 每日盈亏日历：月度汇总、网格 + 当日明细；月度合计不是账户累计收益。 */
window.PlCalendar = {
  props: ["latestSell"],
  data() {
    const d = new Date();
    return {
      y: d.getFullYear(),
      m: d.getMonth() + 1,
      rows: {},
      summary: null,
      hasSettle: true,
      loading: true,
      selected: "",
      timer: null,
      loadSeq: 0,
    };
  },
  computed: {
    title() { return `${this.y} 年 ${this.m} 月`; },
    cells() {
      const first = new Date(this.y, this.m - 1, 1);
      const lead = (first.getDay() + 6) % 7;
      const days = new Date(this.y, this.m, 0).getDate();
      const today = this.todayStr();
      const out = [];
      for (let i = 0; i < lead; i++) out.push({ empty: true });
      for (let d = 1; d <= days; d++) {
        const ds = `${this.y}-${this.pad(this.m)}-${this.pad(d)}`;
        const row = this.rows[ds];
        out.push({
          day: d, date: ds, row: row || null,
          isToday: ds === today,
          cls: row ? (row.pl >= 0 ? "up-cell" : "down-cell") : "nodata",
        });
      }
      return out;
    },
    detail() { return this.rows[this.selected] || null; },
    rangeLabel() {
      const [from, to] = this.range();
      return `${from} 至 ${to}`;
    },
    latestSellDay() {
      if (!this.latestSell) return "";
      return (this.latestSell.ts || this.latestSell.date || "").slice(0, 10);
    },
  },
  mounted() {
    this.load();
    this.timer = setInterval(() => this.load(true), 60000);
  },
  beforeUnmount() { clearInterval(this.timer); },
  methods: {
    pad(n) { return String(n).padStart(2, "0"); },
    todayStr() {
      const d = new Date();
      return `${d.getFullYear()}-${this.pad(d.getMonth() + 1)}-${this.pad(d.getDate())}`;
    },
    range() {
      const from = `${this.y}-${this.pad(this.m)}-01`;
      const last = new Date(this.y, this.m, 0).getDate();
      return [from, `${this.y}-${this.pad(this.m)}-${this.pad(last)}`];
    },
    async load(quiet) {
      const seq = ++this.loadSeq;
      if (!quiet) this.loading = true;
      try {
        const [from, to] = this.range();
        const d = await api.get(`/api/daily_pl?from=${from}&to=${to}`);
        if (seq !== this.loadSeq) return;
        const map = {};
        (d.rows || []).forEach((r) => { map[r.date] = r; });
        this.rows = map;
        this.summary = d.summary;
        this.hasSettle = d.has_settle;
        if (this.selected && !map[this.selected]) this.selected = "";
      } catch (e) {
        if (seq === this.loadSeq && !quiet) pushToast("盈亏加载失败", e.message, "up");
      } finally {
        if (seq === this.loadSeq) this.loading = false;
      }
    },
    shift(n) {
      let y = this.y, m = this.m + n;
      if (m < 1) { m = 12; y -= 1; }
      if (m > 12) { m = 1; y += 1; }
      this.y = y; this.m = m; this.selected = "";
      this.load();
    },
    goToday() {
      const d = new Date();
      this.y = d.getFullYear(); this.m = d.getMonth() + 1; this.selected = "";
      this.load();
    },
    select(c) {
      if (!c.row) return;
      this.selected = this.selected === c.date ? "" : c.date;
    },
    money(v) { return Number(v).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); },
    sign(v) { return v >= 0 ? "+" : ""; },
    short(v) {
      const n = Number(v);
      if (Math.abs(n) >= 10000) return `${n >= 0 ? "+" : ""}${(n / 10000).toFixed(2)}万`;
      return `${n >= 0 ? "+" : ""}${n.toFixed(0)}`;
    },
    weekday(ds) { return "日一二三四五六"[new Date(ds + "T00:00:00").getDay()]; },
  },
  template: `
    <div class="stack pl-stack">
      <div class="pl-toolbar">
        <div class="month-controls">
          <button class="btn ghost sm" aria-label="上个月" @click="shift(-1)">←</button>
          <span class="month-title num">{{ title }}</span>
          <button class="btn ghost sm" aria-label="下个月" @click="shift(1)">→</button>
          <button class="btn ghost sm" @click="goToday">回到本月</button>
        </div>
        <span class="hint">日结价 + 真实买卖逐日重算</span>
      </div>

      <section v-if="summary" class="card month-summary">
        <div class="month-metric primary">
          <div class="k">本月每日盈亏合计</div>
          <div class="v num" :class="summary.total_pl >= 0 ? 'up' : 'down'">
            {{ sign(summary.total_pl) }}{{ money(summary.total_pl) }} <small>元</small>
          </div>
          <div class="s">{{ rangeLabel }} · 非账户累计收益</div>
        </div>
        <div class="month-metric">
          <div class="k">最佳单日</div>
          <div class="v num" :class="summary.best ? (summary.best.pl >= 0 ? 'up' : 'down') : ''">
            <template v-if="summary.best">{{ summary.best.date.slice(5) }} · {{ sign(summary.best.pl) }}{{ money(summary.best.pl) }}</template>
            <template v-else>--</template>
          </div>
          <div class="s">按当日盈亏排序</div>
        </div>
        <div class="month-metric">
          <div class="k">最差单日</div>
          <div class="v num" :class="summary.worst ? (summary.worst.pl >= 0 ? 'up' : 'down') : ''">
            <template v-if="summary.worst">{{ summary.worst.date.slice(5) }} · {{ sign(summary.worst.pl) }}{{ money(summary.worst.pl) }}</template>
            <template v-else>--</template>
          </div>
          <div class="s">按当日盈亏排序</div>
        </div>
        <div class="month-metric">
          <div class="k">最近一笔卖出已实现盈亏</div>
          <div class="v num" :class="latestSell && latestSell.pl > 0 ? 'up' : (latestSell && latestSell.pl < 0 ? 'down' : '')">
            <template v-if="latestSell && latestSell.pl !== null && latestSell.pl !== undefined">{{ sign(latestSell.pl) }}{{ money(latestSell.pl) }}</template>
            <template v-else>--</template>
          </div>
          <div class="s">{{ latestSellDay || '暂无卖出记录' }}<span v-if="latestSell"> · 按当时持仓均价</span></div>
        </div>
      </section>

      <section class="card panel calendar-card">
        <div class="calendar-head">
          <div>
            <h3>每日盈亏</h3>
            <p>红涨绿跌；“估算”表示使用黄金9999日K近似，非工行精确日结价。</p>
          </div>
          <span class="calendar-tip">点击有数据的日期查看计算明细</span>
        </div>

        <div v-if="!hasSettle" class="empty" style="padding:14px">
          还没有任何日结价记录。管理员可在「设置 → 日结价维护」补录历史，或等引擎在 22:20 自动定格。
        </div>

        <div v-else-if="loading" class="empty">加载中…</div>

        <template v-else>
          <div class="cal" :aria-label="title + '每日盈亏日历'">
            <div class="wd" v-for="w in ['一','二','三','四','五','六','日']" :key="w">周{{ w }}</div>
            <div v-for="(c, i) in cells" :key="i"
                 class="cal-cell" :class="[c.empty ? 'empty' : c.cls, { today: c.isToday, sel: c.date === selected }]"
                 :role="c.row ? 'button' : undefined" :tabindex="c.row ? 0 : undefined"
                 :aria-label="c.row ? c.date + '，当日盈亏 ' + money(c.row.pl) + ' 元' : c.date"
                 @click="select(c)" @keydown.enter.prevent="select(c)" @keydown.space.prevent="select(c)">
              <template v-if="!c.empty">
                <span class="d">{{ c.day }}</span>
                <span v-if="c.row" class="pl" :class="c.row.pl >= 0 ? 'up' : 'down'">{{ short(c.row.pl) }}</span>
                <span v-if="c.row && c.row.est" class="est">估算</span>
              </template>
            </div>
          </div>

          <div v-if="detail" class="day-detail">
            <div class="day-detail-title">
              <h3>{{ detail.date }} 周{{ weekday(detail.date) }}</h3>
              <p>{{ detail.is_today ? '今日实时' : (detail.est ? '估算 · 黄金9999 日K近似' : '收盘 · 22:20 结算价') }}</p>
            </div>
            <div class="detail-item">
              <span class="k">昨收 → 今值</span>
              <span class="v">{{ detail.prev.toFixed(2) }} → {{ detail.mark.toFixed(2) }}</span>
            </div>
            <div class="detail-item">
              <span class="k">昨日存量</span>
              <span class="v">{{ detail.grams_open.toFixed(4) }} 克</span>
            </div>
            <div class="detail-item">
              <span class="k">当日买入 / 卖出</span>
              <span class="v">
                {{ detail.buy_g.toFixed(4) }} / {{ detail.sell_g.toFixed(4) }} 克
              </span>
            </div>
            <div class="detail-item">
              <span class="k">当日盈亏</span>
              <span class="v" :class="detail.pl >= 0 ? 'up' : 'down'">{{ sign(detail.pl) }}{{ money(detail.pl) }} 元</span>
            </div>
            <div v-if="detail.buy_g > 0" class="detail-extra">
              买入 {{ detail.buy_g.toFixed(4) }} 克 @ {{ (detail.buy_cost / detail.buy_g).toFixed(2) }}
            </div>
            <div v-if="detail.sell_g > 0" class="detail-extra">
              卖出 {{ detail.sell_g.toFixed(4) }} 克 @ {{ detail.sell_px.toFixed(2) }}，手续费 −{{ money(detail.sell_fee) }}
            </div>
          </div>
        </template>
      </section>
    </div>`,
};
