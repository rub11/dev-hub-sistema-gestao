/* =========================================================
   DEV HUB · Vendas · modal-detail.js
   Exibe os detalhes, aprovação via PIN e histórico.
   ========================================================= */
(function () {
  'use strict';
  const DH = window.DH;
  const { utils } = DH;

  let currentSale = null;

  function setup() {
    const modal = document.getElementById('detail-modal');
    if (!modal) return;

    // Fechar modal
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

    // Botão de Aprovar Venda (Injetado dinamicamente)
    const foot = modal.querySelector('.modal__foot');
    if (foot && !document.getElementById('detail-approve-btn')) {
      const approveBtn = document.createElement('button');
      approveBtn.type = 'button';
      approveBtn.className = 'btn btn--primary';
      approveBtn.id = 'detail-approve-btn';
      approveBtn.innerHTML = '<span>✓ Aprovar Venda</span>';
      approveBtn.style.marginRight = 'auto';
      approveBtn.style.background = 'var(--success)';
      approveBtn.style.color = '#fff';
      approveBtn.style.border = '0';
      approveBtn.hidden = true;
      
      const closeBtn = foot.querySelector('[data-close-modal]');
      if (closeBtn) {
        foot.insertBefore(approveBtn, closeBtn);
      } else {
        foot.appendChild(approveBtn);
      }

      approveBtn.addEventListener('click', () => {
        if (!currentSale) return;
        openPinModal(currentSale.id);
      });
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

    // Mostra o botão de aprovar APENAS se a venda estiver pendente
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
          </div>
        </div>
      `;
    } catch (e) {
      console.error('[modal-detail] erro:', e);
      bodyEl.innerHTML = `<div class="alert alert--error">Erro ao carregar os itens da venda.</div>`;
    }
  }

  function openPinModal(saleId) {
    const pinModal = document.createElement('div');
    pinModal.className = 'modal';
    pinModal.innerHTML = `
      <div class="modal__backdrop" data-close-pin></div>
      <div class="modal__dialog modal__dialog--sm" role="dialog" aria-modal="true">
        <header class="modal__head">
          <h2 class="modal__title">Autorização do Gestor</h2>
          <button type="button" class="icon-btn modal__close" data-close-pin>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </header>
        <div class="modal__body">
          <p style="font-size:13.5px; color:var(--text-soft); margin-bottom:12px;">Digite o PIN de 6 dígitos do gestor para aprovar esta venda.</p>
          <input type="password" id="gestor-pin" class="field-input" maxlength="6" inputmode="numeric" placeholder="••••••" style="font-size:24px; text-align:center; letter-spacing:8px; width:100%; padding:12px; border:2px solid var(--accent); border-radius:8px;">
          <p id="pin-error" style="color:var(--danger); font-size:13px; margin-top:8px; display:none;"></p>
        </div>
        <footer class="modal__foot">
          <button type="button" class="btn btn--ghost" data-close-pin>Cancelar</button>
          <button type="button" class="btn btn--primary" id="btn-confirm-pin">Aprovar Venda</button>
        </footer>
      </div>
    `;

    document.body.appendChild(pinModal);
    pinModal.hidden = false;
    document.body.style.overflow = 'hidden';

    const input = pinModal.querySelector('#gestor-pin');
    const errorEl = pinModal.querySelector('#pin-error');
    const confirmBtn = pinModal.querySelector('#btn-confirm-pin');
    
    setTimeout(() => input.focus(), 100);

    const closePin = () => {
      pinModal.remove();
    };

    pinModal.querySelectorAll('[data-close-pin]').forEach(el => el.addEventListener('click', closePin));

    confirmBtn.addEventListener('click', async () => {
      const pin = input.value.trim();
      if (pin.length !== 6) {
        errorEl.textContent = 'O PIN deve ter 6 dígitos.';
        errorEl.style.display = 'block';
        return;
      }

      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Verificando...';
      errorEl.style.display = 'none';

      try {
        const { error } = await window.db.rpc('approve_sale', {
          p_sale_id: saleId,
          p_pin: pin
        });

        if (error) throw error;

        if (DH.toast) DH.toast('Venda aprovada com sucesso!', 'success');
        
        closePin();
        close();
        
        if (DH.list && DH.list.loadSales) {
          DH.list.loadSales();
        }
      } catch (err) {
        console.error('[Aprovação] Erro:', err);
        errorEl.textContent = err.message || 'PIN incorreto ou erro ao aprovar.';
        errorEl.style.display = 'block';
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Aprovar Venda';
      }
    });
  }

  DH.modalDetail = { setup, open, close };
})();