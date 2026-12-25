/* =========================================================
   LUMEN · Motor de permissões granulares
   ---------------------------------------------------------
   SEGURANÇA:

   1. Backend como fonte das permissões.
   2. Nenhuma autorização padrão local.
   3. Fail-closed em caso de erro.
   4. Contexto validado pelo Supabase.
   5. Permissões desconhecidas são negadas.
   6. Atualização dinâmica de permissões.
   7. Proteção contra respostas antigas.
   8. Gestão limitada para gestores.
   9. Catálogo atualizado com 52 permissões.
   ========================================================= */

(function () {
  'use strict';

  /* =====================================================
     1. CATÁLOGO DE PERMISSÕES
     ===================================================== */

  const CAPABILITIES = Object.freeze([

    'dashboard.view',

    'sales.view',
    'sales.create',
    'sales.edit',
    'sales.delete',
    'sales.approve',

    'notes.view',
    'notes.create',
    'notes.print',

    'invoices.view',
    'invoices.create',
    'invoices.cancel',
    'invoices.delete',

    'customers.view',
    'customers.create',
    'customers.edit',
    'customers.delete',

    'products.view',
    'products.create',
    'products.edit',
    'products.delete',

    'stock.view',
    'stock.receive',
    'stock.movement',
    'stock.audit',
    'stock.report',

    'purchases.view',
    'purchases.create',
    'purchases.approve',
    'purchases.cancel',
    'purchases.receive',
    'purchases.dispute',
    'purchases.return',
    'purchases.reject',

    'finance.view',
    'finance.create',
    'finance.pay',
    'finance.edit',
    'finance.settle',
    'finance.reverse',
    'finance.transfer',
    'finance.reconcile',
    'finance.cancel',

    'reports.view',
    'reports.export',

    // Gestão administrativa completa
    'management.view',
    'management.roles',
    'management.users',

    // Gestão limitada de usuários
    'management.users.view',
    'management.users.status',
    'management.users.history',

    // Administração da plataforma
    'platform'

  ]);

  const KNOWN_CAPABILITIES = new Set(CAPABILITIES);


  /* =====================================================
     2. COMPATIBILIDADE COM MÓDULOS ANTIGOS

     Nenhuma permissão é concedida por DEFAULTS.
     ===================================================== */

  const DEFAULTS = Object.freeze({
    user: Object.freeze([]),
    gestor: Object.freeze([]),
    admin: Object.freeze([])
  });


  /* =====================================================
     3. ESTADO INTERNO
     ===================================================== */

  const state = {
    loaded: false,
    loading: false,
    capabilities: Object.create(null),
    roleSlug: '',
    role: '',
    userId: null,
    organizationId: null,
    lastLoadedAt: null,
    error: null
  };

  let loadPromise = null;
  let generation = 0;


  /* =====================================================
     4. CLIENTE SUPABASE
     ===================================================== */

  function getClient() {

    const client =
      window.devHubSupabase ||
      window.db ||
      null;

    if (
      !client ||
      typeof client.rpc !== 'function' ||
      !client.auth
    ) {
      throw new Error(
        'Cliente Supabase indisponível.'
      );
    }

    return client;
  }


  /* =====================================================
     5. EVENTOS INTERNOS
     ===================================================== */

  function emit(eventName, detail) {

    try {

      document.dispatchEvent(
        new CustomEvent(eventName, {
          detail: detail || {}
        })
      );

    } catch (error) {

      console.warn(
        '[LUMEN] Falha ao emitir evento:',
        eventName,
        error
      );

    }
  }


  /* =====================================================
     6. LIMPAR AUTORIZAÇÕES
     ===================================================== */

  function clearState() {

    state.loaded = false;
    state.loading = false;
    state.capabilities = Object.create(null);
    state.roleSlug = '';
    state.role = '';
    state.userId = null;
    state.organizationId = null;
    state.lastLoadedAt = null;
    state.error = null;

  }


  /* =====================================================
     7. VALIDAR CONTEXTO NO BACKEND
     ===================================================== */

  async function resolveContext(client) {

    const {
      data: sessionData,
      error: sessionError
    } = await client.auth.getSession();

    if (sessionError) {
      throw sessionError;
    }

    const session = sessionData?.session;

    if (!session?.user?.id) {

      throw new Error(
        'Sessão autenticada indisponível.'
      );

    }

    const { data, error } = await client.rpc(
      'lumen_get_access_context'
    );

    if (error) {
      throw error;
    }

    const ctx = Array.isArray(data)
      ? (data.length === 1 ? data[0] : null)
      : data;

    if (
      !ctx ||
      !ctx.user_id ||
      !ctx.organization_id ||
      !ctx.member_id ||
      ctx.user_id !== session.user.id
    ) {

      throw new Error(
        'Contexto empresarial não autorizado.'
      );

    }

    const role = String(
      ctx.member_role || ''
    ).toLowerCase();

    if (!['admin', 'gestor', 'user'].includes(role)) {

      throw new Error(
        'Cargo-base inválido.'
      );

    }

    const roleSlug = String(
      ctx.member_role_slug || role
    ).toLowerCase();

    return {
      userId: ctx.user_id,
      organizationId: ctx.organization_id,
      memberId: ctx.member_id,
      role: role,
      roleSlug: roleSlug,
      isPlatformAdmin:
        ctx.is_platform_admin === true
    };

  }


  /* =====================================================
     8. COMPARAR CONTEXTOS
     ===================================================== */

  function sameContext(a, b) {

    return Boolean(

      a && b &&

      a.userId === b.userId &&
      a.organizationId === b.organizationId &&
      a.memberId === b.memberId &&
      a.role === b.role &&
      a.roleSlug === b.roleSlug &&
      a.isPlatformAdmin === b.isPlatformAdmin

    );

  }


  /* =====================================================
     9. VALIDAR RESPOSTA DE PERMISSÕES
     ===================================================== */

  function parseCapabilities(data) {

    if (!Array.isArray(data) || data.length === 0) {

      throw new Error(
        'Nenhuma permissão autorizada pelo backend.'
      );

    }

    const next = Object.create(null);
    const received = new Set();

    // Todas as permissões começam negadas.

    CAPABILITIES.forEach(function (cap) {
      next[cap] = false;
    });

    data.forEach(function (row) {

      if (
        !row ||
        typeof row.capability !== 'string' ||
        typeof row.allowed !== 'boolean'
      ) {

        throw new Error(
          'Resposta de permissões inválida.'
        );

      }

      const cap = row.capability;

      // Ignorar permissões desconhecidas.

      if (!KNOWN_CAPABILITIES.has(cap)) {
        return;
      }

      if (received.has(cap)) {

        throw new Error(
          'Permissão duplicada na resposta.'
        );

      }

      received.add(cap);

      next[cap] = row.allowed === true;

    });

    // O backend deve retornar o catálogo completo.

    if (received.size !== CAPABILITIES.length) {

      throw new Error(
        'Catálogo de permissões incompleto.'
      );

    }

    return next;

  }


  /* =====================================================
     10. CARREGAR PERMISSÕES DO BACKEND
     ===================================================== */

  async function doLoad(version) {

    try {

      const client = getClient();

      // Contexto anterior à consulta.

      const contextBefore = await resolveContext(client);

      if (version !== generation) {
        return false;
      }

      const { data, error } = await client.rpc(
        'my_capabilities'
      );

      if (error) {
        throw error;
      }

      const next = parseCapabilities(data);

      // Revalidar contexto após consultar permissões.

      const contextAfter = await resolveContext(client);

      if (version !== generation) {
        return false;
      }

      if (!sameContext(contextBefore, contextAfter)) {

        throw new Error(
          'Contexto alterado durante o carregamento.'
        );

      }


      /* =================================================
         GESTÃO LIMITADA DE USUÁRIOS

         Somente gestores e administradores da plataforma
         com cargo administrativo na empresa atual.

         Esta proteção complementa o backend.
         Nenhuma permissão é concedida localmente.
         ================================================= */

      const canManageLimited =

        contextAfter.role === 'gestor' ||

        (
          contextAfter.role === 'admin' &&
          contextAfter.isPlatformAdmin === true
        );

      if (!canManageLimited) {

        next['management.users.view'] = false;
        next['management.users.status'] = false;
        next['management.users.history'] = false;

      }


      /* =================================================
         REGISTRAR PERMISSÕES VALIDADAS
         ================================================= */

      state.capabilities = next;
      state.roleSlug = contextAfter.roleSlug;
      state.role = contextAfter.role;
      state.userId = contextAfter.userId;

      state.organizationId =
        contextAfter.organizationId;

      state.lastLoadedAt = Date.now();
      state.error = null;
      state.loaded = true;
      state.loading = false;

      gateAll(document);

      emit('perms:ready', {

        capabilities: list(),
        roleSlug: state.roleSlug,
        role: state.role,
        organizationId: state.organizationId,
        userId: state.userId

      });

      return true;

    } catch (error) {

      // Requisições antigas não podem apagar
      // permissões de carregamentos mais recentes.

      if (version !== generation) {
        return false;
      }

      clearState();

      state.error =
        error?.message ||
        'Falha ao validar permissões.';

      gateAll(document);

      console.warn(
        '[LUMEN] Permissões bloqueadas:',
        state.error
      );

      emit('perms:error', {
        message: state.error
      });

      return false;

    }

  }


  /* =====================================================
     11. CARREGAMENTO CONTROLADO
     ===================================================== */

  function load(options) {

    const force =
      options === true ||
      options?.force === true;

    if (loadPromise && !force) {
      return loadPromise;
    }

    if (state.loaded && !force) {
      return Promise.resolve(true);
    }

    const version = ++generation;

    clearState();

    state.loading = true;

    // Durante o carregamento, nenhuma autorização
    // é considerada válida.

    gateAll(document);

    emit('perms:loading', {});

    const task = Promise.resolve()

      .then(function () {
        return doLoad(version);
      })

      .finally(function () {

        if (version === generation) {

          loadPromise = null;
          state.loading = false;

        }

      });

    loadPromise = task;

    return task;

  }


  /* =====================================================
     12. ATUALIZAR PERMISSÕES
     ===================================================== */

  function refresh() {

    return load({
      force: true
    });

  }


  /* =====================================================
     13. RESET DE SEGURANÇA
     ===================================================== */

  function reset() {

    generation += 1;

    loadPromise = null;

    clearState();

    gateAll(document);

    emit('perms:reset', {});

  }


  /* =====================================================
     14. VERIFICAR PERMISSÃO INDIVIDUAL
     ===================================================== */

  function has(cap) {

    if (
      state.loaded !== true ||
      state.loading === true ||
      typeof cap !== 'string' ||
      !KNOWN_CAPABILITIES.has(cap)
    ) {

      return false;

    }

    return state.capabilities[cap] === true;

  }


  /* =====================================================
     15. VERIFICAR MÚLTIPLAS PERMISSÕES
     ===================================================== */

  function any(caps) {

    if (!Array.isArray(caps)) {
      return has(caps);
    }

    if (caps.length === 0) {
      return false;
    }

    return caps.some(function (cap) {
      return has(cap);
    });

  }


  function all(caps) {

    if (!Array.isArray(caps)) {
      return has(caps);
    }

    if (caps.length === 0) {
      return false;
    }

    return caps.every(function (cap) {
      return has(cap);
    });

  }


  /* =====================================================
     16. CONTROLAR VISIBILIDADE
     ===================================================== */

  function gate(el, cap) {

    if (!el) {
      return;
    }

    const allowed = has(cap);

    el.hidden = !allowed;

    if (allowed) {

      el.removeAttribute('data-perm-hidden');

    } else {

      el.setAttribute('data-perm-hidden', '1');

    }

  }


  function gateAll(root) {

    const scope = root || document;

    if (
      scope.nodeType === 1 &&
      typeof scope.hasAttribute === 'function' &&
      scope.hasAttribute('data-perm')
    ) {

      gate(
        scope,
        scope.getAttribute('data-perm')
      );

    }

    if (typeof scope.querySelectorAll !== 'function') {
      return;
    }

    scope.querySelectorAll('[data-perm]')

      .forEach(function (el) {

        gate(
          el,
          el.getAttribute('data-perm')
        );

      });

  }


  /* =====================================================
     17. CONSULTAS DO ESTADO
     ===================================================== */

  function list() {

    if (!state.loaded || state.loading) {
      return {};
    }

    return Object.assign(
      {},
      state.capabilities
    );

  }


  function getContext() {

    if (!state.loaded || state.loading) {
      return null;
    }

    return {

      userId: state.userId,
      organizationId: state.organizationId,
      role: state.role,
      roleSlug: state.roleSlug,
      lastLoadedAt: state.lastLoadedAt

    };

  }


  function getStatus() {

    return {

      loaded: state.loaded,
      loading: state.loading,
      error: state.error,
      lastLoadedAt: state.lastLoadedAt,
      organizationId: state.organizationId

    };

  }


  /* =====================================================
     18. API PÚBLICA

     Compatibilidade com módulos existentes.
     ===================================================== */

  window.Perms = {

    CAPABILITIES: CAPABILITIES,

    DEFAULTS: DEFAULTS,

    load: load,

    refresh: refresh,

    reset: reset,

    has: has,

    can: has,

    any: any,

    all: all,

    gate: gate,

    gateAll: gateAll,

    list: list,

    getContext: getContext,

    getStatus: getStatus,

    isLoaded: function () {
      return state.loaded === true;
    },

    isLoading: function () {
      return state.loading === true;
    },

    currentSlug: function () {
      return state.roleSlug;
    }

  };


  /* =====================================================
     19. PROTEÇÃO VISUAL INICIAL
     ===================================================== */

  if (document.readyState === 'loading') {

    document.addEventListener(

      'DOMContentLoaded',

      function () {
        gateAll(document);
      },

      { once: true }

    );

  } else {

    gateAll(document);

  }

})();