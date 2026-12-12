/* =========================================================
   DEV HUB · Regras de Aprovação
   ========================================================= */
(function () {
  'use strict';

  const sb = window.devHubSupabase || window.db;
  let orgId = null;
  let rulesList = [];

  // Elementos
  const listEl = document.getElementById('rule-body');
  const tableWrap = document.getElementById('rule-table-wrap');
  const emptyEl = document.getElementById('rule-empty');
  const loadingEl = document.getElementById('rule-loading');
  const countEl = document.getElementById('rule-count');
  
  const modal = document.getElementById('rule-modal');
  const form = document.getElementById('rule-form');
  const inputId = document.getElementById('rule-id');
  const inputRole = document.getElementById('rule-role');
  const inputAmount = document.getElementById('rule-amount');
  const feedback = document.getElementById('rule-feedback');
  const modalTitle = document.getElementById('rule-modal-title');

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    const user = window.Auth ? Auth.getStoredUser() : null;
    if (!user || !user.organization_id) {
      window.location.replace('index.html');
      return;
    }
    orgId = user.organization_id;

    document.getElementById('new-rule-btn').addEventListener('click', () => openModal());
    form.addEventListener('submit', saveRule);
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => modal.hidden = true);
    });

    await loadRules();
  }

  async function loadRules() {
    loadingEl.hidden = false;
    tableWrap.hidden = true;
    emptyEl.hidden = true;

    const { data, error } = await sb
      .from('approval_rules')
      .select('*')
      .eq('organization_id', orgId)
      .order('max_amount_cents', { ascending: true });

    loadingEl.hidden = true;

    if (error) {
      console.error(error);
      alert('Erro ao carregar regras: ' + error.message);
      return;
    }

    rulesList = data || [];
    renderList();
  }

  function formatMoney(cents) {
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function renderList() {
    if (rulesList.length === 0) {
      emptyEl.hidden = false;
      countEl.textContent = 'Nenhuma regra';
      return;
    }

    tableWrap.hidden = false;
    countEl.textContent = `${rulesList.length} regras configuradas`;

    listEl.innerHTML = rulesList.map(rule => `
      <tr>
        <td style="font-weight:600; text-transform:capitalize;">${rule.role_slug}</td>
        <td style="color:var(--success); font-weight:600;">${formatMoney(rule.max_amount_cents)}</td>
        <td class="cell--num">
          <div class="row-actions">
            <button class="row-action" onclick="editRule('${rule.id}')" title="Editar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button class="row-action row-action--danger" onclick="deleteRule('${rule.id}')" title="Excluir">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </td>
      </tr>
    `).join('');
  }

  function openModal(ruleToEdit = null) {
    form.reset();
    feedback.hidden = true;
    
    if (ruleToEdit) {
      modalTitle.textContent = 'Editar Regra';
      inputId.value = ruleToEdit.id;
      inputRole.value = ruleToEdit.role_slug;
      inputAmount.value = (ruleToEdit.max_amount_cents / 100).toFixed(2);
    } else {
      modalTitle.textContent = 'Nova Regra';
      inputId.value = '';
    }
    
    modal.hidden = false;
    inputRole.focus();
  }

  async function saveRule(e) {
    e.preventDefault();
    const btn = document.getElementById('rule-save-btn');
    btn.disabled = true;
    feedback.hidden = true;

    const role = inputRole.value;
    const amountBRL = parseFloat(inputAmount.value);

    if (!role || isNaN(amountBRL) || amountBRL < 0) {
      feedback.textContent = 'Preencha um cargo e um valor válido.';
      feedback.hidden = false;
      btn.disabled = false;
      return;
    }

    // Converte para centavos (ex: 5000.50 -> 500050)
    const amountCents = Math.round(amountBRL * 100);

    const payload = {
      organization_id: orgId,
      role_slug: role,
      max_amount_cents: amountCents
    };

    let error;
    if (inputId.value) {
      const res = await sb.from('approval_rules').update(payload).eq('id', inputId.value);
      error = res.error;
    } else {
      const res = await sb.from('approval_rules').insert([payload]);
      error = res.error;
    }

    btn.disabled = false;

    if (error) {
      console.error(error);
      feedback.textContent = `Erro: ${error.message}`;
      feedback.hidden = false;
      return;
    }

    modal.hidden = true;
    if (window.DH && DH.toast) DH.toast('Regra salva com sucesso!', 'success');
    await loadRules();
  }

  window.editRule = function(id) {
    const item = rulesList.find(e => e.id === id);
    if (item) openModal(item);
  };

  window.deleteRule = async function(id) {
    if (!confirm('Excluir esta regra?')) return;
    
    const { error } = await sb.from('approval_rules').delete().eq('id', id);
    if (error) {
      alert('Erro ao excluir: ' + error.message);
      return;
    }
    
    if (window.DH && DH.toast) DH.toast('Regra removida.', 'info');
    await loadRules();
  };

})();