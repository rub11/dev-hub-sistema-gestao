/* =========================================================
   LUMEN · VENDAS
   Controle responsivo da área disponível.

   Não altera autenticação, permissões, pagamentos,
   banco de dados ou regras comerciais.
   ========================================================= */

(function () {
  'use strict';

  function init() {

    const view = document.getElementById('view-form');
    const main = document.getElementById('main');

    if (
      !view ||
      !main ||
      document.body.dataset.page !== 'sales'
    ) {
      return;
    }

    const desktop = window.matchMedia(
      '(min-width: 1025px) and (min-height: 650px)'
    );

    let frame = 0;

    function measure() {

      frame = 0;

      if (view.hidden || !desktop.matches) {

        view.classList.remove('sale-fit');

        view.style.removeProperty(
          '--sale-available'
        );

        return;
      }

      // Identifica a posição real da tela de vendas.

      const top = Math.max(
        0,
        view.getBoundingClientRect().top + window.scrollY
      );

      const padding =
        parseFloat(
          getComputedStyle(main).paddingBottom
        ) || 0;

      const available = Math.floor(
        document.documentElement.clientHeight
        - top
        - padding
      );

      const wideEnough =
        view.getBoundingClientRect().width >= 780;

      if (available < 470 || !wideEnough) {

        view.classList.remove('sale-fit');

        view.style.removeProperty(
          '--sale-available'
        );

        return;
      }

      const value = available + 'px';

      if (
        view.style.getPropertyValue(
          '--sale-available'
        ) !== value
      ) {

        view.style.setProperty(
          '--sale-available',
          value
        );

      }

      view.classList.add('sale-fit');

    }

    function schedule() {

      if (!frame) {
        frame = requestAnimationFrame(measure);
      }

    }

    // Detecta abertura e fechamento da Nova venda.

    new MutationObserver(schedule).observe(view, {

      attributes: true,

      attributeFilter: ['hidden']

    });

    // Detecta alterações nas dimensões da interface.

    if ('ResizeObserver' in window) {

      const observer = new ResizeObserver(schedule);

      observer.observe(main);

      const topbar =
        document.querySelector('.topbar');

      if (topbar) {
        observer.observe(topbar);
      }

    }

    window.addEventListener('resize', schedule);

    window.addEventListener(
      'load',
      schedule,
      { once: true }
    );

    schedule();

  }

  if (document.readyState === 'loading') {

    document.addEventListener(
      'DOMContentLoaded',
      init,
      { once: true }
    );

  } else {

    init();

  }

})();