/* LUMEN PDV 3.0 — Etapa 1 | js/vendas/vendas-layout.js */
(function () {
  'use strict';

  function init() {
    const byId = id => document.getElementById(id);
    const view = byId('view-form');
    const form = byId('sale-form');
    const main = byId('main');
    const DH = window.DH;

    if (!view || !form || !main || !DH?.state ||
        document.body.dataset.page !== 'sales' ||
        view.dataset.pdvInitialized) return;

    const header = view.querySelector('.page-head--with-back');
    const title = header?.querySelector('.page-head__title');
    const customer = byId('sale-customer');
    const customerCard = customer?.closest('.card');
    const productCard = byId('product-search-wrap')?.closest('.card');
    const cartBody = byId('cart-body');
    const side = form.querySelector('.sale-form__side');
    const stock = byId('no-stock-field');
    const feedback = byId('sale-form-feedback');
    const actions = form.querySelector('.sale-form__actions');
    const cancel = byId('cancel-sale');
    const submit = byId('submit-sale-btn');
    const total = byId('total-total');

    if (![header, title, customerCard, productCard, cartBody, side,
          stock, feedback, actions, cancel, submit, total].every(Boolean)) return;

    view.dataset.pdvInitialized = '1';

    const make = (tag, cls, content = '') => {
      const el = document.createElement(tag);
      el.className = cls;
      el.textContent = content;
      return el;
    };

    const button = (cls, label) => {
      const el = make('button', 'btn ' + cls, label);
      el.type = 'button';
      return el;
    };

    // Marcadores permitem restaurar exatamente a estrutura anterior.
    const homes = new Map();

    [stock, feedback, actions].forEach(el => {
      const marker = document.createComment('pdv-original');
      el.before(marker);
      homes.set(el, marker);
    });

    customerCard.classList.add('pdv-customer-card');
    productCard.classList.add('pdv-product-card');

    const steps = ['items', 'customer', 'payment'];
    const labels = ['Produtos', 'Identificação', 'Pagamento'];

    const progress = make('ol', 'pdv-flow-steps');

    progress.setAttribute('aria-label', 'Etapas da venda');

    const indicators = labels.map(label => {
      const el = make('li', '', label);
      progress.append(el);
      return el;
    });

    header.after(progress);
    progress.hidden = true;

    const customerHint = make(
      'p',
      'pdv-customer-hint',
      'Selecione um cliente cadastrado ou continue sem identificação.'
    );

    const anonymous = button(
      'btn--ghost',
      'Sem identificação'
    );

    customerCard.querySelector('.card__body').append(
      customerHint,
      anonymous
    );

    customerHint.hidden = anonymous.hidden = true;

    const footer = make('div', 'pdv-flow-footer');
    const totals = make('div', 'pdv-flow-total');
    const count = make('span', 'pdv-flow-count');
    const amount = make('strong', 'pdv-flow-amount');

    totals.append(
      count,
      make('span', 'pdv-flow-label', 'Total da compra'),
      amount
    );

    footer.append(totals);
    footer.hidden = true;
    form.append(footer);

    const back = button('btn--ghost', 'Voltar');
    const next = button('btn--primary', 'Subtotal (F8)');

    back.hidden = next.hidden = true;

    actions.prepend(back);
    actions.append(next);

    let stage = null;
    let frame = 0;

    const desktop = matchMedia(
      '(min-width: 1025px) and (min-height: 650px)'
    );

    function isNewSale() {
      const s = DH.state;

      return !view.hidden &&
        s.formMode === 'create' &&
        !s.editingSaleId &&
        !s.correctingSaleId &&
        !s.editingQuoteId &&
        !s.convertingFromQuote;
    }

    function modalOpen() {
      return [
        ...document.querySelectorAll(
          '.modal, .dh-pp-backdrop, [role="dialog"]'
        )
      ].some(el =>
        el.getClientRects().length &&
        getComputedStyle(el).visibility !== 'hidden'
      );
    }

    function updateTotals() {
      const qty = DH.state.cart.reduce(
        (sum, item) => sum + (Number(item.quantity) || 0),
        0
      );

      count.textContent =
        qty + (qty === 1 ? ' unidade' : ' unidades');

      amount.textContent = total.textContent.trim();

      next.disabled =
        DH.state.cart.length === 0 ||
        DH.state.submitting;

      cartBody.querySelectorAll('tr[data-id]').forEach(row => {
        row.tabIndex = 0;
      });
    }

    function measure() {
      frame = 0;

      const available = Math.floor(
        document.documentElement.clientHeight -
        Math.max(
          0,
          view.getBoundingClientRect().top + window.scrollY
        ) -
        (parseFloat(getComputedStyle(main).paddingBottom) || 0)
      );

      const fit =
        !view.hidden &&
        desktop.matches &&
        (!stage || stage === 'items') &&
        available >= 470 &&
        view.getBoundingClientRect().width >= 780;

      view.classList.toggle('sale-fit', fit);

      if (fit) {
        view.style.setProperty(
          '--sale-available',
          available + 'px'
        );
      } else {
        view.style.removeProperty('--sale-available');
      }
    }

    function schedule() {
      if (!frame) {
        frame = requestAnimationFrame(measure);
      }
    }

    function focusScanner() {
      const input = byId('pdv-barcode-input');

      const target = input?.getClientRects().length
        ? input
        : byId('open-product-picker');

      target?.focus({ preventScroll: true });
    }

    function setStage(value, focus = false) {
      stage = value;

      view.dataset.pdvStep = stage;

      indicators.forEach((el, i) => {
        if (steps[i] === stage) {
          el.setAttribute('aria-current', 'step');
        } else {
          el.removeAttribute('aria-current');
        }
      });

      back.hidden = stage === 'items';
      next.hidden = stage === 'payment';

      next.textContent = stage === 'items'
        ? 'Subtotal (F8)'
        : 'Ir para pagamento';

      customerHint.hidden =
        anonymous.hidden =
        stage !== 'customer';

      updateTotals();
      schedule();

      if (focus) {
        window.scrollTo({
          top: 0,
          behavior: 'auto'
        });

        if (stage === 'items') {
          focusScanner();
        } else if (stage === 'customer') {
          byId('open-customer-picker')?.focus();
        } else {
          byId('sale-discount')?.focus();
        }
      }
    }

    function sync() {
      if (isNewSale() && !stage) {
        productCard.querySelector('.card__body').append(stock);

        footer.before(feedback);
        footer.append(actions);

        progress.hidden = footer.hidden = false;

        view.classList.add('pdv-flow');

        setStage('items', true);

      } else if (!isNewSale() && stage) {
        stage = null;

        view.classList.remove('pdv-flow');
        delete view.dataset.pdvStep;

        homes.forEach((marker, el) => {
          marker.after(el);
        });

        progress.hidden =
          footer.hidden =
          back.hidden =
          next.hidden = true;

        customerHint.hidden = anonymous.hidden = true;

        cartBody.querySelectorAll('tr[data-id]').forEach(row => {
          row.removeAttribute('tabindex');
        });
      }

      schedule();
    }

    function advance() {
      if (
        !isNewSale() ||
        !stage ||
        DH.state.submitting ||
        modalOpen()
      ) return;

      if (!DH.state.cart.length) {
        DH.cart.showFeedback(
          'Adicione pelo menos um produto.'
        );

        setStage('items', true);
        return;
      }

      if (stage === 'items') {
        if (
          DH.state.pickedProduct &&
          !byId('product-pick')?.hidden
        ) {
          DH.cart.showFeedback(
            'Adicione ou feche o produto selecionado antes de continuar.'
          );
          return;
        }

        if (
          DH.state.cart.some(
            item => item.quantity > item.stock_available
          ) &&
          !DH.state.noStock
        ) {
          DH.cart.showFeedback(
            'Há itens sem estoque. Confira a opção de venda sem estoque.'
          );
          return;
        }

        DH.cart.clearFeedback();
        setStage('customer', true);

      } else if (stage === 'customer') {
        DH.cart.clearFeedback();
        setStage('payment', true);
      }
    }

    next.addEventListener('click', advance);

    back.addEventListener('click', () => {
      if (
        !isNewSale() ||
        DH.state.submitting ||
        modalOpen()
      ) return;

      setStage(
        stage === 'payment' ? 'customer' : 'items',
        true
      );
    });

    anonymous.addEventListener('click', () => {
      if (stage !== 'customer' || DH.state.submitting) return;

      customer.value = '';

      customer.dispatchEvent(
        new Event('change', { bubbles: true })
      );

      const label = byId('customer-picker-label');

      if (label) {
        label.textContent = 'Cliente não informado';
      }

      advance();
    });

    // Evita envio implícito da venda durante leitura ou digitação.
    // O envio final continua a cargo do onSubmit original de form.js.
    form.addEventListener('submit', e => {
      if (
        isNewSale() &&
        (stage !== 'payment' || e.submitter !== submit)
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);

    form.addEventListener('keydown', e => {
      if (
        isNewSale() &&
        stage === 'payment' &&
        e.key === 'Enter' &&
        e.target.matches(
          'input:not([type="button"]):not([type="submit"])'
        )
      ) {
        e.preventDefault();
      }
    });

    // Ações do carrinho permanecem nos handlers originais,
    // inclusive a confirmação por PIN.
    cartBody.addEventListener('click', e => {
      if (
        stage !== 'items' ||
        e.target.closest('button, input, a')
      ) return;

      e.target.closest('tr[data-id]')?.focus();
    });

    cartBody.addEventListener('keydown', e => {
      const row = e.target.closest('tr[data-id]');

      if (
        stage !== 'items' ||
        e.target !== row ||
        modalOpen()
      ) return;

      const action = e.key === 'Enter'
        ? '.row-action--view'
        : e.key === 'Delete'
          ? '.row-action--danger'
          : null;

      if (action) {
        e.preventDefault();
        row.querySelector(action)?.click();

      } else if (
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp'
      ) {
        e.preventDefault();

        (
          e.key === 'ArrowDown'
            ? row.nextElementSibling
            : row.previousElementSibling
        )?.focus();
      }
    });

    document.addEventListener('keydown', e => {
      if (
        !isNewSale() ||
        !stage ||
        modalOpen() ||
        e.defaultPrevented ||
        e.repeat ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        DH.state.submitting
      ) return;

      if (e.key === 'F2' && stage === 'items') {
        e.preventDefault();
        focusScanner();

      } else if (
        e.key === 'F8' &&
        stage !== 'payment'
      ) {
        e.preventDefault();
        advance();
      }
    });

    new MutationObserver(sync).observe(view, {
      attributes: true,
      attributeFilter: ['hidden']
    });

    new MutationObserver(sync).observe(title, {
      childList: true,
      subtree: true
    });

    new MutationObserver(() => {
      if (stage) updateTotals();
    }).observe(cartBody, {
      childList: true
    });

    new MutationObserver(() => {
      if (stage) updateTotals();
    }).observe(total, {
      childList: true,
      subtree: true
    });

    document.addEventListener('sale:recalc', () => {
      if (stage) updateTotals();
    });

    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(schedule);

      ro.observe(main);

      const topbar = document.querySelector('.topbar');

      if (topbar) {
        ro.observe(topbar);
      }
    }

    window.addEventListener('resize', schedule);

    window.addEventListener('load', schedule, {
      once: true
    });

    sync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, {
      once: true
    });
  } else {
    init();
  }
})();