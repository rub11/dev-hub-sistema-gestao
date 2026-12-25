/* =========================================================
   LUMEN · Guard de páginas administrativas
   Autorização baseada no contexto e permissões do Supabase
   ========================================================= */

(function () {
  'use strict';

  /* Impede inicialização duplicada */
  if (window.LumenAdminGuard) return;

  const PAGES = Object.freeze({
    'plataforma.html': {
      capability: 'platform',
      scripts: [
        'js/plataforma.js'
      ]
    },

    'permissoes.html': {
      capability: 'management.roles',
      scripts: [
        'js/permissoes/config.js',
        'js/permissoes/state.js',
        'js/permissoes/api.js',
        'js/permissoes/render.js',
        'js/permissoes/drawer.js',
        'js/permissoes/modals.js',
        'js/permissoes/main.js'
      ]
    }
  });

  let initialized = false;

  /* =========================================================
     CLIENTE SUPABASE
     ========================================================= */

  function getClient() {
    const client = window.db;

    if (!client || typeof client.rpc !== 'function') {
      throw new Error('Supabase indisponível.');
    }

    return client;
  }

  /* =========================================================
     CONTEXTO AUTORIZADO
     ========================================================= */

  async function getAccessContext(client) {
    const { data, error } = await client.rpc(
      'lumen_get_access_context'
    );

    if (error) {
      throw new Error(
        'Falha ao consultar contexto administrativo.'
      );
    }

    const ctx = Array.isArray(data)
      ? (data.length === 1 ? data[0] : null)
      : data;

    if (
      !ctx ||
      !ctx.user_id ||
      !ctx.member_id ||
      !ctx.organization_id
    ) {
      throw new Error('Contexto de acesso inválido.');
    }

    return ctx;
  }

  /* =========================================================
     AUTORIZAÇÃO ADMINISTRATIVA
     ========================================================= */

  async function authorize(capability) {

    if (!window.Auth) {
      throw new Error('Sistema de autenticação indisponível.');
    }

    const client = getClient();

    const session = await window.Auth.getSession();

    if (!session?.user?.id) {
      throw new Error('Sessão inválida.');
    }

    /* 1. Consulta o contexto diretamente no backend */

    const ctx = await getAccessContext(client);

    if (ctx.user_id !== session.user.id) {
      throw new Error('Identidade incompatível.');
    }

    /* 2. Valida o papel administrativo */

    if (
      ctx.member_role !== 'admin' ||
      ctx.is_platform_admin !== true
    ) {
      throw new Error('Acesso administrativo negado.');
    }

    /* 3. Consulta as permissões efetivas */

    const { data, error } = await client.rpc(
      'my_capabilities'
    );

    if (error || !Array.isArray(data)) {
      throw new Error(
        'Não foi possível validar as permissões.'
      );
    }

    const matches = data.filter(
      item => item.capability === capability
    );

    if (
      matches.length !== 1 ||
      matches[0].allowed !== true
    ) {
      throw new Error('Permissão administrativa negada.');
    }

    /* 4. Confirma que o contexto não mudou */

    const confirmed = await getAccessContext(client);

    if (
      confirmed.user_id !== ctx.user_id ||
      confirmed.organization_id !== ctx.organization_id ||
      confirmed.member_id !== ctx.member_id ||
      confirmed.member_role !== 'admin' ||
      confirmed.is_platform_admin !== true
    ) {
      throw new Error(
        'O contexto de acesso foi alterado.'
      );
    }

    const currentSession = await window.Auth.getSession();

    if (currentSession?.user?.id !== ctx.user_id) {
      throw new Error('A sessão foi alterada.');
    }

    return confirmed;
  }

  /* =========================================================
     CARREGAMENTO CONTROLADO DE SCRIPTS
     ========================================================= */

  function loadScript(src) {

    return new Promise((resolve, reject) => {

      const target = new URL(
        src,
        document.baseURI
      ).href;

      const existing = Array.from(
        document.scripts
      ).find(script => script.src === target);

      if (existing) {
        reject(
          new Error('Importação duplicada: ' + src)
        );
        return;
      }

      const script = document.createElement('script');

      script.src = target;
      script.async = false;

      script.onload = () => resolve();

      script.onerror = () => {
        script.remove();

        reject(
          new Error('Falha ao carregar: ' + src)
        );
      };

      document.body.appendChild(script);
    });
  }

  /* =========================================================
     TELA DE ACESSO NEGADO
     ========================================================= */

  function showDenied() {

    document.body.replaceChildren();

    document.body.classList.remove(
      'layout-topnav',
      'auth-checking'
    );

    const container = document.createElement('div');

    container.style.cssText = `
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0e1013;
      color: #e6eaf2;
      font-family: Inter, sans-serif;
      padding: 24px;
      box-sizing: border-box;
    `;

    const card = document.createElement('section');

    card.style.cssText = `
      width: 100%;
      max-width: 440px;
      padding: 36px;
      text-align: center;
      background: #15191c;
      border: 1px solid #333;
      border-radius: 18px;
      box-sizing: border-box;
    `;

    const icon = document.createElement('div');

    icon.textContent = '🔒';
    icon.style.fontSize = '42px';

    const title = document.createElement('h2');

    title.textContent = 'Acesso negado';

    const description = document.createElement('p');

    description.textContent =
      'Esta área é exclusiva do administrador da plataforma Lumen.';

    description.style.cssText = `
      color: #9ca3af;
      line-height: 1.6;
    `;

    const back = document.createElement('a');

    back.href = 'welcome.html';
    back.textContent = 'Voltar ao início';

    back.style.cssText = `
      display: inline-block;
      margin-top: 16px;
      padding: 12px 24px;
      border-radius: 8px;
      background: #f97316;
      color: #fff;
      text-decoration: none;
      font-weight: 600;
    `;

    card.append(
      icon,
      title,
      description,
      back
    );

    container.appendChild(card);
    document.body.appendChild(container);

    document.documentElement.classList.remove(
      'auth-checking',
      'layout-topnav'
    );

    document.documentElement.setAttribute(
      'data-lumen-admin-ready',
      '1'
    );
  }

  /* =========================================================
     INICIALIZAÇÃO
     ========================================================= */

  async function init() {

    if (initialized) return;

    initialized = true;

    document.documentElement.removeAttribute(
      'data-lumen-admin-ready'
    );

    const file = (
      window.location.pathname.split('/').pop() || ''
    ).toLowerCase();

    const page = PAGES[file];

    try {

      if (!page) {
        throw new Error('Página administrativa inválida.');
      }

      if (!window.Auth) {
        throw new Error('Autenticação indisponível.');
      }

      const session = await window.Auth.getSession();

      if (!session?.user?.id) {
        window.location.replace('index.html');
        return;
      }

      /* Aguarda o guard global, quando disponível */

      if (window.Auth.readyPromise) {
        const ready = await window.Auth.readyPromise;

        if (ready === false) {
          throw new Error('Sessão não autorizada.');
        }
      }

      /* Validação administrativa no Supabase */

      await authorize(page.capability);

      console.info(
        '[LUMEN] Autorização administrativa confirmada:',
        page.capability
      );

      /* Carrega os módulos em ordem */

      for (const src of page.scripts) {
        await loadScript(src);
      }

      /* Revalida antes de liberar a interface */

      await authorize(page.capability);

      document.documentElement.setAttribute(
        'data-lumen-admin-ready',
        '1'
      );

      console.info(
        '[LUMEN] Página administrativa liberada:',
        file
      );

    } catch (error) {

      console.warn(
        '[LUMEN] Acesso administrativo:',
        error?.message || 'Falha na autorização.'
      );

      showDenied();
    }
  }

  /* =========================================================
     EXPORTAÇÃO E BOOTSTRAP
     ========================================================= */

  window.LumenAdminGuard = Object.freeze({
    authorize
  });

  if (document.readyState === 'loading') {

    document.addEventListener(
      'DOMContentLoaded',
      init,
      { once: true }
    );

  } else {

    init();

  }

})();