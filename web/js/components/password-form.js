/* 修改密码：登录后常规使用；管理员重置后以强制模式显示。 */
window.PasswordForm = {
  props: {
    forced: { type: Boolean, default: false },
    submitText: { type: String, default: "修改密码" },
    initialOldPassword: { type: String, default: "" },
  },
  data() {
    return {
      oldPassword: this.initialOldPassword,
      newPassword: "",
      confirmPassword: "",
      saving: false,
      error: "",
    };
  },
  methods: {
    async submit() {
      this.error = "";
      if (this.newPassword.length < 6) {
        this.error = "新密码至少需要 6 位";
        return;
      }
      if (this.newPassword !== this.confirmPassword) {
        this.error = "两次输入的新密码不一致";
        return;
      }
      if (this.newPassword === this.oldPassword) {
        this.error = "新密码不能与当前密码相同";
        return;
      }
      this.saving = true;
      try {
        const user = await api.post("/api/auth/change-password", {
          old_password: this.oldPassword,
          new_password: this.newPassword,
        });
        this.oldPassword = "";
        this.newPassword = "";
        this.confirmPassword = "";
        this.$emit("changed", user);
      } catch (e) {
        this.error = e.message;
      } finally {
        this.saving = false;
      }
    },
  },
  template: `
    <form autocomplete="on" @submit.prevent="submit">
      <div class="field">
        <label>{{ forced ? "当前密码（管理员给的默认密码）" : "当前密码" }}</label>
        <input class="input" type="password" autocomplete="current-password"
               v-model="oldPassword" required>
      </div>
      <div class="form-row" style="grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:14px">
        <div class="field">
          <label>新密码（至少 6 位）</label>
          <input class="input" type="password" autocomplete="new-password"
                 minlength="6" maxlength="128" v-model="newPassword" required>
        </div>
        <div class="field">
          <label>确认新密码</label>
          <input class="input" type="password" autocomplete="new-password"
                 minlength="6" maxlength="128" v-model="confirmPassword" required>
        </div>
      </div>
      <div class="auth-msg err" v-if="error">{{ error }}</div>
      <div class="row" style="justify-content:flex-end">
        <button class="btn" type="submit" :disabled="saving">
          {{ saving ? "提交中…" : submitText }}
        </button>
      </div>
    </form>`,
};
