/* =========================================================
   LUMEN · Gestão · Listagem de usuários V3
   ---------------------------------------------------------
   - Identidade global
   - Gestão administrativa limitada
   - Isolamento empresarial
   - Status efetivo do backend
   - Histórico administrativo
   - Autorização individual por funcionário
   ========================================================= */

(function () {
  'use strict';

  const Gestao = window.Gestao;
  const state = Gestao.state;

  const {
    setText,
    createCell,
    formatDate,
    roleLabel
  } = Gestao.utils;

  const sb = window.devHubSupabase || window.db;

  let editContext = null;
  let actionBusy = false;
  let activeDialog = null;

  /* =========================================================
     1. STATUS RECONHECIDOS
     ========================================================= */

  const STATUS_LABELS = Object.freeze({
    active: 'Ativo',
    inactive: 'Inativo',
    suspended: 'Suspenso',
    banned: 'Bloqueado',
    vacation: 'Em férias',
    vacation_scheduled: 'Férias programadas',
    blocked: 'Restrito',
    organization_inactive: 'Empresa inativa'
  });

  function getStatusLabel(status) {
    return STATUS_LABELS[status] || 'Restrito';
  }

  function getEffectiveStatus(member) {
    return String(
      member.effective_status ||
      member.status ||
      'blocked'
    ).toLowerCase();
  }

  /* =========================================================
     2. CONTEXTO AUTORIZADO
     ========================================================= */

  async function getAccessContext() {

    const { data, error } = await sb.rpc(
      'lumen_get_access_context'
    );

    if (error) throw error;

    const ctx = Array.isArray(data)
      ? (data.length === 1 ? data[0] : null)
      : data;

    if (
      !ctx ||
      !ctx.user_id ||
      !ctx.organization_id ||
      !ctx.member_id
    ) {
      throw new Error(
        'Contexto empresarial inválido.'
      );
    }

    return ctx;

  }

  function sameContext(a, b) {

    return Boolean(
      a &&
      b &&
      a.user_id === b.user_id &&
      a.organization_id === b.organization_id &&
      a.member_id === b.member_id &&
      a.member_role === b.member_role &&
      a.member_role_slug === b.member_role_slug &&
      a.is_platform_admin === b.is_platform_admin
    );

  }

  function isFullAdmin() {

    return Boolean(
      editContext?.is_platform_admin === true &&
      editContext?.member_role === 'admin'
    );

  }

  function hasPermission(capability) {

    return Boolean(
      window.Perms &&
      window.Perms.isLoaded() &&
      window.Perms.has(capability)
    );

  }

  function belongsToCurrentOrganization(member) {

    return Boolean(
      editContext &&
      member &&
      member.organization_id ===
        editContext.organization_id
    );

  }

  function canEditMember(member) {

    return Boolean(
      belongsToCurrentOrganization(member) &&
      isFullAdmin() &&
      hasPermission('management.users')
    );

  }

  function canManageStatus(member) {

    return Boolean(
      belongsToCurrentOrganization(member) &&
      member.user_id !== editContext.user_id &&
      member.can_manage_status === true &&
      hasPermission('management.users.status')
    );

  }

  function canViewHistory(member) {

    if (!belongsToCurrentOrganization(member)) {
      return false;
    }

    if (!hasPermission('management.users.history')) {
      return false;
    }

    if (isFullAdmin()) {
      return true;
    }

    return Boolean(
      editContext.member_role === 'gestor' &&
      member.role === 'user' &&
      member.user_id !== editContext.user_id
    );

  }

  /* =========================================================
     3. CONTROLAR BOTÕES ADMINISTRATIVOS
     ========================================================= */

  function updateAdministrativeButtons() {

    const newUserBtn =
      document.getElementById('new-user-btn');

    const roleTypesBtn =
      document.getElementById('role-types-open-btn');

    if (newUserBtn) {

      const allowed =
        isFullAdmin() &&
        hasPermission('management.users');

      newUserBtn.hidden = !allowed;

      // Preservar bloqueio temporário da criação.
      newUserBtn.disabled = true;

      newUserBtn.title = allowed
        ? 'Criação de usuários em atualização'
        : 'Acesso restrito';

    }

    if (roleTypesBtn) {

      const allowed =
        isFullAdmin() &&
        hasPermission('management.roles');

      roleTypesBtn.hidden = !allowed;

      // Preservar bloqueio temporário dos perfis.
      roleTypesBtn.disabled = true;

      roleTypesBtn.title = allowed
        ? 'Gestão de perfis em atualização'
        : 'Acesso restrito';

    }

  }

  /* =========================================================
     4. LIMPAR LISTAGEM
     ========================================================= */

  function clearMembers() {

    state.members = [];

    const tbody =
      document.getElementById('users-body');

    const wrap =
      document.getElementById('users-table-wrap');

    if (tbody) tbody.replaceChildren();
    if (wrap) wrap.hidden = true;

    setText('stat-total', '—');
    setText('stat-active', '—');
    setText('stat-inactive', '—');

  }

  /* =========================================================
     5. CARREGAR USUÁRIOS
     ========================================================= */

  async function load() {

    if (state.loading) return false;

    state.loading = true;

    editContext = null;

    clearMembers();

    updateAdministrativeButtons();

    showLoading(true);

    try {

      if (!window.Perms) {

        throw new Error(
          'Motor de permissões indisponível.'
        );

      }

      const permissionsLoaded =
        await window.Perms.refresh();

      if (
        permissionsLoaded !== true ||
        !hasPermission('management.users.view')
      ) {

        const error = new Error(
          'Você não possui autorização para esta consulta.'
        );

        error.code = '42501';

        throw error;

      }

      const contextBefore =
        await getAccessContext();

      const permissionContext =
        window.Perms.getContext();

      if (
        !permissionContext ||
        permissionContext.userId !==
          contextBefore.user_id ||
        permissionContext.organizationId !==
          contextBefore.organization_id ||
        permissionContext.role !==
          contextBefore.member_role
      ) {

        throw new Error(
          'Contexto de permissões divergente.'
        );

      }

      // A autorização real acontece no Supabase.

      const { data, error } = await sb.rpc(
        'lumen_list_users_v3'
      );

      if (error) throw error;

      if (!Array.isArray(data)) {

        throw new Error(
          'Resposta de usuários inválida.'
        );

      }

      const contextAfter =
        await getAccessContext();

      if (!sameContext(
        contextBefore,
        contextAfter
      )) {

        throw new Error(
          'A empresa ou o perfil foi alterado.'
        );

      }

      const invalidMember = data.some(function (member) {

        return (
          !member ||
          !member.id ||
          !member.user_id ||
          member.organization_id !==
            contextAfter.organization_id ||
          typeof member.can_manage_status !== 'boolean' ||
          typeof member.can_access !== 'boolean'
        );

      });

      if (invalidMember) {

        throw new Error(
          'Listagem empresarial inválida.'
        );

      }

      editContext = contextAfter;

      state.currentUserId =
        contextAfter.user_id;

      state.members = data;

      render();

      recomputeStats();

      updateCountLabel();

      updateAdministrativeButtons();

      return true;

    } catch (error) {

      console.error(
        '[LUMEN] Falha ao carregar usuários:',
        error
      );

      editContext = null;

      clearMembers();

      updateAdministrativeButtons();

      showEmptyState(
        'Não foi possível carregar os usuários.',
        error?.code === '42501'
          ? 'Você não possui autorização para esta consulta.'
          : 'Tente novamente.'
      );

      setText(
        'users-count',
        'Consulta indisponível'
      );

      return false;

    } finally {

      state.loading = false;

      showLoading(false);

    }

  }

  /* =========================================================
     6. RENDERIZAR TABELA
     ========================================================= */

  function render() {

    const tbody =
      document.getElementById('users-body');

    const wrap =
      document.getElementById('users-table-wrap');

    if (!tbody || !wrap) return;

    const emailHeader = Array.from(
      wrap.querySelectorAll('thead th')
    ).find(function (th) {

      return th.textContent
        .trim()
        .toLowerCase() === 'e-mail';

    });

    if (emailHeader) {
      emailHeader.remove();
    }

    tbody.replaceChildren();

    if (state.members.length === 0) {

      wrap.hidden = true;

      showEmptyState(
        'Nenhum usuário encontrado.',
        'Não há usuários disponíveis para consulta.'
      );

      return;

    }

    hideEmptyState();

    wrap.hidden = false;

    const fragment =
      document.createDocumentFragment();

    state.members.forEach(function (member) {

      fragment.appendChild(
        buildRow(member)
      );

    });

    tbody.appendChild(fragment);

  }

  /* =========================================================
     7. MONTAR LINHA DO USUÁRIO
     ========================================================= */

  function buildRow(member) {

    const isSelf =
      member.user_id === editContext?.user_id;

    const status =
      getEffectiveStatus(member);

    const isActive =
      member.can_access === true;

    const loginCode =
      member.login_code || '';

    const row =
      document.createElement('tr');

    row.dataset.id = member.id;

    // Nome

    const nameCell =
      document.createElement('td');

    nameCell.className = 'cell-user';

    const name =
      document.createElement('span');

    name.textContent =
      member.name || 'Usuário sem nome';

    nameCell.appendChild(name);

    if (isSelf) {

      const selfBadge =
        document.createElement('small');

      selfBadge.textContent = 'Você';

      nameCell.append(' ', selfBadge);

    }

    row.appendChild(nameCell);

    // Login global

    const loginCell =
      document.createElement('td');

    const loginBadge =
      document.createElement('span');

    loginBadge.className = loginCode
      ? 'badge badge--muted'
      : 'badge badge--danger';

    loginBadge.textContent =
      loginCode || 'Sem login';

    loginBadge.style.fontFamily = 'monospace';
    loginBadge.style.fontSize = '13px';
    loginBadge.style.fontWeight = '700';

    loginCell.appendChild(loginBadge);

    if (
      loginCode &&
      member.login_enabled !== true
    ) {

      const disabledLabel =
        document.createElement('small');

      disabledLabel.textContent =
        ' Não habilitado';

      loginCell.appendChild(disabledLabel);

    }

    row.appendChild(loginCell);

    // Perfil

    const roleCell =
      document.createElement('td');

    const roleTag =
      document.createElement('span');

    roleTag.className = 'role-tag';

    roleTag.textContent =
      displayRoleLabel(member);

    roleCell.appendChild(roleTag);

    row.appendChild(roleCell);

    // Status efetivo

    const statusCell =
      document.createElement('td');

    const statusBadge =
      document.createElement('span');

    statusBadge.className =
      status === 'vacation_scheduled'
        ? 'badge badge--muted'
        : isActive
          ? 'badge badge--success'
          : 'badge badge--danger';

    statusBadge.textContent =
      getStatusLabel(status);

    statusCell.appendChild(statusBadge);

    if (
      status === 'suspended' &&
      member.block_until
    ) {

      const detail =
        document.createElement('small');

      detail.style.display = 'block';

      detail.textContent =
        'Até ' +
        formatDateTime(member.block_until);

      statusCell.appendChild(detail);

    }

    if (
      (
        status === 'vacation' ||
        status === 'vacation_scheduled'
      ) &&
      member.vacation_start &&
      member.vacation_end
    ) {

      const detail =
        document.createElement('small');

      detail.style.display = 'block';

      detail.textContent =
        formatCalendarDate(member.vacation_start) +
        ' a ' +
        formatCalendarDate(member.vacation_end);

      statusCell.appendChild(detail);

    }

    row.appendChild(statusCell);

    // Data de cadastro

    row.appendChild(
      createCell(
        formatDate(member.created_at),
        'cell--muted'
      )
    );

    // Ações administrativas

    row.appendChild(
      buildActionsCell(member)
    );

    return row;

  }

  /* =========================================================
     8. IDENTIFICAR PERFIL
     ========================================================= */

  function displayRoleLabel(member) {

    const slug = String(
      member.role_slug ||
      member.role ||
      ''
    ).toLowerCase();

    const roleType = (
      state.roleTypes || []
    ).find(function (item) {

      return String(
        item.slug || ''
      ).toLowerCase() === slug;

    });

    if (roleType?.label) {
      return roleType.label;
    }

    const labels = {
      admin: 'Administrador',
      gestor: 'Gestor',
      user: 'Funcionário',
      lider: 'Líder',
      encarregado: 'Encarregado',
      supervisor: 'Supervisor'
    };

    return labels[slug] ||
      roleLabel(
        String(member.role || '').toLowerCase()
      );

  }

  /* =========================================================
     9. ÍCONES DAS AÇÕES
     ========================================================= */

  const ICONS = Object.freeze({

    edit: `
      <svg viewBox="0 0 24 24"
           fill="none"
           stroke="currentColor"
           stroke-width="1.8">
        <path d="M12 20h9"/>
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>
      </svg>
    `,

    status: `
      <svg viewBox="0 0 24 24"
           fill="none"
           stroke="currentColor"
           stroke-width="1.8">
        <path d="M18.36 6.64A9 9 0 1 1 5.64 6.64"/>
        <path d="M12 2v10"/>
      </svg>
    `,

    history: `
      <svg viewBox="0 0 24 24"
           fill="none"
           stroke="currentColor"
           stroke-width="1.8">
        <path d="M3 12a9 9 0 1 0 9-9"/>
        <path d="M3 4v8h8"/>
        <path d="M12 7v5l3 2"/>
      </svg>
    `

  });

  function createActionButton(
    title,
    icon,
    handler
  ) {

    const button =
      document.createElement('button');

    button.type = 'button';

    button.className = 'row-action';

    button.title = title;

    button.setAttribute(
      'aria-label',
      title
    );

    // Apenas ícones estáticos definidos no código.

    button.innerHTML = ICONS[icon];

    button.addEventListener(
      'click',
      handler
    );

    return button;

  }

  /* =========================================================
     10. AÇÕES POR FUNCIONÁRIO
     ========================================================= */

  function buildActionsCell(member) {

    const cell =
      document.createElement('td');

    cell.className = 'cell--num';

    const wrap =
      document.createElement('div');

    wrap.className = 'row-actions';

    // Edição completa: somente administrador.

    if (canEditMember(member)) {

      wrap.appendChild(
        createActionButton(
          'Editar usuário',
          'edit',
          async function () {

            if (actionBusy) return;

            try {

              await validateAction(
                member,
                'management.users'
              );

              if (!canEditMember(member)) {
                throw new Error('Acesso negado.');
              }

              Gestao.userModal.open(member);

            } catch (error) {

              notifyError(error);

            }

          }
        )
      );

    }

    // Alteração de status: autorização individual.

    if (canManageStatus(member)) {

      wrap.appendChild(
        createActionButton(
          'Gerenciar status',
          'status',
          function () {

            if (actionBusy) return;

            openStatusDialog(member);

          }
        )
      );

    }

    // Histórico: permissão independente.

    if (canViewHistory(member)) {

      wrap.appendChild(
        createActionButton(
          'Consultar histórico',
          'history',
          function () {

            if (actionBusy) return;

            openHistoryDialog(member);

          }
        )
      );

    }

    // Nenhuma exclusão é disponibilizada.

    if (wrap.children.length === 0) {

      const restricted =
        document.createElement('small');

      restricted.textContent = 'Restrito';

      restricted.title =
        'Nenhuma ação administrativa disponível';

      wrap.appendChild(restricted);

    }

    cell.appendChild(wrap);

    return cell;

  }

  /* =========================================================
     11. REVALIDAR ANTES DE UMA OPERAÇÃO
     ========================================================= */

  async function validateAction(
    member,
    capability
  ) {

    const originalContext = editContext;

    if (
      !originalContext ||
      member.organization_id !==
        originalContext.organization_id
    ) {

      throw new Error(
        'Contexto empresarial inválido.'
      );

    }

    const loaded =
      await window.Perms.refresh();

    if (
      loaded !== true ||
      !hasPermission(capability)
    ) {

      throw new Error(
        'Você não possui autorização.'
      );

    }

    const currentContext =
      await getAccessContext();

    const permissionContext =
      window.Perms.getContext();

    if (
      !sameContext(
        originalContext,
        currentContext
      ) ||
      !permissionContext ||
      permissionContext.userId !==
        currentContext.user_id ||
      permissionContext.organizationId !==
        currentContext.organization_id ||
      permissionContext.role !==
        currentContext.member_role
    ) {

      throw new Error(
        'O contexto empresarial foi alterado. Atualize a página.'
      );

    }

    editContext = currentContext;

    return currentContext;

  }

  /* =========================================================
     12. COMPONENTES DOS MODAIS
     ========================================================= */

  function createElement(
    tag,
    text,
    className
  ) {

    const el =
      document.createElement(tag);

    if (text !== undefined) {
      el.textContent = text;
    }

    if (className) {
      el.className = className;
    }

    return el;

  }

  function closeActiveDialog() {

    if (!activeDialog) return;

    if (activeDialog.open) {
      activeDialog.close();
    }

    activeDialog.remove();

    activeDialog = null;

  }

  function createDialog(title, subtitle) {

    closeActiveDialog();

    const dialog =
      document.createElement('dialog');

    dialog.style.cssText = `
      width: min(540px, calc(100vw - 32px));
      max-height: 85vh;
      overflow: auto;
      padding: 24px;
      border: 1px solid #64748b55;
      border-radius: 14px;
      color: inherit;
      background: var(--surface, Canvas);
      color-scheme: inherit;
      box-shadow: 0 20px 70px #0004;
    `;

    const header =
      createElement('div');

    header.style.marginBottom = '20px';

    const heading =
      createElement('h2', title);

    heading.style.margin = '0 0 8px';

    const description =
      createElement('p', subtitle);

    description.style.opacity = '.75';
    description.style.margin = '0';

    header.append(
      heading,
      description
    );

    dialog.appendChild(header);

    document.body.appendChild(dialog);

    activeDialog = dialog;

    dialog.addEventListener(
      'cancel',
      function (event) {

        if (actionBusy) {
          event.preventDefault();
        }

      }
    );

    dialog.addEventListener(
      'close',
      function () {

        if (activeDialog === dialog) {
          activeDialog = null;
        }

        dialog.remove();

      }
    );

    dialog.showModal();

    return dialog;

  }

  function createField(
    labelText,
    control
  ) {

    const label =
      createElement('label');

    label.style.cssText = `
      display: flex;
      flex-direction: column;
      gap: 7px;
      margin-bottom: 16px;
      font-size: 14px;
      font-weight: 600;
    `;

    const title =
      createElement('span', labelText);

    control.style.cssText = `
      width: 100%;
      box-sizing: border-box;
      padding: 11px;
      border: 1px solid #64748b66;
      border-radius: 8px;
      background: transparent;
      color: inherit;
      font: inherit;
    `;

    label.append(
      title,
      control
    );

    return label;

  }

  function createModalButton(
    text,
    primary
  ) {

    const button =
      createElement('button', text);

    button.type = 'button';

    button.style.cssText = `
      padding: 10px 16px;
      border-radius: 8px;
      border: 1px solid #64748b66;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      background: ${primary ? '#2563eb' : 'transparent'};
      color: ${primary ? '#ffffff' : 'inherit'};
    `;

    return button;

  }

  /* =========================================================
     13. MODAL DE ALTERAÇÃO DE STATUS
     ========================================================= */

  function openStatusDialog(member) {

    if (!canManageStatus(member)) return;

    const dialog = createDialog(
      'Gerenciar status',
      (member.name || 'Funcionário') +
      ' · ' +
      (member.login_code || 'Sem login')
    );

    const currentStatus = createElement(
      'p',
      'Status atual: ' +
      getStatusLabel(
        getEffectiveStatus(member)
      )
    );

    dialog.appendChild(currentStatus);

    const form =
      document.createElement('form');

    const statusSelect =
      document.createElement('select');

    const options = [
      ['', 'Selecione uma operação'],
      ['active', 'Ativar usuário'],
      ['inactive', 'Inativar usuário'],
      ['suspended', 'Suspender temporariamente'],
      ['banned', 'Bloquear usuário'],
      ['vacation', 'Programar férias']
    ];

    options.forEach(function (item) {

      const option =
        createElement('option', item[1]);

      option.value = item[0];

      statusSelect.appendChild(option);

    });

    statusSelect.required = true;

    form.appendChild(
      createField(
        'Novo status',
        statusSelect
      )
    );

    // Prazo de suspensão

    const blockUntil =
      document.createElement('input');

    blockUntil.type = 'datetime-local';

    const blockField = createField(
      'Suspender até (horário local)',
      blockUntil
    );

    blockField.hidden = true;
    blockField.style.display = 'none';

    form.appendChild(blockField);

    // Período de férias

    const vacationStart =
      document.createElement('input');

    vacationStart.type = 'date';

    const vacationEnd =
      document.createElement('input');

    vacationEnd.type = 'date';

    const vacationStartField =
      createField(
        'Início das férias',
        vacationStart
      );

    const vacationEndField =
      createField(
        'Fim das férias',
        vacationEnd
      );

    vacationStartField.style.display = 'none';
    vacationEndField.style.display = 'none';

    form.append(
      vacationStartField,
      vacationEndField
    );

    // Motivo

    const reason =
      document.createElement('textarea');

    reason.rows = 4;

    reason.maxLength = 1000;

    reason.placeholder =
      'Descreva o motivo da alteração...';

    form.appendChild(
      createField(
        'Motivo da alteração',
        reason
      )
    );

    const notice = createElement(
      'p',
      'Esta operação afeta somente o vínculo do usuário na empresa atual.'
    );

    notice.style.cssText = `
      padding: 12px;
      border-radius: 8px;
      background: #64748b15;
      font-size: 13px;
    `;

    form.appendChild(notice);

    const errorBox =
      createElement('p');

    errorBox.style.color = '#dc2626';

    errorBox.setAttribute(
      'role',
      'alert'
    );

    form.appendChild(errorBox);

    function updateFields() {

      const status = statusSelect.value;

      const suspended =
        status === 'suspended';

      const vacation =
        status === 'vacation';

      blockField.hidden = !suspended;

      blockField.style.display =
        suspended ? 'flex' : 'none';

      blockUntil.required = suspended;

      vacationStartField.style.display =
        vacation ? 'flex' : 'none';

      vacationEndField.style.display =
        vacation ? 'flex' : 'none';

      vacationStart.required = vacation;
      vacationEnd.required = vacation;

      reason.required =
        Boolean(status && status !== 'active');

      errorBox.textContent = '';

    }

    statusSelect.addEventListener(
      'change',
      updateFields
    );

    const footer =
      createElement('div');

    footer.style.cssText = `
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 20px;
    `;

    const cancelBtn =
      createModalButton('Cancelar', false);

    const saveBtn =
      createModalButton('Salvar alteração', true);

    saveBtn.type = 'submit';

    cancelBtn.addEventListener(
      'click',
      function () {

        if (!actionBusy) {
          closeActiveDialog();
        }

      }
    );

    footer.append(
      cancelBtn,
      saveBtn
    );

    form.appendChild(footer);

    form.addEventListener(
      'submit',
      async function (event) {

        event.preventDefault();

        if (actionBusy) return;

        errorBox.textContent = '';

        const newStatus =
          statusSelect.value;

        const reasonValue =
          reason.value.trim();

        if (![
          'active',
          'inactive',
          'suspended',
          'banned',
          'vacation'
        ].includes(newStatus)) {

          errorBox.textContent =
            'Selecione uma operação válida.';

          return;

        }

        if (
          newStatus !== 'active' &&
          !reasonValue
        ) {

          errorBox.textContent =
            'Informe o motivo da alteração.';

          return;

        }

        let blockDate = null;
        let startDate = null;
        let endDate = null;

        if (newStatus === 'suspended') {

          const date =
            new Date(blockUntil.value);

          if (
            !Number.isFinite(date.getTime()) ||
            date.getTime() <= Date.now()
          ) {

            errorBox.textContent =
              'Informe uma data futura para a suspensão.';

            return;

          }

          blockDate = date.toISOString();

        }

        if (newStatus === 'vacation') {

          startDate = vacationStart.value;
          endDate = vacationEnd.value;

          if (
            !startDate ||
            !endDate ||
            endDate < startDate
          ) {

            errorBox.textContent =
              'Informe um período de férias válido.';

            return;

          }

        }

        actionBusy = true;

        saveBtn.disabled = true;
        cancelBtn.disabled = true;

        saveBtn.textContent = 'Salvando...';

        try {

          await validateAction(
            member,
            'management.users.status'
          );

          if (!canManageStatus(member)) {

            throw new Error(
              'Você não possui autorização para esta operação.'
            );

          }

          const { data, error } = await sb.rpc(
            'lumen_set_member_status_v2',
            {
              p_expected_organization_id:
                member.organization_id,

              p_member_id:
                member.id,

              p_status:
                newStatus,

              p_block_until:
                blockDate,

              p_vacation_start:
                startDate,

              p_vacation_end:
                endDate,

              p_reason:
                reasonValue || null
            }
          );

          if (error) throw error;

          if (data !== true) {

            throw new Error(
              'A operação não foi confirmada.'
            );

          }

          closeActiveDialog();

          const refreshed = await load();

          notifySuccess(
            refreshed
              ? 'Status atualizado com sucesso.'
              : 'Status atualizado. Recarregue a página para consultar.'
          );

        } catch (error) {

          console.error(
            '[LUMEN] Alteração de status:',
            error
          );

          errorBox.textContent =
            error?.message ||
            'Não foi possível alterar o status.';

        } finally {

          actionBusy = false;

          saveBtn.disabled = false;
          cancelBtn.disabled = false;

          saveBtn.textContent =
            'Salvar alteração';

        }

      }
    );

    dialog.appendChild(form);

    updateFields();

  }

  /* =========================================================
     14. MODAL DE HISTÓRICO
     ========================================================= */

  function openHistoryDialog(member) {

    if (!canViewHistory(member)) return;

    const dialog = createDialog(
      'Histórico de alterações',
      (member.name || 'Funcionário') +
      ' · ' +
      (member.login_code || 'Sem login')
    );

    const content =
      createElement('div');

    const message =
      createElement('p');

    const footer =
      createElement('div');

    footer.style.cssText = `
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 20px;
    `;

    const previousBtn =
      createModalButton('Anterior', false);

    const nextBtn =
      createModalButton('Próxima', false);

    const closeBtn =
      createModalButton('Fechar', false);

    previousBtn.disabled = true;
    nextBtn.disabled = true;

    footer.append(
      previousBtn,
      nextBtn,
      closeBtn
    );

    dialog.append(
      message,
      content,
      footer
    );

    let offset = 0;

    const pageSize = 20;

    let historyLoading = false;

    closeBtn.addEventListener(
      'click',
      closeActiveDialog
    );

    previousBtn.addEventListener(
      'click',
      function () {

        if (historyLoading) return;

        offset = Math.max(
          0,
          offset - pageSize
        );

        loadHistory();

      }
    );

    nextBtn.addEventListener(
      'click',
      function () {

        if (historyLoading) return;

        offset += pageSize;

        loadHistory();

      }
    );

    async function loadHistory() {

      if (historyLoading) return;

      historyLoading = true;

      previousBtn.disabled = true;
      nextBtn.disabled = true;

      content.replaceChildren();

      message.textContent =
        'Carregando histórico...';

      try {

        await validateAction(
          member,
          'management.users.history'
        );

        if (
          activeDialog !== dialog ||
          !dialog.isConnected
        ) {
          return;
        }

        if (!canViewHistory(member)) {

          throw new Error(
            'Sem autorização para consultar histórico.'
          );

        }

        const { data, error } = await sb.rpc(
          'lumen_list_member_status_history',
          {
            p_expected_organization_id:
              member.organization_id,

            p_member_id:
              member.id,

            p_limit:
              pageSize + 1,

            p_offset:
              offset
          }
        );

        if (error) throw error;

        if (
          activeDialog !== dialog ||
          !dialog.isConnected
        ) {
          return;
        }

        if (!Array.isArray(data)) {

          throw new Error(
            'Resposta de histórico inválida.'
          );

        }

        const invalidRecord = data.some(
          function (item) {

            return (
              item.organization_id !==
                member.organization_id ||

              item.organization_member_id !==
                member.id ||

              item.user_id !==
                member.user_id
            );

          }
        );

        if (invalidRecord) {

          throw new Error(
            'Histórico empresarial inválido.'
          );

        }

        const hasNext =
          data.length > pageSize;

        const rows =
          data.slice(0, pageSize);

        if (rows.length === 0) {

          message.textContent =
            'Nenhum registro encontrado.';

        } else {

          message.textContent =
            'Registros ' +
            (offset + 1) +
            ' a ' +
            (offset + rows.length);

          rows.forEach(function (item) {

            content.appendChild(
              buildHistoryItem(item)
            );

          });

        }

        previousBtn.disabled =
          offset === 0;

        nextBtn.disabled =
          !hasNext;

      } catch (error) {

        content.replaceChildren();

        message.textContent =
          error?.message ||
          'Não foi possível consultar o histórico.';

        console.error(
          '[LUMEN] Histórico:',
          error
        );

      } finally {

        historyLoading = false;

      }

    }

    loadHistory();

  }

  /* =========================================================
     15. RENDERIZAR REGISTRO DE HISTÓRICO
     ========================================================= */

  function buildHistoryItem(item) {

    const card =
      createElement('article');

    card.style.cssText = `
      border: 1px solid #64748b44;
      border-radius: 10px;
      padding: 14px;
      margin-bottom: 12px;
    `;

    const title = createElement(
      'strong',
      getStatusLabel(item.old_status) +
      ' → ' +
      getStatusLabel(item.new_status)
    );

    const date = createElement(
      'p',
      formatDateTime(item.created_at)
    );

    date.style.cssText = `
      font-size: 12px;
      opacity: .7;
      margin: 6px 0;
    `;

    const actor = createElement(
      'p',
      'Responsável: ' +
      (item.actor_name || 'Não informado')
    );

    actor.style.margin = '8px 0';

    card.append(
      title,
      date,
      actor
    );

    if (item.reason) {

      const reason = createElement(
        'p',
        'Motivo: ' + item.reason
      );

      reason.style.whiteSpace = 'pre-wrap';
      reason.style.overflowWrap = 'anywhere';

      card.appendChild(reason);

    }

    if (item.block_until) {

      card.appendChild(
        createElement(
          'p',
          'Suspenso até: ' +
          formatDateTime(item.block_until)
        )
      );

    }

    if (
      item.vacation_start &&
      item.vacation_end
    ) {

      card.appendChild(
        createElement(
          'p',
          'Férias: ' +
          formatCalendarDate(
            item.vacation_start
          ) +
          ' a ' +
          formatCalendarDate(
            item.vacation_end
          )
        )
      );

    }

    return card;

  }

  /* =========================================================
     16. FORMATAÇÃO DE DATAS
     ========================================================= */

  function formatCalendarDate(value) {

    if (!value) return '—';

    const parts =
      String(value).split('-');

    if (parts.length !== 3) {
      return String(value);
    }

    return (
      parts[2] + '/' +
      parts[1] + '/' +
      parts[0]
    );

  }

  function formatDateTime(value) {

    if (!value) return '—';

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
      return '—';
    }

    return new Intl.DateTimeFormat(
      'pt-BR',
      {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Sao_Paulo'
      }
    ).format(date);

  }

  /* =========================================================
     17. NOTIFICAÇÕES
     ========================================================= */

  function notifySuccess(message) {

    window.alert(message);

  }

  function notifyError(error) {

    console.error(
      '[LUMEN]',
      error
    );

    window.alert(
      error?.message ||
      'Não foi possível concluir a operação.'
    );

  }

  /* =========================================================
     18. INDICADORES
     ========================================================= */

  function recomputeStats() {

    let active = 0;
    let inactive = 0;

    state.members.forEach(function (member) {

      if (member.can_access === true) {

        active += 1;

      } else {

        inactive += 1;

      }

    });

    setText(
      'stat-total',
      String(state.members.length)
    );

    setText(
      'stat-active',
      String(active)
    );

    setText(
      'stat-inactive',
      String(inactive)
    );

  }

  /* =========================================================
     19. CONTAGEM
     ========================================================= */

  function updateCountLabel() {

    const label =
      document.getElementById('users-count');

    if (!label) return;

    const total =
      state.members.length;

    label.textContent =
      total === 0
        ? 'Nenhum usuário'
        : total === 1
          ? '1 usuário'
          : total + ' usuários';

  }

  /* =========================================================
     20. ESTADO DE CARREGAMENTO
     ========================================================= */

  function showLoading(isLoading) {

    const loading =
      document.getElementById('users-loading');

    const wrap =
      document.getElementById('users-table-wrap');

    const empty =
      document.getElementById('users-empty');

    if (loading) {
      loading.hidden = !isLoading;
    }

    if (isLoading) {

      if (wrap) wrap.hidden = true;

      if (empty) empty.hidden = true;

    }

  }

  /* =========================================================
     21. ESTADO VAZIO OU ERRO
     ========================================================= */

  function showEmptyState(title, text) {

    const empty =
      document.getElementById('users-empty');

    const titleEl =
      document.getElementById('users-empty-title');

    const textEl =
      document.getElementById('users-empty-text');

    const wrap =
      document.getElementById('users-table-wrap');

    if (wrap) wrap.hidden = true;

    if (!empty) return;

    if (titleEl) {
      titleEl.textContent = title;
    }

    if (textEl) {
      textEl.textContent = text;
    }

    empty.hidden = false;

  }

  function hideEmptyState() {

    const empty =
      document.getElementById('users-empty');

    if (empty) {
      empty.hidden = true;
    }

  }

  /* =========================================================
     22. PROTEÇÃO INICIAL
     ========================================================= */

  function initialize() {

    updateAdministrativeButtons();

  }

  if (document.readyState === 'loading') {

    document.addEventListener(
      'DOMContentLoaded',
      initialize,
      { once: true }
    );

  } else {

    initialize();

  }

  document.addEventListener(
    'perms:reset',
    function () {

      editContext = null;

      closeActiveDialog();

      clearMembers();

      updateAdministrativeButtons();

    }
  );

  document.addEventListener(
    'perms:error',
    function () {

      editContext = null;

      closeActiveDialog();

      clearMembers();

      updateAdministrativeButtons();

    }
  );

  /* =========================================================
     23. EXPORTAR MÓDULO
     ========================================================= */

  Gestao.members = {

    load: load,

    render: render,

    refresh: load

  };

})();