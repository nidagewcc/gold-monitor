/* 根应用：加载用户/设置/持仓/快照 → 建立 SSE → 主题与提醒。 */
(function () {
  const { createApp } = Vue;
  const s = window.store;

  const PAGES = {
    overview: { title: "行情总览", subtitle: "看积存金价格与持仓，做赎回、补仓测算" },
    pl: { title: "盈亏与交易", subtitle: "日历核对每日结果，流水核对每笔成交" },
    settings: { title: "设置", subtitle: "行情、提醒、隐私与数据管理" },
  };

  function initialTab() {
    const saved = localStorage.getItem("gm_tab") || "overview";
    // 旧版本的独立页签合并到三个工作区，避免升级后停在不存在的页面。
    const aliases = {
      market: "overview", chart: "overview",
      trades: "pl", pl: "pl",
      plans: "overview",
    };
    const tab = aliases[saved] || saved;
    return PAGES[tab] ? tab : "overview";
  }

  const App = {
    data() {
      return {
        s,
        es: null,
        tab: initialTab(),
        localStats: null,
        tabs: [
          { key: "overview", label: "总览" },
          { key: "pl", label: "盈亏与交易" },
          { key: "settings", label: "设置" },
        ],
      };
    },
    computed: {
      page() { return PAGES[this.tab] || PAGES.overview; },
      mustChange() { return !!(s.user && s.user.must_change_password); },
      sellPrice() { return (s.snapshot.prices && s.snapshot.prices.jicun_sell) || 0; },
      buyPrice() { return (s.snapshot.prices && s.snapshot.prices.jicun_active) || 0; },
      market() { return s.snapshot.market || {}; },
      privacy() { return !!(s.settings && s.settings.privacy); },
      theme() { return (s.settings && s.settings.theme) || "light"; },
      username() { return (s.user && s.user.username) || ""; },
    },
    watch: {
      theme(v) { document.documentElement.dataset.theme = v === "dark" ? "dark" : "light"; },
    },
    mounted() {
      document.documentElement.dataset.theme = this.theme;
      this._onPwdRequired = () => {
        if (s.user) s.user.must_change_password = true;
      };
      window.addEventListener("gm:password-change-required", this._onPwdRequired);
      this.boot();
    },
    beforeUnmount() {
      if (this.es) this.es.close();
      if (this._onPwdRequired) {
        window.removeEventListener("gm:password-change-required", this._onPwdRequired);
      }
    },
    methods: {
      async boot() {
        try {
          const me = await api.get("/api/auth/me");
          s.user = me;
          // 待改密账号只允许访问 me/change-password，先停在强制改密弹层。
          if (me.must_change_password) return;

          const [settings, position, snap] = await Promise.all([
            api.get("/api/settings"),
            api.get("/api/position"),
            api.get("/api/market/snapshot"),
          ]);
          s.settings = settings;
          s.position = position;
          s.sources = snap.sources || {};
          if (snap.prices && Object.keys(snap.prices).length) {
            this.applyTick(snap);
          }
          this.connect();
        } catch (e) {
          location.href = "/login.html";
        }
      },

      go(key) {
        if (!PAGES[key]) return;
        this.tab = key;
        try { localStorage.setItem("gm_tab", key); } catch (e) { /* 忽略 */ }
        window.scrollTo({ top: 0, behavior: "smooth" });
      },

      async openTradeEntry() {
        this.tab = "pl";
        try { localStorage.setItem("gm_tab", "pl"); } catch (e) { /* 忽略 */ }
        await this.$nextTick();
        if (this.$refs.plWorkspace) this.$refs.plWorkspace.openEntry();
      },

      async refreshPosition() {
        try {
          s.position = await api.get("/api/position");
        } catch (e) {
          pushToast("持仓刷新失败", e.message, "up");
        }
      },

      onLocalStats(stats) {
        this.localStats = stats;
      },

      applyTick(ev) {
        s.snapshot = {
          time: ev.time || s.snapshot.time,
          date: ev.date || s.snapshot.date,
          prices: ev.prices || s.snapshot.prices || {},
          high: ev.high,
          low: ev.low,
          market: ev.market || s.snapshot.market || {},
        };
        s.online = true;
        s.stale = false;
        saveCache();
      },

      connect() {
        if (this.es) this.es.close();
        const es = new EventSource("/api/stream");
        this.es = es;
        es.addEventListener("hello", (e) => {
          const d = JSON.parse(e.data);
          if (d.latest) this.applyTick(d.latest);
          if (d.market) s.snapshot.market = d.market;
          s.online = true;
        });
        es.addEventListener("tick", (e) => this.applyTick(JSON.parse(e.data)));
        es.addEventListener("market_state", (e) => {
          const d = JSON.parse(e.data);
          s.snapshot.market = { open: d.open, paused: d.paused, settle_locked: d.settle_locked };
        });
        es.addEventListener("settle_locked", (e) => {
          const d = JSON.parse(e.data);
          pushToast("日结价已定格", `${d.day} 收盘 ${Number(d.price).toFixed(2)} 元/克`, "plan");
        });
        es.addEventListener("alert", (e) => {
          const d = JSON.parse(e.data);
          pushToast(d.title, d.message, d.kind);
        });
        // 后台计划提醒暂未删除；独立计划页不再作为主要功能展示。
        es.addEventListener("plan", (e) => {
          const d = JSON.parse(e.data);
          pushToast(d.title, d.message, "plan");
        });
        es.onerror = () => { s.online = false; s.stale = true; };
      },

      async toggleTheme() {
        const next = this.theme === "light" ? "dark" : "light";
        s.settings = { ...s.settings, theme: next };
        try { await api.put("/api/settings", { theme: next }); } catch (e) { /* 忽略 */ }
      },

      onPasswordChanged() {
        s.resetDefaultPassword = "";
        // 新会话 Cookie 已写入，重新加载以拉取设置、持仓和行情。
        location.reload();
      },

      async logout() {
        try { await api.post("/api/auth/logout"); } catch (e) { /* 忽略 */ }
        location.href = "/login.html";
      },
    },
  };

  createApp(App)
    .component("market-badge", window.MarketBadge)
    .component("price-card", window.PriceCard)
    .component("position-card", window.PositionCard)
    .component("toast-stack", window.ToastStack)
    .component("trades-panel", window.TradesPanel)
    .component("pl-calendar", window.PlCalendar)
    .component("pl-workspace", window.PlWorkspace)
    .component("chart-panel", window.ChartPanel)
    .component("password-form", window.PasswordForm)
    .component("settings-panel", window.SettingsPanel)
    .component("wx-panel", window.WxPanel)
    .component("admin-panel", window.AdminPanel)
    .component("calc-panel", window.CalcPanel)
    .component("avg-down-panel", window.AvgDownPanel)
    .component("calc-workspace", window.CalcWorkspace)
    .mount("#app");
})();
