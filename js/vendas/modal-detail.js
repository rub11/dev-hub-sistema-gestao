/* =========================================================
   DEV HUB · Vendas · modal-detail.js
   Exibe os detalhes, aprovação via PIN, histórico e impressão.
   ========================================================= */
(function () {
  'use strict';
  const DH = window.DH;
  const { utils } = DH;

  let currentSale = null;

  function setup() {
    const modal = document.getElementById('detail-modal');
    if (!modal) return;

    modal.querySelectorAll('[data-close-modal]').forEach(el => {
      el.addEventListener('click', close);
    });

    // Botão de Histórico
    const auditBtn = document.getElementById('detail-audit-btn');
    if (auditBtn && !auditBtn.__bound) {
      auditBtn.addEventListener('click', () => {
        if (!currentSale) return;
        close();
        if (DH.modalAudit && DH.modalAudit.open) {
          DH.modalAudit.open(currentSale.id);
        } else {
          if (DH.toast) DH.toast('Módulo de histórico não carregado.', 'error');
        }
      });
      auditBtn.__bound = true;
    }

    // NOVO: Botão de Impressão
    const printBtn = document.getElementById('detail-print-btn');
    if (printBtn && !printBtn.__bound) {
      printBtn.addEventListener('click', () => {
        if (!currentSale) return;
        if (DH.receipt) {
          DH.receipt.print(currentSale.id, null, currentSale.change_amount);
        } else {
          if (DH.toast) DH.toast('Módulo de impressão não carregado.', 'error');
        }
      });
      printBtn.__bound = true;
    }
  }

  function open(sale) {
    currentSale = sale;
    
    const modal = document.getElementById('detail-modal');
    const titleEl = document.getElementById('detail-title');
    const statusEl = document.getElementById('detail-status');
    const bodyEl = document.getElementById('detail-body');
    const approveBtn = document.getElementById('detail-approve-btn');
    
    if (!modal || !bodyEl) return;

    titleEl.textContent = `Venda ${utils.formatSaleNumber(sale)}`;
    const st = utils.statusInfo(sale.status);
    statusEl.innerHTML = `<span class="badge ${st.modifier}">${st.label}</span>`;

    if (approveBtn) {
      approveBtn.hidden = (sale.status !== 'pending_approval');
    }

    bodyEl.innerHTML = `<div class="state-block"><span class="spinner"></span><p>Carregando detalhes...</p></div>`;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';

    loadDetails(sale.id);
  }

  function close() {
    const modal = document.getElementById('detail-modal');
    if (modal) modal.hidden = true;
    document.body.style.overflow = '';
  }

  async function loadDetails(saleId) {
    const bodyEl = document.getElementById('detail-body');
    try {
      const { data: items, error } = await window.db
        .from('sale_items').select('*').eq('sale_id', saleId).order('created_at');
      if (error) throw error;

      const sale = currentSale;
      const customerCpf = sale.customers?.cpf_cnpj || 'Não informado';
      const formaPagamento = utils.paymentLabel(sale.payment_method);
      
      const itemsHtml = (items || []).map(it => `
        <tr>
          <td>${it.product_name}</td>
          <td class="cell--num">${it.quantity}</td>
          <td class="cell--num">${utils.formatMoney(it.unit_price)}</td>
          <td class="cell--num">${utils.formatMoney(it.subtotal)}</td>
        </tr>
      `).join('');

      const deposit = utils.toNumber(sale.deposit_amount, 0);
      const total = utils.toNumber(sale.total, 0);
      const saldo = Math.max(0, total - deposit);

      bodyEl.innerHTML = `
        <div class="detail-section">
          <h4 class="detail-section__title">Informações da Venda</h4>
          <div class="detail-grid">
            <div class="detail-grid__item">
              <span class="detail-grid__label">Cliente</span>
              <span class="detail-grid__value">${utils.customerNameOf(sale)}</span>
            </div>
            <div class="detail-grid__item">
              <span class="detail-grid__label">CPF / CNPJ</span>
              <span class="detail-grid__value">${customerCpf}</span>
            </div>
            <div class="detail-grid__item">
              <span class="detail-grid__label">Data da Venda</span>
              <span class="detail-grid__value">${utils.formatDateTime(sale.created_at)}</span>
            </div>
            <div class="detail-grid__item">
              <span class="detail-grid__label">Forma de Pagamento</span>
              <span class="detail-grid__value">${formaPagamento}</span>
            </div>
            <div class="detail-grid__item">
              <span class="detail-grid__label">Vendedor / Criado por</span>
              <span class="detail-grid__value">${sale.created_by_name || 'Sistema'}</span>
            </div>
            <div class="detail-grid__item">
              <span class="detail-grid__label">Aprovado / Autorizado por</span>
              <span class="detail-grid__value">${sale.approved_by_name || '—'}</span>
            </div>
          </div>
        </div>

        ${sale.notes ? `
        <div class="detail-section">
          <h4 class="detail-section__title">Observações</h4>
          <p class="detail-grid__value" style="background:var(--surface-2); padding:10px; border-radius:8px; font-size:13px;">${sale.notes}</p>
        </div>
        ` : ''}

        <div class="detail-section">
          <h4 class="detail-section__title">Itens da Venda</h4>
          <table class="detail-items-table">
            <thead>
              <tr>
                <th>Produto</th>
                <th class="cell--num">Qtd</th>
                <th class="cell--num">Preço Unit.</th>
                <th class="cell--num">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml || '<tr><td colspan="4" style="text-align:center;">Nenhum item registrado.</td></tr>'}
            </tbody>
          </table>

          <div class="detail-totals">
            <div class="detail-totals__row"><span>Subtotal</span><span>${utils.formatMoney(sale.subtotal)}</span></div>
            ${utils.toNumber(sale.discount, 0) > 0 ? `<div class="detail-totals__row"><span>Desconto</span><span style="color:var(--danger)">- ${utils.formatMoney(sale.discount)}</span></div>` : ''}
            <div class="detail-totals__row detail-totals__row--grand"><span>Total</span><span>${utils.formatMoney(total)}</span></div>
            ${deposit > 0 ? `
              <div class="detail-totals__row" style="margin-top:8px; padding-top:8px; border-top:1px dashed var(--border);">
                <span>Sinal Pago</span><span>${utils.formatMoney(deposit)}</span>
              </div>
              <div class="detail-totals__row"><span style="color:var(--accent); font-weight:600;">Saldo a Receber</span><span style="color:var(--accent); font-weight:600;">${utils.formatMoney(saldo)}</span></div>
            ` : ''}
            ${utils.toNumber(sale.change_amount, 0) > 0 ? `
              <div class="detail-totals__row"><span style="color:var(--success); font-weight:600;">Troco Devolvido</span><span style="color:var(--success); font-weight:600;">${utils.formatMoney(sale.change_amount)}</span></div>
            ` : ''}
          </div>
        </div>
      `;
    } catch (e) {
      console.error('[modal-detail] erro:', e);
      bodyEl.innerHTML = `<div class="alert alert--error">Erro ao carregar os itens da venda.</div>`;
    }
  }

  DH.modalDetail = { setup, open, close };
})();