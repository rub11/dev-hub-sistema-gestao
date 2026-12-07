/* =========================================================
   DEV HUB · Vendas · list.js
   Renderização, busca avançada e filtros múltiplos.
   ========================================================= */
(function () {
  'use strict';
  const DH = window.DH;
  const { state, utils } = DH;

  async function loadSales() {
    if (DH.ui && DH.ui.showLoading) DH.ui.showLoading(true);
    try {
      const { data, error } = await window.db
        .from('sales')
        .select(`
          *,
          customers ( name, cpf_cnpj )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;

      state.sales = data || [];
      if (DH.ui && DH.ui.showLoading) DH.ui.showLoading(false);
      
      const countEl = document.getElementById('sales-count');
      if (countEl) {
        countEl.textContent = state.sales.length === 1 
          ? '1 venda registrada' 
          : `${state.sales.length} vendas registradas`;
      }

      populateSellerFilter();
      applyFilter();
    } catch (e) {
      console.error('[DEV HUB] loadSales:', e);
      if (DH.ui && DH.ui.showLoading) DH.ui.showLoading(false);
      if (DH.toast) DH.toast('Erro ao carregar vendas.', 'error');
    }
  }

  function populateSellerFilter() {
    const select = document.getElementById('filter-vendedor');
    if (!select) return;

    const sellers = [...new Set(state.sales.map(s => s.created_by_name).filter(Boolean))];
    select.innerHTML = '<option value="todos">Vendedor</option>';
    
    sellers.sort().forEach(name => {
      const opt = document.createElement('option');
      opt.value = name.toLowerCase();
      opt.textContent = name;
      select.appendChild(opt);
    });
  }

  function renderSalesTable() {
    const tbody = document.getElementById('sales-body');
    const wrap = document.getElementById('sales-table-wrap');
    const empty = document.getElementById('sales-empty');
    if (!tbody) return;

    if (!state.filtered || state.filtered.length === 0) {
      tbody.innerHTML = '';
      if (!state.sales || state.sales.length === 0) {
        if (wrap) wrap.hidden = true;
        if (empty) empty.hidden = false;
      } else {
        if (empty) empty.hidden = true;
        if (wrap) wrap.hidden = false;
      }
      return;
    }

    if (empty) empty.hidden = true;
    if (wrap) wrap.hidden = false;

    tbody.innerHTML = state.filtered.map(sale => {
      const statusInfo = utils.statusInfo(sale.status);
      const formaPagamento = utils.paymentLabel(sale.payment_method);
      
      const isPago = sale.status === 'completed' || sale.status === 'corrected';
      const badgePagamento = isPago 
        ? '<span class="badge badge--success">Pago</span>' 
        : '<span class="badge badge--muted">Pendente</span>';

      const customerName = utils.customerNameOf(sale) || '—';
      const dataFormatada = utils.formatDateTime(sale.created_at);
      const totalFormatado = utils.formatMoney(sale.total);

      return `
        <tr data-id="${sale.id}" style="cursor: pointer;" title="Clique para ver os detalhes">
          <td><span class="sale-number">${utils.formatSaleNumber(sale)}</span></td>
          <td>${customerName}</td>
          <td class="cell--muted">${dataFormatada}</td>
          <td class="cell--num cell-price">${totalFormatado}</td>
          <td>${badgePagamento}</td>
          <td class="cell--muted">${formaPagamento}</td>
          <td><span class="badge ${statusInfo.modifier}">${statusInfo.label}</span></td>
          <td class="cell--muted">${sale.created_by_name || 'Sistema'}</td>
          <td class="cell--num">
            <div class="row-actions">
              <button type="button" class="row-action" data-action="view" title="Ver detalhes completos">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    // Função auxiliar para abrir o modal com segurança
    const openDetails = (id) => {
      const sale = state.sales.find(s => s.id === id);
      if (!sale) return;
      
      if (DH.modalDetail && typeof DH.modalDetail.open === 'function') {
        DH.modalDetail.open(sale);
      } else {
        console.error('[DEV HUB] Módulo modal-detail.js não encontrado.');
        if (DH.toast) DH.toast('Erro interno: Módulo de detalhes não carregou.', 'error');
      }
    };

    // 1. Clique na linha inteira
    tbody.querySelectorAll('tr').forEach(tr => {
      tr.addEventListener('click', (e) => {
        // Se clicou no botão do olho, não dispara duas vezes
        if (e.target.closest('[data-action="view"]')) return;
        openDetails(tr.dataset.id);
      });
    });

    // 2. Clique direto no botão do olho
    tbody.querySelectorAll('[data-action="view"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation(); // Impede o clique na linha de disparar também
        openDetails(btn.closest('tr').dataset.id);
      });
    });
  }

  function applyFilter() {
    const search = (document.getElementById('search-input')?.value || '').trim().toLowerCase();
    const status = document.getElementById('filter-status')?.value || 'todos';
    const pagamento = document.getElementById('filter-pagamento')?.value || 'todos';
    const vendedor = document.getElementById('filter-vendedor')?.value || 'todos';
    
    const elInicio = document.getElementById('filter-data-inicio');
    const elFim = document.getElementById('filter-data-fim');
    const dtInicio = elInicio && elInicio.value ? new Date(elInicio.value + 'T00:00:00') : null;
    const dtFim = elFim && elFim.value ? new Date(elFim.value + 'T23:59:59') : null;

    state.filtered = state.sales.filter(sale => {
      if (search) {
        const num = String(sale.sale_number || '').toLowerCase();
        const cliente = utils.customerNameOf(sale).toLowerCase();
        const cpf = (sale.customers?.cpf_cnpj || '').toLowerCase();
        const searchClean = search.replace(/\D/g, '');
        const cpfClean = cpf.replace(/\D/g, '');
        
        if (!num.includes(search) && !cliente.includes(search) && !(searchClean && cpfClean.includes(searchClean))) return false;
      }

      if (status !== 'todos') {
        const st = String(sale.status || '').toLowerCase();
        if (status === 'concluidas' && !st.includes('complet') && !st.includes('conclu')) return false;
        if (status === 'rejeitadas' && !st.includes('reject') && !st.includes('rejei')) return false;
        if (status === 'pendentes' && !st.includes('pend') && !st.includes('aguard')) return false;
        if (status === 'ativas' && (st.includes('complet') || st.includes('conclu') || st.includes('reject') || st.includes('rejei') || st.includes('cancel'))) return false;
      }

      if (pagamento !== 'todos' && sale.payment_method !== pagamento) return false;
      if (vendedor !== 'todos' && String(sale.created_by_name || '').toLowerCase() !== vendedor) return false;

      const dataVenda = new Date(sale.created_at);
      if (dtInicio && dataVenda < dtInicio) return false;
      if (dtFim && dataVenda > dtFim) return false;

      return true;
    });

    renderSalesTable();
  }

  function setupToolbar() {
    const newSaleBtn = document.getElementById('new-sale-btn');
    if (newSaleBtn && !newSaleBtn.__bound) {
      newSaleBtn.addEventListener('click', () => {
        if (window.MODO_ORCAMENTO && DH.quotes && DH.quotes.openNewQuote) {
          DH.quotes.openNewQuote();
        } else if (DH.form && DH.form.openFormView) {
          DH.form.openFormView();
        }
      });
      newSaleBtn.__bound = true;
    }
    
    const emptyNewBtn = document.getElementById('empty-new-btn');
    if (emptyNewBtn && !emptyNewBtn.__bound) {
      emptyNewBtn.addEventListener('click', () => {
        if (window.MODO_ORCAMENTO && DH.quotes && DH.quotes.openNewQuote) {
          DH.quotes.openNewQuote();
        } else if (DH.form && DH.form.openFormView) {
          DH.form.openFormView();
        }
      });
      emptyNewBtn.__bound = true;
    }
  }

  function setupSearch() {
    const ids = ['search-input', 'filter-status', 'filter-pagamento', 'filter-vendedor', 'filter-data-inicio', 'filter-data-fim'];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', applyFilter);
    });
  }

  DH.list = { loadSales, renderSalesTable, applyFilter, setupToolbar, setupSearch };
})();