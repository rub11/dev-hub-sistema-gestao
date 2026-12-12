/* =========================================================
   DEV HUB · Aprovacoes · init
   ========================================================= */
(function () {
  'use strict';

  const { $, escapeHTML, state } = window.Appr;

  async function loadAll() {
    const tbody  = $('#appr-tbody');
    const stbody = $('#appr-sales-tbody');
    if (!tbody || !stbody) return;

    tbody.innerHTML  = `<tr><td colspan="7"><div class="appr-loading">Carregando...</div></td></tr>`;
    stbody.innerHTML = `<tr><td colspan="7"><div class="appr-loading">Carregando...</div></td></tr>`;

    /* Compras */
    try {
      const data = await window.Appr.loadPending();
      state.all = data;
    } catch (e) {
      console.error('[aprovacoes] loadPending:', e);
      state.all = [];
      tbody.innerHTML = `
        <tr><td colspan="7" style="padding:0;border:0">
          <div class="appr-panel__empty">
            <div class="appr-panel__empty-title">Erro ao carregar compras</div>
            <p class="appr-panel__empty-text">${escapeHTML(e.message)}</p>
          </div>
        </td></tr>`;
      alert('Erro no banco de dados (Compras): ' + e.message);
    }

    /* Vendas */
    try {
      const data = await window.Appr.loadPendingSales();
      state.sales = data;
    } catch (e) {
      console.error('[aprovacoes] loadPendingSales:', e);
      state.sales = [];
      stbody.innerHTML = `
        <tr><td colspan="7" style="padding:0;border:0">
          <div class="appr-panel__empty">
            <div class="appr-panel__empty-title">Erro ao carregar vendas</div>
            <p class="appr-panel__empty-text">${escapeHTML(e.message)}</p>
          </div>
        </td></tr>`;
      alert('Erro no banco de dados (Vendas): ' + e.message);
    }

    window.Appr.renderKpis();
    window.Appr.renderTable();
    window.Appr.renderSalesTable();
  }

  document.addEventListener('DOMContentLoaded', async () => {
    if (document.body.dataset.page !== 'aprovacoes') return;

    const refresh = $('#appr-refresh');
    if (refresh) refresh.addEventListener('click', loadAll);

    // Verifica se conseguiu carregar o usuário (e o orgId)
    await window.Appr.loadCurrentUser();
    
    if (!state.orgId) {
      alert('Erro: Não foi possível identificar a sua empresa (organization_id).');
      return;
    }

    await loadAll();
  });

  Object.assign(window.Appr, {
    reload: loadAll
  });

})();