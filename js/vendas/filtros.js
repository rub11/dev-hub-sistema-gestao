/* =========================================================
   DEV HUB · Vendas · filtros.js
   Filtros client-side no Modal
   ========================================================= */
(function () {
  'use strict';

  const state = {
    search: '',
    status: 'todos',
    pagamento: 'todos',
    dataInicio: '',
    dataFim: ''
  };

  const $ = (id) => document.getElementById(id);

  function extrairContexto(row) {
    const cells = row.children;
    if (cells.length < 7) return null;

    const statusText = (cells[6].textContent || '').trim().toLowerCase();
    const totalText = cells[3] ? (cells[3].textContent || '').trim() : '';
    const formaText = cells[5] ? (cells[5].textContent || '').trim().toLowerCase() : '';
    const dataText = cells[2] ? (cells[2].textContent || '').trim() : '';
    const clienteText = cells[1] ? (cells[1].textContent || '').trim().toLowerCase() : '';
    const numText = cells[0] ? (cells[0].textContent || '').trim().toLowerCase() : '';

    return {
      status: statusText,
      forma: formaText,
      dataVenda: parseDate(dataText),
      cliente: clienteText,
      numero: numText,
      row: row
    };
  }

  function parseDate(txt) {
    if (!txt) return null;
    const m = txt.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (!m) return null;
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  }

  function matchesStatus(ctx) {
    if (state.status === 'todos') return true;
    const st = ctx.status;

    if (state.status === 'canceladas') return st.includes('cancel') || st.includes('rejeit') || st.includes('devolv');
    if (state.status === 'pendentes') return st.includes('pendent') || st.includes('aguard');
    if (state.status === 'ativas') return !st.includes('cancel') && !st.includes('rejeit') && !st.includes('devolv') && !st.includes('pendent') && !st.includes('aguard');
    if (state.status === 'concluidas') return st.includes('conclu') || st.includes('active');
    return true;
  }

  function matchesData(ctx) {
    if (!ctx.dataVenda) return true;

    if (state.dataInicio) {
      const [ano, mes, dia] = state.dataInicio.split('-');
      const dtInicio = new Date(Number(ano), Number(mes) - 1, Number(dia));
      if (ctx.dataVenda < dtInicio) return false;
    }
    
    if (state.dataFim) {
      const [ano, mes, dia] = state.dataFim.split('-');
      const dtFim = new Date(Number(ano), Number(mes) - 1, Number(dia), 23, 59, 59);
      if (ctx.dataVenda > dtFim) return false;
    }
    return true;
  }

  function matchesPagamento(ctx) {
    if (state.pagamento === 'todos') return true;
    const f = ctx.forma;
    if (state.pagamento === 'pix') return f.includes('pix');
    if (state.pagamento === 'cash') return f.includes('dinheiro');
    if (state.pagamento === 'debit_card') return f.includes('débito') || f.includes('debito');
    if (state.pagamento === 'credit_card') return f.includes('crédito') || f.includes('credito');
    if (state.pagamento === 'boleto') return f.includes('boleto');
    return true;
  }

  function matchesSearch(ctx) {
    if (!state.search) return true;
    return ctx.cliente.includes(state.search) || ctx.numero.includes(state.search);
  }

  function aplicar() {
    const tbody = $('sales-body');
    const emptyEl = $('sales-empty');
    const tableWrap = $('sales-table-wrap');
    const loadingEl = $('sales-loading');
    
    if (!tbody) return;

    // Se o carregamento global ainda estiver na tela, esperamos
    if (loadingEl && !loadingEl.hidden) return;

    const rows = Array.from(tbody.querySelectorAll('tr'));
    let visible = 0;

    rows.forEach(row => {
      const ctx = extrairContexto(row);
      if (!ctx) { row.style.display = ''; visible++; return; }

      const show = matchesSearch(ctx) && matchesStatus(ctx) && matchesData(ctx) && matchesPagamento(ctx);
      row.style.display = show ? '' : 'none';
      if (show) visible++;
    });

    const countEl = $('sales-count');
    if (countEl) {
      countEl.textContent = visible === 0 ? 'Nenhuma venda' : (visible === 1 ? '1 venda' : visible + ' vendas');
    }

    if (visible === 0 && rows.length > 0) {
      if (emptyEl) emptyEl.hidden = false;
      if (tableWrap) tableWrap.hidden = true;
    } else {
      if (emptyEl) emptyEl.hidden = true;
      if (tableWrap) tableWrap.hidden = false;
    }
  }

  function setupModal() {
    const modal = $('filter-modal');
    const openBtn = $('open-filter-btn');
    
    if (!modal || !openBtn) return;

    // Abrir Modal
    openBtn.onclick = function(e) {
      e.preventDefault();
      modal.hidden = false;
      document.body.style.overflow = 'hidden';
    };

    // Fechar Modal
    const closeBtns = document.querySelectorAll('[data-close-filter]');
    closeBtns.forEach(btn => {
      btn.onclick = function() {
        modal.hidden = true;
        document.body.style.overflow = '';
      };
    });

    // Aplicar
    if ($('apply-filters-btn')) {
      $('apply-filters-btn').onclick = function() {
        state.search = ($('search-input').value || '').trim().toLowerCase();
        state.status = $('filter-status').value;
        state.pagamento = $('filter-pagamento').value;
        state.dataInicio = $('filter-data-inicio').value;
        state.dataFim = $('filter-data-fim').value;
        aplicar();
      };
    }

    // Limpar
    if ($('clear-filters-btn')) {
      $('clear-filters-btn').onclick = function() {
        state.search = ''; state.status = 'todos'; state.pagamento = 'todos'; state.dataInicio = ''; state.dataFim = '';
        if ($('search-input')) $('search-input').value = '';
        if ($('filter-status')) $('filter-status').value = 'todos';
        if ($('filter-pagamento')) $('filter-pagamento').value = 'todos';
        if ($('filter-data-inicio')) $('filter-data-inicio').value = '';
        if ($('filter-data-fim')) $('filter-data-fim').value = '';
        aplicar();
      };
    }
  }

  function observar() {
    const tbody = $('sales-body');
    if (!tbody) return;
    // Sempre que a tabela for atualizada (nova venda), aplicamos os filtros atuais
    const mo = new MutationObserver(() => {
      clearTimeout(observar._t);
      observar._t = setTimeout(aplicar, 50);
    });
    mo.observe(tbody, { childList: true });
  }

  function boot() {
    let tentativas = 0;
    const tick = () => {
      if ($('sales-body')) {
        setupModal();
        observar();
        aplicar();
        return;
      }
      tentativas++;
      if (tentativas < 30) setTimeout(tick, 200);
    };
    tick();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();