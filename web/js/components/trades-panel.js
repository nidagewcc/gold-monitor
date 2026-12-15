/* 交易记录：折叠录入、方向/备注筛选、流水删除；变更后联动持仓与每日盈亏。 */
window.TradesPanel = {
  emits: ["changed", "loaded"],
  data() {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return {
      rows: [],
      loading: true,
      saving: false,
      entryOpen: false,
      filterKind: "all",
      query: "",
      form: {
        date: today,
        time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
        kind: "buy",
        grams: "",
        amount: "",
        note: "",
      },
    };
  },
  computed: {
    price() {
      const g = Number(this.form.grams);
      const a = Number(this.form.amount);
      return g > 0 && a > 0 ? a / g : 0;
    },
    summary() {
      let fee = 0, realized = 0;
      this.rows.forEach((r) => {
        if (r.kind === "sell") {
          fee += Number(r.fee || 0);
          realized += Number(r.pl || 0);
        }
      });
      return { fee, realized };
    },
    filteredRows() {
      const q = this.query.trim().toLowerCase();
      return this.rows.filter((r) => {
        if (this.filterKind !== "all" && r.kind !== this.filterKind) return false;
        if (!q) return true;
        const haystack = `${r.date || ""} ${r.ts || ""} ${r.note || ""}`.toLowerCase();
        return haystack.includes(q);
      });
    },
    totals() {
      const out = { buyG: 0, buyA: 0, sellG: 0, sellA: 0 };
      this.rows.forEach((r) => {
        const g = Number(r.grams || 0);
        const a = Number(r.amount || 0);
        if (r.kind === "sell") { out.sellG += g; out.sellA += a; }
        else { out.buyG += g; out.buyA += a; }
      });
      return out;
    },
  },
  mounted() { this.load(); },
  methods: {
    async load() {
      this.loading = true;
      try {
        this.rows = await api.get("/api/trades");
        this.$emit("loaded", this.rows);
        return true;
      } catch (e) {
        pushToast("加载失败", e.message, "up");
        return false;
      } finally {
        this.loading = false;
      }
    },
    openEntry() {
      this.entryOpen = true;
      return this.$nextTick(() => {
        if (this.$refs.entry) {
          this.$refs.entry.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        if (this.$refs.entryDate) this.$refs.entryDate.focus({ preventScroll: true });
      });
    },
    async add() {
      const g = Number(this.form.grams);
      const a = Number(this.form.amount);
      if (!this.form.date) { pushToast("添加失败", "请选择日期", "up"); return; }
      if (!(g > 0)) { pushToast("添加失败", "克数必须大于 0", "up"); return; }
      if (!(a > 0)) { pushToast("添加失败", "金额必须大于 0", "up"); return; }

      const body = {
        date: this.form.date,
        kind: this.form.kind,
        grams: g,
        amount: a,
        note: this.form.note.trim(),
      };
      if (this.form.time) {
        // 拼 YYYY-MM-DD HH:MM:00，后端规整
        body.ts = `${this.form.date} ${this.form.time}:00`;
      }

      this.saving = true;
      try {
        const row = await api.post("/api/trades", body);
        this.form.grams = "";
        this.form.amount = "";
        this.form.note = "";
        pushToast("已添加", this.labelOf(row) + " " + Number(row.grams).toFixed(4) + " 克", "plan");
        // 重新取完整流水，确保列表中的浮动盈亏等衍生字段与后端一致。
        await this.load();
        this.$emit("changed", this.rows);
      } catch (e) {
        pushToast("添加失败", e.message, "up");
      } finally {
        this.saving = false;
      }
    },
    async remove(row) {
      const when = row.ts ? row.ts : row.date;
      if (!confirm(`删除 ${when} 这笔记录？持仓成本及后续交易盈亏会重新计算。`)) return;
      try {
        await api.del(`/api/trades/${row.id}`);
        await this.load();
        this.$emit("changed", this.rows);
      } catch (e) {
        pushToast("删除失败", e.message, "up");
      }
    },
    labelOf(row) {
      return row.kind === "sell" ? "卖出" : "买入";
    },
    fmtWhen(row) {
      // 表格里显示紧凑的日期/时间戳
      if (row.ts) {
        const m = row.ts.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
        if (m) return `${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
        return row.ts.slice(5, 16);
      }
      return (row.date || "").slice(5, 10);
    },
    whenTitle(row) {
      return row.ts ? row.ts : row.date;
    },
    fmt(v, n) { return Number(v).toFixed(n === undefined ? 2 : n); },
    money(v) { return Number(v).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); },
    signed(v) {
      if (v === null || v === undefined) return "--";
      const n = Number(v);
      return (n >= 0 ? "+" : "-") + Math.abs(n).toLocaleString("zh-CN", {
        minimumFractionDigits: 2, maximumFractionDigits: 2,
      });
    },
    pct(v) {
      if (v === null || v === undefined) return "--";
      const n = Number(v);
      return (n >= 0 ? "+" : "-") + Math.abs(n).toFixed(2) + "%";
    },
  },
  template: `
    <section class="card panel table-card">
      <div class="panel-head">
        <div>
          <h3>交易流水</h3>
          <p class="panel-sub">买入、卖出与手续费的唯一记录入口；走势图成交点也来自这里。</p>
        </div>
        <button class="btn sm" @click="entryOpen = !entryOpen">
          {{ entryOpen ? '收起录入' : '+ 记一笔交易' }}
        </button>
      </div>

      <p class="trade-summary" v-if="rows.length">
        补仓盈亏按当前赎回价浮动；减仓盈亏已扣赎回费（0.5%），按成交当时的持仓均价计算。
        累计手续费 -{{ money(summary.fee) }} 元，减仓已实现盈亏
        <span :class="summary.realized > 0 ? 'up' : (summary.realized < 0 ? 'down' : '')">{{ signed(summary.realized) }}</span> 元。
      </p>

      <div ref="entry" v-show="entryOpen" class="trade-entry">
        <div class="trade-form">
          <div class="field">
            <label>日期</label>
            <input ref="entryDate" class="input" type="date" v-model="form.date">
          </div>
          <div class="field">
            <label>时间（可选）</label>
            <input class="input" type="time" step="60" v-model="form.time">
          </div>
          <div class="field">
            <label>方向</label>
            <select class="input" v-model="form.kind">
              <option value="buy">买入 / 补仓</option>
              <option value="sell">卖出 / 赎回</option>
            </select>
          </div>
          <div class="field">
            <label>克数（克）</label>
            <input class="input" type="number" step="0.0001" min="0" v-model="form.grams" placeholder="0.0000">
          </div>
          <div class="field">
            <label>实际金额（元）</label>
            <input class="input" type="number" step="0.01" min="0" v-model="form.amount" placeholder="买入支出 / 卖出总额">
          </div>
          <div class="field">
            <label>备注（可选）</label>
            <input class="input" v-model="form.note" placeholder="例如：支付宝补仓">
          </div>
          <button class="btn trade-submit" :disabled="saving" @click="add">添加记录</button>
        </div>
        <p class="trade-form-note">
          金额请填实际买入支出或卖出总额；卖出手续费按当前 0.5% 估算。
          <span v-if="price" class="num">折合 {{ price.toFixed(2) }} 元/克。</span>
        </p>
      </div>

      <div v-if="rows.length" class="trade-filters">
        <select class="input trade-filter" v-model="filterKind" aria-label="按交易方向筛选">
          <option value="all">全部方向</option>
          <option value="buy">仅买入</option>
          <option value="sell">仅卖出</option>
        </select>
        <input class="input trade-search" v-model="query" type="search" placeholder="搜索日期或备注"
               aria-label="搜索交易日期或备注">
        <span class="hint" v-if="filterKind !== 'all' || query.trim()">显示 {{ filteredRows.length }} / {{ rows.length }} 笔</span>
      </div>

      <div v-if="loading" class="empty">加载中…</div>
      <div v-else-if="!rows.length" class="empty">还没有交易记录。点右上角「记一笔交易」，录入后每日盈亏会自动重算。</div>
      <div v-else-if="!filteredRows.length" class="empty">没有符合筛选条件的交易记录。</div>
      <div v-else class="table-wrap">
        <table class="data">
          <thead>
            <tr>
              <th>日期 / 时间</th>
              <th>方向</th>
              <th class="num-col">克数</th>
              <th class="num-col">成交金额</th>
              <th class="num-col">成交价</th>
              <th class="num-col">手续费</th>
              <th class="num-col">卖出实现 / 买入浮动</th>
              <th class="num-col">收益率</th>
              <th>备注</th>
              <th class="op-col"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in filteredRows" :key="r.id">
              <td class="when" :title="whenTitle(r)">{{ fmtWhen(r) }}</td>
              <td><span class="tag" :class="r.kind">{{ r.kind === 'sell' ? '减仓' : '补仓' }}</span></td>
              <td class="num-col">{{ fmt(r.grams, 4) }}</td>
              <td class="num-col">{{ money(r.amount) }}</td>
              <td class="num-col">{{ fmt(r.price) }}</td>
              <td class="num-col">{{ r.kind === 'sell' ? '-' + money(r.fee) : '--' }}</td>
              <td class="num-col" :class="r.pl > 0 ? 'up' : (r.pl < 0 ? 'down' : '')">{{ signed(r.pl) }}</td>
              <td class="num-col" :class="r.pct > 0 ? 'up' : (r.pct < 0 ? 'down' : '')">{{ pct(r.pct) }}</td>
              <td class="hint">{{ r.note }}</td>
              <td class="op-col"><button class="btn ghost sm" @click="remove(r)">删除</button></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="rows.length" class="table-footer">
        <span>
          共 {{ rows.length }} 笔 · 累计买入 {{ totals.buyG.toFixed(4) }} 克 / {{ money(totals.buyA) }} 元，
          累计卖出 {{ totals.sellG.toFixed(4) }} 克 / {{ money(totals.sellA) }} 元
        </span>
        <span class="footer-warning">删除记录会反向冲销持仓，请先核对。</span>
      </div>
    </section>`,
};
