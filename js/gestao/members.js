/* =========================================================
   LUMEN · Gestão · Listagem de usuários
   Integração com a identidade global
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
  /* =========================================================
     1. CARREGAR USUÁRIOS PELO BACKEND
     ========================================================= */

  async function load() {

    if (state.loading) return;

    state.loading = true;

    showLoading(true);

    try {

      // O próprio banco valida a empresa e as permissões.
      const { data, error } = await sb.rpc(
        'lumen_list_users'
      );

      if (error) throw error;

      state.members = Array.isArray(data) ? data : [];

// Consultar autorização real para edição.
editContext = null;

const {
  data: contextData,
  error: contextError
} = await sb.rpc('lumen_get_access_context');

if (!contextError) {
  editContext = Array.isArray(contextData)
    ? contextData[0]
    : contextData;
}

render();


      recomputeStats();
      updateCountLabel();

    } catch (error) {

      console.error(
        '[LUMEN] Falha ao carregar usuários:',
        error
      );

      state.members = [];

      showEmptyState(
        'Não foi possível carregar os usuários.',
        error?.code === '42501'
          ? 'Você não possui autorização para esta consulta.'
          : 'Tente novamente.'
      );

      setText('stat-total', '—');
      setText('stat-active', '—');
      setText('stat-inactive', '—');
      setText('users-count', 'Consulta indisponível');

    } finally {

      state.loading = false;

      showLoading(false);

    }
  }

  /* =========================================================
     2. RENDERIZAR TABELA
     ========================================================= */

  function render() {

    const tbody = document.getElementById('users-body');

    const wrap = document.getElementById(
      'users-table-wrap'
    );

    if (!tbody || !wrap) return;

    // Remove a coluna antiga de e-mail.
    const emailHeader = Array.from(
      wrap.querySelectorAll('thead th')
    ).find(function (th) {

      return th.textContent.trim().toLowerCase()
        === 'e-mail';

    });

    if (emailHeader) emailHeader.remove();

    if (state.members.length === 0) {

      wrap.hidden = true;

      showEmptyState(
        'Nenhum usuário cadastrado.',
        'Não há usuários vinculados a esta empresa.'
      );

      return;
    }

    hideEmptyState();

    wrap.hidden = false;

    tbody.replaceChildren();

    const fragment = document.createDocumentFragment();

    state.members.forEach(function (member) {

      fragment.appendChild(buildRow(member));

    });

    tbody.appendChild(fragment);

  }

  /* =========================================================
     3. MONTAR LINHA DO USUÁRIO
     ========================================================= */

  function buildRow(member) {

    const isSelf =
      member.user_id === state.currentUserId;

    const status = String(
      member.status || 'active'
    ).toLowerCase();

    const isActive =
      member.active !== false &&
      status === 'active';

    const loginCode = member.login_code || '';

    const row = document.createElement('tr');

    row.dataset.id = member.id;

    // -----------------------------------------------------
    // Nome
    // -----------------------------------------------------

    const nameCell = document.createElement('td');

    nameCell.className = 'cell-user';

    const name = document.createElement('span');

    name.textContent =
      member.name || 'Usuário sem nome';

    nameCell.appendChild(name);

    if (isSelf) {

      const selfBadge = document.createElement('small');

      selfBadge.textContent = 'Você';

      nameCell.append(' ', selfBadge);

    }

    row.appendChild(nameCell);

    // -----------------------------------------------------
    // Login global
    // -----------------------------------------------------

    const loginCell = document.createElement('td');

    const loginBadge = document.createElement('span');

    loginBadge.className = loginCode
      ? 'badge badge--muted'
      : 'badge badge--danger';

    loginBadge.textContent =
      loginCode || 'Sem login';

    loginBadge.style.fontFamily = 'monospace';
    loginBadge.style.fontSize = '13px';
    loginBadge.style.fontWeight = '700';

    loginCell.appendChild(loginBadge);

    if (loginCode && member.login_enabled !== true) {

      const disabledLabel =
        document.createElement('small');

      disabledLabel.textContent = ' Não habilitado';

      loginCell.appendChild(disabledLabel);

    }

    row.appendChild(loginCell);

    // -----------------------------------------------------
    // Perfil
    // -----------------------------------------------------

    const roleCell = document.createElement('td');

    const roleTag = document.createElement('span');

    roleTag.className = 'role-tag';

    roleTag.textContent = displayRoleLabel(member);

    roleCell.appendChild(roleTag);

    row.appendChild(roleCell);

    // -----------------------------------------------------
    // Status do vínculo
    // -----------------------------------------------------

    const statusLabels = {
      active: 'Ativo',
      inactive: 'Inativo',
      suspended: 'Suspenso',
      banned: 'Bloqueado',
      vacation: 'Em férias'
    };

    const statusCell = document.createElement('td');

    const statusBadge = document.createElement('span');

    statusBadge.className = isActive
      ? 'badge badge--success'
      : 'badge badge--danger';

    statusBadge.textContent =
      member.active === false
        ? 'Inativo'
        : statusLabels[status] || 'Restrito';

    statusCell.appendChild(statusBadge);

    row.appendChild(statusCell);

    // -----------------------------------------------------
    // Data de cadastro
    // -----------------------------------------------------

    row.appendChild(
      createCell(
        formatDate(member.created_at),
        'cell--muted'
      )
    );

    // -----------------------------------------------------
    // Ações
    // -----------------------------------------------------

    row.appendChild(
      buildActionsCell(member, {
        isSelf,
        isActive
      })
    );

    return row;

  }

  /* =========================================================
     4. IDENTIFICAR NOME DO PERFIL
     ========================================================= */

  function displayRoleLabel(member) {

    const slug = String(
      member.role_slug || member.role || ''
    ).toLowerCase();

    const roleType = (state.roleTypes || []).find(
      function (item) {

        return String(
          item.slug || ''
        ).toLowerCase() === slug;

      }
    );

    if (roleType) {

      return roleType.label;

    }

    return roleLabel(
      String(member.role || '').toLowerCase()
    );

  }

  /* =========================================================
     5. BOTÕES DE AÇÕES
     Temporariamente desabilitados durante a migração.
     ========================================================= */

  function buildActionsCell(member, meta) {

    const cell = document.createElement('td');

    cell.className = 'cell--num';

    const wrap = document.createElement('div');

    wrap.className = 'row-actions';

    // Botão editar.

    const editBtn = document.createElement('button');

    editBtn.type = 'button';
    editBtn.className = 'row-action';
   
    // Apenas o administrador da plataforma pode editar.

const canEdit =
  editContext?.is_platform_admin === true &&
  editContext?.member_role === 'admin' &&
  editContext?.organization_id === member.organization_id;

editBtn.disabled = !canEdit;

editBtn.title = canEdit
  ? 'Editar usuário'
  : 'Você não possui autorização para editar';

editBtn.setAttribute('aria-label', 'Editar usuário');

editBtn.addEventListener('click', function () {

  if (!canEdit) return;

  Gestao.userModal.open(member);

});

    editBtn.innerHTML = `
      <svg viewBox="0 0 24 24"
           fill="none"
           stroke="currentColor"
           stroke-width="1.8">
        <path d="M12 20h9"/>
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>
      </svg>
    `;

    wrap.appendChild(editBtn);

    // Não permite desativar ou excluir o próprio usuário.

    if (!meta.isSelf) {

      const toggleBtn = document.createElement('button');

      toggleBtn.type = 'button';
      toggleBtn.className = 'row-action';
      toggleBtn.title = 'Alterar status — em atualização';
      toggleBtn.disabled = true;

      toggleBtn.innerHTML = meta.isActive
        ? `
          <svg viewBox="0 0 24 24"
               fill="none"
               stroke="currentColor"
               stroke-width="1.8">
            <path d="M18.36 6.64A9 9 0 1 1 5.64 6.64"/>
            <path d="M12 2v10"/>
          </svg>
        `
        : `
          <svg viewBox="0 0 24 24"
               fill="none"
               stroke="currentColor"
               stroke-width="1.8">
            <path d="M20 6 9 17l-5-5"/>
          </svg>
        `;

      wrap.appendChild(toggleBtn);

      const deleteBtn = document.createElement('button');

      deleteBtn.type = 'button';
      deleteBtn.className = 'row-action row-action--danger';
      deleteBtn.title = 'Excluir acesso — em atualização';
      deleteBtn.disabled = true;

      deleteBtn.innerHTML = `
        <svg viewBox="0 0 24 24"
             fill="none"
             stroke="currentColor"
             stroke-width="1.8">
          <path d="M3 6h18"/>
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
          <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>
        </svg>
      `;

      wrap.appendChild(deleteBtn);

    }

    cell.appendChild(wrap);

    return cell;

  }

  /* =========================================================
     6. ATUALIZAR INDICADORES
     ========================================================= */

  function recomputeStats() {

    let active = 0;
    let inactive = 0;

    state.members.forEach(function (member) {

      const status = String(
        member.status || 'active'
      ).toLowerCase();

      if (
        member.active === false ||
        status !== 'active'
      ) {

        inactive += 1;

      } else {

        active += 1;

      }

    });

    setText(
      'stat-total',
      String(state.members.length)
    );

    setText('stat-active', String(active));

    setText('stat-inactive', String(inactive));

  }

  /* =========================================================
     7. CONTAGEM DE USUÁRIOS
     ========================================================= */

  function updateCountLabel() {

    const label = document.getElementById('users-count');

    if (!label) return;

    const total = state.members.length;

    label.textContent = total === 0
      ? 'Nenhum usuário'
      : total === 1
        ? '1 usuário'
        : total + ' usuários';

  }

  /* =========================================================
     8. ESTADO DE CARREGAMENTO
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
     9. ESTADO VAZIO OU ERRO
     ========================================================= */

  function showEmptyState(title, text) {

    const empty =
      document.getElementById('users-empty');

    const titleEl =
      document.getElementById('users-empty-title');

    const textEl =
      document.getElementById('users-empty-text');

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
     10. PROTEÇÃO TEMPORÁRIA DOS MODAIS ANTIGOS
     ========================================================= */

  document.addEventListener(
    'DOMContentLoaded',
    function () {

      const buttons = [
        'new-user-btn',
        'role-types-open-btn'
      ];

      buttons.forEach(function (id) {

        const button = document.getElementById(id);

        if (button) {

          button.disabled = true;

          button.title = 'Em atualização';

        }

      });

    }
  );

  /* =========================================================
     11. EXPORTAR MÓDULO
     ========================================================= */

  Gestao.members = {
    load
  };

})();