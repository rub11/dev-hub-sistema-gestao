/* =========================================================
   DEV HUB · Gestão · user-modal.js (Fancy Toast + Erro Detalhado)
   ========================================================= */
(function () {
  'use strict';

  const Gestao = window.Gestao = window.Gestao || {};
  const sb = window.devHubSupabase || window.db;
  
  let editingUser = null;

  const modal = document.getElementById('user-modal');
  const form = document.getElementById('user-form');
  const titleEl = document.getElementById('user-modal-title');
  const nameInput = document.getElementById('user-form-name');
  const emailInput = document.getElementById('user-email');
  const loginInput = document.getElementById('user-login');
  const passwordInput = document.getElementById('user-password');
  const statusInput = document.getElementById('user-status');
  const pwdHint = document.getElementById('pwd-hint');
  const feedback = document.getElementById('user-form-feedback');
  const submitBtn = document.getElementById('user-save-btn');
  const closeBtns = modal ? modal.querySelectorAll('[data-close-modal]') : [];

  const roleSelectWrap = document.getElementById('user-role-select');
  const roleTrigger = roleSelectWrap ? roleSelectWrap.querySelector('.dh-select-trigger') : null;
  const roleMenu = roleSelectWrap ? roleSelectWrap.querySelector('.dh-select-menu') : null;

  const companySelectWrap = document.getElementById('user-company-select');
  const companyTrigger = companySelectWrap ? companySelectWrap.querySelector('.dh-select-trigger') : null;
  const companyMenu = companySelectWrap ? companySelectWrap.querySelector('.dh-select-menu') : null;
  const companyHidden = document.getElementById('user-form-company');
  const companyField = document.getElementById('user-company-field');

  function showFancyToast(message, type = 'success') {
    let region = document.getElementById('toast-region');
    if (!region) {
      region = document.createElement('div');
      region.id = 'toast-region';
      region.style.cssText = 'position: fixed; bottom: 24px; right: 24px; z-index: 999999; display: flex; flex-direction: column; gap: 12px;';
      document.body.appendChild(region);
    }
    const isSuccess = type === 'success';
    const color = isSuccess ? 'var(--success)' : 'var(--danger)';
    const toast = document.createElement('div');
    toast.style.cssText = `
      display: flex; align-items: center; gap: 12px; padding: 16px 20px;
      border-radius: 12px; background: var(--surface); color: var(--text);
      border: 1px solid var(--border); border-left: 4px solid ${color};
      box-shadow: 0 10px 30px rgba(0,0,0,0.5); font-size: 14px; font-weight: 500;
      min-width: 300px; max-width: 450px;
    `;
    toast.innerHTML = `<div style="flex:1;">${message}</div>`;
    region.appendChild(toast);
    setTimeout(() => toast.remove(), 5000); // 5s para erros
  }

  document.querySelectorAll('.um-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.um-tab').forEach(t => {
        t.style.color = 'var(--text-muted)';
        t.style.borderBottom = '2px solid transparent';
      });
      document.querySelectorAll('[id^="um-pane-"]').forEach(p => p.style.display = 'none');
      tab.style.color = 'var(--accent)';
      tab.style.borderBottom = '2px solid var(--accent)';
      document.getElementById(`um-pane-${tab.dataset.tab}`).style.display = 'flex';
    });
  });

  function showFeedback(msg) {
    if (!feedback) return;
    feedback.textContent = msg;
    feedback.hidden = false;
    feedback.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function clearFeedback() {
    if (!feedback) return;
    feedback.textContent = '';
    feedback.hidden = true;
  }

  if (passwordInput) passwordInput.addEventListener('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 6); });
  if (loginInput) loginInput.addEventListener('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 5); });

  if (roleTrigger) {
    roleTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.dh-select-menu').forEach(m => m.classList.remove('is-open'));
      roleMenu.classList.toggle('is-open');
    });
  }

  if (companyTrigger) {
    companyTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.dh-select-menu').forEach(m => m.classList.remove('is-open'));
      companyMenu.classList.toggle('is-open');
    });
  }

  document.addEventListener('click', () => {
    if (roleMenu) roleMenu.classList.remove('is-open');
    if (companyMenu) companyMenu.classList.remove('is-open');
  });

  function setLoading(isLoading) {
    if (!submitBtn) return;
    submitBtn.disabled = isLoading;
    const label = submitBtn.querySelector('.btn__label');
    if (label) label.textContent = isLoading ? 'Salvando...' : (editingUser ? 'Salvar Alterações' : 'Criar usuário');
  }

  async function populateCompanies() {
    const user = window.Auth.getStoredUser();
    if (!user || !user.is_platform_admin) {
      if (companyField) companyField.hidden = true;
      if (companyHidden) companyHidden.value = user.organization_id;
      return;
    }
    if (companyField) companyField.hidden = false;
    const { data } = await sb.from('organizations').select('id, name').eq('active', true);
    if (companyMenu && data) {
      companyMenu.innerHTML = '';
      data.forEach(org => {
        const opt = document.createElement('div');
        opt.className = 'dh-select-option';
        opt.textContent = org.name;
        opt.addEventListener('click', (e) => {
          e.stopPropagation();
          if (companyHidden) companyHidden.value = org.id;
          if (companyTrigger) companyTrigger.querySelector('span').textContent = org.name;
          companyMenu.classList.remove('is-open');
        });
        companyMenu.appendChild(opt);
      });
    }
  }

  async function populateRoles() {
    if (!roleMenu) return;
    roleMenu.innerHTML = '<div class="dh-select-option">Carregando...</div>';
    const user = window.Auth.getStoredUser();
    const orgId = user?.organization_id;
    if (!orgId) return;

    const { data: customRoles } = await sb.from('role_types').select('*').eq('organization_id', orgId).order('label');
    const baseRoles = [{ value: 'user', label: 'Funcionário' }, { value: 'gestor', label: 'Gestor' }, { value: 'admin', label: 'Administrador' }];
    const allRoles = [...baseRoles];
    const slugsAdicionados = new Set();

    if (customRoles) {
      customRoles.forEach(r => {
        if (!r.slug || slugsAdicionados.has(r.slug)) return;
        slugsAdicionados.add(r.slug);
        allRoles.push({ value: r.slug, label: `${r.label} (${r.base_role || 'base'})` });
      });
    }

    roleMenu.innerHTML = '';
    allRoles.forEach(role => {
      const opt = document.createElement('div');
      opt.className = 'dh-select-option';
      opt.textContent = role.label;
      opt.dataset.value = role.value;
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('user-form-role').value = role.value;
        roleTrigger.querySelector('span').textContent = role.label;
        roleMenu.classList.remove('is-open');
      });
      roleMenu.appendChild(opt);
    });
  }

  async function open(member = null) {
    if (!modal) return;
    form.reset();
    clearFeedback();
    editingUser = member;

    document.querySelector('.um-tab[data-tab="dados"]').click();
    if (titleEl) titleEl.textContent = member ? 'Editar Usuário' : 'Criar novo usuário';
    if (submitBtn) submitBtn.querySelector('.btn__label').textContent = member ? 'Salvar Alterações' : 'Criar usuário';

    await populateCompanies();
    await populateRoles();

    if (member) {
      nameInput.value = member.name || '';
      emailInput.value = member.email || '';
      const cleanLogin = (member.login_code || '').replace(/\D/g, '');
      loginInput.value = cleanLogin;
      loginInput.placeholder = cleanLogin ? cleanLogin : 'Gerado automaticamente';
      statusInput.value = member.active === false ? 'inactive' : 'active';
      passwordInput.value = '';
      passwordInput.required = false;
      if (pwdHint) pwdHint.textContent = 'Deixe em branco para manter a senha atual.';
      
      if (companyHidden) companyHidden.value = member.organization_id;
      if (companyTrigger) {
        const { data: org } = await sb.from('organizations').select('name').eq('id', member.organization_id).single();
        if (org) companyTrigger.querySelector('span').textContent = org.name;
      }

      document.getElementById('user-form-role').value = member.role_slug || member.role;
      const roleVal = member.role_slug || member.role;
      const roleOpt = Array.from(roleMenu.children).find(c => c.dataset.value === roleVal);
      if (roleOpt) roleTrigger.querySelector('span').textContent = roleOpt.textContent;
      else roleTrigger.querySelector('span').textContent = roleVal;

    } else {
      nameInput.value = '';
      emailInput.value = '';
      loginInput.value = '';
      loginInput.placeholder = 'Gerado automaticamente';
      passwordInput.value = '';
      passwordInput.required = true;
      if (pwdHint) pwdHint.textContent = 'Digite 6 números para a senha inicial.';
      statusInput.value = 'active';
      
      document.getElementById('user-form-role').value = '';
      if (roleTrigger) roleTrigger.querySelector('span').textContent = 'Selecione um perfil…';
      if (companyTrigger && !companyHidden.value) companyTrigger.querySelector('span').textContent = 'Selecione a empresa…';
    }

    modal.hidden = false;
    setTimeout(() => { if(nameInput) nameInput.focus(); }, 100);
  }

  function close() {
    if (!modal) return;
    modal.hidden = true;
    editingUser = null;
  }

  async function handleSave(e) {
    if (e) e.preventDefault();
    clearFeedback();

    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const login = loginInput.value.trim();
    const pin = passwordInput.value.trim();
    const status = statusInput.value;
    const role = document.getElementById('user-form-role').value;
    let orgId = companyHidden.value;

    if (!orgId) { showFeedback('Selecione a empresa.'); return; }
    if (!name) { showFeedback('Informe o nome.'); return; }
    if (!email || !email.includes('@')) { showFeedback('Informe um e-mail válido.'); return; }
    if (!role) { showFeedback('Selecione um perfil.'); return; }
    
    if (!editingUser && pin.length !== 6) { showFeedback('A senha (PIN) deve ter 6 números.'); return; }
    if (editingUser && pin.length > 0 && pin.length !== 6) { showFeedback('Se for alterar, o PIN deve ter 6 números.'); return; }

    setLoading(true);

    try {
      if (editingUser) {
        const { data, error } = await sb.functions.invoke('manage-user', {
          body: { 
            action: 'update', user_id: editingUser.user_id,
            name, email, role, organization_id: orgId,
            pin: pin || null, login_code: login || null, status
          }
        });
        if (error) throw error;
        if (data && data.error) throw new Error(data.error);
        
        close();
        showFancyToast('Usuário atualizado com sucesso!', 'success');
        
      } else {
        const { data, error } = await sb.functions.invoke('create-login-user', {
          body: { name, email, role, pin, organization_id: orgId }
        });
        if (error) throw error;
        if (data && data.error) throw new Error(data.error);
        
        close();
        showFancyToast(`Usuário criado! Login: <strong>${data.login_code}</strong>`, 'success');
      }

      setTimeout(() => { Gestao.members.load(); }, 500);

    } catch (err) {
      console.error('[manage-user error]', err);
      
      // Tenta extrair a mensagem exata do corpo da resposta da Edge Function
      let msg = 'Erro ao salvar.';
      try {
        if (err.context && typeof err.context.json === 'function') {
          const body = await err.context.json();
          if (body && body.error) msg = body.error;
        } else if (err.message) {
          msg = err.message;
        }
      } catch (_) { /* ignora erro de parse */ }
      
      // Mostra no Toast Vermelho e no Feedback do modal
      showFancyToast(msg, 'error');
      showFeedback(msg);
      
    } finally {
      setLoading(false);
    }
  }

  function setup() {
    closeBtns.forEach(btn => btn.addEventListener('click', close));
    document.getElementById('new-user-btn')?.addEventListener('click', () => open());

    if (submitBtn && !submitBtn.__bound) {
      submitBtn.addEventListener('click', handleSave);
      submitBtn.__bound = true;
    }

    if (form && !form.__bound) {
      form.addEventListener('submit', handleSave);
      form.__bound = true;
    }
  }

  Gestao.userModal = { setup, open, close };

})();