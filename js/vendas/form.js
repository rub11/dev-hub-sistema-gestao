(function () {
  'use strict';
  const DH = window.DH;
  const { state, utils } = DH;

  const formEls = {};

  function els() { return formEls; }

  /* =========================================================
     SETUP
     ========================================================= */
  function setupFormView() {
    const back = document.getElementById('back-to-list');
    const cancel = document.getElementById('cancel-sale');
    if (back) back.addEventListener('click', closeFormView);
    if (cancel) cancel.addEventListener('click', closeFormView);
  }

  function setupSaleForm() {
    formEls.form        = document.getElementById('sale-form');
    formEls.customer    = document.getElementById('sale-customer');
    formEls.cartBody    = document.getElementById('cart-body');
    formEls.cartWrap    = document.getElementById('cart-wrap');
    formEls.cartEmpty   = document.getElementById('cart-empty');
    formEls.discount    = document.getElementById('sale-discount');
    formEls.discountPct = document.getElementById('sale-discount-pct');
    formEls.deposit     = document.getElementById('sale-deposit');
    formEls.depositMethod = document.getElementById('sale-deposit-method');
    formEls.depositMethodRow = document.getElementById('deposit-method-row');
    formEls.totalSub    = document.getElementById('total-subtotal');
    formEls.totalTotal  = document.getElementById('total-total');
    formEls.notes       = document.getElementById('sale-notes');
    formEls.noStock     = document.getElementById('sale-no-stock');
    formEls.validUntil  = document.getElementById('sale-valid-until');
    formEls.feedback    = document.getElementById('sale-form-feedback');
    formEls.submitBtn   = document.getElementById('submit-sale-btn');

    if (!formEls.form) return;

    if (formEls.discount) {
      formEls.discount.addEventListener('input', () => {
        state.lastDiscountEdit = 'brl';
        state.appliedMethodDiscount = null;
        DH.cart.recalc();
      });
    }
    if (formEls.discountPct) {
      formEls.discountPct.addEventListener('input', () => {
        state.lastDiscountEdit = 'pct';
        state.appliedMethodDiscount = null;
        DH.cart.recalc();
      });
    }
    if (formEls.deposit) {
      formEls.deposit.addEventListener('input', () => {
        DH.cart.recalc();
        if (formEls.depositMethodRow) {
          const val = utils.toNumber(formEls.deposit.value, 0);
          formEls.depositMethodRow.hidden = val <= 0;
        }
      });
    }
    if (formEls.noStock) {
      formEls.noStock.addEventListener('change', () => {
        state.noStock = formEls.noStock.checked;
        DH.cart.render();
        DH.cart.recalc();
        if (DH.productSearch && DH.productSearch.onToggleNoStock) DH.productSearch.onToggleNoStock();
        if (DH.draft && DH.draft.saveDebounced) DH.draft.saveDebounced();
      });
    }

    if (DH.payments) DH.payments.setup();

    const newCustomerBtn = document.getElementById('new-customer-btn');
    if (newCustomerBtn) {
      newCustomerBtn.addEventListener('click', () => {
        if (DH.customerModal && typeof DH.customerModal.open === 'function') {
          DH.customerModal.open();
        } else {
          DH.toast('Módulo de cadastro de parceiro não carregado.', 'error');
        }
      });
    }

    if (DH.installments) DH.installments.setup();

    formEls.form.addEventListener('submit', onSubmit);

    refreshSubmitEnabled();

    setTimeout(() => {
      const urlParams = new URLSearchParams(window.location.search);
      const isQuoteMode = urlParams.get('tipo') === 'orcamento' || urlParams.get('novo') === 'orcamento';
      
      if (isQuoteMode) {
        openNewQuote();
      } else if (urlParams.get('editar_orcamento')) {
        openEditQuote(urlParams.get('editar_orcamento'));
      }
    }, 100);
  }

  /* =========================================================
     FORMAS DE PAGAMENTO
     ========================================================= */
  async function loadPaymentMethods() {
    const FALLBACK = [
      { code:'cash',          label:'Dinheiro',                 category:'cash',     active:true, discount_type:'none' },
      { code:'pix',           label:'Pix',                      category:'pix',      active:true, discount_type:'none' },
      { code:'debit_card',    label:'Cartão de Débito',         category:'debit',    active:true, discount_type:'none' },
      { code:'credit_card',   label:'Cartão de Crédito',        category:'credit',   active:true, discount_type:'none' },
      { code:'check',         label:'Cheque',                   category:'check',    active:true, discount_type:'none' },
      { code:'meal_voucher',  label:'Vale Alimentação (VA)',    category:'voucher',  active:true, discount_type:'none' },
      { code:'food_voucher',  label:'Vale Refeição (VR)',       category:'voucher',  active:true, discount_type:'none' },
      { code:'boleto',        label:'Boleto',                   category:'other',    active:true, discount_type:'none' },
      { code:'transfer',      label:'Transferência',            category:'transfer', active:true, discount_type:'none' },
      { code:'other',         label:'Outro',                    category:'other',    active:true, discount_type:'none' }
    ];

    try {
      const { data, error } = await window.db
        .from('payment_methods')
        .select('*')
        .eq('active', true)
        .order('sort_order', { ascending: true });

      if (error) throw error;

      const rawData = (data && data.length > 0) ? data : FALLBACK;
      
      const uniqueMethods = [];
      const seen = new Set();
      rawData.forEach(m => {
        if (!seen.has(m.code)) {
          seen.add(m.code);
          uniqueMethods.push(m);
        }
      });

      state.paymentMethods = uniqueMethods;
    } catch (e) {
      console.warn('[DEV HUB] loadPaymentMethods falhou, usando fallback:', e);
      state.paymentMethods = FALLBACK;
    }

    if (formEls.depositMethod) {
      formEls.depositMethod.innerHTML = '<option value="">Selecione...</option>';
      state.paymentMethods.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m.code;
        opt.textContent = m.label;
        formEls.depositMethod.appendChild(opt);
      });
    }

    if (DH.payments && typeof DH.payments.render === 'function') {
      DH.payments.render();
    }
  }

  function applyMethodDiscount() { return; }

  /* =========================================================
     Habilita/desabilita botão Finalizar
     ========================================================= */
  function refreshSubmitEnabled() {
    if (!formEls.submitBtn) return;
    if (state.submitting) return;

    const isQuote = state.formMode === 'quote' || state.formMode === 'quote_edit';
    
    const depositVal = formEls.deposit ? utils.toNumber(formEls.deposit.value, 0) : 0;
    const totalVal = DH.payments ? DH.payments.getTotal() : 0;
    const depositCoversTotal = depositVal >= totalVal && totalVal > 0;

    const hasPayment = isQuote ? true : (DH.payments ? DH.payments.hasPayment() : true);
    const hasItems   = Array.isArray(state.cart) && state.cart.length > 0;

    const isReady = hasItems && (hasPayment || depositCoversTotal);

    formEls.submitBtn.disabled = !isReady;
    formEls.submitBtn.classList.toggle('is-disabled', !isReady);
  }

  function showView(name) {
    const list = document.getElementById('view-list');
    const form = document.getElementById('view-form');
    if (!list || !form) return;
    const isForm = name === 'form';
    list.hidden = isForm;
    form.hidden = !isForm;
    if (isForm) window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* =========================================================
     NOVA VENDA
     ========================================================= */
  async function openFormView() {
    if (!state.perms.create) {
      DH.toast('Você não tem permissão para criar vendas.', 'error');
      return;
    }
    state.editingSaleId = null;
    state.editingSale = null;
    state.correctingSaleId = null;
    state.correctingSale = null;
    state.convertingFromQuote = null;
    state.editingQuoteId = null;
    state.noStock = false;
    state.appliedMethodDiscount = null;

    if (formEls.noStock) formEls.noStock.checked = false;
    if (formEls.deposit) formEls.deposit.value = '0';
    if (formEls.depositMethodRow) formEls.depositMethodRow.hidden = true;
    if (formEls.depositMethod) formEls.depositMethod.value = '';

    setFormMode('create');
    showView('form');

    const quoteValidField = document.getElementById('quote-valid-field');
    if (quoteValidField) quoteValidField.hidden = true;
    
    const noStockField = document.getElementById('no-stock-field');
    if (noStockField) noStockField.hidden = false;
    
    const paymentsField = document.getElementById('payments-field');
    if (paymentsField) paymentsField.style.display = 'block';

    if (DH.installments) DH.installments.reset();
    if (DH.payments) DH.payments.reset();

    if (!state.formDataLoaded) await loadFormData();
    refreshSubmitEnabled();
  }

  /* =========================================================
     NOVO ORÇAMENTO
     ========================================================= */
  async function openNewQuote() {
    if (!state.perms.create) {
      DH.toast('Você não tem permissão para criar orçamentos.', 'error');
      return;
    }
    state.editingSaleId = null;
    state.editingSale = null;
    state.correctingSaleId = null;
    state.correctingSale = null;
    state.convertingFromQuote = null;
    state.editingQuoteId = null;
    state.noStock = false;
    state.appliedMethodDiscount = null;

    if (formEls.noStock) formEls.noStock.checked = false;
    if (formEls.deposit) formEls.deposit.value = '0';
    if (formEls.depositMethodRow) formEls.depositMethodRow.hidden = true;
    if (formEls.depositMethod) formEls.depositMethod.value = '';

    setFormMode('quote');
    showView('form');

    const quoteValidField = document.getElementById('quote-valid-field');
    if (quoteValidField) quoteValidField.hidden = false;
    
    const noStockField = document.getElementById('no-stock-field');
    if (noStockField) noStockField.hidden = true;
    
    const paymentsField = document.getElementById('payments-field');
    if (paymentsField) paymentsField.style.display = 'none';

    if (DH.installments) DH.installments.reset();
    if (DH.payments) DH.payments.reset();

    if (!state.formDataLoaded) await loadFormData();
    refreshSubmitEnabled();
  }

  /* =========================================================
     EDITAR ORÇAMENTO
     ========================================================= */
  async function openEditQuote(quoteId) {
    if (!state.perms.create) {
      DH.toast('Você não tem permissão para editar orçamentos.', 'error');
      return;
    }
    state.editingQuoteId = quoteId;
    state.editingSaleId = null;
    state.editingSale = null;
    state.correctingSaleId = null;
    state.correctingSale = null;
    state.convertingFromQuote = null;
    state.noStock = false;
    state.appliedMethodDiscount = null;

    showView('form');

    const quoteValidField = document.getElementById('quote-valid-field');
    if (quoteValidField) quoteValidField.hidden = false;
    
    const noStockField = document.getElementById('no-stock-field');
    if (noStockField) noStockField.hidden = true;
    
    const paymentsField = document.getElementById('payments-field');
    if (paymentsField) paymentsField.style.display = 'none';

    if (DH.installments) DH.installments.reset();
    if (!state.formDataLoaded) await loadFormData();

    try {
      const { data: quote, error } = await window.db.from('quotes').select('*').eq('id', quoteId).single();
      if (error) throw error;

      const { data: items } = await window.db.from('quote_items').select('*').eq('quote_id', quoteId).order('created_at');

      state.cart = (items || []).map(it => ({
        product_id: it.product_id,
        product_name: it.product_name,
        unit_price: utils.toNumber(it.unit_price, 0),
        quantity: utils.toInteger(it.quantity, 0),
        subtotal: utils.toNumber(it.subtotal, 0),
        stock_available: (utils.findProduct(it.product_id) || {}).stock || 0
      }));

      formEls.customer.value = quote.customer_id || '';
      formEls.discount.value = String(utils.toNumber(quote.discount, 0));
      formEls.notes.value = quote.notes || '';
      if (formEls.validUntil && quote.valid_until) formEls.validUntil.value = quote.valid_until;
      
      if (formEls.deposit) formEls.deposit.value = String(utils.toNumber(quote.deposit_amount, 0));
      if (formEls.depositMethod && quote.deposit_method) formEls.depositMethod.value = quote.deposit_method;
      
      if (formEls.depositMethodRow) {
        formEls.depositMethodRow.hidden = utils.toNumber(quote.deposit_amount, 0) <= 0;
      }

      setFormMode('quote_edit', quote);
      DH.cart.render();
      DH.cart.recalc();
      refreshSubmitEnabled();

    } catch (err) {
      console.error('[DEV HUB] Erro ao carregar orçamento:', err);
      DH.toast('Não foi possível carregar o orçamento.', 'error');
      closeFormView();
    }
  }

  /* =========================================================
     EDITAR VENDA / CORRIGIR
     ========================================================= */
  async function openEditSale(sale) {
    if (!state.perms.edit) {
      DH.toast('Você não tem permissão para editar vendas.', 'error');
      return;
    }
    state.editingSaleId = sale.id;
    state.editingSale = sale;
    state.correctingSaleId = null;
    state.correctingSale = null;
    state.convertingFromQuote = null;
    state.editingQuoteId = null;
    state.noStock = false;
    state.appliedMethodDiscount = null;
    if (formEls.noStock) formEls.noStock.checked = false;

    showView('form');

    const quoteValidField = document.getElementById('quote-valid-field');
    if (quoteValidField) quoteValidField.hidden = true;
    
    const noStockField = document.getElementById('no-stock-field');
    if (noStockField) noStockField.hidden = false;
    
    const paymentsField = document.getElementById('payments-field');
    if (paymentsField) paymentsField.style.display = 'block';

    if (DH.installments) DH.installments.reset();
    if (!state.formDataLoaded) await loadFormData();

    const items = await fetchSaleItems(sale.id);
    state.cart = items.map(it => ({
      product_id: it.product_id,
      product_name: it.product_name,
      unit_price: utils.toNumber(it.unit_price, 0),
      quantity: utils.toInteger(it.quantity, 0),
      subtotal: utils.toNumber(it.subtotal, 0),
      stock_available: (utils.findProduct(it.product_id) || {}).stock || 0
    }));

    formEls.customer.value = sale.customer_id || '';
    formEls.discount.value = String(utils.toNumber(sale.discount, 0));
    if (formEls.deposit) formEls.deposit.value = String(utils.toNumber(sale.deposit_amount, 0));
    
    if (formEls.depositMethod && sale.deposit_method) formEls.depositMethod.value = sale.deposit_method;
    if (formEls.depositMethodRow) {
      formEls.depositMethodRow.hidden = utils.toNumber(sale.deposit_amount, 0) <= 0;
    }

    const subSaved = utils.toNumber(sale.subtotal, 0);
    const dscSaved = utils.toNumber(sale.discount, 0);
    if (formEls.discountPct) {
      formEls.discountPct.value = subSaved > 0
        ? String(utils.round2(dscSaved / subSaved * 100)) : '0';
    }
    state.lastDiscountEdit = 'brl';

    formEls.notes.value = sale.notes || '';

    if (DH.payments) DH.payments.loadFromSale(sale);

    setFormMode('edit', sale);
    DH.cart.render();
    DH.cart.recalc();
    refreshSubmitEnabled();
  }

  async function openCorrectSale(sale) {
    if (!state.perms.correct) {
      DH.toast('Apenas supervisores podem corrigir vendas.', 'error');
      return;
    }
    if (sale.status === 'corrected' || sale.status === 'replaced' || sale.corrected_at) {
      DH.toast('Esta venda já foi corrigida.', 'info');
      return;
    }
    state.correctingSaleId = sale.id;
    state.correctingSale = sale;
    state.editingSaleId = null;
    state.editingSale = null;
    state.convertingFromQuote = null;
    state.editingQuoteId = null;
    state.noStock = false;
    state.appliedMethodDiscount = null;
    if (formEls.noStock) formEls.noStock.checked = false;

    showView('form');

    const quoteValidField = document.getElementById('quote-valid-field');
    if (quoteValidField) quoteValidField.hidden = true;
    
    const noStockField = document.getElementById('no-stock-field');
    if (noStockField) noStockField.hidden = false;
    
    const paymentsField = document.getElementById('payments-field');
    if (paymentsField) paymentsField.style.display = 'block';

    if (DH.installments) DH.installments.reset();
    if (!state.formDataLoaded) await loadFormData();

    const items = await fetchSaleItems(sale.id);
    state.cart = items.map(it => ({
      product_id: it.product_id,
      product_name: it.product_name,
      unit_price: utils.toNumber(it.unit_price, 0),
      quantity: utils.toInteger(it.quantity, 0),
      subtotal: utils.toNumber(it.subtotal, 0),
      stock_available: (utils.findProduct(it.product_id) || {}).stock || 0
    }));

    formEls.customer.value = sale.customer_id || '';
    formEls.discount.value = String(utils.toNumber(sale.discount, 0));
    if (formEls.deposit) formEls.deposit.value = String(utils.toNumber(sale.deposit_amount, 0));
    
    if (formEls.depositMethod && sale.deposit_method) formEls.depositMethod.value = sale.deposit_method;
    if (formEls.depositMethodRow) {
      formEls.depositMethodRow.hidden = utils.toNumber(sale.deposit_amount, 0) <= 0;
    }

    const subSaved = utils.toNumber(sale.subtotal, 0);
    const dscSaved = utils.toNumber(sale.discount, 0);
    if (formEls.discountPct) {
      formEls.discountPct.value = subSaved > 0
        ? String(utils.round2(dscSaved / subSaved * 100)) : '0';
    }
    state.lastDiscountEdit = 'brl';

    formEls.notes.value = sale.notes || '';

    if (DH.payments) DH.payments.loadFromSale(sale);

    setFormMode('correct', sale);
    DH.cart.render();
    DH.cart.recalc();
    refreshSubmitEnabled();
  }

  /* =========================================================
     MODOS
     ========================================================= */
  function setFormMode(mode, sale) {
    state.formMode = mode;
    const title = document.querySelector('#view-form .page-head__title');
    const sub = document.querySelector('#view-form .page-head__sub');
    const submitLabel = formEls.submitBtn ? formEls.submitBtn.querySelector('.btn__label') : null;

    if (mode === 'edit') {
      if (title) title.textContent = 'Editar venda ' + utils.formatSaleNumber(sale);
      if (sub) sub.textContent = 'Alterações serão registradas no histórico com seu nome e horário.';
      if (submitLabel) submitLabel.textContent = 'Salvar alterações';
      return;
    }
    if (mode === 'correct') {
      if (title) title.textContent = 'Corrigir venda ' + utils.formatSaleNumber(sale);
      if (sub) sub.textContent = 'A venda original ficará marcada como "Corrigida". Uma nova venda será criada.';
      if (submitLabel) submitLabel.textContent = 'Salvar correção';
      return;
    }
    if (mode === 'quote') {
      if (title) title.textContent = 'Novo orçamento';
      if (sub) sub.textContent = 'Orçamentos podem incluir itens sem estoque — a falta será tratada na hora de virar venda.';
      if (submitLabel) submitLabel.textContent = 'Salvar orçamento';
      return;
    }
    if (mode === 'quote_edit') {
      const num = sale && sale.quote_number != null
        ? 'ORC-' + String(sale.quote_number).padStart(6, '0')
        : '';
      if (title) title.textContent = 'Editar orçamento ' + num;
      if (sub) sub.textContent = 'Alterações serão salvas no orçamento.';
      if (submitLabel) submitLabel.textContent = 'Salvar alterações';
      return;
    }
    if (mode === 'from_quote') {
      if (title) title.textContent = 'Converter orçamento ' + (DH.quotes ? DH.quotes.fmtQuoteNumber(sale) : '');
      if (sub) sub.textContent = 'Confira os itens e finalize a venda. O orçamento será marcado como convertido.';
      if (submitLabel) submitLabel.textContent = 'Finalizar venda';
      return;
    }
    if (title) title.textContent = 'Nova venda';
    if (sub) sub.textContent = 'Selecione o cliente, adicione produtos e finalize.';
    if (submitLabel) submitLabel.textContent = 'Finalizar venda';
  }

  function closeFormView() {
    if (state.submitting) return;
    DH.cart.reset();
    state.editingSaleId = null;
    state.editingSale = null;
    state.correctingSaleId = null;
    state.correctingSale = null;
    state.convertingFromQuote = null;
    state.editingQuoteId = null;
    state.noStock = false;
    state.formMode = null;
    state.appliedMethodDiscount = null;

    if (DH.installments) DH.installments.reset();
    if (DH.payments) DH.payments.reset();

    const quoteValidField = document.getElementById('quote-valid-field');
    if (quoteValidField) quoteValidField.hidden = true;
    
    const noStockField = document.getElementById('no-stock-field');
    if (noStockField) noStockField.hidden = false;
    
    const paymentsField = document.getElementById('payments-field');
    if (paymentsField) paymentsField.style.display = 'block';

    if (formEls.deposit) formEls.deposit.value = '0';
    if (formEls.depositMethodRow) formEls.depositMethodRow.hidden = true;
    if (formEls.depositMethod) formEls.depositMethod.value = '';

    showView('list');

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('novo') === 'orcamento' || urlParams.get('tipo') === 'orcamento' || urlParams.get('editar_orcamento')) {
       window.location.href = 'orcamentos.html';
    }
  }

  /* =========================================================
     CARREGAR DADOS 
     ========================================================= */
  async function loadFormData() {
    state.formDataLoaded = false;
    
    console.log('[DEV HUB] Buscando clientes e produtos no banco...');

    const [customersRes, productsRes] = await Promise.all([
      window.db.from('customers')
        .select('*') 
        .order('name', { ascending: true }),
      window.db.from('products')
        .select('id, name, code, barcode, description, image_url, price, stock, minimum_stock, active')
        .eq('active', true).order('name', { ascending: true })
    ]);

    if (customersRes.error) {
      console.error('[DEV HUB] ERRO AO BUSCAR CLIENTES:', customersRes.error);
      DH.toast('Erro ao carregar clientes: ' + customersRes.error.message, 'error');
    }

    if (productsRes.error) {
      console.error('[DEV HUB] ERRO AO BUSCAR PRODUTOS:', productsRes.error);
    }

    state.customers = customersRes.data || [];
    state.products = productsRes.data || [];
    
    populateCustomerSelect();

    await loadPaymentMethods();

    state.formDataLoaded = true;
  }

  function populateCustomerSelect() {
    const select = document.getElementById('sale-customer');
    if (!select) return;
    const currentValue = select.value;
    while (select.options.length > 1) select.remove(1);
    (state.customers || []).forEach(c => {
      const option = document.createElement('option');
      option.value = c.id;
      option.textContent = c.name || '(sem nome)';
      select.appendChild(option);
    });
    if (currentValue) select.value = currentValue;
  }

  function addCustomerToSelect(customer) {
    if (!customer || !customer.id) return;
    if (!Array.isArray(state.customers)) state.customers = [];
    const idx = state.customers.findIndex(c => c.id === customer.id);
    if (idx >= 0) state.customers[idx] = customer;
    else state.customers.push(customer);
    state.customers.sort((a, b) =>
      (a.name || '').localeCompare((b.name || ''), 'pt-BR')
    );
    populateCustomerSelect();
  }

  /* =========================================================
     SUBMIT (Com Modal de Conferência)
     ========================================================= */
  async function onSubmit(event) {
    event.preventDefault();
    if (state.submitting) return;
    DH.cart.clearFeedback();

    const mode = state.formMode;
    const warnEl = document.getElementById('payment-warn');

    // Validações básicas
    if (mode !== 'quote' && mode !== 'quote_edit') {
      const depositVal = formEls.deposit ? utils.toNumber(formEls.deposit.value, 0) : 0;
      const totalVal = DH.payments ? DH.payments.getTotal() : 0;
      const depositCoversTotal = depositVal >= totalVal && totalVal > 0;

      if (!DH.payments.hasPayment() && !depositCoversTotal) {
        if (warnEl) warnEl.hidden = false;
        DH.cart.showFeedback('Aloque o valor total entre as formas de pagamento ou preencha o Valor Pago.');
        return;
      }
      if (warnEl) warnEl.hidden = true;
    }

    if (mode === 'correct') {
      if (!state.perms.correct) { DH.cart.showFeedback('Apenas supervisores podem corrigir vendas.'); return; }
    } else if (mode === 'edit') {
      if (!state.perms.edit) { DH.cart.showFeedback('Você não tem permissão para editar vendas.'); return; }
    } else {
      if (!state.perms.create) { DH.cart.showFeedback('Você não tem permissão para criar.'); return; }
    }

    if (state.cart.length === 0) {
      DH.cart.showFeedback('Adicione pelo menos um produto.');
      return;
    }

    // Validação de estoque
    for (let i = 0; i < state.cart.length; i += 1) {
      const item = state.cart[i];
      if (item.quantity <= 0) {
        DH.cart.showFeedback('Quantidade inválida.');
        return;
      }
    }

    const temSemEstoque = state.cart.some(it => it.quantity > it.stock_available);

    if (mode !== 'quote' && mode !== 'quote_edit') {
      const allowNoStock = !!state.noStock;
      if (temSemEstoque && !allowNoStock) {
        if (mode === 'from_quote') {
          state.noStock = true;
          if (formEls.noStock) formEls.noStock.checked = true;
          DH.toast('Itens sem estoque detectados — a venda seguirá para aprovação do gestor.', 'info');
        } else {
          DH.cart.showFeedback(
            'Há itens sem estoque no carrinho. Marque "Vender sem estoque" para que a venda vá para aprovação do gestor.'
          );
          return;
        }
      }
    }

    // Monta Payload
    const subtotal = utils.round2(state.cart.reduce((sum, item) =>
      sum + utils.toNumber(item.subtotal, 0), 0));

    let discount = utils.toNumber(formEls.discount.value, 0);
    if (!Number.isFinite(discount) || discount < 0) discount = 0;
    if (discount > subtotal) discount = subtotal;

    const total = utils.round2(subtotal - discount);
    if (total < 0) { DH.cart.showFeedback('O total não pode ser negativo.'); return; }

    let depositAmount = formEls.deposit ? utils.toNumber(formEls.deposit.value, 0) : 0;
    if (!Number.isFinite(depositAmount) || depositAmount < 0) depositAmount = 0;
    if (depositAmount > total) depositAmount = total;

    const paymentsList = mode === 'quote' || mode === 'quote_edit' ? [] : DH.payments.getPayments();
    const primary      = mode === 'quote' || mode === 'quote_edit' ? null : DH.payments.getPrimary();
    const method       = (state.paymentMethods || []).find(m => m.code === (primary && primary.payment_method));
    const methodRequiresApproval = !!(method && method.requires_approval);
    const changeAmount = (mode === 'quote' || mode === 'quote_edit') ? 0 : DH.payments.getChangeAmount();

    const payload = {
      customer_id: formEls.customer.value || null,
      subtotal,
      discount: utils.round2(discount),
      total,
      deposit_amount: utils.round2(depositAmount),
      deposit_method: formEls.depositMethod ? formEls.depositMethod.value : null,
      payment_method: primary ? primary.payment_method : '',
      payments: paymentsList,
      notes: formEls.notes.value.trim() || '',
      allow_no_stock: !!state.noStock,
      method_requires_approval: methodRequiresApproval,
      installment_count: primary ? primary.installment_count : null,
      installment_value: primary ? primary.installment_value : null,
      valid_until: formEls.validUntil && formEls.validUntil.value ? formEls.validUntil.value : null,
      items: state.cart.map(item => ({
        product_id: item.product_id,
        product_name: item.product_name,
        quantity: item.quantity,
        unit_price: utils.round2(item.unit_price),
        subtotal: utils.round2(item.subtotal)
      })),
      change_amount: changeAmount
    };

    // Orçamentos vão direto
    if (mode === 'quote' || mode === 'quote_edit') { await submitQuote(payload); return; }

    // Edição/Correção pedem senha antes
    if (mode === 'correct') {
      const saleLabel = state.correctingSale ? utils.formatSaleNumber(state.correctingSale) : '#—';
      DH.modalPassword.request(
        'Para corrigir a venda ' + saleLabel + ', confirme sua senha.',
        async pwd => { await submitCorrection(payload, pwd); }
      );
      return;
    }

    if (mode === 'edit') {
      const saleLabel = state.editingSale ? utils.formatSaleNumber(state.editingSale) : '#—';
      DH.modalPassword.request(
        'Para salvar as alterações da venda ' + saleLabel + ', confirme sua senha.',
        async pwd => { await submitEdit(payload, pwd); }
      );
      return;
    }

    // Nova venda: Abre o MODAL DE CONFERÊNCIA
    openConferenceModal(payload);
  }

  /* =========================================================
     MODAL DE CONFERÊNCIA FINANCEIRA
     ========================================================= */
  function openConferenceModal(payload) {
    const modal = document.getElementById('conference-modal');
    const body = document.getElementById('conf-body');
    const btnBack = document.getElementById('btn-conf-back');
    const btnBack2 = document.getElementById('btn-conf-back-2');
    const btnConfirm = document.getElementById('btn-conf-confirm');
    
    if (!modal || !body) {
      // Se o HTML do modal não existir, salva direto para não travar
      submitCreate(payload);
      return;
    }

    // Pega os dados consolidados do payments.js
    const b = DH.payments.getBreakdown();

    // Monta linhas de pagamento
    let payRows = '';
    payload.payments.forEach(p => {
      const label = DH.utils.paymentLabel(p.payment_method);
      payRows += `
        <div class="conf-row">
          <span>${label}</span>
          <span>${utils.formatMoney(p.amount)}</span>
        </div>
      `;
    });

    // Bloco do Troco
    let changeHtml = '';
    if (b.change > 0) {
      changeHtml = `
        <div class="conf-highlight">
          <span class="conf-highlight-label">Troco a Devolver</span>
          <div class="conf-highlight-value">${utils.formatMoney(b.change)}</div>
        </div>
      `;
    }

    body.innerHTML = `
      <div class="conf-receipt">
        <div class="conf-row" style="margin-bottom:12px; padding-bottom:12px; border-bottom:1px dashed var(--border);">
          <span>Subtotal (Itens)</span>
          <span>${utils.formatMoney(payload.subtotal)}</span>
        </div>
        ${payload.discount > 0 ? `
        <div class="conf-row">
          <span>Desconto</span>
          <span style="color:var(--danger)">- ${utils.formatMoney(payload.discount)}</span>
        </div>
        ` : ''}
        <div class="conf-row total">
          <span>Total da Venda</span>
          <span>${utils.formatMoney(payload.total)}</span>
        </div>
      </div>

      <h4 style="margin: 16px 0 8px; font-size: 12px; text-transform: uppercase; color: var(--text-muted);">Formas de Pagamento</h4>
      <div class="conf-receipt" style="background: transparent; padding: 0; border: 0;">
        ${payRows}
        ${b.cashTendered > 0 ? `
        <div class="conf-row" style="margin-top:8px; padding-top:8px; border-top:1px dashed var(--border);">
          <span>Dinheiro Recebido</span>
          <span>${utils.formatMoney(b.cashTendered)}</span>
        </div>
        ` : ''}
      </div>

      ${changeHtml}
    `;

    const closeModal = () => modal.hidden = true;
    btnBack.onclick = closeModal;
    btnBack2.onclick = closeModal;

    // O botão confirmar realmente salva
    btnConfirm.onclick = async () => {
      btnConfirm.disabled = true;
      btnConfirm.innerHTML = '<span class="spinner"></span> Salvando...';
      modal.hidden = true;
      
      await submitCreate(payload);
      
      // Reset do botão caso a venda dê erro e o usuário tente de novo
      btnConfirm.disabled = false;
      btnConfirm.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px"><path d="M20 6 9 17l-5-5"/></svg>
        <span>Confirmar e Finalizar</span>
      `;
    };

    modal.hidden = false;
  }

  /* =========================================================
     RPCs
     ========================================================= */
  async function submitCreate(payload) {
    setSubmitting(true);
    try {
      const { data, error } = await window.db.rpc('create_sale', {
        p_customer_id: payload.customer_id,
        p_subtotal: payload.subtotal,
        p_discount: payload.discount,
        p_total: payload.total,
        p_payment_method: payload.payment_method,
        p_notes: payload.notes,
        p_items: payload.items,
        p_allow_no_stock: payload.allow_no_stock,
        p_deposit_amount: payload.deposit_amount,
        p_installment_count: payload.installment_count,
        p_installment_value: payload.installment_value,
        p_method_requires_appr: payload.method_requires_approval,
        p_payments: payload.payments || null,
        p_change_amount: payload.change_amount
      });
      if (error) throw error;

      const result = Array.isArray(data) ? data[0] : data;
      const saleNumber = result && result.sale_number;
      const requiresApproval = result && result.requires_approval;

      if (state.convertingFromQuote && DH.quotes && result && result.sale_id) {
        await DH.quotes.markQuoteConverted(result.sale_id);
        state.convertingFromQuote = null;
      }

      DH.cart.reset();
      state.editingSaleId = null;
      state.editingSale = null;
      state.formMode = null;
      state.appliedMethodDiscount = null;
      showView('list');
      state.formDataLoaded = false;

      if (DH.installments) DH.installments.reset();
      if (DH.payments) DH.payments.reset();
      
      const quoteValidField = document.getElementById('quote-valid-field');
      if (quoteValidField) quoteValidField.hidden = true;
      
      const noStockField = document.getElementById('no-stock-field');
      if (noStockField) noStockField.hidden = false;

      await DH.list.loadSales();
      if (DH.quotes) { await DH.quotes.loadQuotes(); }
      
      if (state.perms.approve && DH.modalApprovals) {
        try { await DH.modalApprovals.refreshCount(); } catch (e) {}
      }

      if (requiresApproval) {
        DH.toast('Venda #' + utils.padNumber(saleNumber) + ' registrada e aguardando aprovação.', 'info');
      } else {
        DH.toast(saleNumber ? 'Venda #' + utils.padNumber(saleNumber) + ' registrada.' : 'Venda registrada.', 'success');
        
        // Pergunta de impressão pós-venda
        if (DH.receipt && result && result.sale_id) {
          setTimeout(() => {
            if (confirm('Venda registrada! Deseja imprimir o comprovante?')) {
              DH.receipt.print(result.sale_id, payload.payments, payload.change_amount);
            }
          }, 500);
        }
      }
    } catch (error) {
      console.error('[DEV HUB] submitCreate:', error);
      DH.cart.showFeedback(DH.mapSaleError(error));
    } finally {
      setSubmitting(false);
      refreshSubmitEnabled();
    }
  }

  async function submitEdit(payload, password) {
    setSubmitting(true);
    try {
      const { error } = await window.db.rpc('update_sale', {
        p_sale_id: state.editingSaleId,
        p_password: password,
        p_customer_id: payload.customer_id,
        p_subtotal: payload.subtotal,
        p_discount: payload.discount,
        p_total: payload.total,
        p_payment_method: payload.payment_method,
        p_notes: payload.notes,
        p_items: payload.items
      });
      if (error) throw error;

      DH.cart.reset();
      state.editingSaleId = null;
      state.editingSale = null;
      state.formMode = null;
      state.appliedMethodDiscount = null;
      showView('list');
      state.formDataLoaded = false;
      if (DH.installments) DH.installments.reset();
      if (DH.payments) DH.payments.reset();
      await DH.list.loadSales();
      DH.toast('Venda atualizada com sucesso.', 'success');
    } catch (error) {
      console.error('[DEV HUB] submitEdit:', error);
      DH.cart.showFeedback(DH.mapSaleError(error));
    } finally {
      setSubmitting(false);
      refreshSubmitEnabled();
    }
  }

  async function submitCorrection(payload, password) {
    setSubmitting(true);
    try {
      const { data, error } = await window.db.rpc('correct_sale', {
        p_sale_id: state.correctingSaleId,
        p_password: password,
        p_customer_id: payload.customer_id,
        p_subtotal: payload.subtotal,
        p_discount: payload.discount,
        p_total: payload.total,
        p_payment_method: payload.payment_method,
        p_notes: payload.notes,
        p_items: payload.items,
        p_allow_no_stock: payload.allow_no_stock
      });
      if (error) throw error;

      const result = Array.isArray(data) ? data[0] : data;
      const newNumber = result && result.new_sale_number;
      const requiresApproval = result && result.requires_approval;

      DH.cart.reset();
      state.correctingSaleId = null;
      state.correctingSale = null;
      state.formMode = null;
      state.appliedMethodDiscount = null;
      showView('list');
      state.formDataLoaded = false;
      if (DH.installments) DH.installments.reset();
      if (DH.payments) DH.payments.reset();
      await DH.list.loadSales();
      if (state.perms.approve && DH.modalApprovals) {
        try { await DH.modalApprovals.refreshCount(); } catch (e) {}
      }

      if (requiresApproval) {
        DH.toast('Venda corrigida. Nova venda #' + utils.padNumber(newNumber) + ' aguardando aprovação.', 'info');
      } else {
        DH.toast(newNumber ? 'Venda corrigida. Nova venda #' + utils.padNumber(newNumber) + ' criada.' : 'Venda corrigida.', 'success');
      }
    } catch (error) {
      console.error('[DEV HUB] submitCorrection:', error);
      DH.cart.showFeedback(DH.mapSaleError(error));
    } finally {
      setSubmitting(false);
      refreshSubmitEnabled();
    }
  }

  async function submitQuote(payload) {
    setSubmitting(true);
    try {
      const isEdit = !!state.editingQuoteId;
      
      const result = await DH.quotes.saveQuote(payload);
      const num = result && result.quote_number;

      DH.cart.reset();
      state.formMode = null;
      state.appliedMethodDiscount = null;
      state.formDataLoaded = false;
      state.editingQuoteId = null;
      if (DH.installments) DH.installments.reset();
      if (DH.payments) DH.payments.reset();

      const quoteValidField = document.getElementById('quote-valid-field');
      if (quoteValidField) quoteValidField.hidden = true;
      
      const noStockField = document.getElementById('no-stock-field');
      if (noStockField) noStockField.hidden = false;
      
      const paymentsField = document.getElementById('payments-field');
      if (paymentsField) paymentsField.style.display = 'block';

      if (formEls.deposit) formEls.deposit.value = '0';
      if (formEls.depositMethodRow) formEls.depositMethodRow.hidden = true;
      if (formEls.depositMethod) formEls.depositMethod.value = '';

      DH.toast(
        isEdit
          ? 'Orçamento atualizado com sucesso.'
          : (num ? 'Orçamento ORC-' + utils.padNumber(num) + ' salvo.' : 'Orçamento salvo.'),
        'success'
      );

      let voltarPara = null;
      try { voltarPara = sessionStorage.getItem('dh_return_to'); } catch (e) {}

      const destino = voltarPara || 'orcamentos.html';
      try { sessionStorage.removeItem('dh_return_to'); } catch (e) {}

      setTimeout(() => { window.location.href = destino; }, 800);

    } catch (e) {
      console.error('[DEV HUB] submitQuote:', e);
      DH.cart.showFeedback(DH.mapSaleError(e));
    } finally {
      setSubmitting(false);
      refreshSubmitEnabled();
    }
  }

  /* =========================================================
     HELPERS
     ========================================================= */
  function setSubmitting(isSubmitting) {
    state.submitting = isSubmitting;
    if (formEls.submitBtn) {
      formEls.submitBtn.disabled = isSubmitting;
      formEls.submitBtn.classList.toggle('is-loading', isSubmitting);
      formEls.submitBtn.setAttribute('aria-busy', String(isSubmitting));
      const label = formEls.submitBtn.querySelector('.btn__label');
      if (label) {
        const mode = state.formMode;
        if (isSubmitting) {
          label.textContent = mode === 'correct' ? 'Corrigindo...'
                            : mode === 'edit'    ? 'Salvando...'
                            : mode === 'quote'   ? 'Salvando orçamento...'
                            : mode === 'quote_edit' ? 'Salvando alterações...'
                            : 'Finalizando...';
        } else {
          label.textContent = mode === 'correct' ? 'Salvar correção'
                            : mode === 'edit'    ? 'Salvar alterações'
                            : mode === 'quote'   ? 'Salvar orçamento'
                            : mode === 'quote_edit' ? 'Salvar alterações'
                            : 'Finalizar venda';
        }
      }
    }
  }

  async function fetchSaleItems(saleId) {
    if (!saleId) return [];
    const { data, error } = await window.db
      .from('sale_items').select('*').eq('sale_id', saleId)
      .order('created_at', { ascending: true });
    if (error) return [];
    return data || [];
  }

  DH.form = {
    els,
    setupFormView, setupSaleForm,
    openFormView, openNewQuote, openEditQuote, openEditSale, openCorrectSale, closeFormView, showView,
    setFormMode,
    fetchSaleItems,
    loadFormData,
    populateCustomerSelect,
    addCustomerToSelect,
    refreshSubmitEnabled,
    loadPaymentMethods,
    applyMethodDiscount
  };
})();