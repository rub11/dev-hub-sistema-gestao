/* =========================================================
   DEV HUB · Aprovacoes · modals
   ========================================================= */
(function () {
  'use strict';

  const {
    $, escapeHTML, fmtBRL, fmtBRLFromReais, fmtDateTime, fmtSaleNumber,
    toast, db, state
  } = window.Appr;

  function pwdToggleHTML(inputId) {
    return `
      <button type="button" class="appr-pwd-toggle" data-pw-toggle="${inputId}" aria-label="Mostrar senha" aria-pressed="false">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/>
          <circle cx="12" cy="12" r="3"/>
        </svg>
      </button>`;
  }

  function bindPwdToggle(modal) {
    modal.querySelectorAll('[data-pw-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = modal.querySelector('#' + btn.dataset.pwToggle);
        if (!input) return;
        const visible = input.type === 'text';
        input.type = visible ? 'password' : 'text';
        btn.setAttribute('aria-pressed', String(!visible));
        input.focus({ preventScroll: true });
      });
    });
  }

  /* COMPRAS · Ver Detalhes com Snapshot */
  async function openViewModal(row) {
    const snap = row.snapshot_data || {};
    const items = snap.items || [];

    const modal = document.createElement('div');
    modal.className = 'appr-modal';
    modal.innerHTML = `
      <div class="appr-modal__backdrop" data-close></div>
      <div class="appr-modal__dialog appr-modal__dialog--lg">
        <header class="appr-modal__head">
          <div>
            <h3 class="appr-modal__title">${escapeHTML(snap.code || '—')}</h3>
            <p class="appr-modal__sub">
              Solicitada por ${escapeHTML(row.profiles?.name || '—')} · ${fmtDateTime(row.created_at)}
            </p>
          </div>
          <button class="appr-modal__close" data-close aria-label="Fechar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </header>
        <div class="appr-modal__body">
          <div style="display:flex;gap:12px;flex-wrap:wrap">
            <span class="appr-chip">Aguardando aprovação</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
            <div>
              <strong style="font-size:12px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em">Fornecedor</strong>
              <div style="font-size:15px;margin-top:2px">${escapeHTML(snap.supplier_name || '—')}</div>
            </div>
            <div>
              <strong style="font-size:12px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em">Valor total</strong>
              <div style="font-size:18px;font-weight:700;margin-top:2px">${fmtBRL(snap.total_cents)}</div>
            </div>
          </div>
          <h4 style="margin:4px 0 0;font-size:13.5px;font-weight:600">Itens do pedido (congelados)</h4>
          <div style="overflow-x:auto;border:1px solid var(--border);border-radius:12px">
            <table style="width:100%;border-collapse:collapse;font-size:13.5px;min-width:420px">
              <thead>
                <tr style="border-bottom:1px solid var(--border);text-align:left;color:var(--text-muted);font-size:11px;text-transform:uppercase">
                  <th style="padding:10px 14px">Descrição</th>
                  <th style="padding:10px 14px;text-align:right">Qtd</th>
                  <th style="padding:10px 14px;text-align:right">Valor</th>
                </tr>
              </thead>
              <tbody>
                ${items.map((it) => `
                  <tr style="border-bottom:1px solid var(--border)">
                    <td style="padding:10px 14px">${escapeHTML(it.description)}</td>
                    <td style="padding:10px 14px;text-align:right">${Number(it.quantity)} ${escapeHTML(it.unit || 'un')}</td>
                    <td style="padding:10px 14px;text-align:right;font-variant-numeric:tabular-nums">${fmtBRL(it.total_cents)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <footer class="appr-modal__foot">
          <button type="button" class="appr-btn appr-btn--ghost" data-close>Fechar</button>
          <button type="button" class="appr-btn appr-btn--danger" id="m-reject">Rejeitar</button>
          <button type="button" class="appr-btn appr-btn--success" id="m-approve">Aprovar</button>
        </footer>
      </div>`;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', close));

    const btnApprove = modal.querySelector('#m-approve');
    
    // TRAVA DE SEGURANÇA: Verifica o limite do cargo
    if (state.userRole !== 'admin' && state.userRole !== 'administrador' && state.userRole !== 'platform_admin') {
      const { data: rule } = await db().from('approval_rules')
        .select('max_amount_cents')
        .eq('organization_id', state.orgId)
        .eq('role_slug', state.userRole)
        .maybeSingle();

      if (rule && (snap.total_cents || 0) > rule.max_amount_cents) {
        btnApprove.disabled = true;
        btnApprove.style.opacity = '0.5';
        btnApprove.innerHTML = 'Acima do seu limite';
        toast('Esta compra excede seu limite de aprovação.', 'error');
      }
    }

    btnApprove.addEventListener('click', () => { close(); openApproveModal(row); });
    modal.querySelector('#m-reject').addEventListener('click',  () => { close(); openRejectModal(row); });
  }

  /* COMPRAS · Aprovar */
  function openApproveModal(row) {
    const snap = row.snapshot_data || {};
    const modal = document.createElement('div');
    modal.className = 'appr-modal';
    modal.innerHTML = `
      <div class="appr-modal__backdrop" data-close></div>
      <div class="appr-modal__dialog">
        <header class="appr-modal__head">
          <div>
            <h3 class="appr-modal__title">Aprovar compra</h3>
            <p class="appr-modal__sub">${escapeHTML(snap.code || '—')}</p>
          </div>
          <button class="appr-modal__close" data-close aria-label="Fechar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </header>
        <div class="appr-modal__body">
          <p style="margin:0;font-size:14px;line-height:1.55;color:var(--text-soft)">
            Ao aprovar, a compra seguirá para o <strong>recebimento</strong>. O valor total é <strong>${fmtBRL(snap.total_cents)}</strong>.
          </p>
          <div class="appr-err" id="ap-error" hidden></div>
        </div>
        <footer class="appr-modal__foot">
          <button type="button" class="appr-btn appr-btn--ghost" data-close>Cancelar</button>
          <button type="button" class="appr-btn appr-btn--success" id="ap-confirm">Aprovar e enviar</button>
        </footer>
      </div>`;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', close));

    modal.querySelector('#ap-confirm').addEventListener('click', async () => {
      const btn = modal.querySelector('#ap-confirm');
      btn.disabled = true;
      try {
        await window.Appr.approvePurchase(row.id, row.purchase_id);
        close();
        toast('Compra aprovada! Enviada para recebimento.');
        await window.Appr.reload();
      } catch (e) {
        console.error('[aprovacoes] approve:', e);
        const err = modal.querySelector('#ap-error');
        err.textContent = e.message;
        err.hidden = false;
        btn.disabled = false;
      }
    });
  }

  /* COMPRAS · Rejeitar */
  function openRejectModal(row) {
    const snap = row.snapshot_data || {};
    const modal = document.createElement('div');
    modal.className = 'appr-modal';
    modal.innerHTML = `
      <div class="appr-modal__backdrop" data-close></div>
      <div class="appr-modal__dialog">
        <header class="appr-modal__head">
          <div>
            <h3 class="appr-modal__title">Rejeitar compra</h3>
            <p class="appr-modal__sub">${escapeHTML(snap.code || '—')} · ${fmtBRL(snap.total_cents)}</p>
          </div>
          <button class="appr-modal__close" data-close aria-label="Fechar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </header>
        <div class="appr-modal__body">
          <p style="margin:0;font-size:13.5px;line-height:1.5;color:var(--text-soft)">
            A compra voltará para <strong>Rascunho</strong> e o solicitante será notificado.
          </p>
          <div class="appr-field">
            <label for="rj-reason">Motivo da rejeição *</label>
            <textarea id="rj-reason" rows="3" placeholder="Ex.: valor acima do orçamento..."></textarea>
          </div>
          <div class="appr-err" id="rj-error" hidden></div>
        </div>
        <footer class="appr-modal__foot">
          <button type="button" class="appr-btn appr-btn--ghost" data-close>Cancelar</button>
          <button type="button" class="appr-btn appr-btn--danger" id="rj-confirm">Rejeitar</button>
        </footer>
      </div>`;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', close));

    const reasonEl = modal.querySelector('#rj-reason');
    reasonEl.focus();

    modal.querySelector('#rj-confirm').addEventListener('click', async () => {
      const reason = (reasonEl.value || '').trim();
      const err = modal.querySelector('#rj-error');
      err.hidden = true;
      if (reason.length < 5) {
        err.textContent = 'Informe um motivo com pelo menos 5 caracteres.';
        err.hidden = false;
        return;
      }
      const btn = modal.querySelector('#rj-confirm');
      btn.disabled = true;
      try {
        await window.Appr.rejectPurchase(row.id, row.purchase_id, reason);
        close();
        toast('Compra rejeitada.');
        await window.Appr.reload();
      } catch (e) {
        console.error('[aprovacoes] reject:', e);
        err.textContent = e.message;
        err.hidden = false;
        btn.disabled = false;
      }
    });
  }

  /* VENDAS (Mantido igual) */
  async function openViewSaleModal(sale) {
    try {
      const items = await window.Appr.fetchSaleItems(sale.id);
      const cliente = (sale.customers && sale.customers.name) ? sale.customers.name : '—';

      const modal = document.createElement('div');
      modal.className = 'appr-modal';
      modal.innerHTML = `
        <div class="appr-modal__backdrop" data-close></div>
        <div class="appr-modal__dialog appr-modal__dialog--lg">
          <header class="appr-modal__head">
            <div>
              <h3 class="appr-modal__title">${escapeHTML(fmtSaleNumber(sale))}</h3>
              <p class="appr-modal__sub">
                Solicitada por ${escapeHTML(sale.created_by_name || '—')} · ${fmtDateTime(sale.created_at)}
              </p>
            </div>
            <button class="appr-modal__close" data-close aria-label="Fechar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </header>
          <div class="appr-modal__body">
            <div style="display:flex;gap:12px;flex-wrap:wrap">
              <span class="appr-chip">Aguardando aprovação</span>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
              <div>
                <strong style="font-size:12px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em">Cliente</strong>
                <div style="font-size:15px;margin-top:2px">${escapeHTML(cliente)}</div>
              </div>
              <div>
                <strong style="font-size:12px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em">Valor total</strong>
                <div style="font-size:18px;font-weight:700;margin-top:2px">${fmtBRLFromReais(sale.total)}</div>
              </div>
            </div>
            <h4 style="margin:4px 0 0;font-size:13.5px;font-weight:600">Itens da venda</h4>
            <div style="overflow-x:auto;border:1px solid var(--border);border-radius:12px">
              <table style="width:100%;border-collapse:collapse;font-size:13.5px;min-width:420px">
                <thead>
                  <tr style="border-bottom:1px solid var(--border);text-align:left;color:var(--text-muted);font-size:11px;text-transform:uppercase">
                    <th style="padding:10px 14px">Produto</th>
                    <th style="padding:10px 14px;text-align:right">Qtd</th>
                    <th style="padding:10px 14px;text-align:right">Preço un.</th>
                    <th style="padding:10px 14px;text-align:right">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  ${(items || []).map((it) => `
                    <tr style="border-bottom:1px solid var(--border)">
                      <td style="padding:10px 14px">${escapeHTML(it.product_name || '—')}</td>
                      <td style="padding:10px 14px;text-align:right">${Number(it.quantity)}</td>
                      <td style="padding:10px 14px;text-align:right;font-variant-numeric:tabular-nums">${fmtBRLFromReais(it.unit_price)}</td>
                      <td style="padding:10px 14px;text-align:right;font-variant-numeric:tabular-nums">${fmtBRLFromReais(it.subtotal)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
          <footer class="appr-modal__foot">
            <button type="button" class="appr-btn appr-btn--ghost" data-close>Fechar</button>
            <button type="button" class="appr-btn appr-btn--danger" id="m-reject">Rejeitar</button>
            <button type="button" class="appr-btn appr-btn--success" id="m-approve">Aprovar</button>
          </footer>
        </div>`;
      document.body.appendChild(modal);

      const close = () => modal.remove();
      modal.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', close));

      modal.querySelector('#m-approve').addEventListener('click', () => { close(); openApproveSaleModal(sale); });
      modal.querySelector('#m-reject').addEventListener('click',  () => { close(); openRejectSaleModal(sale); });
    } catch (e) {
      console.error('[aprovacoes] openViewSaleModal:', e);
      toast('Não foi possível abrir os detalhes.', 'error');
    }
  }

  function openApproveSaleModal(sale) {
    const modal = document.createElement('div');
    modal.className = 'appr-modal';
    modal.innerHTML = `
      <div class="appr-modal__backdrop" data-close></div>
      <div class="appr-modal__dialog">
        <header class="appr-modal__head">
          <div>
            <h3 class="appr-modal__title">Aprovar venda</h3>
            <p class="appr-modal__sub">${escapeHTML(fmtSaleNumber(sale))} · ${fmtBRLFromReais(sale.total)}</p>
          </div>
          <button class="appr-modal__close" data-close aria-label="Fechar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </header>
        <div class="appr-modal__body">
          <p style="margin:0;font-size:14px;line-height:1.55;color:var(--text-soft)">
            O estoque será baixado agora e a venda ficará <strong>concluída</strong>. Confirme sua senha.
          </p>
          <div class="appr-field appr-field--pwd">
            <label for="ap-pwd">Senha</label>
            <input type="password" id="ap-pwd" autocomplete="current-password" maxlength="72" />
            ${pwdToggleHTML('ap-pwd')}
          </div>
          <div class="appr-err" id="ap-error" hidden></div>
        </div>
        <footer class="appr-modal__foot">
          <button type="button" class="appr-btn appr-btn--ghost" data-close>Cancelar</button>
          <button type="button" class="appr-btn appr-btn--success" id="ap-confirm">Aprovar venda</button>
        </footer>
      </div>`;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', close));
    bindPwdToggle(modal);

    const pwdEl = modal.querySelector('#ap-pwd');
    pwdEl.focus();

    modal.querySelector('#ap-confirm').addEventListener('click', async () => {
      const err = modal.querySelector('#ap-error');
      err.hidden = true;
      const pwd = pwdEl.value;
      if (!pwd) { err.textContent = 'Informe sua senha.'; err.hidden = false; return; }

      const btn = modal.querySelector('#ap-confirm');
      btn.disabled = true;
      try {
        await window.Appr.approveSale(sale.id, pwd);
        close();
        toast('Venda aprovada! Estoque baixado.', 'success');
        await window.Appr.reload();
      } catch (e) {
        console.error('[aprovacoes] approve_sale:', e);
        err.textContent = e.message || 'Erro ao aprovar.';
        err.hidden = false;
        btn.disabled = false;
      }
    });
  }

  function openRejectSaleModal(sale) {
    const modal = document.createElement('div');
    modal.className = 'appr-modal';
    modal.innerHTML = `
      <div class="appr-modal__backdrop" data-close></div>
      <div class="appr-modal__dialog">
        <header class="appr-modal__head">
          <div>
            <h3 class="appr-modal__title">Rejeitar venda</h3>
            <p class="appr-modal__sub">${escapeHTML(fmtSaleNumber(sale))} · ${fmtBRLFromReais(sale.total)}</p>
          </div>
          <button class="appr-modal__close" data-close aria-label="Fechar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </header>
        <div class="appr-modal__body">
          <p style="margin:0;font-size:13.5px;line-height:1.5;color:var(--text-soft)">
            A venda ficará marcada como <strong>rejeitada</strong>.
          </p>
          <div class="appr-field">
            <label for="rj-reason">Motivo da rejeição *</label>
            <textarea id="rj-reason" rows="3" placeholder="Ex.: cliente não pagou..."></textarea>
          </div>
          <div class="appr-field appr-field--pwd">
            <label for="rj-pwd">Senha</label>
            <input type="password" id="rj-pwd" autocomplete="current-password" maxlength="72" />
            ${pwdToggleHTML('rj-pwd')}
          </div>
          <div class="appr-err" id="rj-error" hidden></div>
        </div>
        <footer class="appr-modal__foot">
          <button type="button" class="appr-btn appr-btn--ghost" data-close>Cancelar</button>
          <button type="button" class="appr-btn appr-btn--danger" id="rj-confirm">Rejeitar venda</button>
        </footer>
      </div>`;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', close));
    bindPwdToggle(modal);

    modal.querySelector('#rj-reason').focus();

    modal.querySelector('#rj-confirm').addEventListener('click', async () => {
      const err = modal.querySelector('#rj-error');
      err.hidden = true;
      const reason = (modal.querySelector('#rj-reason').value || '').trim();
      const pwd    = modal.querySelector('#rj-pwd').value;
      if (reason.length < 5) { err.textContent = 'Informe um motivo com pelo menos 5 caracteres.'; err.hidden = false; return; }
      if (!pwd) { err.textContent = 'Informe sua senha.'; err.hidden = false; return; }

      const btn = modal.querySelector('#rj-confirm');
      btn.disabled = true;
      try {
        await window.Appr.rejectSale(sale.id, pwd, reason);
        close();
        toast('Venda rejeitada.', 'info');
        await window.Appr.reload();
      } catch (e) {
        console.error('[aprovacoes] reject_sale:', e);
        err.textContent = e.message || 'Erro ao rejeitar.';
        err.hidden = false;
        btn.disabled = false;
      }
    });
  }

  Object.assign(window.Appr, {
    openViewModal,
    openApproveModal,
    openRejectModal,
    openViewSaleModal,
    openApproveSaleModal,
    openRejectSaleModal
  });

})();