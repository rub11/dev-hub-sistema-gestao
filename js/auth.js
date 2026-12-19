/* =========================================================
   LUMEN · Autenticação e contexto empresarial
   ========================================================= */

(function () {
  'use strict';

  const HOME_URL = 'welcome.html';

  const Auth = {

    isConfigured() {
      return (
        !!window.devHubSupabase &&
        typeof window.devHubSupabase.auth?.setSession === 'function'
      );
    },

    isSigningOut() {
      try {
        return sessionStorage.getItem('devhub_signing_out') === '1'
            || localStorage.getItem('devhub_signing_out') === '1';
      } catch (e) {
        return false;
      }
    },

    getClient() {
      return window.devHubSupabase || window.db || null;
    },

    _purgeLocalContext() {
      try { localStorage.removeItem('devhub_user'); } catch (e) { }
      try { sessionStorage.removeItem('devhub_user'); } catch (e) { }
    },

    _persistLocalContext(ctx) {
      const serialized = JSON.stringify(ctx);
      try { localStorage.setItem('devhub_user', serialized); } catch (e) { }
      try { sessionStorage.setItem('devhub_user', serialized); } catch (e) { }
    },

    async getSession() {
      const supabase = this.getClient();
      if (!supabase) return null;
      const { data, error } = await supabase.auth.getSession();
      if (error) return null;
      return data?.session || null;
    },

    // Autenticação numérica, sem código da empresa.
    async signIn(loginCode, password) {
      const supabase = this.getClient();
      if (!supabase) throw new Error('Supabase não está configurado.');
      const login = String(loginCode || '').trim();
      if (!/^[0-9]{5,19}$/.test(login)) throw new Error('Informe seu login numérico.');
      if (typeof password !== 'string' || !password.length || password.length > 128) {
        throw new Error('Informe sua senha.');
      }
      const { data, error } = await supabase.functions.invoke('lumen-login', {
        body: { login, password }
      });
      if (error) {
        let message = 'Não foi possível conectar ao servidor.';
        try { message = (await error.context.json()).message || message; } catch (_) {}
        throw new Error(message);
      }
      if (!data?.ok || !data.access_token || !data.refresh_token) {
        throw new Error(data?.message || 'Sessão inválida.');
      }
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: data.access_token, refresh_token: data.refresh_token
      });
      if (sessionError) throw new Error('Não foi possível iniciar a sessão.');
      this._purgeLocalContext();
      try {
        const companies = await this.listOrganizations();
        if (!companies.length) throw new Error('Nenhuma empresa autorizada.');
        return companies;
      } catch (error) {
        await this._safeSignOut(supabase);
        throw error;
      }
    },

    async listOrganizations() {
      const { data, error } = await this.getClient().rpc('lumen_list_available_organizations');
      if (error) throw new Error('Não foi possível consultar suas empresas.');
      return Array.isArray(data) ? data : [];
    },

    async _applyMembership(supabase, user, membership) {
      if (!membership?.organization_id) throw new Error('Empresa inválida.');
      const { error } = await supabase.rpc('switch_organization', {
        p_org_id: membership.organization_id
      });
      if (error) throw new Error('Não foi possível acessar esta empresa.');
      const context = await this.getProfile(user.id);
      if (!context || context.organization_id !== membership.organization_id) {
        throw new Error('O banco não autorizou esta empresa.');
      }
      return context;
    },

    async selectOrganization(organizationId) {
      const session = await this.getSession();
      if (!session?.user) throw new Error('Sessão inválida.');
      return this._applyMembership(this.getClient(), session.user, { organization_id: organizationId });
    },

    async _safeSignOut(supabase) {
      if (!supabase) return;
      try { await supabase.auth.signOut({ scope: 'local' }); } catch (e) { }
    },

    async _fetchPlatformAdminFlag(supabase, userId) {
      if (!supabase || !userId) return false;
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('is_platform_admin')
          .eq('id', userId)
          .limit(1);
        if (error) return false;
        return Boolean(data && data[0] && data[0].is_platform_admin === true);
      } catch (e) { return false; }
    },

    async requireSession() {
      const session = await this.getSession();
      if (!session) {
        if (!this.isSigningOut()) window.location.href = 'index.html';
        return null;
      }

      const blocked = await this._checkStatusGuard(session);
      if (blocked) return null;

      return session;
    },

    // O contexto real é consultado no banco; em caso de falha, não libera a página.
    async _checkStatusGuard(session) {
      try {
        const context = session?.user && await this.getProfile(session.user.id);
        if (context) return false;
      } catch (_) {}
      this._purgeLocalContext();
      window.location.replace('index.html');
      return true;
    },

    async redirectIfAuthenticated() {
      const session = await this.getSession();
      if (!session) return false;
      const context = await this.getProfile(session.user.id);
      if (!context) return false;
      window.location.href = HOME_URL;
      return true;
    },

    getStoredUser() {
      try {
        const raw = localStorage.getItem('devhub_user') || sessionStorage.getItem('devhub_user');
        if (!raw) return null;
        return JSON.parse(raw);
      } catch (error) { return null; }
    },

    // O cache local serve apenas para exibição. Cargos e empresa são lidos do banco.
    async getProfile(userId) {
      const session = await this.getSession();
      if (!session?.user || (userId && userId !== session.user.id)) {
        this._purgeLocalContext();
        return null;
      }
      const supabase = this.getClient();
      const { data, error } = await supabase.rpc('lumen_get_access_context');
      const ctx = Array.isArray(data) ? data[0] : data;
      if (error || !ctx?.organization_id || ctx.user_id !== session.user.id) {
        this._purgeLocalContext();
        return null;
      }
      const { data: profile, error: profileError } = await supabase.from('profiles')
        .select('name, avatar_url').eq('id', session.user.id).maybeSingle();
      const { data: org, error: orgError } = await supabase.from('organizations')
        .select('name').eq('id', ctx.organization_id).maybeSingle();
      if (profileError || orgError) {
        this._purgeLocalContext();
        return null;
      }
      const context = {
        user_id: session.user.id,
        organization_id: ctx.organization_id,
        organization_name: org?.name || '',
        role: String(ctx.member_role || 'user').toLowerCase(),
        role_slug: String(ctx.member_role_slug || ctx.member_role || '').toLowerCase(),
        name: profile?.name || '',
        email: '',
        is_platform_admin: ctx.is_platform_admin === true,
        avatar_url: profile?.avatar_url || null
      };
      this._persistLocalContext(context);
      return context;
    },

    async returnToAdminOrigin() {
      try {
        const raw = sessionStorage.getItem('devhub_admin_original_context');
        if (raw) {
          const ctx = JSON.parse(raw);
          if (ctx.organization_id) await this.selectOrganization(ctx.organization_id);
        }
        sessionStorage.removeItem('devhub_admin_original_context');
      } catch (_) {
        this._purgeLocalContext();
      }
      window.location.href = 'plataforma.html';
    },

    getCurrentRole() {
      const stored = this.getStoredUser();
      if (!stored) return '';
      return String(stored.role || '').toLowerCase();
    },

    getCurrentRoleSlug() {
      const stored = this.getStoredUser();
      if (!stored) return '';
      return String(stored.role_slug || '').toLowerCase();
    },

    hasRole(roles) {
      if (!Array.isArray(roles) || roles.length === 0) return false;
      const current = this.getCurrentRole();
      if (!current) return false;
      const normalized = roles.map(function (r) { return String(r || '').toLowerCase(); });
      return normalized.indexOf(current) !== -1;
    },

    async requireRole(roles) {
      const session = await this.requireSession();
      if (!session) return null;

      const context = await this.getProfile(session.user.id);
      if (!context || !Array.isArray(roles) || !roles.some(r => String(r).toLowerCase() === context.role)) {
        window.location.replace(HOME_URL);
        return null;
      }
      return context;
    },

    roleLabel(role) {
      const key = String(role || '').trim().toLowerCase();
      if (!key) return '';
      if (key === 'platform_admin') return 'Administrador da Plataforma';
      if (key === 'admin' || key === 'administrador') return 'Administrador';
      if (key === 'gestor' || key === 'manager') return 'Gestor';
      if (key === 'leader' || key === 'lider') return 'Líder';
      if (key === 'user' || key === 'usuario' || key === 'usuário') return 'Funcionário';
      return key.charAt(0).toUpperCase() + key.slice(1);
    },

    isPlatformAdmin() {
      const stored = this.getStoredUser();
      return Boolean(stored && stored.is_platform_admin === true);
    },

    async requirePlatformAdmin() {
      const session = await this.requireSession();
      if (!session) return null;
      const stored = await this.getProfile(session.user.id);
      if (!stored || stored.is_platform_admin !== true) {
        window.location.replace(HOME_URL);
        return null;
      }
      return stored;
    },

    async signOut() {
      const supabase = this.getClient();
      try {
        try { sessionStorage.setItem('devhub_signing_out', '1'); } catch (e) { }
        try { localStorage.setItem('devhub_signing_out', '1'); } catch (e) { }
        try { sessionStorage.removeItem('devhub_admin_original_context'); } catch (e) { }
        this._purgeLocalContext();
        await this._safeSignOut(supabase);
      } finally {
        window.location.href = 'index.html';
      }
    }
  };

  /* =========================================================
     FORMULÁRIO DE LOGIN
     ========================================================= */
  document.addEventListener('DOMContentLoaded', async function () {
    const form = document.getElementById('login-form');
    if (!form) return;
    const fields = document.getElementById('login-fields');
    const login = document.getElementById('login-code');
    const password = document.getElementById('password');
    const submit = document.getElementById('login-submit');
    const feedback = document.getElementById('login-feedback');
    const toggle = document.getElementById('toggle-password');

    // A seleção de empresas é criada apenas após autenticação.
    const picker = document.createElement('div');
    picker.id = 'lumen-organization-picker';
    picker.hidden = true;
    const label = document.createElement('label');
    label.htmlFor = 'lumen-organization';
    label.textContent = 'Escolha a empresa que deseja acessar';
    const select = document.createElement('select');
    select.id = 'lumen-organization';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'lumen-change-account';
    cancel.textContent = 'Entrar com outra conta';
    picker.append(label, select, cancel);
    fields.after(picker);

    let choosing = false;
    let busy = false;
    function show(message) {
      feedback.textContent = message;
      feedback.hidden = false;
    }
    function loading(value) {
      busy = value;
      submit.disabled = value;
      submit.classList.toggle('is-loading', value);
      submit.querySelector('.btn__label').textContent =
        value ? 'AGUARDE...' : choosing ? 'ACESSAR EMPRESA' : 'ENTRAR';
    }
    async function choose(companies) {
      if (!companies.length) throw new Error('Nenhuma empresa autorizada.');
      if (companies.length === 1) {
        await Auth.selectOrganization(companies[0].organization_id);
        window.location.replace(HOME_URL);
        return;
      }
      select.replaceChildren();
      for (const company of companies) {
        const option = document.createElement('option');
        option.value = company.organization_id;
        option.textContent = company.organization_name;
        option.selected = company.selected === true;
        select.append(option);
      }
      choosing = true;
      fields.hidden = true;
      password.value = '';
      picker.hidden = false;
      select.focus();
    }
    login.addEventListener('input', () => {
      login.value = login.value.replace(/\D/g, '').slice(0, 19);
    });
    toggle?.addEventListener('click', () => {
      const reveal = password.type === 'password';
      password.type = reveal ? 'text' : 'password';
      toggle.setAttribute('aria-pressed', String(reveal));
      toggle.setAttribute('aria-label', reveal ? 'Ocultar senha' : 'Mostrar senha');
    });
    cancel.addEventListener('click', () => Auth.signOut());
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      feedback.hidden = true;
      loading(true);
      try {
        if (choosing) {
          await Auth.selectOrganization(select.value);
          window.location.replace(HOME_URL);
        } else {
          const companies = await Auth.signIn(login.value, password.value);
          password.value = '';
          await choose(companies);
        }
      } catch (error) {
        show(error.message || 'Não foi possível acessar o Lumen.');
      } finally { loading(false); }
    });
    try { sessionStorage.removeItem('devhub_signing_out'); } catch (_) {}
    try { localStorage.removeItem('devhub_signing_out'); } catch (_) {}
    loading(true);
    try {
      const session = await Auth.getSession();
      if (session) await choose(await Auth.listOrganizations());
    } catch (error) {
      await Auth._safeSignOut(Auth.getClient());
      Auth._purgeLocalContext();
      show(error.message || 'Entre novamente.');
    } finally { loading(false); }
  });

  // Guard global: nenhuma página privada é liberada apenas pelo cache local.
  Auth.readyPromise = (async () => {
    const file = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (['index.html', 'login.html', ''].includes(file)) return true;
    document.documentElement.classList.add('auth-checking');
    const timeout = setTimeout(() => window.location.replace('index.html'), 15000);
    try {
      const session = await Auth.requireSession();
      if (!session) return false;
      document.documentElement.classList.remove('auth-checking');
      return true;
    } catch (_) {
      window.location.replace('index.html');
      return false;
    } finally { clearTimeout(timeout); }
  })();

  Auth.requireAuth = async function () { return Auth.readyPromise; };

  window.Auth = Auth;

})();