/* =========================================================
   DEV HUB · Gestão · listagem de usuários
   ========================================================= */
(function () {
  'use strict';
  const Gestao = window.Gestao;
  const state = Gestao.state;
  const { setText, createCell, formatDate, roleLabel } = Gestao.utils;
  const sb = window.devHubSupabase || window.db;

  async function load() {
    if (state.loading) return;
    state.loading = true;
    showLoading(true);

    try {
      const user = window.Auth.getStoredUser();
      if (!user || !user.organization_id) throw new Error('Empresa não identificada.');
      const orgId = user.organization_id;

      // 1. Busca os membros APENAS da empresa atual
      const { data: membersData, error: membersError } = await sb
        .from('organization_members')
        .select('id, user_id, organization_id, role, role_slug, active, name, email, created_at')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: true });

      if (membersError) throw membersError;

      let rows = membersData || [];
      
      // 2. Deduplicação de segurança (se o banco tiver registros repetidos, mantém apenas 1 por user_id)
      const uniqueRows = [];
      const seenUsers = new Set();
      rows.forEach(m => {
        if (!seenUsers.has(m.user_id)) {
          seenUsers.add(m.user_id);
          uniqueRows.push(m);
        }
      });

      // 3. Coleta os IDs para buscar o login_code no profiles
      const userIds = uniqueRows.map(r => r.user_id).filter(Boolean);
      let loginMap = {};

      if (userIds.length > 0) {
        const { data: profilesData } = await sb
          .from('profiles')
          .select('id, login_code')
          .in('id', userIds);

        if (profilesData) {
          loginMap = profilesData.reduce((acc, p) => {
            acc[p.id] = p.login_code || '';
            return acc;
          }, {});
        }
      }

      // 4. Mescla os dados
      state.members = uniqueRows.map(m => ({
        ...m,
        login_code: loginMap[m.user_id] || ''
      }));

      render();
      recomputeStats();
      updateCountLabel();
    } catch (error) {
      console.error('[DEV HUB] Falha ao carregar usuários:', error);
      state.members = [];
      showEmptyState('Não foi possível carregar os usuários.', 'Tente novamente.');
      updateCountLabel();
    } finally {
      state.loading = false;
      showLoading(false);
    }
  }

  function render() {
    const tbody = document.getElementById('users-body');
    const wrap  = document.getElementById('users-table-wrap');
    if (!tbody || !wrap) return;

    if (state.members.length === 0) {
      wrap.hidden = true;
      showEmptyState('Nenhum usuário cadastrado ainda.', 'Use o botão acima para adicionar.');
      return;
    }

    hideEmptyState();
    wrap.hidden = false;
    tbody.innerHTML = '';

    const fragment = document.createDocumentFragment();
    state.members.forEach(m => fragment.appendChild(buildRow(m)));
    tbody.appendChild(fragment);
  }

  function buildRow(member) {
    const isSelf = member.user_id === state.currentUserId;
    const baseRole = String(member.role || '').toLowerCase();
    const isActive = member.active !== false;
    const loginCode = member.login_code || '';

    const row = document.createElement('tr');
    row.dataset.id = member.id;

    // Nome
    const nameCell = document.createElement('td');
    nameCell.className = 'cell-user';
    nameCell.innerHTML = `<span>${member.name || '—'}</span>${isSelf ? '<small>Você</small>' : ''}`;
    row.appendChild(nameCell);

    // E-mail
    row.appendChild(createCell(member.email || '—', 'cell--muted'));

    // Login
    const loginCell = document.createElement('td');
    if (loginCode) {
      loginCell.innerHTML = `<span class="badge badge--muted" style="font-family:monospace; font-size:13px; font-weight:700;">${loginCode}</span>`;
    } else {
      loginCell.innerHTML = `<span class="badge badge--danger" style="font-size:11px;">Pendente</span>`;
    }
    row.appendChild(loginCell);

    // Perfil
    const roleCell = document.createElement('td');
    roleCell.innerHTML = `<span class="role-tag">${displayRoleLabel(member)}</span>`;
    row.appendChild(roleCell);

    // Status
    const statusCell = document.createElement('td');
    statusCell.innerHTML = `<span class="badge ${isActive ? 'badge--success' : 'badge--danger'}">${isActive ? 'Ativo' : 'Inativo'}</span>`;
    row.appendChild(statusCell);

    // Data
    row.appendChild(createCell(formatDate(member.created_at), 'cell--muted'));

    // Ações (Agora mostra botões mesmo para o próprio usuário, mas com restrições)
    row.appendChild(buildActionsCell(member, { isSelf, isActive }));
    return row;
  }

  function displayRoleLabel(member) {
    const slug = String(member.role_slug || member.role || '').toLowerCase();
    if (slug) {
      const rt = (state.roleTypes || []).find(r => String(r.slug || '').toLowerCase() === slug);
      if (rt) return rt.label;
    }
    return roleLabel(String(member.role || '').toLowerCase());
  }

  function buildActionsCell(member, meta) {
    const cell = document.createElement('td');
    cell.className = 'cell--num';

    const wrap = document.createElement('div');
    wrap.className = 'row-actions';

    // BOTÃO EDITAR (Sempre aparece, até para o próprio usuário)
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'row-action';
    editBtn.title = 'Editar Usuário';
    editBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
    editBtn.addEventListener('click', () => Gestao.userModal.open(member));
    wrap.appendChild(editBtn);

    // BOTÃO ATIVAR/DESATIVAR (Só aparece se NÃO for o próprio usuário)
    if (!meta.isSelf) {
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'row-action';
      toggleBtn.title = meta.isActive ? 'Desativar' : 'Ativar';
      toggleBtn.innerHTML = meta.isActive
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M18.36 6.64A9 9 0 1 1 5.64 6.64"/><path d="M12 2v10"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 6 9 17l-5-5"/></svg>';
      toggleBtn.addEventListener('click', () => Gestao.confirmModal.confirmAction('toggle', member));
      wrap.appendChild(toggleBtn);
    }

    // BOTÃO EXCLUIR (Só aparece se NÃO for o próprio usuário)
    if (!meta.isSelf) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'row-action row-action--danger';
      delBtn.title = 'Excluir Acesso';
      delBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
      delBtn.addEventListener('click', () => Gestao.confirmModal.confirmAction('delete', member));
      wrap.appendChild(delBtn);
    }

    cell.appendChild(wrap);
    return cell;
  }

  function recomputeStats() {
    let active = 0, inactive = 0;
    state.members.forEach(m => {
      if (m.active === false) inactive += 1;
      else active += 1;
    });
    setText('stat-total', String(state.members.length));
    setText('stat-active', String(active));
    setText('stat-inactive', String(inactive));
  }

  function updateCountLabel() {
    const label = document.getElementById('users-count');
    if (!label) return;
    const total = state.members.length;
    label.textContent = total === 0 ? 'Nenhum usuário' : (total === 1 ? '1 usuário' : total + ' usuários');
  }

  function showLoading(isLoading) {
    const loading = document.getElementById('users-loading');
    const wrap    = document.getElementById('users-table-wrap');
    const empty   = document.getElementById('users-empty');
    if (!loading) return;
    loading.hidden = !isLoading;
    if (isLoading) { if (wrap) wrap.hidden = true; if (empty) empty.hidden = true; }
  }

  function showEmptyState(title, text) {
    const empty = document.getElementById('users-empty');
    const titleEl = document.getElementById('users-empty-title');
    const textEl = document.getElementById('users-empty-text');
    if (!empty) return;
    if (titleEl) titleEl.textContent = title;
    if (textEl) textEl.textContent = text;
    empty.hidden = false;
  }

  function hideEmptyState() {
    const empty = document.getElementById('users-empty');
    if (empty) empty.hidden = true;
  }

  Gestao.members = { load };
})();