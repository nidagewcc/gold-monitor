/* 管理员：用户密码重置、邀请码生成、日结价维护（全局共享） */
window.AdminPanel = {
  data() {
    return {
      users: [],
      resettingId: null,
      resetResult: null,
      invites: [],
      codes: [],
      settles: [],
      day: "",
      price: "",
      saving: false,
    };
  },
  mounted() { this.loadUsers(); this.loadInvites(); this.loadSettles(); },
  methods: {
    async loadUsers() {
      try { this.users = await api.get("/api/admin/users"); }
      catch (e) { pushToast("用户列表加载失败", e.message, "up"); }
    },
    async resetPassword(u) {
      const self = !!(store.user && store.user.id === u.id);
      const tip = `确定将「${u.username}」的密码重置为默认临时密码？\n\n` +
        "该账号的旧登录状态会立即失效，下次登录必须修改密码。" +
        (self ? "\n\n这是你当前登录的账号：重置后本页会要求你立即设置新密码。" : "");
      if (!confirm(tip)) return;

      this.resettingId = u.id;
      this.resetResult = null;
      try {
        const d = await api.post(`/api/admin/users/${u.id}/reset-password`, {});
        this.resetResult = {
          username: u.username,
          password: d.default_password,
          self: !!d.self_reset,
        };
        if (d.self_reset) {
          store.resetDefaultPassword = d.default_password;
          store.user = { ...store.user, must_change_password: true };
        } else {
          await this.loadUsers();
        }
        pushToast("密码已重置", `${u.username} 下次登录需修改密码`, "plan");
      } catch (e) {
        pushToast("重置失败", e.message, "up");
      } finally {
        this.resettingId = null;
      }
    },
    copyResult() {
      if (!this.resetResult) return;
      navigator.clipboard && navigator.clipboard.writeText(this.resetResult.password);
      pushToast("已复制临时密码", this.resetResult.username, "plan");
    },
    async loadInvites() {
      try { this.invites = await api.get("/api/admin/invites"); }
      catch (e) { pushToast("邀请码加载失败", e.message, "up"); }
    },
    async genInvites() {
      try {
        const d = await api.post("/api/admin/invites", { count: 1 });
        this.codes = d.codes || [];
        this.loadInvites();
      } catch (e) {
        pushToast("生成失败", e.message, "up");
      }
    },
    async loadSettles() {
      try {
        const rows = await api.get("/api/settles");
        this.settles = rows.slice().reverse().slice(0, 60);
      } catch (e) {
        pushToast("日结价加载失败", e.message, "up");
      }
    },
    async saveSettle() {
      if (!this.day) { pushToast("保存失败", "请选择日期", "up"); return; }
      const p = Number(this.price);
      if (!(p > 0)) { pushToast("保存失败", "价格必须大于 0", "up"); return; }
      this.saving = true;
      try {
        await api.put(`/api/settles/${this.day}`, { price: p });
        pushToast("日结价已保存", `${this.day} → ${p.toFixed(2)} 元/克（标记为人工）`, "plan");
        this.price = "";
        this.loadSettles();
      } catch (e) {
        pushToast("保存失败", e.message, "up");
      } finally {
        this.saving = false;
      }
    },
    edit(row) {
      this.day = row.day;
      this.price = String(row.price);
    },
    srcLabel(s) {
      return { manual: "人工", icbc: "工行", alipay: "支付宝", est: "估算" }[s] || "引擎";
    },
    copyCode(code) {
      navigator.clipboard && navigator.clipboard.writeText(code);
      pushToast("已复制", code, "plan");
    },
  },
  template: `
    <div class="stack">
      <div class="card panel">
        <div class="panel-head">
          <h3>用户与密码</h3>
          <span class="hint">可重置任意账号（含管理员）；重置为默认密码，下次登录必须修改</span>
        </div>
        <div v-if="resetResult" class="calc-result" style="margin:0 0 14px">
          <div class="line"><span>已重置账号</span><b>{{ resetResult.username }}</b></div>
          <div class="line">
            <span>默认临时密码</span>
            <b class="num">{{ resetResult.password }}
              <button class="btn ghost sm" style="min-height:26px;padding:0 8px"
                      @click="copyResult">复制</button>
            </b>
          </div>
          <p class="hint" style="margin:8px 0 0">旧登录状态已失效；该账号下次登录后必须修改密码。</p>
        </div>
        <div v-if="!users.length" class="empty">还没有用户。</div>
        <div v-else class="table-wrap" style="margin-top:0">
          <table class="data">
            <thead><tr><th>ID</th><th>用户名</th><th>角色</th><th>状态</th><th>创建时间</th><th></th></tr></thead>
            <tbody>
              <tr v-for="u in users" :key="u.id">
                <td class="num">{{ u.id }}</td>
                <td>{{ u.username }}</td>
                <td><span class="tag" :class="u.is_admin ? 'sell' : ''">{{ u.is_admin ? '管理员' : '用户' }}</span></td>
                <td><span class="tag" :class="u.must_change_password ? 'sell' : 'buy'">{{ u.must_change_password ? '待改密' : '正常' }}</span></td>
                <td class="hint">{{ u.created_at }}</td>
                <td style="text-align:right">
                  <button class="btn ghost sm" :disabled="resettingId === u.id"
                          @click="resetPassword(u)">
                    {{ resettingId === u.id ? "重置中…" : "重置为默认密码" }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card panel">
        <div class="panel-head">
          <h3>邀请码</h3>
          <div class="row" style="gap:8px">
            <button class="btn ghost sm" @click="genInvites">生成一个</button>
          </div>
        </div>
        <div class="row" v-if="codes.length" style="margin-bottom:12px">
          <span class="hint">新生成：</span>
          <span class="tag sell" v-for="c in codes" :key="c" style="cursor:pointer" @click="copyCode(c)">{{ c }}</span>
          <span class="hint">点一下复制，发给对方注册时填写</span>
        </div>
        <div v-if="!invites.length" class="empty">还没有邀请码。</div>
        <div v-else class="table-wrap" style="margin-top:0">
          <table class="data">
            <thead><tr><th>邀请码</th><th>创建时间</th><th>使用者</th><th>使用时间</th></tr></thead>
            <tbody>
              <tr v-for="i in invites" :key="i.code">
                <td class="num">{{ i.code }}</td>
                <td class="hint">{{ i.created_at }}</td>
                <td>{{ i.used_by || '未使用' }}</td>
                <td class="hint">{{ i.used_at || '--' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card panel">
        <div class="panel-head">
          <h3>日结价维护</h3>
          <span class="hint">日结价为全局共享；人工写入优先，引擎不再覆盖</span>
        </div>
        <div class="form-row" style="grid-template-columns:repeat(3,minmax(0,1fr))">
          <div class="field">
            <label>日期</label>
            <input class="input" type="date" v-model="day">
          </div>
          <div class="field">
            <label>日结价（元/克）</label>
            <input class="input" type="number" step="0.01" min="0" v-model="price" placeholder="0.00">
          </div>
          <div class="field">
            <button class="btn" :disabled="saving" @click="saveSettle">保存 / 覆盖</button>
          </div>
        </div>
        <div v-if="!settles.length" class="empty">还没有日结价记录。</div>
        <div v-else class="table-wrap">
          <table class="data">
            <thead><tr><th>日期</th><th>日结价</th><th>来源</th><th></th></tr></thead>
            <tbody>
              <tr v-for="s in settles" :key="s.day">
                <td>{{ s.day }}</td>
                <td>{{ Number(s.price).toFixed(2) }}</td>
                <td><span class="tag" :class="s.src === 'manual' || s.src === 'alipay' ? 'buy' : ''">{{ srcLabel(s.src) }}</span></td>
                <td style="text-align:right"><button class="btn ghost sm" @click="edit(s)">修改</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>`,
};
