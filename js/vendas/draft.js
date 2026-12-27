/* LUMEN | Rascunhos de venda isolados por usuário e empresa */
(function () {
  'use strict';

  const DH = window.DH;
  if (!DH) return;

  const $ = id => document.getElementById(id);

  const PREFIX = 'lumen:vendas:draft:v4:';
  const LEGACY = 'dh:vendas:draft:v3';
  const MAX_AGE = 24 * 60 * 60 * 1000;

  let scope = null;
  let timer = null;
  let restoring = false;
  let initialized = false;

  async function readContext() {

    const { data, error } = await window.db.rpc(
      'lumen_get_access_context'
    );

    if (error) throw error;

    const c = Array.isArray(data)
      ? (data.length === 1 ? data[0] : null)
      : data;

    if (
      !c?.user_id ||
      !c.organization_id ||
      !c.member_id
    ) {
      throw new Error(
        'Contexto de empresa não autorizado.'
      );
    }

    return {
      userId: String(c.user_id),
      organizationId: String(c.organization_id),
      key: PREFIX + c.user_id + ':' + c.organization_id
    };

  }

  async function resolveScope() {

    const next = await readContext();

    if (scope && scope.key !== next.key) {

      throw new Error(
        'A empresa mudou. Recarregue a página.'
      );

    }

    scope = Object.freeze(next);

    try {

      sessionStorage.removeItem(LEGACY);

      // Não conservar rascunhos de outro login.

      Object.keys(sessionStorage)

        .filter(k =>
          k.startsWith(PREFIX) &&
          !k.startsWith(PREFIX + scope.userId + ':')
        )

        .forEach(k =>
          sessionStorage.removeItem(k)
        );

    } catch (e) {

      console.warn(
        '[LUMEN] Storage indisponível.',
        e
      );

    }

    return scope;

  }

  function localContextMatches() {

    if (!scope) return false;

    try {

      const raw =
        sessionStorage.getItem('devhub_user') ||
        localStorage.getItem('devhub_user');

      if (!raw) return true;

      const c = JSON.parse(raw);

      // O cache não autoriza acesso.
      // Apenas bloqueia gravações divergentes.

      if (
        c?.organization_id &&
        c.organization_id !== scope.organizationId
      ) return false;

      if (
        c?.user_id &&
        c.user_id !== scope.userId
      ) return false;

      return true;

    } catch {

      return false;

    }

  }

  function capture() {

    const st = DH.state;

    const f = DH.form.els();

    return {

      v: 4,

      userId: scope.userId,

      organizationId: scope.organizationId,

      savedAt: Date.now(),

      formMode: st.formMode,

      editingSaleId: st.editingSaleId || null,

      correctingSaleId: st.correctingSaleId || null,

      editingQuoteId: st.editingQuoteId || null,

      convertingFromQuoteId:
        st.convertingFromQuote?.id || null,

      noStock: !!st.noStock,

      customerId: f.customer?.value || '',

      discount: f.discount?.value || '0',

      discountPct: f.discountPct?.value || '0',

      depositAmount: f.deposit?.value || '0',

      depositMethod: f.depositMethod?.value || '',

      validUntil: $('sale-valid-until')?.value || '',

      payment: f.payment?.value || '',

      installmentCount:
        $('sale-installments')?.value || null,

      lastDiscountEdit: st.lastDiscountEdit || 'brl',

      notes: f.notes?.value || '',

      cart: (st.cart || []).map(it => ({

        product_id: it.product_id,

        product_name: it.product_name,

        unit_price: it.unit_price,

        quantity: it.quantity,

        subtotal: it.subtotal,

        stock_available: it.stock_available

      }))

    };

  }

  function meaningful(d) {

    return !!(

      d.cart?.length ||

      d.customerId ||

      d.notes?.trim() ||

      Number(d.discount) > 0 ||

      Number(d.depositAmount) > 0 ||

      d.payment ||

      d.noStock ||

      d.editingSaleId ||

      d.correctingSaleId ||

      d.editingQuoteId ||

      d.convertingFromQuoteId

    );

  }

  function clear() {

    clearTimeout(timer);

    timer = null;

    if (!scope || !localContextMatches()) return;

    try {

      sessionStorage.removeItem(scope.key);

    } catch {}

  }

  function saveNow() {

    if (
      restoring ||
      !scope ||
      !localContextMatches() ||
      !DH.state.formMode ||
      $('view-form')?.hidden
    ) return;

    try {

      const d = capture();

      if (meaningful(d)) {

        sessionStorage.setItem(
          scope.key,
          JSON.stringify(d)
        );

      } else {

        clear();

      }

    } catch (e) {

      console.warn(
        '[LUMEN] Falha ao salvar rascunho.',
        e
      );

    }

  }

  function saveDebounced() {

    clearTimeout(timer);

    if (!scope || restoring) return;

    timer = setTimeout(saveNow, 200);

  }

  function load() {

    if (!scope || !localContextMatches()) return null;

    try {

      const d = JSON.parse(
        sessionStorage.getItem(scope.key) || 'null'
      );

      if (

        !d ||

        d.v !== 4 ||

        d.userId !== scope.userId ||

        d.organizationId !== scope.organizationId ||

        !Number.isFinite(d.savedAt) ||

        d.savedAt > Date.now() ||

        Date.now() - d.savedAt > MAX_AGE ||

        !Array.isArray(d.cart)

      ) {

        if (d) clear();

        return null;

      }

      return d;

    } catch {

      return null;

    }

  }

  async function getRecord(table, id) {

    const { data, error } = await window.db
      .from(table)
      .select('*')
      .eq('id', id)
      .eq('organization_id', scope.organizationId)
      .maybeSingle();

    if (error || !data) {

      throw new Error(
        'Registro não disponível na empresa.'
      );

    }

    return data;

  }

  async function tryRestore() {

    restoring = true;

    try {

      await resolveScope();

      const d = load();

      if (!d) return false;

      const st = DH.state;

      const mode = d.formMode;

      const allowed = {

        create: st.perms?.create === true,

        quote: st.perms?.create === true,

        quote_edit: st.perms?.create === true,

        from_quote: st.perms?.create === true,

        edit: st.perms?.edit === true,

        correct: st.perms?.correct === true

      };

      if (!allowed[mode]) {

        throw new Error(
          'Modo de venda não autorizado.'
        );

      }

      if (!st.formDataLoaded) {

        await DH.form.loadFormData();

      }

      const products = new Map(

        (st.products || []).map(p => [p.id, p])

      );

      if (

        d.cart.some(it => !products.has(it.product_id))

      ) {

        throw new Error(
          'Há produtos que não estão disponíveis nesta empresa.'
        );

      }

      if (
        d.customerId &&
        !(st.customers || []).some(c => c.id === d.customerId)
      ) {

        throw new Error(
          'Cliente não disponível nesta empresa.'
        );

      }

      let ref = null;

      if (mode === 'edit') {

        ref = await getRecord(
          'sales',
          d.editingSaleId
        );

      }

      if (mode === 'correct') {

        ref = await getRecord(
          'sales',
          d.correctingSaleId
        );

      }

      if (mode === 'quote_edit') {

        ref = await getRecord(
          'quotes',
          d.editingQuoteId
        );

      }

      if (mode === 'from_quote') {

        ref = await getRecord(
          'quotes',
          d.convertingFromQuoteId
        );

      }

      if ((await readContext()).key !== scope.key) {

        throw new Error(
          'A empresa mudou durante o carregamento.'
        );

      }

      st.editingSaleId =
        mode === 'edit' ? ref.id : null;

      st.editingSale =
        mode === 'edit' ? ref : null;

      st.correctingSaleId =
        mode === 'correct' ? ref.id : null;

      st.correctingSale =
        mode === 'correct' ? ref : null;

      st.editingQuoteId =
        mode === 'quote_edit' ? ref.id : null;

      st.convertingFromQuote =
        mode === 'from_quote' ? ref : null;

      DH.form.showView('form');

      DH.form.setFormMode(mode, ref);

      const f = DH.form.els();

      const quoteMode =
        mode === 'quote' || mode === 'quote_edit';

      if (f.customer) {
        f.customer.value = d.customerId || '';
      }

      if (f.discount) {
        f.discount.value = d.discount || '0';
      }

      if (f.discountPct) {
        f.discountPct.value = d.discountPct || '0';
      }

      if (f.notes) {
        f.notes.value = d.notes || '';
      }

      if (f.noStock) {
        f.noStock.checked = !!d.noStock;
      }

      if (f.deposit) {
        f.deposit.value = d.depositAmount || '0';
      }

      if (f.depositMethod) {
        f.depositMethod.value = d.depositMethod || '';
      }

      if (f.depositMethodRow) {

        f.depositMethodRow.hidden =
          !(Number(d.depositAmount) > 0);

      }

      if (f.payment) {
        f.payment.value = d.payment || '';
      }

      if ($('sale-valid-until')) {

        $('sale-valid-until').value =
          d.validUntil || '';

      }

      if ($('quote-valid-field')) {

        $('quote-valid-field').hidden = !quoteMode;

      }

      if ($('no-stock-field')) {

        $('no-stock-field').hidden = quoteMode;

      }

      if ($('payments-field')) {

        $('payments-field').style.display =
          quoteMode ? 'none' : 'block';

      }

      st.lastDiscountEdit =
        d.lastDiscountEdit || 'brl';

      st.noStock = !!d.noStock;

      st.cart = d.cart.map(it => ({

        product_id: it.product_id,

        product_name:
          products.get(it.product_id).name ||
          it.product_name || '',

        unit_price:
          DH.utils.toNumber(it.unit_price, 0),

        quantity:
          DH.utils.toInteger(it.quantity, 1),

        subtotal:
          DH.utils.toNumber(it.subtotal, 0),

        stock_available:
          Number(products.get(it.product_id).stock) || 0

      }));

      DH.payments?.reset?.();

      DH.cart.render();

      DH.cart.recalc();

      DH.form.refreshSubmitEnabled?.();

      DH.toast?.(
        'Rascunho da empresa atual restaurado.',
        'info'
      );

      return true;

    } catch (e) {

      console.warn(
        '[LUMEN] Rascunho não restaurado:',
        e.message
      );

      return false;

    } finally {

      restoring = false;

    }

  }

  function init() {

    if (initialized) return;

    initialized = true;

    const f = DH.form.els();

    [

      'customer',

      'discount',

      'discountPct',

      'payment',

      'notes',

      'noStock',

      'deposit',

      'depositMethod',

      'validUntil'

    ].forEach(k => {

      f[k]?.addEventListener(
        'input',
        saveDebounced
      );

      f[k]?.addEventListener(
        'change',
        saveDebounced
      );

    });

    $('sale-installments')?.addEventListener(
      'change',
      saveDebounced
    );

    window.addEventListener(
      'beforeunload',
      saveNow
    );

    window.addEventListener(
      'pagehide',
      saveNow
    );

    document.addEventListener(
      'visibilitychange',
      () => {

        if (document.visibilityState === 'hidden') {
          saveNow();
        }

      }
    );

    for (const name of ['render', 'recalc']) {

      const original = DH.cart[name];

      if (typeof original !== 'function') continue;

      DH.cart[name] = function (...args) {

        const result = original.apply(this, args);

        saveDebounced();

        return result;

      };

    }

    const reset = DH.cart.reset;

    DH.cart.reset = function (...args) {

      clear();

      return reset.apply(this, args);

    };

    const close = DH.form.closeFormView;

    DH.form.closeFormView = function (...args) {

      if (!DH.state.submitting) clear();

      return close.apply(this, args);

    };

  }

  DH.draft = {

    init,

    tryRestore,

    saveNow,

    saveDebounced,

    clear,

    load

  };

})();