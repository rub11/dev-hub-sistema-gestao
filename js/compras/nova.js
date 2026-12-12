/* =========================================================
   DEV HUB · Compras · nova
   ========================================================= */

(function () {
  'use strict';

  const {
    $, escapeHTML, fmtBRL, todayISO, parseBRLToCents,
    val, setVal, toast,
    STATUS_LABEL,
    API, initSupplierInline
  } = window.Cmp;

  async function pageComprasNova() {
    const form = $('#cmp-form');
    if (!form) return;

    const urlParams = new URLSearchParams(window.location.search);
    const editId = urlParams.get('id');
    const isEdit = !!editId;

    let currentStatus = 'rascunho';
    let subtotalCents = 0;
    let discountCents = 0;
    let shippingCents = 0;
    let shippingType = 'none';
    let otherCents = 0;

    const elSubtotal = $('#cmp-subtotal');
    const elTotal = $('#cmp-total');
    const elShippingDisplay = $('#cmp-shipping-display');
    const elDiscountDisplay = $('#cmp-discount-display');

    function parseValueToCents(v) {
      if (v === null || v === undefined) return 0;
      if (typeof v === 'number') return Math.round(v * 100);
      let str = String(v).replace(/[^\d,.-]/g, '');
      if (str.includes(',')) str = str.replace(/\./g, '').replace(',', '.');
      return Math.round(parseFloat(str || 0) * 100);
    }

    function updateTotalsUI() {
      const currentItems = window.CompraItemsAPI && typeof window.CompraItemsAPI.getItems === 'function' 
        ? window.CompraItemsAPI.getItems() : [];

      subtotalCents = currentItems.reduce((acc, it) => {
        const qty = Number(it.qty || it.quantity) || 0;
        const priceCents = parseValueToCents(it.price || it.unit_price);
        const itemDiscCents = parseValueToCents(it.discount);
        return acc + Math.max(0, (qty * priceCents) - itemDiscCents);
      }, 0);

      let count = currentItems.length;
      const itemsContainer = document.getElementById('cmp-items-body');
      if (subtotalCents === 0 && itemsContainer && itemsContainer.children.length > 0) {
        let domTotal = 0;
        itemsContainer.querySelectorAll('.cmp-items-card__price').forEach(el => {
          domTotal += parseValueToCents(el.textContent);
        });
        subtotalCents = domTotal;
        count = itemsContainer.children.length;
      }

      if (discountCents > subtotalCents) discountCents = subtotalCents;
      if (discountCents < 0) discountCents = 0;
      if (shippingCents < 0) shippingCents = 0;

      const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents + otherCents);

      if (elSubtotal) elSubtotal.textContent = fmtBRL(subtotalCents);
      if (elTotal) elTotal.textContent = fmtBRL(totalCents);

      const countText = count === 1 ? '1 item' : `${count} itens`;
      if (document.getElementById('items-count-badge')) document.getElementById('items-count-badge').textContent = countText;
      if (document.getElementById('items-footer-count')) document.getElementById('items-footer-count').textContent = countText;
      if (document.getElementById('items-header-total')) document.getElementById('items-header-total').textContent = fmtBRL(subtotalCents);
      if (document.getElementById('items-footer-subtotal')) document.getElementById('items-footer-subtotal').textContent = fmtBRL(subtotalCents);
      
      const footerShipping = document.getElementById('items-footer-shipping');
      if (footerShipping) {
        if (shippingType === 'none') footerShipping.textContent = 'Não informado';
        else if (shippingType === 'free') footerShipping.textContent = 'Grátis';
        else footerShipping.textContent = fmtBRL(shippingCents);
      }

      if (document.getElementById('items-footer-grand-total')) document.getElementById('items-footer-grand-total').textContent = fmtBRL(totalCents);

      if (elShippingDisplay) {
        if (shippingType === 'none') { elShippingDisplay.textContent = 'Não informado'; elShippingDisplay.className = 'cmp-values-value is-empty'; }
        else if (shippingType === 'free') { elShippingDisplay.textContent = 'Grátis'; elShippingDisplay.className = 'cmp-values-value is-free'; }
        else { elShippingDisplay.textContent = fmtBRL(shippingCents); elShippingDisplay.className = 'cmp-values-value cmp-values-value--action'; }
      }

      if (elDiscountDisplay) {
        if (discountCents === 0) { elDiscountDisplay.textContent = 'Adicionar desconto'; elDiscountDisplay.className = 'cmp-values-value is-empty'; }
        else { elDiscountDisplay.textContent = `- ${fmtBRL(discountCents)}`; elDiscountDisplay.className = 'cmp-values-value cmp-values-value--action cmp-values-value--discount'; }
      }
    }

    updateTotalsUI();

    const itemsContainerObs = document.getElementById('cmp-items-body');
    if (itemsContainerObs) {
      const observer = new MutationObserver(() => { setTimeout(updateTotalsUI, 50); });
      observer.observe(itemsContainerObs, { childList: true, subtree: true, characterData: true });
    }

    document.addEventListener('submit', (e) => {
      if (e.target && e.target.id === 'item-form') {
        setTimeout(() => {
          const itemModal = document.getElementById('item-modal');
          if (itemModal && !itemModal.hidden) itemModal.hidden = true;
          updateTotalsUI();
        }, 100);
      }
    });

    const itemSaveBtn = document.getElementById('item-save-btn');
    if (itemSaveBtn) {
      itemSaveBtn.addEventListener('click', () => {
        setTimeout(() => {
          const itemModal = document.getElementById('item-modal');
          if (itemModal && !itemModal.hidden) itemModal.hidden = true;
          updateTotalsUI();
        }, 150);
      });
    }

    if (!isEdit) {
      try {
        const code = await API.nextPurchaseCode();
        setVal('#cmp-code', code);
      } catch (e) { /* ignora */ }
    }

    const dateInput = document.getElementById('cmp-date');
    if (dateInput && !dateInput.value && !isEdit) dateInput.value = todayISO();

    const supplierSel = $('#cmp-supplier');
    if (supplierSel) {
      try {
        const list = await API.listSuppliers();
        supplierSel.innerHTML = '<option value="">— Selecione —</option>' +
          list.map((s) => `<option value="${s.id}" data-doc="${escapeHTML(s.doc || '')}">${escapeHTML(s.name)}</option>`).join('');
      } catch (e) {
        console.error(e);
        supplierSel.innerHTML = '<option value="">Erro ao carregar fornecedores</option>';
      }
      initSupplierInline(supplierSel);
    }

    // ---- MODAIS DE FRETE E DESCONTO ----
    const shipModal = $('#shipping-modal');
    const shipInput = $('#shipping-input');
    const shipRadios = document.querySelectorAll('input[name="shipping-type"]');
    const wrapperShipValue = $('#shipping-value-wrapper');

    if ($('#btn-open-shipping')) {
      $('#btn-open-shipping').addEventListener('click', () => {
        if (shippingType === 'paid') {
          document.querySelector('input[name="shipping-type"][value="paid"]').checked = true;
          shipInput.value = (shippingCents / 100).toFixed(2).replace('.', ',');
          wrapperShipValue.hidden = false;
        } else if (shippingType === 'free') {
          document.querySelector('input[name="shipping-type"][value="free"]').checked = true;
          shipInput.value = '';
          wrapperShipValue.hidden = true;
        } else {
          document.querySelector('input[name="shipping-type"][value="none"]').checked = true;
          shipInput.value = '';
          wrapperShipValue.hidden = true;
        }
        shipModal.hidden = false;
      });
    }

    shipRadios.forEach(r => r.addEventListener('change', (e) => {
      const isPaid = e.target.value === 'paid';
      wrapperShipValue.hidden = !isPaid;
      if (!isPaid) shipInput.value = '';
    }));

    document.querySelectorAll('[data-close-shipping]').forEach(el => {
      el.addEventListener('click', () => { shipModal.hidden = true; });
    });

    if ($('#btn-apply-shipping')) {
      $('#btn-apply-shipping').addEventListener('click', () => {
        const isPaid = document.querySelector('input[name="shipping-type"][value="paid"]').checked;
        const isFree = document.querySelector('input[name="shipping-type"][value="free"]').checked;
        if (isPaid) {
          shippingType = 'paid';
          let valCents = parseBRLToCents(shipInput.value);
          if (valCents < 0) valCents = 0;
          shippingCents = valCents;
        } else if (isFree) {
          shippingType = 'free';
          shippingCents = 0;
        } else {
          shippingType = 'none';
          shippingCents = 0;
        }
        updateTotalsUI();
        shipModal.hidden = true;
      });
    }

    const discModal = $('#discount-modal');
    const discInput = $('#discount-input');
    const btnRemoveDisc = $('#btn-remove-discount');
    const elDiscModalSub = $('#disc-modal-subtotal');
    const elDiscModalDisc = $('#disc-modal-discount');
    const elDiscModalTotal = $('#disc-modal-total');

    function updateDiscountPreview() {
      const valCents = parseBRLToCents(discInput.value);
      const previewDisc = Math.min(valCents, subtotalCents);
      const previewTotal = Math.max(0, subtotalCents - previewDisc + shippingCents + otherCents);

      if (elDiscModalSub) elDiscModalSub.textContent = fmtBRL(subtotalCents);
      if (elDiscModalDisc) elDiscModalDisc.textContent = `- ${fmtBRL(previewDisc)}`;
      if (elDiscModalTotal) elDiscModalTotal.textContent = fmtBRL(previewTotal);
      if (btnRemoveDisc) btnRemoveDisc.style.display = (valCents > 0 || discountCents > 0) ? 'inline-flex' : 'none';
    }

    if ($('#btn-open-discount')) {
      $('#btn-open-discount').addEventListener('click', () => {
        discInput.value = discountCents > 0 ? (discountCents / 100).toFixed(2).replace('.', ',') : '';
        updateDiscountPreview();
        discModal.hidden = false;
      });
    }

    if (discInput) discInput.addEventListener('input', updateDiscountPreview);
    document.querySelectorAll('[data-close-discount]').forEach(el => el.addEventListener('click', () => { discModal.hidden = true; }));

    if (btnRemoveDisc) {
      btnRemoveDisc.addEventListener('click', () => {
        discountCents = 0;
        discInput.value = '';
        updateTotalsUI();
        discModal.hidden = true;
      });
    }

    if ($('#btn-apply-discount')) {
      $('#btn-apply-discount').addEventListener('click', () => {
        let valCents = parseBRLToCents(discInput.value);
        if (valCents < 0) valCents = 0;
        if (valCents > subtotalCents) valCents = subtotalCents;
        discountCents = valCents;
        updateTotalsUI();
        discModal.hidden = true;
      });
    }

    if (isEdit) {
      try {
        const { purchase, items: existingItems } = await API.getPurchase(editId);
        currentStatus = purchase.status || 'rascunho';
        setVal('#cmp-code', purchase.code || '');
        setVal('#cmp-date', purchase.purchase_date || todayISO());
        setVal('#cmp-expected', purchase.expected_date || '');
        setVal('#cmp-notes', purchase.notes || '');
        if (window.CompraItemsAPI) window.CompraItemsAPI.setItems(existingItems || []);
        setTimeout(updateTotalsUI, 100);
        updateTotalsUI();
      } catch (e) { console.error(e); }
    }

    // ==========================================
    // LÓGICA DO MODAL DE APROVAÇÃO
    // ==========================================
    const apprModal = $('#approval-modal');
    const apprRoleSelect = $('#appr-role');
    const apprUserSelect = $('#appr-user');
    const apprSummaryBox = $('#appr-summary');
    let selectedApprover = null;

    document.querySelectorAll('[data-close-approval]').forEach(el => {
      el.addEventListener('click', () => apprModal.hidden = true);
    });

    apprRoleSelect.addEventListener('change', async () => {
      apprUserSelect.innerHTML = '<option value="">Carregando...</option>';
      const role = apprRoleSelect.value;
      const user = window.Auth.getStoredUser();
      
      // CORREÇÃO: Usa a instância correta do Supabase
      const supabaseClient = window.Cmp.db();
      const { data, error } = await supabaseClient.from('profiles')
        .select('id, name, email')
        .eq('organization_id', user.organization_id)
        .eq('role', role);

      if (error || !data || data.length === 0) {
        apprUserSelect.innerHTML = '<option value="">Nenhum usuário com este perfil</option>';
        return;
      }

      apprUserSelect.innerHTML = '<option value="">Selecione o responsável...</option>';
      data.forEach(u => {
        const opt = document.createElement('option');
        opt.value = u.id;
        opt.textContent = `${u.name} (${u.email})`;
        opt.dataset.email = u.email;
        opt.dataset.name = u.name;
        apprUserSelect.appendChild(opt);
      });
    });

    apprUserSelect.addEventListener('change', () => {
      const selectedOpt = apprUserSelect.selectedOptions[0];
      if (!selectedOpt || !selectedOpt.value) {
        apprSummaryBox.style.display = 'none';
        selectedApprover = null;
        return;
      }
      selectedApprover = { id: selectedOpt.value, email: selectedOpt.dataset.email, name: selectedOpt.dataset.name };
      
      $('#appr-sum-code').textContent = val('#cmp-code') || '—';
      $('#appr-sum-supplier').textContent = supplierSel.selectedOptions[0]?.textContent || '—';
      $('#appr-sum-total').textContent = elTotal.textContent;
      $('#appr-sum-email').textContent = selectedApprover.email;
      apprSummaryBox.style.display = 'block';
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const currentItems = window.CompraItemsAPI ? window.CompraItemsAPI.getItems() : [];
      if (!supplierSel.value && !val('#cmp-supplier-name-manual')) return toast('Selecione um fornecedor.', 'error');
      if (currentItems.length === 0) return toast('Adicione pelo menos 1 item.', 'error');

      apprModal.hidden = false;
      apprRoleSelect.value = 'gestor';
      apprRoleSelect.dispatchEvent(new Event('change'));
    });

    $('#btn-confirm-approval').addEventListener('click', async () => {
      if (!selectedApprover) return toast('Selecione um responsável.', 'error');
      
      const btn = $('#btn-confirm-approval');
      btn.disabled = true;
      btn.textContent = 'Enviando...';

      try {
        const currentItems = window.CompraItemsAPI ? window.CompraItemsAPI.getItems() : [];
        const itemsPayload = currentItems.map((it) => ({
          product_id: it.productId || null,
          description: it.name || 'Item',
          unit: it.unit || 'un',
          quantity: Number(it.qty || it.quantity) || 0,
          unit_price_cents: parseValueToCents(it.price || it.unit_price),
          discount_cents: parseValueToCents(it.discount),
          total_cents: Math.max(0, (Number(it.qty || it.quantity) * parseValueToCents(it.price || it.unit_price)) - parseValueToCents(it.discount))
        }));

        const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents + otherCents);

        const savedPurchase = await API.createPurchase({
          status: 'pendente_aprovacao',
          supplier_id: supplierSel.value || null,
          supplier_name: supplierSel.selectedOptions[0]?.textContent || val('#cmp-supplier-name-manual'),
          supplier_doc: val('#cmp-supplier-doc') || null,
          subtotal_cents: subtotalCents,
          discount_cents: discountCents,
          shipping_cents: shippingCents,
          other_cents: otherCents,
          total_cents: totalCents,
          payment_method: val('#cmp-payment-method') || null,
          payment_terms: val('#cmp-payment-terms') || null,
          installments: Number(val('#cmp-installments')) || 1,
          first_due_date: val('#cmp-first-due') || null,
          purchase_date: val('#cmp-date') || todayISO(),
          expected_date: val('#cmp-expected') || null,
          notes: val('#cmp-notes') || null,
          invoice_number: val('#cmp-invoice') || null,
          code: val('#cmp-code') || ('COMP-' + Date.now()),
          items: itemsPayload
        });

        await API.requestApproval(savedPurchase.id, {
          code: savedPurchase.code,
          supplier_name: savedPurchase.supplier_name,
          total_cents: savedPurchase.total_cents,
          subtotal_cents: savedPurchase.subtotal_cents,
          shipping_cents: savedPurchase.shipping_cents,
          notes: savedPurchase.notes,
          approver_email: selectedApprover.email,
          approver_name: selectedApprover.name
        }, itemsPayload);

        toast('Solicitação enviada para ' + selectedApprover.name, 'success');
        setTimeout(() => { window.location.href = 'compras.html'; }, 1000);

      } catch (err) {
        console.error(err);
        toast('Erro ao enviar: ' + err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Confirmar Envio';
      }
    });
  }

  window.Cmp.pageComprasNova = pageComprasNova;
})();