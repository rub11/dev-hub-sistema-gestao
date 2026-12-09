/* =========================================================
   DEV HUB · Compras · receber (Com Controle de Lotes e UI Expandida)
   ========================================================= */

(function () {
  'use strict';

  const {
    $, $$, escapeHTML, fmtBRL, fmtDate, fmtDateTime,
    toast, STATUS_LABEL,
    API
  } = window.Cmp;

  const ui = {
    all: [],
    filtered: [],
    search: '',
    status: '',
    activeKpi: 'all'
  };

  // CSS Injetado para corrigir o Grid e expandir o modal
  function injectStyles() {
    if (document.getElementById('rcv-custom-styles')) return;
    const style = document.createElement('style');
    style.id = 'rcv-custom-styles';
    style.textContent = `
      /* Deixa o modal bem mais largo */
      .rcv-modal__dialog--lg { 
        max-width: 1100px !important; 
        width: 95% !important; 
        padding: 0 !important;
      }
      
      /* Cabeçalho e Linhas da Tabela */
      .rcv-conf-head, .rcv-conf-row {
        display: grid;
        /* Coluna Item larga, resto fixo. Uso do minmax(0, ...) evita que o texto estoure a célula */
        grid-template-columns: minmax(0, 2fr) 80px 80px 120px 120px 150px;
        gap: 16px;
        align-items: center;
        padding: 14px 24px;
        border-bottom: 1px solid var(--border);
      }
      
      .rcv-conf-head {
        font-size: 11px;
        font-weight: 700;
        color: var(--text-muted);
        text-transform: uppercase;
        letter-spacing: 0.05em;
        border-bottom: 2px solid var(--border);
        background: var(--surface-2);
      }
      
      .rcv-conf-head span { text-align: center; }
      .rcv-conf-head span:first-child { text-align: left; }
      
      /* Célula do Nome do Produto */
      .rcv-conf-name {
        text-align: left !important;
        font-weight: 500;
        color: var(--text);
        display: flex;
        align-items: center;
        flex-wrap: wrap; /* Permite que o selo "Novo" desça se faltar espaço */
        gap: 8px;
        font-size: 14px;
        line-height: 1.4;
        word-break: break-word;
      }
      
      .rcv-conf-num { 
        text-align: center; 
        font-size: 13px; 
        color: var(--text-soft); 
        white-space: nowrap;
      }
      
      /* Inputs */
      .rcv-conf-input {
        width: 100%;
        height: 40px;
        border: 1px solid var(--border-strong);
        border-radius: 8px;
        background: var(--surface);
        color: var(--text);
        padding: 0 12px;
        font-size: 14px;
        outline: none;
        box-sizing: border-box;
        text-align: center;
        transition: border-color 0.2s, box-shadow 0.2s;
      }
      
      .rcv-conf-input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-ring); }
      .rcv-conf-input:disabled { opacity: 0.5; cursor: not-allowed; background: var(--surface-2); }
      
      .rcv-conf-row.is-divergent { background: rgba(245, 158, 11, 0.05); }
      
      /* Ajuste fino para o input de data não cortar o calendário */
      .rcv-conf-input[type="date"] { padding: 0 8px; font-size: 13px; }
      
      /* Responsividade: Se a tela for pequena, rola para os lados */
      .rcv-conference { overflow-x: auto; }
    `;
    document.head.appendChild(style);
  }

  function statusInfo(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'recebida_parcial') return { label: 'Recebida parcial', modifier: 'rcv-status--recebida_parcial' };
    if (s === 'recebida')         return { label: 'Recebida',         modifier: 'rcv-status--recebida' };
    return { label: STATUS_LABEL[s] || 'Aguardando recebimento', modifier: 'rcv-status--pendente_recebimento' };
  }

  function daysUntil(iso) {
    if (!iso) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const d = new Date(iso + 'T00:00:00');
    if (isNaN(d.getTime())) return null;
    return Math.round((d - today) / 86400000);
  }

  function isOverdue(p) {
    const d = daysUntil(p.expected_date);
    return d !== null && d < 0 && p.status !== 'recebida';
  }

  function renderKpis() {
    const wrap = $('#rcv-kpis');
    if (!wrap) return;

    const aguardando = ui.all.filter(p => p.status === 'pendente_recebimento');
    const parciais   = ui.all.filter(p => p.status === 'recebida_parcial');
    const atrasadas  = ui.all.filter(isOverdue);
    const valorCents = ui.all.reduce((s, p) => s + (Number(p.total_cents) || 0), 0);

    const cards = [
      { key: 'all',         cls: 'valor',      label: 'Total a receber',  value: String(ui.all.length),  hint: fmtBRL(valorCents) },
      { key: 'aguardando',  cls: 'aguardando', label: 'Aguardando',       value: String(aguardando.length), hint: 'Pedidos pendentes' },
      { key: 'parcial',     cls: 'parcial',    label: 'Recebidas parcial',value: String(parciais.length),   hint: 'Aguardando saldo' },
      { key: 'atrasadas',   cls: 'divergencia',label: 'Em atraso',        value: String(atrasadas.length),  hint: 'Previsão vencida' }
    ];

    wrap.innerHTML = cards.map(c => `
      <button type="button" class="rcv-kpi rcv-kpi--${c.cls} ${ui.activeKpi === c.key ? 'is-active' : ''}" data-kpi="${c.key}">
        <span class="rcv-kpi__label">${escapeHTML(c.label)}</span>
        <span class="rcv-kpi__value">${escapeHTML(c.value)}</span>
        <span class="rcv-kpi__hint">${escapeHTML(c.hint)}</span>
      </button>
    `).join('');

    wrap.querySelectorAll('[data-kpi]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.activeKpi = btn.dataset.kpi;
        applyFilters();
        renderKpis();
      });
    });
  }

  function applyFilters() {
    let rows = ui.all.slice();
    if (ui.activeKpi === 'aguardando') rows = rows.filter(p => p.status === 'pendente_recebimento');
    if (ui.activeKpi === 'parcial')    rows = rows.filter(p => p.status === 'recebida_parcial');
    if (ui.activeKpi === 'atrasadas')  rows = rows.filter(isOverdue);
    if (ui.status) rows = rows.filter(p => p.status === ui.status);
    if (ui.search) {
      const q = ui.search;
      rows = rows.filter(p => (p.code || '').toLowerCase().includes(q) || (p.supplier_name || '').toLowerCase().includes(q));
    }
    ui.filtered = rows;
    renderTable();
  }

  function renderTable() {
    const tbody = $('#rcv-tbody');
    if (!tbody) return;

    if (!ui.filtered.length) {
      tbody.innerHTML = `
        <tr><td colspan="7" style="padding:0;border:0">
          <div class="rcv-empty">
            <h3 class="rcv-empty__title">Nada para receber</h3>
            <p class="rcv-empty__text">${ui.search || ui.status || ui.activeKpi !== 'all' ? 'Ajuste os filtros.' : 'Não há compras pendentes.'}</p>
          </div>
        </td></tr>`;
      return;
    }

    tbody.innerHTML = ui.filtered.map(p => {
      const st = statusInfo(p.status);
      const overdue = isOverdue(p);
      const previsao = p.expected_date ? fmtDate(p.expected_date) + (overdue ? ' · em atraso' : '') : '—';

      return `
        <tr data-id="${p.id}">
          <td><span class="rcv-status ${st.modifier}">${escapeHTML(st.label)}</span></td>
          <td><span class="rcv-code">${escapeHTML(p.code || '—')}</span></td>
          <td>
            <div class="rcv-supplier">
              <span class="rcv-supplier__name">${escapeHTML(p.supplier_name || 'Sem fornecedor')}</span>
            </div>
          </td>
          <td>${fmtDate(p.purchase_date)}</td>
          <td style="${overdue ? 'color:var(--danger);font-weight:600' : ''}">${escapeHTML(previsao)}</td>
          <td class="cell--num"><span class="rcv-money">${fmtBRL(p.total_cents)}</span></td>
          <td class="cell--right">
            <div class="rcv-row-actions">
              <button type="button" class="rcv-action rcv-action--primary" data-action="receive" data-id="${p.id}">
                Receber
              </button>
            </div>
          </td>
        </tr>`;
    }).join('');

    tbody.querySelectorAll('[data-action="receive"]').forEach(btn => {
      btn.addEventListener('click', () => openReceiveModal(btn.dataset.id));
    });
  }

  async function openReceiveModal(purchaseId) {
    injectStyles();

    try {
      const { purchase, items, events } = await API.getPurchase(purchaseId);

      const modal = document.createElement('div');
      modal.className = 'rcv-modal';
      modal.innerHTML = `
        <div class="rcv-modal__backdrop" data-close></div>
        <div class="rcv-modal__dialog rcv-modal__dialog--lg">
          <header class="rcv-modal__head" style="padding: 20px 24px;">
            <div>
              <h3 class="rcv-modal__title" style="font-size: 20px;">Receber ${escapeHTML(purchase.code)}</h3>
              <p class="rcv-modal__sub" style="font-size: 14px; margin-top: 4px;">${escapeHTML(purchase.supplier_name || 'Sem fornecedor')} · ${fmtBRL(purchase.total_cents)}</p>
            </div>
            <button type="button" class="rcv-modal__close" data-close aria-label="Fechar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </header>

          <div class="rcv-modal__body" style="padding: 24px;">
            <div class="rcv-conference" id="rcv-conference">
              <div class="rcv-conf-head">
                <span>Item</span>
                <span class="rcv-conf-num">Pedido</span>
                <span class="rcv-conf-num">Recebido</span>
                <span class="rcv-conf-num">Receber agora</span>
                <span class="rcv-conf-num">Lote</span>
                <span class="rcv-conf-num">Validade</span>
              </div>
              <div id="rcv-conf-body"></div>
            </div>
            <div id="rcv-error" hidden class="rcv-err" style="color:var(--danger); font-size:13px; margin-top:16px; text-align:center; font-weight: 500;"></div>
          </div>

          <footer class="rcv-modal__foot" style="padding: 16px 24px;">
            <button type="button" class="cmp-btn cmp-btn--ghost" data-close>Cancelar</button>
            <button type="button" class="cmp-btn cmp-btn--primary" id="rcv-confirm">
              <span class="cmp-cnpj__spinner" aria-hidden="true"></span>
              <span>Confirmar recebimento</span>
            </button>
          </footer>
        </div>
      `;
      document.body.appendChild(modal);

      const close = () => modal.remove();
      modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', close));

      renderConference(modal, items);
      wireConfirm(modal, purchase, close);

    } catch (e) {
      console.error('[compras/receber] openReceiveModal:', e);
      toast('Não foi possível abrir: ' + e.message, 'error');
    }
  }

  function renderConference(modal, items) {
    const body = modal.querySelector('#rcv-conf-body');
    if (!body) return;

    body.innerHTML = (items || []).map(it => {
      const ped = Number(it.quantity) || 0;
      const jaRecebido = Number(it.quantity_received) || 0;
      const pendente = Math.max(0, ped - jaRecebido);
      const isParcial = jaRecebido > 0 && pendente > 0;
      const isOk = pendente === 0;
      
      const isNewProduct = !it.product_id;
      
      return `
        <div class="rcv-conf-row ${isOk ? '' : (isParcial ? 'is-divergent' : '')}"
             data-item-id="${it.id}"
             data-product-id="${it.product_id || ''}"
             data-name="${escapeHTML(it.description || '')}"
             data-price="${it.unit_price_cents || 0}"
             data-unit="${escapeHTML(it.unit || 'un')}"
             data-expected="${ped}"
             data-received="${jaRecebido}"
             data-pending="${pendente}">
          
          <span class="rcv-conf-name">
            ${escapeHTML(it.description || '—')}
            ${isNewProduct ? `<span class="badge badge--warning" style="font-size:10px; white-space:nowrap;">Novo</span>` : ''}
          </span>
          
          <span class="rcv-conf-num">${ped} ${escapeHTML(it.unit || 'un')}</span>
          <span class="rcv-conf-num">${jaRecebido}</span>
          
          <span>
            <input type="number" class="rcv-conf-input" data-qty min="0" max="${pendente}" step="1" value="${pendente}" ${isOk ? 'disabled' : ''} />
          </span>
          
          <span>
            <input type="text" class="rcv-conf-input" data-batch placeholder="Lote" ${isOk ? 'disabled' : ''} />
          </span>
          
          <span>
            <input type="date" class="rcv-conf-input" data-expiry title="Validade" ${isOk ? 'disabled' : ''} />
          </span>
          
        </div>
      `;
    }).join('');
  }

  function wireConfirm(modal, purchase, close) {
    const btn = modal.querySelector('#rcv-confirm');
    const err = modal.querySelector('#rcv-error');
    if (!btn) return;

    btn.addEventListener('click', async () => {
      err.hidden = true;
      const payload = [];
      const rows = modal.querySelectorAll('.rcv-conf-row');
      
      btn.disabled = true;
      btn.classList.add('is-loading');

      try {
        for (const row of rows) {
          const qtyInput = row.querySelector('[data-qty]');
          if (!qtyInput || qtyInput.disabled) continue;
          
          const qty = Number(qtyInput.value) || 0;
          if (qty <= 0) continue;

          const batchInput = row.querySelector('[data-batch]');
          const expiryInput = row.querySelector('[data-expiry]');

          payload.push({ 
            item_id: row.dataset.itemId, 
            product_id: row.dataset.productId || null,
            qty,
            name: row.dataset.name,
            price: Number(row.dataset.price) / 100,
            unit: row.dataset.unit,
            batch_number: batchInput && batchInput.value.trim() ? batchInput.value.trim() : null,
            expiry_date: expiryInput && expiryInput.value ? expiryInput.value : null
          });
        }

        if (!payload.length) {
          throw new Error('Informe ao menos uma quantidade para receber.');
        }

        const res = await API.receivePurchase(purchase.id, payload);
        
        const statusFinal = res && res.status ? (STATUS_LABEL[res.status] || res.status) : 'recebida';
        toast(`Recebimento registrado! Status: ${statusFinal}`, 'success');
        
        close();
        await load();
      } catch (e) {
        console.error('[compras/receber] confirm:', e);
        err.textContent = e.message || 'Erro ao confirmar recebimento.';
        err.hidden = false;
        btn.disabled = false;
        btn.classList.remove('is-loading');
      }
    });
  }

  async function load() {
    const tbody = $('#rcv-tbody');
    if (tbody) tbody.innerHTML = `<tr><td colspan="7"><div class="rcv-loading">Carregando…</div></td></tr>`;
    try {
      const all = await API.listPurchases();
      ui.all = all.filter(p => p.status === 'pendente_recebimento' || p.status === 'recebida_parcial');
      renderKpis();
      applyFilters();
    } catch (e) {
      console.error('[compras/receber] load:', e);
      if (tbody) tbody.innerHTML = `<tr><td colspan="7"><div class="rcv-err">Erro: ${escapeHTML(e.message)}</div></td></tr>`;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (document.body.dataset.page !== 'compras-receber') return;

    const search = $('#rcv-search');
    if (search) {
      search.addEventListener('input', () => {
        ui.search = (search.value || '').trim().toLowerCase();
        applyFilters();
      });
    }

    const statusSel = $('#rcv-status');
    if (statusSel) {
      statusSel.addEventListener('change', () => {
        ui.status = statusSel.value;
        applyFilters();
      });
    }

    const clearBtn = $('#rcv-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        ui.search = ''; ui.status = ''; ui.activeKpi = 'all';
        if (search) search.value = '';
        if (statusSel) statusSel.value = '';
        renderKpis(); applyFilters();
      });
    }

    load();
  });

  window.Cmp.pageComprasReceber = load;

})();