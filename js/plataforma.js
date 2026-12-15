/* =========================================================
   LUMEN · Plataforma · Empresas + Usuários por Empresa
   ========================================================= */
(function () {
  'use strict';

  const state = {
    orgs: [],
    filtered: [],
    search: ''
  };

  const $ = (sel) => document.querySelector(sel);

  const fmtDate = (iso) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('pt-BR');
  };

  const escapeHTML = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

  let currentCompanyId = null;
  let currentCompany = null;
  let currentCompanyUsers = [];

  /* =========================================================
     MODAL DE CONFIRMAÇÃO ELEGANTE
     ========================================================= */
  function openConfirmModal({
    title = 'Confirmar ação?',
    message = 'Tem certeza que deseja continuar?',
    alert = '',
    confirmLabel = 'Confirmar',
    variant = 'danger'
  } = {}) {
    return new Promise((resolve) => {
      const modal = document.getElementById('confirm-modal');
      if (!modal) {
        resolve(window.confirm(message + (alert ? '\n\n' + alert : '')));
        return;
      }

      const titleEl    = document.getElementById('confirm-title');
      const textEl     = document.getElementById('confirm-text');
      const alertEl    = document.getElementById('confirm-alert');
      const alertText  = document.getElementById('confirm-alert-text');
      const confirmBtn = document.getElementById('confirm-action-btn');
      const labelEl    = document.getElementById('confirm-action-label');

      modal.dataset.variant = variant;
      if (titleEl) titleEl.textContent = title;
      if (textEl) textEl.textContent = message;

      if (alert && alertEl && alertText) {
        alertText.textContent = alert;
        alertEl.hidden = false;
      } else if (alertEl && alertText) {
        alertText.textContent = '';
        alertEl.hidden = true;
      }

      if (labelEl) labelEl.textContent = confirmLabel;

      const closeEls = Array.from(modal.querySelectorAll('[data-close-confirm]'));

      const cleanup = () => {
        modal.hidden = true;
        document.removeEventListener('keydown', onKey);
        if (confirmBtn) confirmBtn.removeEventListener('click', onConfirm);
        closeEls.forEach((el) => el.removeEventListener('click', onCancel));
      };

      const onConfirm = () => { cleanup(); resolve(true); };
      const onCancel  = () => { cleanup(); resolve(false); };
      const onKey     = (e) => { if (e.key === 'Escape') onCancel(); };

      if (confirmBtn) confirmBtn.addEventListener('click', onConfirm);
      closeEls.forEach((el) => el.addEventListener('click', onCancel));
      document.addEventListener('keydown', onKey);

      modal.hidden = false;
      if (confirmBtn) confirmBtn.focus();
    });
  }

  /* =========================================================
     CARREGAR EMPRESAS
     ========================================================= */
  async function loadOrgs() {
    showLoading(true);
    try {
      const { data, error } = await window.db
        .from('organizations')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      state.orgs = data || [];
      applyFilter();
      await updateStats();
    } catch (err) {
      console.error('[Plataforma] Erro ao carregar empresas:', err);
      showEmptyState('Não foi possível carregar as empresas.', 'Tente novamente.');
    } finally {
      showLoading(false);
    }
  }

  function applyFilter() {
    const q = state.search.toLowerCase().trim();
    if (!q) {
      state.filtered = state.orgs.slice();
    } else {
      state.filtered = state.orgs.filter(o =>
        (o.name || '').toLowerCase().includes(q) ||
        (o.code || '').toLowerCase().includes(q)
      );
    }
    renderTable();
  }

  async function updateStats() {
    const total = state.orgs.length;
    const active = state.orgs.filter(o => o.active !== false).length;
    const inactive = total - active;

    const elTotal = $('#stat-total-orgs');
    const elActive = $('#stat-active-orgs');
    const elInactive = $('#stat-inactive-orgs');
    const elCount = $('#orgs-count');

    if (elTotal) elTotal.textContent = total;
    if (elActive) elActive.textContent = active;
    if (elInactive) elInactive.textContent = inactive;
    if (elCount) elCount.textContent = total === 1 ? '1 empresa' : total + ' empresas';

    try {
      // Conta usuários únicos com pelo menos um vínculo ativo (via view agrupada)
      const { count, error } = await window.db
        .from('v_users_grouped')
        .select('*', { count: 'exact', head: true });

      if (error) throw error;

      const elUsers = $('#stat-total-users');
      if (elUsers) elUsers.textContent = count ?? '—';
    } catch (e) {
      console.warn('[Plataforma] Falha ao contar usuários:', e);
      const elUsers = $('#stat-total-users');
      if (elUsers) elUsers.textContent = '—';
    }
  }

  function renderTable() {
    const tbody = $('#orgs-body');
    const wrap = $('#orgs-table-wrap');
    const empty = $('#orgs-empty');

    if (!tbody) return;

    if (state.filtered.length === 0) {
      if (wrap) wrap.hidden = true;
      if (empty) {
        empty.hidden = false;
        const titleEl = $('#orgs-empty-title');
        const textEl = $('#orgs-empty-text');
        if (state.orgs.length === 0) {
          if (titleEl) titleEl.textContent = 'Nenhuma empresa cadastrada.';
          if (textEl) textEl.textContent = 'Use o botão acima para criar a primeira empresa.';
        } else {
          if (titleEl) titleEl.textContent = 'Nenhuma empresa encontrada.';
          if (textEl) textEl.textContent = 'Ajuste a busca.';
        }
      }
      return;
    }

    if (empty) empty.hidden = true;
    if (wrap) wrap.hidden = false;

    tbody.innerHTML = state.filtered.map(org => {
      const isActive = org.active !== false;
      return `
        <tr>
          <td>
            <button type="button" class="company-name-link" onclick="abrirDetalhes('${org.id}')" title="Abrir detalhes e gerenciar usuários">
              ${escapeHTML(org.name)}
            </button>
          </td>
          <td><span class="badge badge--muted" style="font-family:monospace;">${escapeHTML(org.code || '—')}</span></td>
          <td><span class="badge ${isActive ? 'badge--success' : 'badge--danger'}">${isActive ? 'Ativa' : 'Inativa'}</span></td>
          <td>${fmtDate(org.created_at)}</td>
          <td class="cell--num">
            <div class="row-actions">
              <button class="row-action" title="Ver Detalhes" onclick="abrirDetalhes('${org.id}')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
              <button class="row-action" title="${isActive ? 'Desativar' : 'Ativar'}" onclick="toggleEmpresa('${org.id}', ${isActive})">
                ${isActive
                  ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18.36 6.64A9 9 0 1 1 5.64 6.64"/><path d="M12 2v10"/></svg>'
                  : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>'
                }
              </button>
              <button class="row-action row-action--danger" title="Excluir Empresa" onclick="excluirEmpresa('${org.id}')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function showLoading(isLoading) {
    const loading = $('#orgs-loading');
    const wrap = $('#orgs-table-wrap');
    const empty = $('#orgs-empty');
    if (!loading) return;

    loading.hidden = !isLoading;
    if (isLoading) {
      if (wrap) wrap.hidden = true;
      if (empty) empty.hidden = true;
    }
  }

  function showEmptyState(title, text) {
    const empty = $('#orgs-empty');
    const tEl = $('#orgs-empty-title');
    const xEl = $('#orgs-empty-text');
    if (!empty) return;
    if (tEl) tEl.textContent = title;
    if (xEl) xEl.textContent = text;
    empty.hidden = false;
  }

  /* =========================================================
     DETALHES DA EMPRESA + USUÁRIOS DA EMPRESA
     ========================================================= */
  window.abrirDetalhes = async function(orgId) {
    const modal = document.getElementById('company-details-modal');
    if (!modal) return;

    currentCompanyId = orgId;
    currentCompany = null;
    currentCompanyUsers = [];
    modal.hidden = false;

    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setText('cd-name', 'Carregando...');
    setText('cd-code', '...');
    setText('cd-cnpj', '—');
    setText('cd-created-at', '—');
    setText('cd-total-users', '0');
    setText('cd-total-products', '0');
    setText('cd-total-sales', '0');

    renderCompanyUsersLoading(true);

    try {
      const { data: org, error: orgErr } = await window.db
        .from('organizations')
        .select('*')
        .eq('id', orgId)
        .single();

      if (orgErr) throw orgErr;

      if (org) {
        currentCompany = org;
        setText('cd-name', org.name);
        setText('cd-code', org.code || 'Sem código');
        setText('cd-cnpj', org.cnpj || 'Não informado');
        setText('cd-created-at', new Date(org.created_at).toLocaleDateString('pt-BR'));
      }

      // Contagem de usuários da empresa (via vínculos)
      const { count: userCount } = await window.db
        .from('organization_members')
        .select('*', { count: 'exact', head: true })
        .eq('organization_id', orgId);
      setText('cd-total-users', userCount || 0);

      // Contagem de produtos
      const { count: prodCount } = await window.db
        .from('products')
        .select('*', { count: 'exact', head: true })
        .eq('organization_id', orgId);
      setText('cd-total-products', prodCount || 0);

      // Vendas do mês
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);
      const { count: salesCount } = await window.db
        .from('sales')
        .select('*', { count: 'exact', head: true })
        .eq('organization_id', orgId)
        .gte('created_at', startOfMonth.toISOString());
      setText('cd-total-sales', salesCount || 0);

      await loadCompanyUsers(orgId);

    } catch (err) {
      console.error('Erro ao carregar detalhes:', err);
      renderCompanyUsersLoading(false);
    }
  };

  async function loadCompanyUsers(orgId) {
    renderCompanyUsersLoading(true);
    try {
      // 1) Busca os vínculos (memberships) da empresa
      const { data: members, error: memErr } = await window.db
        .from('organization_members')
        .select('*')
        .eq('organization_id', orgId);
      if (memErr) throw memErr;

      if (!members || members.length === 0) {
        currentCompanyUsers = [];
        renderCompanyUsers();
        return;
      }

      // 2) Busca os perfis dos usuários vinculados
      const userIds = [...new Set(members.map(m => m.user_id).filter(Boolean))];
      const { data: profiles, error: profErr } = await window.db
        .from('profiles')
        .select('id, name, email, login_code, role')
        .in('id', userIds);
      if (profErr) throw profErr;

      const profileMap = {};
      (profiles || []).forEach(p => { profileMap[p.id] = p; });

      // 3) Combina membership + profile (role vem do vínculo)
      currentCompanyUsers = members
        .map(m => {
          const p = profileMap[m.user_id] || {};
          return {
            id: p.id || m.user_id,
            user_id: m.user_id,
            member_id: m.id,
            name: p.name || '',
            email: p.email || '',
            login_code: p.login_code || '',
            role: m.role || p.role || 'user',
            organization_id: orgId,
            status: m.status || (m.active === false ? 'inactive' : 'active')
          };
        })
        .filter(u => u.id)
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

      renderCompanyUsers();
    } catch (err) {
      console.error('Erro ao carregar usuários da empresa:', err);
      renderCompanyUsersLoading(false);
      const empty = document.getElementById('cd-users-empty');
      if (empty) {
        empty.hidden = false;
        empty.textContent = 'Não foi possível carregar os usuários: ' + (err.message || err);
      }
    }
  }

  function renderCompanyUsersLoading(isLoading) {
    const loading = document.getElementById('cd-users-loading');
    const empty = document.getElementById('cd-users-empty');
    const wrap = document.getElementById('cd-users-table-wrap');
    const countEl = document.getElementById('cd-users-count');

    if (loading) loading.hidden = !isLoading;
    if (isLoading) {
      if (empty) empty.hidden = true;
      if (wrap) wrap.hidden = true;
      if (countEl) countEl.textContent = 'Carregando usuários…';
    }
  }

  function renderCompanyUsers() {
    const loading = document.getElementById('cd-users-loading');
    const empty = document.getElementById('cd-users-empty');
    const wrap = document.getElementById('cd-users-table-wrap');
    const tbody = document.getElementById('cd-users-body');
    const countEl = document.getElementById('cd-users-count');

    if (loading) loading.hidden = true;

    const total = currentCompanyUsers.length;
    if (countEl) {
      countEl.textContent = total === 0
        ? 'Nenhum usuário vinculado'
        : (total === 1 ? '1 usuário vinculado' : `${total} usuários vinculados`);
    }

    if (total === 0) {
      if (empty) {
        empty.hidden = false;
        empty.textContent = 'Nenhum usuário vinculado a esta empresa ainda.';
      }
      if (wrap) wrap.hidden = true;
      if (tbody) tbody.innerHTML = '';
      return;
    }

    if (empty) empty.hidden = true;
    if (wrap) wrap.hidden = false;

    if (tbody) {
      tbody.innerHTML = currentCompanyUsers.map(u => {
        const roleLabel = (window.Auth && typeof Auth.roleLabel === 'function')
          ? Auth.roleLabel(u.role)
          : (u.role || 'user');

        return `
          <tr>
            <td>
              <div class="cd-user-cell">
                <span class="cd-user-name">${escapeHTML(u.name || 'Sem nome')}</span>
                <span class="cd-user-email">${escapeHTML(u.email || '—')}</span>
              </div>
            </td>
            <td><span class="badge badge--muted" style="font-family:monospace;">${escapeHTML(u.login_code || '—')}</span></td>
            <td><span class="badge badge--muted">${escapeHTML(roleLabel)}</span></td>
            <td class="cell--num">
              <div class="row-actions">
                <button class="row-action" title="Editar usuário" onclick="editarUsuarioEmpresa('${u.id}')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                </button>
                <button class="row-action row-action--danger" title="Remover vínculo com a empresa" onclick="removerUsuarioEmpresa('${u.id}')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }
  }

  /* =========================================================
     MODAL NOVO / EDITAR USUÁRIO DA EMPRESA
     ========================================================= */
  function openOrgUserModal({ user = null } = {}) {
    const modal = document.getElementById('org-user-modal');
    if (!modal || !currentCompany) return;

    const form = document.getElementById('org-user-form');
    if (form) form.reset();

    const titleEl = document.getElementById('org-user-modal-title');
    const orgEl = document.getElementById('org-user-modal-org');
    const idEl = document.getElementById('ou-id');
    const orgIdEl = document.getElementById('ou-org-id');
    const nameEl = document.getElementById('ou-name');
    const emailEl = document.getElementById('ou-email');
    const loginEl = document.getElementById('ou-login');
    const pinEl = document.getElementById('ou-pin');
    const pinHint = document.getElementById('ou-pin-hint');
    const roleEl = document.getElementById('ou-role');
    const feedback = document.getElementById('ou-feedback');

    if (feedback) feedback.hidden = true;

    if (orgEl) {
      orgEl.textContent = `${currentCompany.name || ''} (${currentCompany.code || ''})`;
    }

    if (user) {
      if (titleEl) titleEl.textContent = 'Editar usuário';
      if (idEl) idEl.value = user.id || '';
      if (nameEl) nameEl.value = user.name || '';
      if (emailEl) emailEl.value = user.email || '';
      if (loginEl) loginEl.value = user.login_code || '';
      if (roleEl) roleEl.value = String(user.role || 'user').toLowerCase();
      if (pinEl) {
        pinEl.value = '';
        pinEl.required = false;
        pinEl.placeholder = 'Deixe em branco para manter';
      }
      if (pinHint) pinHint.textContent = '(opcional)';
    } else {
      if (titleEl) titleEl.textContent = 'Novo usuário';
      if (idEl) idEl.value = '';
      if (roleEl) roleEl.value = 'user';
      if (pinEl) {
        pinEl.required = true;
        pinEl.placeholder = '••••••';
      }
      if (pinHint) pinHint.textContent = '*';
    }

    if (orgIdEl) orgIdEl.value = currentCompany.id;

    modal.hidden = false;
    if (nameEl) nameEl.focus();
  }

  window.editarUsuarioEmpresa = function(userId) {
    const user = currentCompanyUsers.find(u => u.id === userId);
    if (!user) return;
    openOrgUserModal({ user });
  };

  window.removerUsuarioEmpresa = async function(userId) {
    const user = currentCompanyUsers.find(u => u.id === userId || u.user_id === userId);
    const userName = user ? (user.name || user.email || 'selecionado') : 'selecionado';

    const ok = await openConfirmModal({
      title: 'Remover usuário da empresa?',
      message: `O usuário "${userName}" deixará de ter acesso à empresa "${currentCompany ? currentCompany.name : ''}".`,
      alert: 'O vínculo com esta empresa será removido. Se o usuário tiver outras empresas, continuará com acesso a elas.',
      confirmLabel: 'Remover vínculo',
      variant: 'warning'
    });

    if (!ok) return;

    try {
      let removed = false;
      const memberId = user?.member_id;

      if (memberId) {
        const rpcRes = await window.db.rpc('platform_remove_user_org', { p_member_id: memberId });
        if (!rpcRes.error) removed = true;
      }

      if (!removed) {
        const delRes = await window.db
          .from('organization_members')
          .delete()
          .eq('organization_id', currentCompanyId)
          .eq('user_id', user?.user_id || userId);
        if (delRes.error) throw delRes.error;
      }

      if (window.DH && DH.toast) DH.toast('Usuário desvinculado da empresa.', 'success');

      const { count: userCount } = await window.db
        .from('organization_members')
        .select('*', { count: 'exact', head: true })
        .eq('organization_id', currentCompanyId);
      const el = document.getElementById('cd-total-users');
      if (el) el.textContent = userCount || 0;

      await loadCompanyUsers(currentCompanyId);
      await updateStats();
    } catch (err) {
      console.error('Erro ao remover usuário:', err);
      alert('Erro ao remover usuário: ' + (err.message || err));
    }
  };

  function setupOrgUserForm() {
    const form = document.getElementById('org-user-form');
    if (!form) return;

    const loginEl = document.getElementById('ou-login');
    const pinEl = document.getElementById('ou-pin');

    if (loginEl) {
      loginEl.addEventListener('input', function () {
        this.value = this.value.replace(/\D/g, '').slice(0, 5);
      });
    }
    if (pinEl) {
      pinEl.addEventListener('input', function () {
        this.value = this.value.replace(/\D/g, '').slice(0, 6);
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const btn = document.getElementById('ou-save-btn');
      const feedback = document.getElementById('ou-feedback');

      const userId = (document.getElementById('ou-id')?.value || '').trim() || null;
      const orgId = (document.getElementById('ou-org-id')?.value || currentCompanyId || '').trim();
      const name = (document.getElementById('ou-name')?.value || '').trim();
      const email = (document.getElementById('ou-email')?.value || '').trim().toLowerCase();
      const loginCode = (document.getElementById('ou-login')?.value || '').trim();
      const pin = (document.getElementById('ou-pin')?.value || '').trim();
      const role = (document.getElementById('ou-role')?.value || 'user').trim();

      const showErr = (msg) => {
        if (feedback) {
          feedback.textContent = msg;
          feedback.hidden = false;
        } else {
          alert(msg);
        }
      };

      if (!orgId) return showErr('Empresa não identificada.');
      if (!name) return showErr('Informe o nome completo.');
      if (!email) return showErr('Informe o e-mail.');
      if (loginCode.length !== 5) return showErr('O login deve ter exatamente 5 dígitos.');
      if (!userId && pin.length !== 6) return showErr('A senha PIN deve ter 6 dígitos para novo usuário.');
      if (pin && pin.length !== 6) return showErr('A senha PIN deve ter 6 dígitos ou ficar em branco.');

      if (btn) btn.disabled = true;

      try {
        const { error } = await window.db.rpc('platform_upsert_org_user', {
          p_user_id: userId,
          p_org_id: orgId,
          p_name: name,
          p_email: email,
          p_login_code: loginCode,
          p_pin: pin || null,
          p_role: role
        });

        if (error) throw error;

        const modal = document.getElementById('org-user-modal');
        if (modal) modal.hidden = true;

        if (window.DH && DH.toast) {
          DH.toast(userId ? 'Usuário atualizado com sucesso.' : 'Usuário cadastrado na empresa.', 'success');
        }

        const { count: userCount } = await window.db
          .from('organization_members')
          .select('*', { count: 'exact', head: true })
          .eq('organization_id', orgId);
        const el = document.getElementById('cd-total-users');
        if (el) el.textContent = userCount || 0;

        await loadCompanyUsers(orgId);
        await updateStats();
      } catch (err) {
        console.error('Erro ao salvar usuário:', err);
        showErr('Erro: ' + (err.message || err));
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  /* =========================================================
     AÇÕES DA EMPRESA
     ========================================================= */
  window.toggleEmpresa = async function(orgId, currentStatus) {
    const action = currentStatus ? 'desativar' : 'ativar';

    const ok = await openConfirmModal({
      title: currentStatus ? 'Desativar empresa?' : 'Ativar empresa?',
      message: `Tem certeza que deseja ${action} esta empresa?`,
      confirmLabel: currentStatus ? 'Desativar empresa' : 'Ativar empresa',
      variant: 'warning'
    });

    if (!ok) return;

    try {
      const { error } = await window.db
        .from('organizations')
        .update({ active: !currentStatus })
        .eq('id', orgId);

      if (error) throw error;

      if (window.DH && DH.toast) DH.toast(`Empresa ${action}da com sucesso!`, 'success');
      loadOrgs();
    } catch (err) {
      console.error('Erro ao alterar status:', err);
      alert('Erro ao alterar status da empresa: ' + (err.message || err));
    }
  };

  window.excluirEmpresa = async function(orgId) {
    const found = state.orgs.find(o => o.id === orgId);
    const orgName = found ? found.name : 'desconhecida';

    const ok = await openConfirmModal({
      title: 'Excluir empresa?',
      message: `Você está prestes a excluir permanentemente a empresa "${orgName}".`,
      alert: 'Todos os usuários, produtos, vendas e dados vinculados a ela serão apagados do banco de dados. Esta ação não pode ser desfeita.',
      confirmLabel: 'Excluir definitivamente',
      variant: 'danger'
    });

    if (!ok) return;

    try {
      const { error } = await window.db
        .from('organizations')
        .delete()
        .eq('id', orgId);

      if (error) throw error;

      // Se a empresa excluída era a que estava aberta nos detalhes, fecha o modal
      if (currentCompanyId === orgId) {
        const modal = document.getElementById('company-details-modal');
        if (modal) modal.hidden = true;
        currentCompanyId = null;
        currentCompany = null;
        currentCompanyUsers = [];
      }

      if (window.DH && DH.toast) DH.toast('Empresa excluída com sucesso.', 'success');
      loadOrgs();
    } catch (err) {
      console.error('Erro ao excluir:', err);
      alert('Erro ao excluir empresa: ' + (err.message || err));
    }
  };

  window.entrarComoAdmin = async function() {
    if (!currentCompanyId || !currentCompany) return;

    const btn = document.querySelector('#company-details-modal .btn--primary');
    const originalText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Entrando...'; }

    try {
      const stored = (window.Auth && Auth.getStoredUser()) || {};
      const isPlatformAdmin = Boolean(stored.is_platform_admin) ||
        (window.Auth && typeof Auth.isPlatformAdmin === 'function' && Auth.isPlatformAdmin());

      if (!isPlatformAdmin) {
        const { data: members, error } = await window.db
          .from('organization_members')
          .select('user_id, role')
          .eq('organization_id', currentCompanyId)
          .limit(50);

        if (error) throw error;

        const adminUser = (members || []).find(m =>
          ['admin', 'administrador', 'owner'].includes(String(m.role || '').toLowerCase())
        );

        if (!adminUser) {
          alert('Esta empresa não possui nenhum usuário com perfil "Administrador".');
          if (btn) { btn.disabled = false; btn.textContent = originalText; }
          return;
        }
      }

      if (!stored.user_id) throw new Error('Sessão sem usuário válido.');

      if (!sessionStorage.getItem('devhub_admin_original_context') && stored.organization_id) {
        sessionStorage.setItem('devhub_admin_original_context', JSON.stringify(stored));
      }

      const nextContext = {
        ...stored,
        user_id: stored.user_id,
        organization_id: currentCompany.id,
        organization_name: currentCompany.name || '',
        role: 'admin',
        role_slug: 'admin',
        is_platform_admin: isPlatformAdmin,
        impersonating: true,
        impersonated_from_org_id: stored.organization_id || null,
        impersonated_from_org_name: stored.organization_name || ''
      };

      if (window.Auth && typeof Auth._persistLocalContext === 'function') {
        if (typeof Auth._purgeLocalContext === 'function') Auth._purgeLocalContext();
        Auth._persistLocalContext(nextContext);
      } else {
        localStorage.removeItem('devhub_user');
        sessionStorage.removeItem('devhub_user');
        localStorage.setItem('devhub_user', JSON.stringify(nextContext));
        sessionStorage.setItem('devhub_user', JSON.stringify(nextContext));
      }

      window.location.href = 'welcome.html';
    } catch (err) {
      console.error('Erro ao entrar como admin:', err);
      alert('Erro ao entrar como admin: ' + (err.message || err));
      if (btn) { btn.disabled = false; btn.textContent = originalText; }
    }
  };

  /* =========================================================
     INIT
     ========================================================= */
  function setup() {
    const searchEl = $('#orgs-search');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        state.search = e.target.value;
        applyFilter();
      });
    }

    const newOrgBtn = $('#new-org-btn');
    if (newOrgBtn) {
      newOrgBtn.addEventListener('click', () => {
        const modal = $('#org-modal');
        if (modal) {
          modal.hidden = false;
          const form = $('#org-form');
          if (form) form.reset();
          const feedback = $('#org-form-feedback');
          if (feedback) feedback.hidden = true;
        }
      });
    }

    const orgForm = $('#org-form');
    if (orgForm) {
      orgForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = $('#org-save-btn');
        if (btn) btn.disabled = true;

        const name = $('#org-name').value.trim();
        const code = $('#org-code').value.trim().toUpperCase();
        const active = $('#org-active').value === 'true';

        if (!name || !code) {
          const feedback = $('#org-form-feedback');
          if (feedback) {
            feedback.textContent = 'Preencha todos os campos.';
            feedback.hidden = false;
          }
          if (btn) btn.disabled = false;
          return;
        }

        try {
          const { error } = await window.db.from('organizations').insert([{ name, code, active }]);
          if (error) throw error;

          const modal = $('#org-modal');
          if (modal) modal.hidden = true;
          if (window.DH && DH.toast) DH.toast('Empresa criada com sucesso!', 'success');
          loadOrgs();
        } catch (err) {
          console.error('Erro ao criar empresa:', err);
          const feedback = $('#org-form-feedback');
          if (feedback) {
            feedback.textContent = 'Erro: ' + (err.message || err);
            feedback.hidden = false;
          }
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    }

    const cdNewUserBtn = document.getElementById('cd-new-user-btn');
    if (cdNewUserBtn) {
      cdNewUserBtn.addEventListener('click', () => openOrgUserModal());
    }

    const cdOpenFullBtn = document.getElementById('cd-open-full-users-btn');
    if (cdOpenFullBtn) {
      cdOpenFullBtn.addEventListener('click', () => {
        if (!currentCompanyId) return;
        window.location.href = `plataforma-usuarios.html?org_id=${encodeURIComponent(currentCompanyId)}`;
      });
    }

    setupOrgUserForm();

    document.querySelectorAll('[data-close-modal]').forEach(el => {
      el.addEventListener('click', () => {
        document.querySelectorAll('.modal').forEach(m => {
          if (m.id !== 'confirm-modal') m.hidden = true;
        });
      });
    });

    loadOrgs();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }

})();