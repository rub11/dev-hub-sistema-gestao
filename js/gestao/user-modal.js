/* =========================================================
   LUMEN · GESTÃO DE USUÁRIOS
   Cadastro e edição de usuários
   ========================================================= */

(function () {
  "use strict";

  const Gestao = window.Gestao;
  const sb = window.devHubSupabase || window.db;

  let initialized = false;
  let busy = false;
  let opening = false;

  let currentContext = null;
  let editingMember = null;

  let modal;
  let form;
  let nameInput;
  let loginInput;
  let passwordInput;
  let passwordField;
  let roleInput;
  let companyInput;
  let statusInput;
  let submitBtn;
  let feedback;
  let newUserBtn;
  let securityUI = null;

  /* =========================================================
     1. VERIFICAR AUTORIZAÇÃO
     ========================================================= */

  async function getContext() {
    const { data, error } = await sb.rpc("lumen_get_access_context");

    if (error) throw error;

    const context = Array.isArray(data) ? data[0] : data;

    if (!context?.organization_id || context.member_role !== "admin") {
      throw new Error("Você não possui autorização para gerenciar usuários.");
    }

    return context;
  }

  /* =========================================================
     2. CONFIGURAR FORMULÁRIO
     ========================================================= */

  async function setup() {
    if (initialized) return;

    modal = document.getElementById("user-modal");
    form = document.getElementById("user-form");

    nameInput = document.getElementById("user-form-name");
    loginInput = document.getElementById("user-login");
    passwordInput = document.getElementById("user-password");

    statusInput = document.getElementById("user-status");
    submitBtn = document.getElementById("user-save-btn");
    newUserBtn = document.getElementById("new-user-btn");

    if (
      !modal ||
      !form ||
      !nameInput ||
      !loginInput ||
      !passwordInput ||
      !statusInput ||
      !submitBtn
    )
      return;

    initialized = true;

    // Remover campo de e-mail antigo.

    const emailInput = document.getElementById("user-email");

    emailInput?.closest(".field")?.remove();

    // Configuração do nome.

    nameInput.required = true;
    nameInput.minLength = 2;
    nameInput.maxLength = 150;

    // Login global: somente leitura.

    loginInput.readOnly = true;
    loginInput.removeAttribute("maxlength");
    loginInput.placeholder = "Gerado automaticamente";

    loginInput.style.letterSpacing = "1px";
    loginInput.style.fontSize = "14px";

    const loginLabel = modal.querySelector('label[for="user-login"]');

    if (loginLabel) {
      loginLabel.textContent = "Login global";
    }

    const loginHint = loginInput
      .closest(".field")
      ?.querySelector(".field__hint");

    if (loginHint) {
      loginHint.textContent = "Identificador único gerado pelo sistema.";
    }

    // Configuração da senha.

    passwordField = passwordInput.closest(".field");

    passwordInput.type = "password";

    passwordInput.removeAttribute("inputmode");
    passwordInput.removeAttribute("pattern");

    // Remover os limites antigos.
    passwordInput.removeAttribute("minlength");
    passwordInput.removeAttribute("maxlength");

    // Configurar os novos limites.
    passwordInput.maxLength = 72;
    passwordInput.minLength = 8;

    passwordInput.autocomplete = "new-password";
    passwordInput.placeholder = "Senha inicial";

    const passwordLabel = modal.querySelector('label[for="user-password"]');

    if (passwordLabel) {
      passwordLabel.textContent = "Senha inicial *";
    }

    const passwordHint = document.getElementById("pwd-hint");

    if (passwordHint) {
      passwordHint.textContent = "Utilize pelo menos 8 caracteres.";
    }

    // Configurar seletor de perfis.

    const oldRoleSelect = document.getElementById("user-role-select");

    roleInput = document.createElement("select");
    roleInput.id = "user-form-role";
    roleInput.required = true;

    roleInput.style.cssText = statusInput.style.cssText;

    oldRoleSelect.replaceWith(roleInput);

    // Configurar empresa atual.

    const companyField = document.getElementById("user-company-field");

    const oldCompanySelect = document.getElementById("user-company-select");

    companyInput = document.createElement("input");

    companyInput.type = "text";
    companyInput.id = "user-company-display";
    companyInput.readOnly = true;
    companyInput.style.height = "48px";

    oldCompanySelect.replaceWith(companyInput);

    companyField.hidden = false;

    const companyLabel = companyField.querySelector("label");

    if (companyLabel) {
      companyLabel.htmlFor = companyInput.id;

      companyLabel.textContent = "Empresa vinculada";
    }

    // Status permanece somente leitura nesta etapa.

    statusInput.disabled = true;

    const additionalStatuses = [
      ["Suspenso", "suspended"],
      ["Bloqueado", "banned"],
    ];

    additionalStatuses.forEach(function ([label, value]) {
      const exists = Array.from(statusInput.options).some(
        (option) => option.value === value,
      );

      if (!exists) {
        statusInput.add(new Option(label, value));
      }
    });

    // Aba de permissões será integrada posteriormente.

    setupSecurityTab();

    // Área de mensagens.

    feedback = document.getElementById("user-form-feedback");

    if (!feedback) {
      feedback = document.createElement("p");

      feedback.id = "user-form-feedback";
      feedback.className = "feedback";

      feedback.setAttribute("role", "alert");

      feedback.style.margin = "0 24px 16px";
      feedback.hidden = true;

      form.querySelector(".modal__foot").before(feedback);
    }

    // Eventos do modal.

    modal.querySelectorAll("[data-close-modal]").forEach(function (button) {
      button.addEventListener("click", close);
    });

    modal.querySelectorAll("[data-pw-toggle]").forEach(function (button) {
      button.addEventListener("click", function () {
        const reveal = passwordInput.type === "password";

        passwordInput.type = reveal ? "text" : "password";

        button.setAttribute(
          "aria-label",
          reveal ? "Ocultar senha" : "Mostrar senha",
        );

        button.setAttribute("aria-pressed", String(reveal));
      });
    });

    newUserBtn?.addEventListener("click", function () {
      open();
    });

    form.addEventListener("submit", handleSave);

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !modal.hidden) {
        close();
      }
    });

    // Reativar cadastro após validar autorização.

    try {
      await getContext();

      if (newUserBtn) {
        newUserBtn.disabled = false;
        newUserBtn.title = "Criar novo usuário";
      }
    } catch {
      if (newUserBtn) {
        newUserBtn.disabled = true;
      }
    }
  }

  /* =========================================================
     3. CARREGAR PERFIS
     ========================================================= */

  /* =========================================================
   LUMEN · ABA DE SEGURANÇA
   ========================================================= */

  function setupSecurityTab() {
    const dataTab = modal.querySelector('.um-tab[data-tab="dados"]');

    const oldPermissionsTab = modal.querySelector(
      '.um-tab[data-tab="permissoes"]',
    );

    const dataPane = document.getElementById("um-pane-dados");

    if (!dataTab || !dataPane) return;

    const tabBar = dataTab.parentElement;

    // Ocultar aba antiga de permissões temporariamente.

    if (oldPermissionsTab) {
      oldPermissionsTab.style.display = "none";
    }

    // Criar aba de segurança.

    const securityTab = dataTab.cloneNode(false);

    securityTab.type = "button";

    securityTab.dataset.tab = "seguranca";

    securityTab.textContent = "Segurança";

    securityTab.classList.remove("is-active");

    tabBar.appendChild(securityTab);

    // Criar conteúdo da nova aba.

    const securityPane = document.createElement("div");

    securityPane.id = "um-pane-seguranca";

    securityPane.style.cssText = `
    display: none;
    flex-direction: column;
    gap: 24px;
    padding: 24px;
  `;

    securityPane.innerHTML = `

    <section style="
      padding: 20px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface-2);
    ">

      <div style="
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 16px;
      ">

        <div>

          <h3 style="margin: 0 0 8px;">
            Login global
          </h3>

          <strong id="security-login">
            —
          </strong>

        </div>

        <span
          id="security-login-status"
          class="badge badge--muted"
        ></span>

      </div>

    </section>


    <section style="
      padding: 20px;
      border: 1px solid var(--border);
      border-radius: 12px;
    ">

      <h3 style="margin: 0 0 8px;">
        Redefinir senha
      </h3>

      <p style="
        color: var(--text-muted);
        font-size: 14px;
        margin: 0 0 20px;
      ">
        A nova senha será válida para todas as empresas
        vinculadas a este usuário.
      </p>


      <div style="
        display: grid;
        grid-template-columns:
          repeat(auto-fit, minmax(220px, 1fr));
        gap: 20px;
      ">

        <div class="field">

          <label for="security-password">
            Nova senha
          </label>

          <input
            id="security-password"
            type="password"
            autocomplete="new-password"
            minlength="8"
            maxlength="72"
            placeholder="Digite a nova senha"
            style="height: 48px;"
          />

          <p class="field__hint">
            Utilize pelo menos 8 caracteres.
          </p>

        </div>


        <div class="field">

          <label for="security-confirm-password">
            Confirmar nova senha
          </label>

          <input
            id="security-confirm-password"
            type="password"
            autocomplete="new-password"
            minlength="8"
            maxlength="72"
            placeholder="Repita a nova senha"
            style="height: 48px;"
          />

        </div>

      </div>


      <div style="
        display: flex;
        justify-content: flex-end;
        margin-top: 24px;
      ">

        <button
          type="button"
          id="security-reset-btn"
          class="btn btn--primary"
        >
          Redefinir senha
        </button>

      </div>

    </section>

  `;

    dataPane.after(securityPane);

    // Guardar referências dos campos.

    securityUI = {
      tabBar,

      dataTab,

      dataPane,

      securityTab,

      securityPane,

      login: securityPane.querySelector("#security-login"),

      loginStatus: securityPane.querySelector("#security-login-status"),

      password: securityPane.querySelector("#security-password"),

      confirmation: securityPane.querySelector("#security-confirm-password"),

      resetBtn: securityPane.querySelector("#security-reset-btn"),

      active: false,
    };

    // Botão para habilitar ou desabilitar login global.

    const toggleLoginBtn = document.createElement("button");

    toggleLoginBtn.type = "button";

    toggleLoginBtn.id = "security-toggle-login-btn";

    toggleLoginBtn.className = "btn btn--primary";

    toggleLoginBtn.style.marginTop = "20px";

    toggleLoginBtn.textContent = "Habilitar login";

    securityUI.loginStatus.parentElement.after(toggleLoginBtn);

    securityUI.toggleLoginBtn = toggleLoginBtn;

    toggleLoginBtn.addEventListener("click", toggleGlobalLogin);

    // Navegação entre abas.

    dataTab.addEventListener("click", function () {
      if (!busy) {
        showUserTab("dados");
      }
    });

    securityTab.addEventListener("click", function () {
      if (!busy && editingMember) {
        showUserTab("seguranca");
      }
    });

    // Botão de redefinição de senha.

    securityUI.resetBtn.addEventListener("click", resetUserPassword);

    // Ocultar abas no modo cadastro.

    tabBar.style.display = "none";
  }

  /* =========================================================
   ALTERNAR ABAS
   ========================================================= */

  function showUserTab(tab) {
    if (!securityUI) return;

    const isSecurity = tab === "seguranca";

    securityUI.active = isSecurity;

    securityUI.dataPane.style.display = isSecurity ? "none" : "flex";

    securityUI.securityPane.style.display = isSecurity ? "flex" : "none";

    // O botão de salvar os dados não aparece
    // na aba de redefinição de senha.

    submitBtn.style.display = isSecurity ? "none" : "";

    // Aparência da aba de dados.

    securityUI.dataTab.classList.toggle("is-active", !isSecurity);

    securityUI.dataTab.style.color = isSecurity
      ? "var(--text-muted)"
      : "var(--accent)";

    securityUI.dataTab.style.borderBottom = isSecurity
      ? "2px solid transparent"
      : "2px solid var(--accent)";

    // Aparência da aba de segurança.

    securityUI.securityTab.classList.toggle("is-active", isSecurity);

    securityUI.securityTab.style.color = isSecurity
      ? "var(--accent)"
      : "var(--text-muted)";

    securityUI.securityTab.style.borderBottom = isSecurity
      ? "2px solid var(--accent)"
      : "2px solid transparent";

    clearSecurityFields();

    clearFeedback();
  }

  /* =========================================================
   LIMPAR CAMPOS SENSÍVEIS
   ========================================================= */

  function clearSecurityFields() {
    if (!securityUI) return;

    securityUI.password.value = "";

    securityUI.confirmation.value = "";
  }

  /* =========================================================
   ATUALIZAR ABA CONFORME O USUÁRIO
   ========================================================= */

  function syncSecurityTab() {
    if (!securityUI) return;

    const available =
      Boolean(editingMember) &&
      currentContext?.is_platform_admin === true &&
      editingMember.user_id !== currentContext.user_id;

    securityUI.tabBar.style.display = available ? "flex" : "none";

    securityUI.login.textContent = editingMember?.login_code || "—";

    const enabled = editingMember?.login_enabled === true;

    securityUI.loginStatus.textContent = enabled
      ? "Habilitado"
      : "Não habilitado";

    securityUI.loginStatus.className = enabled
      ? "badge badge--success"
      : "badge badge--danger";

    refreshLoginToggle();
    showUserTab("dados");
  }

  /* =========================================================
   REDEFINIR SENHA
   ========================================================= */

/* =========================================================
   ATUALIZAR INDICADORES DO LOGIN GLOBAL
   ========================================================= */

function refreshLoginToggle() {

  if (!securityUI?.toggleLoginBtn) return;

  const enabled =
    editingMember?.login_enabled === true;


  // Atualizar indicador.

  securityUI.loginStatus.textContent =
    enabled ? 'Habilitado' : 'Não habilitado';

  securityUI.loginStatus.className =
    enabled
      ? 'badge badge--success'
      : 'badge badge--danger';


  // Atualizar botão.

  securityUI.toggleLoginBtn.textContent =
    enabled
      ? 'Desabilitar login'
      : 'Habilitar login';

  securityUI.toggleLoginBtn.className =
    enabled
      ? 'btn btn--danger'
      : 'btn btn--primary';

}


/* =========================================================
   HABILITAR OU DESABILITAR LOGIN GLOBAL
   ========================================================= */

async function toggleGlobalLogin() {

  if (

    busy ||

    !editingMember ||

    !currentContext ||

    !securityUI

  ) return;


  clearFeedback();


  const member = editingMember;

  const nextEnabled =
    member.login_enabled !== true;

  const action = nextEnabled
    ? 'Habilitar'
    : 'Desabilitar';


  // Confirmar operação.

  const confirmed = window.confirm(

    action +

    ' o login de "' +

    (member.name || member.login_code) +

    '"? Esta alteração afeta o login global da conta.'

  );

  if (!confirmed) return;


  // Bloquear ações simultâneas.

  setLoading(true);

  securityUI.toggleLoginBtn.disabled = true;

  securityUI.resetBtn.disabled = true;

  securityUI.toggleLoginBtn.textContent =
    'Processando...';


  try {

    // Verificar contexto atual.

    const freshContext = await getContext();

    if (

      freshContext.is_platform_admin !== true ||

      freshContext.organization_id !==
        currentContext.organization_id ||

      freshContext.user_id !==
        currentContext.user_id ||

      freshContext.user_id === member.user_id

    ) {

      throw new Error(
        'Você não possui autorização para esta operação.'
      );

    }


    // Executar função segura no banco.

    const { data, error } = await sb.rpc(

      'lumen_set_login_enabled',

      {

        p_expected_organization_id:
          currentContext.organization_id,

        p_member_id: member.id,

        p_enabled: nextEnabled

      }

    );


    if (error) throw error;


    if (data !== true) {

      throw new Error(
        'Não foi possível confirmar a alteração.'
      );

    }


    // Atualizar estado após confirmação do banco.

    member.login_enabled = nextEnabled;

    refreshLoginToggle();


    // Mensagem de sucesso.

    showToast(

      nextEnabled

        ? 'Login habilitado com sucesso!'

        : 'Login desabilitado com sucesso!',

      'success'

    );


    // Atualizar tabela de usuários.

    await Gestao.members.load();


  } catch (error) {

    showFeedback(

      error.message ||

      'Não foi possível alterar o login.'

    );

  } finally {

    setLoading(false);

    securityUI.toggleLoginBtn.disabled = false;

    securityUI.resetBtn.disabled = false;

    refreshLoginToggle();

  }

}

  async function resetUserPassword() {
    if (busy || !editingMember || !currentContext || !securityUI) return;

    clearFeedback();

    const password = securityUI.password.value;

    const confirmation = securityUI.confirmation.value;

    const member = editingMember;

    // Validar tamanho da senha.

    if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
      showFeedback("A senha deve possuir pelo menos 8 caracteres");

      return;
    }

    // Rejeitar senha exclusivamente numérica.

    if (
      /^\d+$/.test(password) ||
      /^(.)\1+$/su.test(password) ||
      !password.trim()
    ) {
      showFeedback("Senha muito simples. Utilize uma senha forte.");

      return;
    }

    // Confirmar senha.

    if (password !== confirmation) {
      showFeedback("As senhas informadas não são iguais.");

      return;
    }

    // Confirmar ação administrativa.

    const confirmed = window.confirm(
      'Redefinir a senha de "' +
        (member.name || member.login_code) +
        '"? A alteração será válida em todas as empresas.',
    );

    if (!confirmed) return;

    setLoading(true);

    securityUI.resetBtn.disabled = true;

    securityUI.resetBtn.textContent = "Redefinindo...";

    try {
      // Conferir contexto e autorização.

      const freshContext = await getContext();

      if (
        freshContext.is_platform_admin !== true ||
        freshContext.organization_id !== currentContext.organization_id ||
        freshContext.user_id !== currentContext.user_id ||
        freshContext.user_id === member.user_id
      ) {
        throw new Error("Você não possui autorização para esta operação.");
      }

      // Executar Edge Function.

      const { data, error } = await sb.functions.invoke(
        "lumen-reset-user-password",

        {
          body: {
            member_id: member.id,

            expected_organization_id: currentContext.organization_id,

            password,
          },
        },
      );

      if (error) {
        throw new Error(await readFunctionError(error));
      }

      if (data?.ok !== true) {
        throw new Error(data?.message || "Não foi possível redefinir a senha.");
      }

      clearSecurityFields();

      showToast("Senha redefinida com sucesso!", "success");
    } catch (error) {
      showFeedback(error.message || "Não foi possível redefinir a senha.");
    } finally {
      clearSecurityFields();

      setLoading(false);

      securityUI.resetBtn.disabled = false;

      securityUI.resetBtn.textContent = "Redefinir senha";
    }
  }
  async function populateRoles(context) {
    roleInput.replaceChildren();

    roleInput.add(new Option("Selecione um perfil...", ""));

    roleInput.add(new Option("Funcionário", "user"));

    roleInput.add(new Option("Gestor", "gestor"));

    // Apenas administrador da plataforma
    // pode atribuir perfil administrativo.

    if (context.is_platform_admin === true) {
      roleInput.add(new Option("Administrador", "admin"));
    }

    // Perfis personalizados da empresa atual.

    const { data, error } = await sb
      .from("role_types")
      .select("slug, label, base_role")
      .eq("organization_id", context.organization_id)
      .eq("active", true)
      .order("label");

    if (error) throw error;

    const used = new Set(["user", "gestor", "admin"]);

    for (const role of data || []) {
      if (
        !role.slug ||
        used.has(role.slug) ||
        !["user", "gestor"].includes(role.base_role)
      ) {
        continue;
      }

      used.add(role.slug);

      roleInput.add(new Option(role.label, role.slug));
    }

    roleInput.value = "";
  }

  /* =========================================================
     4. ABRIR CADASTRO OU EDIÇÃO
     ========================================================= */

  async function open(member = null) {
    if (busy || opening || !initialized) return;

    opening = true;

    try {
      const context = await getContext();

      // Edição exclusiva do administrador da plataforma.

      if (member) {
        if (context.is_platform_admin !== true) {
          throw new Error(
            "Somente o administrador da plataforma pode editar usuários.",
          );
        }

        if (!member.id || member.organization_id !== context.organization_id) {
          throw new Error("Este usuário não pertence à empresa atual.");
        }
      }

      // Identificar empresa atual.

      const profile = await window.Auth.getProfile(context.user_id);

      if (!profile || profile.organization_id !== context.organization_id) {
        throw new Error("Não foi possível identificar a empresa atual.");
      }

      currentContext = context;
      editingMember = member;

      // Resetar formulário.

      form.reset();

      clearFeedback();

      nameInput.value = "";
      loginInput.value = "";
      passwordInput.value = "";

      passwordInput.type = "password";

      roleInput.disabled = false;

      companyInput.value = profile.organization_name || "Empresa atual";

      statusInput.value = "active";

      const title = document.getElementById("user-modal-title");

      const subtitle = document.getElementById("user-modal-subtitle");

      await populateRoles(context);

      /* -----------------------------------------------------
         MODO EDIÇÃO
         ----------------------------------------------------- */

      if (editingMember) {
        title.textContent = "Editar usuário";

        subtitle.textContent =
          "Gerencie os dados e o perfil deste usuário na empresa atual.";

        nameInput.value = editingMember.name || "";

        loginInput.value = editingMember.login_code || "Sem login";

        // Não alterar senha neste formulário.

        passwordInput.value = "";
        passwordInput.required = false;
        passwordInput.disabled = true;

        if (passwordField) {
          passwordField.style.display = "none";
        }

        // Selecionar o perfil atual.

        const selectedRole = String(
          editingMember.role_slug || editingMember.role || "",
        );

        const roleExists = Array.from(roleInput.options).some(
          (option) => option.value === selectedRole,
        );

        // Preservar perfil atual caso esteja desativado.

        if (!roleExists && selectedRole) {
          roleInput.add(
            new Option(selectedRole + " (perfil atual)", selectedRole),
          );
        }

        roleInput.value = selectedRole;

        // Impedir alteração do próprio perfil.

        if (editingMember.user_id === context.user_id) {
          roleInput.disabled = true;

          subtitle.textContent =
            "Você pode alterar seu nome nesta empresa, mas não seu próprio perfil.";
        }

        // Exibir status atual sem permitir alteração.

        const status =
          editingMember.active === false
            ? "inactive"
            : String(editingMember.status || "active");

        const statusExists = Array.from(statusInput.options).some(
          (option) => option.value === status,
        );

        if (!statusExists) {
          statusInput.add(new Option(status, status));
        }

        statusInput.value = status;
      } else {

      /* -----------------------------------------------------
         MODO CADASTRO
         ----------------------------------------------------- */
        title.textContent = "Criar novo usuário";

        subtitle.textContent = "Cadastre um funcionário na empresa atual.";

        passwordInput.disabled = false;
        passwordInput.required = true;

        if (passwordField) {
          passwordField.style.display = "";
        }

        loginInput.value = "";

        roleInput.value = "";

        statusInput.value = "active";
      }

      syncSecurityTab();

      setLoading(false);

      modal.hidden = false;

      document.body.style.overflow = "hidden";

      nameInput.focus();
    } catch (error) {
      console.error("[LUMEN] Erro ao abrir formulário:", error);

      currentContext = null;
      editingMember = null;

      showToast(
        error.message || "Não foi possível abrir o formulário.",
        "error",
      );
    } finally {
      opening = false;
    }
  }

  /* =========================================================
     5. FECHAR FORMULÁRIO
     ========================================================= */

  function close() {
    if (busy || opening || !modal) return;

    modal.hidden = true;

    document.body.style.overflow = "";

    passwordInput.value = "";
    clearSecurityFields();
    passwordInput.type = "password";

    currentContext = null;
    editingMember = null;

    clearFeedback();
  }

  /* =========================================================
     6. SALVAR USUÁRIO
     ========================================================= */

  async function handleSave(event) {
    // Evitar salvar os dados cadastrais
    // enquanto a aba Segurança estiver aberta.

    if (securityUI?.active) return;

    if (busy || opening || !currentContext) return;

    clearFeedback();

    const name = nameInput.value.trim();

    const password = passwordInput.value;

    const roleSlug = roleInput.value;

    const member = editingMember;

    // Validar nome.

    if (name.length < 2 || name.length > 150) {
      showFeedback("Informe um nome válido.");

      nameInput.focus();

      return;
    }

    // Validar perfil.

    if (!roleSlug) {
      showFeedback("Selecione um perfil.");

      return;
    }

    // Validar senha somente ao cadastrar.

    if (!member) {
      if (
        password.length < 8 ||
        new TextEncoder().encode(password).length > 72
      ) {
        showFeedback(
          "Informe uma senha com pelo menos 8 caracteres e até 72 bytes.",
        );

        passwordInput.focus();

        return;
      }
    }

    setLoading(true);

    try {
      // Confirmar autorização novamente.

      const freshContext = await getContext();

      if (
        freshContext.organization_id !== currentContext.organization_id ||
        freshContext.user_id !== currentContext.user_id
      ) {
        throw new Error(
          "A empresa ou a sessão foi alterada. Abra novamente o formulário.",
        );
      }

      let successMessage;

      /* -----------------------------------------------------
         EDITAR USUÁRIO PELO SUPABASE
         ----------------------------------------------------- */

      if (member) {
        if (freshContext.is_platform_admin !== true) {
          throw new Error("Você não possui autorização para editar usuários.");
        }

        const { data, error } = await sb.rpc("lumen_update_member", {
          p_expected_organization_id: currentContext.organization_id,

          p_member_id: member.id,

          p_name: name,

          p_role_slug:
            member.user_id === freshContext.user_id ? null : roleSlug,
        });

        if (error) throw error;

        if (data !== true) {
          throw new Error("Não foi possível confirmar a edição.");
        }

        successMessage = "Usuário atualizado com sucesso!";
      } else {

      /* -----------------------------------------------------
         CRIAR NOVO USUÁRIO
         Edge Function existente permanece inalterada.
         ----------------------------------------------------- */
        const { data, error } = await sb.functions.invoke(
          "lumen-create-user-",

          {
            body: {
              name,

              password,

              role_slug: roleSlug,

              expected_organization_id: currentContext.organization_id,
            },
          },
        );

        if (error) {
          throw new Error(await readFunctionError(error));
        }

        if (!data?.ok || !data.login_code) {
          throw new Error(
            data?.message || "Não foi possível confirmar o cadastro.",
          );
        }

        successMessage = "Usuário cadastrado! Login: " + data.login_code;
      }

      passwordInput.value = "";

      setLoading(false);

      close();

      showToast(successMessage, "success");

      await Gestao.members.load();
    } catch (error) {
      showFeedback(error.message || "Não foi possível salvar o usuário.");
    } finally {
      setLoading(false);
    }
  }

  /* =========================================================
     7. TRATAMENTO DE ERROS
     ========================================================= */

  async function readFunctionError(error) {
    try {
      if (error.context && typeof error.context.json === "function") {
        const body = await error.context.json();

        if (body?.message) {
          return body.message;
        }
      }
    } catch (_) {}

    return error.message || "Erro de comunicação com o servidor.";
  }

  function mapActionError(error) {
    return error?.message || "Não foi possível realizar a operação.";
  }

  /* =========================================================
     8. ESTADO DE CARREGAMENTO
     ========================================================= */

  function setLoading(value) {
    busy = value;

    submitBtn.disabled = value;

    submitBtn.classList.toggle("is-loading", value);

    submitBtn.setAttribute("aria-busy", String(value));

    const label = submitBtn.querySelector(".btn__label");

    if (label) {
      if (editingMember) {
        label.textContent = value ? "Salvando..." : "Salvar alterações";
      } else {
        label.textContent = value ? "Cadastrando..." : "Criar usuário";
      }
    }
  }

  /* =========================================================
     9. MENSAGENS
     ========================================================= */

  function showFeedback(message) {
    feedback.textContent = message;
    feedback.hidden = false;
    feedback.className = "feedback feedback--error";
  }

  function clearFeedback() {
    if (!feedback) return;

    feedback.hidden = true;
    feedback.textContent = "";
  }

  function showToast(message, type = "success") {
    const region = document.getElementById("toast-region");

    if (!region) {
      window.alert(message);

      return;
    }

    const toast = document.createElement("div");

    toast.style.cssText = `
      padding: 16px 20px;
      border-radius: 12px;
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      border-left: 4px solid ${type === "success" ? "#22c55e" : "#ef4444"};
      box-shadow: 0 10px 30px rgba(0,0,0,.4);
      font-size: 14px;
    `;

    toast.setAttribute("role", "status");

    toast.textContent = message;

    region.appendChild(toast);

    setTimeout(function () {
      toast.remove();
    }, 8000);
  }

  /* =========================================================
     10. EXPORTAR MÓDULO
     ========================================================= */

  Gestao.userModal = {
    setup,

    open,

    close,

    mapActionError,
  };
})();
