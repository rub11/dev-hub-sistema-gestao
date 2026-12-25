/* LUMEN · Guard de páginas administrativas */
(function () {
  'use strict';

  const PAGES = {
    'plataforma.html': {
      capability: 'platform',
      scripts: ['js/plataforma.js']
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
  };

  async function authorize(capability) {
    if (!window.Auth || !window.Perms) {
      throw new Error('Sistema de autorização indisponível.');
    }

    const session = await Auth.getSession();

    if (!session?.user?.id) {
      throw new Error('Sessão inválida.');
    }

    const loaded = await Perms.refresh();

    if (
      loaded !== true ||
      !Perms.isLoaded() ||
      !Perms.has(capability)
    ) {
      throw new Error('Acesso negado.');
    }

    const { data, error } = await Auth.getClient().rpc(
      'lumen_get_access_context'
    );

    if (error) throw error;

    const ctx = Array.isArray(data)
      ? (data.length === 1 ? data[0] : null)
      : data;

    const permissionsContext = Perms.getContext();

    if (
      !ctx ||
      !permissionsContext ||
      !ctx.member_id ||
      !ctx.organization_id ||
      ctx.user_id !== session.user.id ||
      ctx.user_id !== permissionsContext.userId ||
      ctx.organization_id !== permissionsContext.organizationId ||
      ctx.member_role !== 'admin' ||
      permissionsContext.role !== 'admin' ||
      ctx.is_platform_admin !== true ||
      !Perms.has(capability)
    ) {
      throw new Error('Acesso administrativo negado.');
    }

    return ctx;
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {

      const script = document.createElement('script');

      script.src = src;
      script.async = false;
      script.onload = resolve;

      script.onerror = () => reject(
        new Error('Falha ao carregar: ' + src)
      );

      document.body.appendChild(script);

    });
  }

  function showDenied() {

    document.body.replaceChildren();

    document.body.classList.remove('layout-topnav');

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

    card.append(icon, title, description, back);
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

  async function init() {

    const file = (
      window.location.pathname.split('/').pop() || ''
    ).toLowerCase();

    const page = PAGES[file];

    if (!page) {
      showDenied();
      return;
    }

    try {

      if (!window.Auth || !window.Perms) {
        throw new Error('Autorização indisponível.');
      }

      const session = await Auth.getSession();

      if (!session?.user?.id) {
        window.location.replace('index.html');
        return;
      }

      if (await Auth.readyPromise !== true) {
        throw new Error('Sessão não autorizada.');
      }

      await authorize(page.capability);

      document.documentElement.setAttribute(
        'data-lumen-admin-ready',
        '1'
      );

      for (const src of page.scripts) {
        await loadScript(src);
      }

    } catch (error) {

      console.warn(
        '[LUMEN] Acesso administrativo:',
        error.message
      );

      showDenied();

    }

  }

  window.LumenAdminGuard = { authorize };

  init();

})();