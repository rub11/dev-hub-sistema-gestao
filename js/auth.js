/* =========================================================
   DEV HUB · Autenticação + Guard Global Blindado
   ========================================================= */

(function () {
  'use strict';

  const HOME_URL = 'welcome.html';
  const BLOCKING_STATUSES = ['banned', 'suspended', 'inactive', 'vacation'];

  const Auth = {

    isConfigured() {
      return (
        !!window.devHubSupabase &&
        typeof window.devHubSupabase.auth?.verifyOtp === 'function'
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
      try { localStorage.removeItem('devhub_user'); } catch (e) { /* ignora */ }
      try { sessionStorage.removeItem('devhub_user'); } catch (e) { /* ignora */ }
    },

    _persistLocalContext(ctx) {
      const serialized = JSON.stringify(ctx);
      try {
        localStorage.setItem('devhub_user', serialized);
      } catch (e) {
        console.warn('[DEV HUB] Falha ao salvar contexto em localStorage.', e);
      }
      try {
        sessionStorage.setItem('devhub_user', serialized);
      } catch (e) {
        console.warn('[DEV HUB] Falha ao salvar contexto em sessionStorage.', e);
      }
    },

    async getSession() {
      const supabase = this.getClient();
      if (!supabase) return null;

      const { data, error } = await supabase.auth.getSession();
      if (error) {
        console.error('[DEV HUB] Erro ao obter sessão:', error);
        return null;
      }
      return data?.session || null;
    },

    // NOVO FLUXO DE LOGIN NUMÉRICO
    async signIn(companyCode, loginCode, pin) {
      const supabase = this.getClient();
      if (!supabase) throw new Error('Supabase não está configurado.');

      const code = String(companyCode || '').trim().toUpperCase();
      const login = String(loginCode || '').trim();
      const numericPin = String(pin || '');

      if (!code) throw new Error('Informe o código da empresa.');
      if (!login || login.length !== 5) throw new Error('O login deve ter 5 dígitos.');
      if (!numericPin || numericPin.length !== 6) throw new Error('A senha deve ter 6 dígitos.');

      try {
        // 1. Chama a Edge Function (rapid-handler) para validar e gerar o token
        const { data: fnData, error: fnError } = await supabase.functions.invoke('rapid-handler', {
          body: { companyCode: code, loginCode: login, pin: numericPin }
        });

        if (fnError) {
          console.error('[DEV HUB] Erro na Edge Function:', fnError);
          let msg = 'Erro de conexão com o servidor de login.';
          if (fnError.context && typeof fnError.context.json === 'function') {
            try {
              const body = await fnError.context.json();
              if (body && body.error) msg = body.error;
            } catch (e) {}
          } else if (fnError.message) {
             msg = fnError.message;
          }
          throw new Error(msg);
        }

        if (fnData?.error) {
          throw new Error(fnData.error);
        }

        // 2. Usa o token gerado para criar a sessão real no Supabase Auth
        const { data: authData, error: authError } = await supabase.auth.verifyOtp({
          type: 'magiclink',
          token_hash: fnData.token_hash
        });

        if (authError || !authData?.user) {
          console.error('[DEV HUB] Erro no verifyOtp:', authError);
          throw new Error('Não foi possível iniciar a sessão. Token inválido.');
        }

        // CORREÇÃO CRÍTICA: Força o Supabase a ler a sessão do localStorage 
        // e sincronizar o estado interno antes de navegar para a próxima página.
        await supabase.auth.getSession();

        const user = authData.user;

        // 3. Busca os vínculos do usuário
        const { data: list, error: listError } = await supabase.rpc('list_my_memberships');

        if (listError) {
          console.error('[DEV HUB] Erro ao listar empresas:', listError);
          await this._safeSignOut(supabase);
          this._purgeLocalContext();
          throw new Error('Não foi possível identificar suas empresas.');
        }

        const memberships = Array.isArray(list) ? list : (list ? [list] : []);

        if (memberships.length === 0) {
          await this._safeSignOut(supabase);
          this._purgeLocalContext();
          throw new Error('Sua conta não está vinculada a nenhuma empresa. Contate o administrador.');
        }

        const activeMembership = memberships.find(m => m.organization_id && m.organization_code === code) || memberships[0];

        return this._applyMembership(supabase, user, activeMembership);
      } catch (error) {
        throw error;
      }
    },

    async _applyMembership(supabase, user, membership) {
      if (!membership) throw new Error('Empresa inválida.');

      const failAndOut = async (msg) => {
        await this._safeSignOut(supabase);
        this._purgeLocalContext();
        throw new Error(msg);
      };
            this._purgeLocalContext();
      this._persistLocalContext(sessionUser);

      // FORÇA A LIBERAÇÃO DA TELA CASO O GUARD ANTIGO ESTEJA COM BUG
      if (document.documentElement.classList.contains('guard-locked')) {
        document.documentElement.classList.remove('guard-locked');
      }

      return sessionUser;

      const orgActive  = membership.organization_active ?? membership.is_organization_active ?? true;
      const userActive = membership.user_active ?? membership.is_user_active ?? true;

      if (orgActive === false) return failAndOut('Esta empresa está desativada.');
      if (userActive === false) return failAndOut('Seu acesso está desativado. Entre em contato com o administrador da empresa.');

      const statusEffective = String(membership.status_effective || 'active').toLowerCase();

      if (BLOCKING_STATUSES.includes(statusEffective)) {
        if (statusEffective === 'banned') return failAndOut('Sua conta está banida.');
        if (statusEffective === 'suspended') return failAndOut('Sua conta está suspensa.');
        if (statusEffective === 'inactive') return failAndOut('Sua conta está inativa.');
        if (statusEffective === 'vacation') return failAndOut('Você está em férias.');
      }

      if (membership.user_id && membership.user_id !== user.id) {
        return failAndOut('Não foi possível validar seu acesso.');
      }

      let avatarUrl = null;
      let isPlatformAdmin = Boolean(membership.is_platform_admin);
      let profileRead = false;

      try {
        const { data: profileRow, error: profileErr } = await supabase
          .from('profiles')
          .select('avatar_url, is_platform_admin')
          .eq('id', user.id)
          .maybeSingle();

        if (!profileErr && profileRow) {
          profileRead = true;
          avatarUrl = profileRow.avatar_url || null;
          if (!isPlatformAdmin) {
            isPlatformAdmin = profileRow.is_platform_admin === true;
          }
        }
      } catch (e) {}

      if (!isPlatformAdmin && !profileRead) {
        isPlatformAdmin = await this._fetchPlatformAdminFlag(supabase, user.id);
      }

      const sessionUser = {
        user_id: user.id,
        organization_id: membership.organization_id || null,
        organization_name: membership.organization_name || '',
        role: String(membership.user_role || 'user').toLowerCase(),
        role_slug: String(membership.user_role_slug || '').toLowerCase(),
        name: membership.user_name || user.user_metadata?.name || '',
        email: membership.user_email || user.email || '',
        is_platform_admin: isPlatformAdmin,
        avatar_url: avatarUrl
      };

      this._purgeLocalContext();
      this._persistLocalContext(sessionUser);

      return sessionUser;
    },

    async _safeSignOut(supabase) {
      if (!supabase) return;
      try {
        await supabase.auth.signOut();
      } catch (e) {
        console.warn('[DEV HUB] signOut falhou (ignorado):', e?.message || e);
      }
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
      } catch (e) {
        return false;
      }
    },

    async requireSession() {
      const session = await this.getSession();
      if (!session) {
        if (!this.isSigningOut()) {
          window.location.href = 'index.html';
        }
        return null;
      }

      const blocked = await this._checkStatusGuard(session);
      if (blocked) return null;

      return session;
    },

    async _checkStatusGuard(session) {
      const supabase = this.getClient();
      if (!supabase || !session || !session.user) return false;

      try {
        const { data, error } = await supabase.rpc('check_my_status');
        if (error) {
          console.warn('[DEV HUB] Guard de status indisponível:', error.message);
          return false;
        }

        const row = Array.isArray(data) ? data[0] : data;
        if (!row) return false;

        const status = String(row.status || 'active').toLowerCase();
        if (!BLOCKING_STATUSES.includes(status)) return false;

        try { sessionStorage.setItem('devhub_signing_out', '1'); } catch (e) { }
        try { localStorage.setItem('devhub_signing_out', '1'); } catch (e) { }
        this._purgeLocalContext();

        let url = 'index.html?blocked=' + encodeURIComponent(status);
        await this._safeSignOut(supabase);
        window.location.href = url;
        return true;
      } catch (e) {
        return false;
      }
    },

    async redirectIfAuthenticated() {
      const session = await this.getSession();
      if (session) {
        window.location.href = HOME_URL;
        return true;
      }
      return false;
    },

    getStoredUser() {
      try {
        const raw = localStorage.getItem('devhub_user') || sessionStorage.getItem('devhub_user');
        if (!raw) return null;
        return JSON.parse(raw);
      } catch (error) {
        return null;
      }
    },

    async getProfile(userId) {
      const session = await this.getSession();
      if (!session?.user) {
        this._purgeLocalContext();
        return null;
      }

      const supabase = this.getClient();
      const uid = session.user.id;

      const stored = this.getStoredUser();
      if (stored && stored.user_id === uid && stored.organization_id && !userId) {
        return stored;
      }

      let profileRow = null;
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('organization_id, role, name, email, avatar_url, is_platform_admin')
          .eq('id', uid)
          .maybeSingle();

        if (!error && data) profileRow = data;
      } catch (e) {}

      const orgId = profileRow?.organization_id;
      if (!orgId) {
        this._purgeLocalContext();
        return null;
      }

      let organizationName = '';
      try {
        const { data: orgRow } = await supabase
          .from('organizations')
          .select('name')
          .eq('id', orgId)
          .maybeSingle();

        if (orgRow) organizationName = orgRow.name || '';
      } catch (e) {}

      const context = {
        user_id: uid,
        organization_id: orgId,
        organization_name: organizationName,
        role: String(profileRow?.role || 'user').toLowerCase(),
        role_slug: String(profileRow?.role_slug || '').toLowerCase(),
        name: profileRow?.name || session.user.user_metadata?.name || '',
        email: profileRow?.email || session.user.email || '',
        is_platform_admin: profileRow?.is_platform_admin === true,
        avatar_url: profileRow?.avatar_url || null
      };

      this._persistLocalContext(context);
      return context;
    },

    async signOut() {
      const supabase = this.getClient();
      try {
        try { sessionStorage.setItem('devhub_signing_out', '1'); } catch (e) { }
        try { localStorage.setItem('devhub_signing_out', '1'); } catch (e) { }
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
  document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('login-form');
    if (!form) return;

    const companyCodeInput = document.getElementById('company-code');
    const loginCodeInput   = document.getElementById('login-code');
    const passwordInput    = document.getElementById('password');
    const submitButton     = document.getElementById('login-submit');
    const feedback         = document.getElementById('login-feedback');
    const togglePassword   = document.getElementById('toggle-password');

    // Máscaras numéricas
    if (loginCodeInput) {
      loginCodeInput.addEventListener('input', function () {
        this.value = this.value.replace(/\D/g, '').slice(0, 5);
      });
    }
    if (passwordInput) {
      passwordInput.addEventListener('input', function () {
        this.value = this.value.replace(/\D/g, '').slice(0, 6);
      });
    }

    function showFeedback(message, type) {
      if (!feedback) return;
      feedback.textContent = message;
      feedback.className = 'feedback feedback--' + (type || 'error');
      feedback.hidden = false;
    }

    function hideFeedback() {
      if (!feedback) return;
      feedback.textContent = '';
      feedback.hidden = true;
      feedback.className = 'feedback';
    }

    function setLoading(loading) {
      if (!submitButton) return;
      submitButton.disabled = loading;
      submitButton.classList.toggle('is-loading', loading);
      const buttonLabel = submitButton.querySelector('.btn__label');
      if (buttonLabel) {
        buttonLabel.textContent = loading ? 'ENTRANDO...' : 'ENTRAR';
      }
    }

    if (togglePassword && passwordInput) {
      togglePassword.addEventListener('click', function () {
        const isPassword = passwordInput.type === 'password';
        passwordInput.type = isPassword ? 'text' : 'password';
        togglePassword.setAttribute('aria-label', isPassword ? 'Ocultar senha' : 'Mostrar senha');
        togglePassword.setAttribute('aria-pressed', isPassword ? 'true' : 'false');
      });
    }

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      hideFeedback();

      const companyCode = (companyCodeInput?.value || '').trim().toUpperCase();
      const loginCode = (loginCodeInput?.value || '').trim();
      const password = passwordInput?.value || '';

      if (!companyCode) {
        showFeedback('Informe o código da empresa.');
        if (companyCodeInput) companyCodeInput.focus();
        return;
      }
      if (loginCode.length !== 5) {
        showFeedback('O login deve ter exatamente 5 dígitos.');
        if (loginCodeInput) loginCodeInput.focus();
        return;
      }
      if (password.length !== 6) {
        showFeedback('A senha deve ter exatamente 6 dígitos.');
        if (passwordInput) passwordInput.focus();
        return;
      }

      setLoading(true);
      try {
        await Auth.signIn(companyCode, loginCode, password);
        try { sessionStorage.removeItem('devhub_signing_out'); } catch (e) {}
        try { localStorage.removeItem('devhub_signing_out'); } catch (e) {}
        window.location.href = 'welcome.html';
      } catch (error) {
        console.error('[DEV HUB] Falha no login:', error);
        showFeedback(error?.message || 'Não foi possível realizar o login.');
      } finally {
        setLoading(false);
      }
    });

    try { sessionStorage.removeItem('devhub_signing_out'); } catch (e) {}
    try { localStorage.removeItem('devhub_signing_out'); } catch (e) {}

    Auth.redirectIfAuthenticated().catch(function (error) {
      console.error('[DEV HUB] Erro ao verificar sessão:', error);
    });
  });

  /* =========================================================
     GUARD GLOBAL DE AUTENTICAÇÃO (Blindado)
     ========================================================= */
  Auth.readyPromise = new Promise((resolve, reject) => {
    const file = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const publicFiles = ['index.html', 'login.html', ''];
    
    if (publicFiles.includes(file)) {
      resolve(true);
      return;
    }

    document.documentElement.classList.add('auth-checking');

    // Aumentado para 15 segundos para evitar que a lentidão do banco chute o usuário
    const timeout = setTimeout(() => {
      console.warn('[Guard] Timeout na validação. Redirecionando...');
      window.location.replace('index.html');
    }, 15000);

    if (typeof Auth !== 'undefined' && typeof Auth.getSession === 'function') {
      Auth.getSession().then(function(session) {
        clearTimeout(timeout);
        if (!session) {
          if (Auth.isSigningOut && !Auth.isSigningOut()) {
            window.location.replace('index.html');
          }
        } else {
          document.documentElement.classList.remove('auth-checking');
          resolve(true); 
        }
      }).catch(function(err) {
        clearTimeout(timeout);
        console.warn('[Guard] Erro:', err);
        if (Auth.isSigningOut && !Auth.isSigningOut()) {
          window.location.replace('index.html');
        }
      });
    } else {
      clearTimeout(timeout);
      window.location.replace('index.html');
    }
  });

  Auth.requireAuth = async function() {
    return Auth.readyPromise;
  };

  window.Auth = Auth;

})();