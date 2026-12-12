/* =========================================================
   DEV HUB · Comunicação · Lógica
   ========================================================= */
(function () {
  'use strict';

  const sb = window.devHubSupabase || window.db;
  let orgId = null;
  let emailsList = [];

  // Elementos
  const listEl = document.getElementById('email-list');
  const emptyEl = document.getElementById('email-empty');
  const loadingEl = document.getElementById('email-loading');
  const countEl = document.getElementById('email-count');
  const statTotal = document.getElementById('stat-total');
  const statActive = document.getElementById('stat-active');
  
  const modal = document.getElementById('email-modal');
  const form = document.getElementById('email-form');
  const inputId = document.getElementById('email-id');
  const inputDept = document.getElementById('email-department');
  const inputEmail = document.getElementById('email-address');
  const inputActive = document.getElementById('email-active');
  const feedback = document.getElementById('email-feedback');
  const modalTitle = document.getElementById('email-modal-title');

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    // 1. Verifica se o Supabase está configurado
    if (!sb) {
      console.error('[Comunicação] Supabase não configurado.');
      return;
    }

    // 2. Pega o ID da empresa do usuário logado
    const user = window.Auth ? Auth.getStoredUser() : null;
    if (!user || !user.organization_id) {
      console.warn('[Comunicação] Usuário sem organization_id no localStorage.', user);
      alert('Erro: Não foi possível identificar a sua empresa. Faça login novamente.');
      window.location.replace('index.html');
      return;
    }
    orgId = user.organization_id;
    console.log('[Comunicação] Empresa carregada:', orgId);

    // Configura Eventos
    document.getElementById('new-email-btn').addEventListener('click', () => openModal());
    
    form.addEventListener('submit', saveEmail);
    
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => modal.hidden = true);
    });

    await loadEmails();
  }

  async function loadEmails() {
    loadingEl.hidden = false;
    listEl.hidden = true;
    emptyEl.hidden = true;

    const { data, error } = await sb
      .from('company_emails')
      .select('*')
      .eq('organization_id', orgId)
      .order('department', { ascending: true });

    loadingEl.hidden = true;

    if (error) {
      console.error('[Comunicação] Erro ao carregar:', error);
      alert('Erro ao carregar e-mails: ' + error.message);
      return;
    }

    emailsList = data || [];
    renderList();
  }

  function renderList() {
    if (emailsList.length === 0) {
      emptyEl.hidden = false;
      countEl.textContent = 'Nenhum e-mail';
      statTotal.textContent = '0';
      statActive.textContent = '0';
      return;
    }

    listEl.hidden = false;
    countEl.textContent = `${emailsList.length} e-mails cadastrados`;
    statTotal.textContent = emailsList.length;
    statActive.textContent = emailsList.filter(e => e.active).length;

    listEl.innerHTML = emailsList.map(email => `
      <div class="email-card">
        <div class="email-card__info">
          <div class="email-card__dept">
            ${email.department}
            ${email.active 
              ? '<span class="badge badge--success">Ativo</span>' 
              : '<span class="badge badge--muted">Inativo</span>'}
          </div>
          <div class="email-card__address">${email.email}</div>
        </div>
        <div class="email-card__actions">
          <button class="row-action" onclick="editEmail('${email.id}')" title="Editar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button class="row-action row-action--danger" onclick="deleteEmail('${email.id}')" title="Excluir">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
    `).join('');
  }

  function openModal(emailToEdit = null) {
    form.reset();
    feedback.hidden = true;
    
    if (emailToEdit) {
      modalTitle.textContent = 'Editar E-mail';
      inputId.value = emailToEdit.id;
      inputDept.value = emailToEdit.department;
      inputEmail.value = emailToEdit.email;
      inputActive.checked = emailToEdit.active;
    } else {
      modalTitle.textContent = 'Novo E-mail';
      inputId.value = '';
      inputActive.checked = true;
    }
    
    modal.hidden = false;
    inputDept.focus();
  }

  async function saveEmail(e) {
    e.preventDefault();
    const btn = document.getElementById('email-save-btn');
    btn.disabled = true;
    feedback.hidden = true;

    const payload = {
      organization_id: orgId,
      department: inputDept.value.trim(),
      email: inputEmail.value.trim().toLowerCase(),
      active: inputActive.checked
    };

    if (!payload.department || !payload.email) {
      feedback.textContent = 'Preencha todos os campos.';
      feedback.hidden = false;
      btn.disabled = false;
      return;
    }

    console.log('[Comunicação] Tentando salvar:', payload);

    let error;
    if (inputId.value) {
      // Atualizar
      const res = await sb.from('company_emails').update(payload).eq('id', inputId.value);
      error = res.error;
    } else {
      // Criar
      const res = await sb.from('company_emails').insert([payload]).select();
      error = res.error;
      console.log('[Comunicação] Resultado do insert:', res);
    }

    btn.disabled = false;

    if (error) {
      console.error('[Comunicação] Erro ao salvar:', error);
      feedback.textContent = `Erro do Banco: ${error.message} (${error.code})`;
      feedback.hidden = false;
      alert(`O Supabase bloqueou o salvamento.\n\nMotivo: ${error.message}`);
      return;
    }

    modal.hidden = true;
    if (window.DH && DH.toast) DH.toast('E-mail salvo com sucesso!', 'success');
    await loadEmails();
  }

  window.editEmail = function(id) {
    const item = emailsList.find(e => e.id === id);
    if (item) openModal(item);
  };

  window.deleteEmail = async function(id) {
    if (!confirm('Tem certeza que deseja excluir este e-mail?')) return;
    
    const { error } = await sb.from('company_emails').delete().eq('id', id);
    if (error) {
      console.error(error);
      alert('Erro ao excluir: ' + error.message);
      return;
    }
    
    if (window.DH && DH.toast) DH.toast('E-mail removido.', 'info');
    await loadEmails();
  };

})();