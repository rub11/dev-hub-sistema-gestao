/* LUMEN PDV 3.0 | Motor de pagamentos */
(function () {
  'use strict';

  const DH = window.DH;
  const { state, utils } = DH;

  const $ = id => document.getElementById(id);
  const money = cents => utils.formatMoney(cents / 100);

  const empty = () => ({
    method: '',
    amount: '',
    count: 1,
    description: ''
  });

  let rows = [empty()];

  function cents(value) {

    if (typeof value === 'number') {

      const n = Math.round(value * 100);

      return Number.isSafeInteger(n) &&
        Number.isFinite(value) &&
        Math.abs(value * 100 - n) < 0.0001
        ? n
        : null;

    }

    const s = String(value ?? '').trim();

    if (!/^\d+(?:[.,]\d{0,2})?$/.test(s)) {
      return null;
    }

    const [whole, fraction = ''] =
      s.replace(',', '.').split('.');

    const n =
      Number(whole) * 100 +
      Number(fraction.padEnd(2, '0'));

    return Number.isSafeInteger(n) ? n : null;

  }

  function methods() {

    return [...new Map(
      (state.paymentMethods || [])
        .filter(m => m && m.active === true && m.code)
        .map(m => [m.code, m])
    ).values()];

  }

  function totalCents() {

    const subtotal = (state.cart || []).reduce(
      (sum, item) => sum + (Number(item.subtotal) || 0),
      0
    );

    return Math.max(
      0,
      Math.round(
        (subtotal -
          (Number($('sale-discount')?.value) || 0)) * 100
      )
    );

  }

  function rules() {
    return DH.installments?.getRules?.() || [];
  }

  function maxInstallments(amount, list) {

    const sorted = list.slice().sort(
      (a, b) => Number(a.max_value) - Number(b.max_value)
    );

    const rule = sorted.find(
      r => amount / 100 <= Number(r.max_value)
    ) || sorted[sorted.length - 1];

    if (!rule || amount <= 0) return 1;

    let max = Math.max(
      1,
      Math.min(
        120,
        Math.floor(Number(rule.max_installments) || 1)
      )
    );

    const min = Math.max(
      1,
      cents(Number(rule.min_installment_value) || 0) || 1
    );

    while (
      max > 1 &&
      Math.floor(amount / max) < min
    ) {
      max--;
    }

    return max;

  }

  // Calculadora pura, sem alteração no banco.

  function calculate(total, entries, catalog, installments) {

    const map = new Map(
      catalog
        .filter(m => m.active === true)
        .map(m => [m.code, m])
    );

    let cash = 0;
    let other = 0;
    let cashRows = 0;
    let error = '';

    const validRows = [];

    const fail = s => {
      if (!error) error = s;
    };

    if (!Number.isSafeInteger(total) || total <= 0) {
      fail('Informe produtos com total maior que zero.');
    }

    if (!entries.length) {
      fail('Informe uma forma de pagamento.');
    }

    entries.forEach(r => {

      const m = map.get(r.method);
      const amount = cents(r.amount);

      if (!m) {
        fail('Selecione uma forma de pagamento ativa.');
        return;
      }

      if (amount === null || amount <= 0) {

        fail(
          'Informe um valor positivo com até duas casas decimais.'
        );

        return;

      }

      if (
        r.method === 'other' &&
        !String(r.description || '').trim()
      ) {
        fail('Descreva a outra forma de pagamento.');
      }

      const count = Number(r.count);

      if (
        !Number.isInteger(count) ||
        count < 1 ||
        (
          m.category === 'credit'
            ? count > maxInstallments(amount, installments)
            : count !== 1
        )
      ) {

        fail(
          'Parcelamento não permitido para este valor ou forma.'
        );

      }

      if (
        m.allow_partial === false &&
        entries.length > 1
      ) {

        fail(
          'Esta forma não permite pagamento dividido.'
        );

      }

      if (m.category === 'cash') {

        cash += amount;
        cashRows++;

      } else {

        other += amount;

      }

      validRows.push({
        row: r,
        method: m,
        amount,
        count
      });

    });

    if (!Number.isSafeInteger(cash + other)) {
      fail('Valor fora do limite de cálculo.');
    }

    if (cashRows > 1) {
      fail('Utilize apenas uma linha de dinheiro.');
    }

    if (other > total) {
      fail('Pagamento sem dinheiro excede o total.');
    }

    const cashApplied = Math.min(
      cash,
      Math.max(0, total - other)
    );

    if (cash > 0 && cashApplied === 0) {
      fail('Não há saldo a pagar em dinheiro.');
    }

    const change =
      other <= total
        ? cash - cashApplied
        : 0;

    const allocated = other + cashApplied;

    const remaining = Math.max(
      0,
      total - allocated
    );

    if (remaining > 0) {
      fail('Ainda falta completar o pagamento.');
    }

    return {

      total,
      cash,
      other,
      cashApplied,
      change,
      allocated,
      remaining,

      received: cash + other,

      valid: !error,

      error,

      validRows

    };

  }

  function breakdown() {

    return calculate(
      totalCents(),
      rows,
      methods(),
      rules()
    );

  }

  function make(tag, className, value) {

    const el = document.createElement(tag);

    if (className) el.className = className;

    if (value !== undefined) {
      el.textContent = value;
    }

    return el;

  }

  function option(select, value, label) {

    const el = make('option', '', label);

    el.value = value;

    select.append(el);

  }

  function installmentsFor(row, select) {

    const amount = cents(row.amount) || 0;

    const max = maxInstallments(
      amount,
      rules()
    );

    const signature = amount + ':' + max;

    if (select.dataset.signature === signature) return;

    select.dataset.signature = signature;

    if (row.count > max || row.count < 1) {
      row.count = 1;
    }

    select.replaceChildren();

    for (let n = 1; n <= max; n++) {

      const part = Math.round(amount / n);

      option(
        select,
        String(n),
        n === 1
          ? 'À vista'
          : n + 'x de aprox. ' + money(part)
      );

    }

    select.value = String(row.count);

  }

  function render() {

    const list = $('payments-list');

    if (!list) return;

    if (!rows.length) rows = [empty()];

    list.replaceChildren();

    rows.forEach((row, i) => {

      const el = make('div', 'payment-row');

      el.dataset.idx = String(i);

      const method = make('select');

      method.setAttribute(
        'aria-label',
        'Forma de pagamento ' + (i + 1)
      );

      method.style.cssText =
        'width:100%;min-width:0;font:inherit';

      option(method, '', 'Selecione...');

      methods().forEach(m => {

        option(
          method,
          m.code,
          m.label || m.code
        );

      });

      method.value = row.method;

      const selected = methods().find(
        m => m.code === row.method
      );

      method.addEventListener('change', () => {

        row.method = method.value;
        row.count = 1;
        row.description = '';

        if (
          (cents(row.amount) || 0) <= 0 &&
          row.method
        ) {

          const used = rows
            .filter(r =>
              r !== row &&
              methods().some(m => m.code === r.method)
            )
            .reduce(
              (sum, r) =>
                sum + Math.max(0, cents(r.amount) || 0),
              0
            );

          const left = Math.max(
            0,
            totalCents() - used
          );

          row.amount = left > 0
            ? (left / 100).toFixed(2).replace('.', ',')
            : '';

        }

        render();

        $('payments-list')
          ?.querySelector(
            '[data-idx="' + i + '"] input'
          )
          ?.focus();

        if (
          methods().find(m => m.code === row.method)
            ?.category === 'credit'
        ) {

          DH.installments
            ?.loadRules?.()
            .then(recalc)
            .catch(() => {});

        }

      });

      const wrap = make(
        'div',
        'payment-row__amount'
      );

      const amount = make('input');

      amount.type = 'text';
      amount.inputMode = 'decimal';
      amount.placeholder = '0,00';
      amount.value = row.amount;

      amount.setAttribute(
        'aria-label',
        selected?.category === 'cash'
          ? 'Dinheiro entregue pelo cliente'
          : 'Valor do pagamento'
      );

      amount.addEventListener('input', () => {

        row.amount = amount.value;

        recalc();

      });

      amount.addEventListener('blur', () => {

        const n = cents(row.amount);

        if (n !== null) {

          amount.value = row.amount =
            (n / 100).toFixed(2).replace('.', ',');

        }

      });

      wrap.append(amount);

      const remove = make(
        'button',
        'payment-row__remove',
        '×'
      );

      remove.type = 'button';

      remove.setAttribute(
        'aria-label',
        'Remover pagamento'
      );

      remove.addEventListener('click', () => {

        rows.splice(i, 1);

        render();

      });

      el.append(method, wrap, remove);

      if (row.method === 'other') {

        const extra = make(
          'div',
          'payment-row__other'
        );

        const input = make(
          'input',
          'payment-row__other-input'
        );

        input.placeholder =
          'Descreva a forma de pagamento';

        input.maxLength = 100;

        input.value = row.description;

        input.addEventListener('input', () => {

          row.description = input.value;

          recalc();

        });

        extra.append(input);

        el.append(extra);

      }

      if (selected?.category === 'credit') {

        const extra = make(
          'div',
          'payment-row__installments'
        );

        const select = make('select');

        select.dataset.installments = '1';

        select.setAttribute(
          'aria-label',
          'Parcelas'
        );

        installmentsFor(row, select);

        select.addEventListener('change', () => {

          row.count = Number(select.value);

          recalc();

        });

        extra.append(
          make('label', '', 'Parcelas'),
          select
        );

        el.append(extra);

      }

      list.append(el);

    });

    recalc();

  }

  function recalc() {

    $('payments-list')
      ?.querySelectorAll('[data-installments]')
      .forEach(select => {

        const row = rows[
          Number(
            select.closest('.payment-row').dataset.idx
          )
        ];

        if (row) installmentsFor(row, select);

      });

    const b = breakdown();

    const summary = $('payments-summary');

    if (summary && !$('pdv-payment-received')) {

      const line = make(
        'div',
        'payments-summary__row'
      );

      const strong = make('strong');

      strong.id = 'pdv-payment-received';

      line.append(
        make('span', '', 'Valor informado'),
        strong
      );

      summary.insertBefore(
        line,
        $('payments-balance-row')
      );

    }

    if ($('payments-total')) {
      $('payments-total').textContent = money(b.total);
    }

    if ($('payments-allocated')) {

      $('payments-allocated').textContent =
        money(b.allocated);

    }

    if ($('pdv-payment-received')) {

      $('pdv-payment-received').textContent =
        money(b.received);

    }

    const line = $('payments-balance-row');
    const label = $('payments-balance-label');
    const value = $('payments-balance');

    if (line && label && value) {

      line.classList.remove(

        'payments-summary__row--ok',
        'payments-summary__row--warn',
        'payments-summary__row--err'

      );

      label.textContent = b.valid

        ? (
          b.change > 0
            ? 'Troco'
            : 'Pagamento completo'
        )

        : (
          b.remaining > 0
            ? 'Falta pagar'
            : 'Pagamento inválido'
        );

      value.textContent = b.valid
        ? money(b.change)
        : b.remaining > 0
          ? money(b.remaining)
          : '—';

      line.classList.add(

        b.valid
          ? 'payments-summary__row--ok'
          : b.remaining > 0
            ? 'payments-summary__row--warn'
            : 'payments-summary__row--err'

      );

    }

    const warn = $('payment-warn');

    if (warn) {

      warn.textContent = b.error;

      warn.hidden = b.valid || !b.total;

    }

    DH.form?.refreshSubmitEnabled?.();

  }

  function serialize(raw = false) {

    const b = breakdown();

    if (!b.valid) return [];

    return b.validRows.map(({

      row,
      method,
      amount,
      count

    }, sort_order) => {

      const applied = method.category === 'cash'
        ? b.cashApplied
        : amount;

      return {

        payment_method: method.code,

        amount: (raw ? amount : applied) / 100,

        tendered_amount: amount / 100,

        installment_count: count,

        installment_value: count > 1
          ? Math.round(applied / count) / 100
          : null,

        other_description: row.description || null,

        sort_order

      };

    });

  }

  function reset() {

    rows = [empty()];

    render();

  }

  function loadFromSale(sale) {

    const list =
      Array.isArray(sale?.sale_payments) &&
      sale.sale_payments.length

        ? sale.sale_payments

        : sale?.payment_method

          ? [{

            payment_method: sale.payment_method,
            amount: sale.total,
            installment_count: sale.installment_count

          }]

          : [];

    rows = list.map(p => ({

      method: p.payment_method,

      amount: (

        Number(p.amount) +

        (
          methods().find(
            m => m.code === p.payment_method
          )?.category === 'cash'

            ? Number(sale.change_amount || 0)

            : 0
        )

      ).toFixed(2).replace('.', ','),

      count: Number(p.installment_count) || 1,

      description: p.other_description || ''

    }));

    render();

  }

  function addPayment(method, amount) {

    if (!methods().some(m => m.code === method)) {
      return;
    }

    const row =
      rows.find(r => r.method === method) ||
      rows.find(r => !r.method);

    const target = row || empty();

    if (!row) {

      if (rows.length >= 6) return;

      rows.push(target);

    }

    target.method = method;

    target.amount = String(amount);

    target.count = 1;

    render();

  }

  function setup() {

    const btn = $('add-payment-btn');

    if (btn && !btn.__bound) {

      btn.__bound = true;

      btn.addEventListener('click', () => {

        if (rows.length >= 6) {

          return DH.toast?.(
            'Máximo de 6 formas por venda.',
            'info'
          );

        }

        rows.push(empty());

        render();

      });

    }

    reset();

  }

  DH.payments = {

    setup,
    render,
    recalc,
    reset,
    loadFromSale,
    addPayment,

    getTotal: () => totalCents() / 100,

    getAllocated: () => breakdown().received / 100,

    getChangeAmount: () => breakdown().change / 100,

    isBalanced: () => breakdown().valid,

    hasPayment: () => breakdown().valid,

    getPayments: () => serialize(),

    getRawPayments: () => serialize(true),

    getPrimary: () => serialize()[0] || null,

    getBreakdown: () => {

      const b = breakdown();

      return {

        total: b.total / 100,

        cashTendered: b.cash / 100,

        cashApplied: b.cashApplied / 100,

        change: b.change / 100,

        remaining: b.remaining / 100,

        received: b.received / 100,

        valid: b.valid,

        error: b.error

      };

    },

    calculate

  };

})();