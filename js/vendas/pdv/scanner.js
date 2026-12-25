/* =========================================================
   LUMEN PDV - SCANNER V2.0
   Leitura automatica de codigos de barras.

   - Inicializacao segura
   - Leitura continua
   - Busca exata por EAN e codigo interno
   - Inclusao automatica no carrinho
   - Controle de estoque original
   - Feedback visual e sonoro
   - Protecao contra inicializacao duplicada
   ========================================================= */

(function () {
  'use strict';

  const VERSION = '2.0.0';

  const config = {
    sound: true,
    minLength: 4,
    maxLength: 64,
    retryInterval: 200,
    initializationTimeout: 30000
  };

  let DH = null;
  let input = null;
  let feedback = null;
  let audio = null;
  let busy = false;
  let initialized = false;
  let observer = null;

  /* =====================================================
     UTILITARIOS
     ===================================================== */

  function $(id) {
    return document.getElementById(id);
  }

  function visible(element) {
    return !!(
      element &&
      !element.hidden &&
      element.getClientRects().length
    );
  }

  function saleIsOpen() {
    return visible($('view-form'));
  }

  function formatMoney(value) {
    return Number(value || 0).toLocaleString(
      'pt-BR',
      {
        style: 'currency',
        currency: 'BRL'
      }
    );
  }

  function notify(message, success = true) {

    if (!feedback) return;

    feedback.textContent = message;

    feedback.style.color = success
      ? 'var(--success, #22c55e)'
      : 'var(--danger, #ef4444)';

    feedback.setAttribute(
      'role',
      success ? 'status' : 'alert'
    );

  }

  /* =====================================================
     SINAL SONORO
     ===================================================== */

  function beep(success = true) {

    if (!config.sound) return;

    try {

      const AudioContext =
        window.AudioContext ||
        window.webkitAudioContext;

      if (!AudioContext) return;

      if (!audio) {
        audio = new AudioContext();
      }

      function play() {

        const oscillator = audio.createOscillator();
        const gain = audio.createGain();

        oscillator.type = 'sine';

        oscillator.frequency.value =
          success ? 1050 : 260;

        gain.gain.setValueAtTime(
          0.08,
          audio.currentTime
        );

        gain.gain.exponentialRampToValueAtTime(
          0.001,
          audio.currentTime + 0.18
        );

        oscillator.connect(gain);
        gain.connect(audio.destination);

        oscillator.start();

        oscillator.stop(
          audio.currentTime + 0.2
        );

      }

      if (audio.state === 'suspended') {

        audio.resume()
          .then(play)
          .catch(() => {});

      } else {

        play();

      }

    } catch (error) {

      console.warn(
        '[Lumen PDV] Audio indisponivel.',
        error
      );

    }

  }

  /* =====================================================
     BUSCA EXATA DE PRODUTOS
     ===================================================== */

  function findProduct(code) {

    const products = DH?.state?.products;

    if (!Array.isArray(products)) {

      throw new Error(
        'Catalogo de produtos indisponivel.'
      );

    }

    const barcodeMatches = products.filter(product => {

      return String(
        product.barcode ?? ''
      ).trim() === code;

    });

    if (barcodeMatches.length > 1) {

      throw new Error(
        'Codigo de barras duplicado no cadastro.'
      );

    }

    if (barcodeMatches.length === 1) {

      return barcodeMatches[0];

    }

    const codeMatches = products.filter(product => {

      return String(
        product.code ?? ''
      ).trim() === code;

    });

    if (codeMatches.length > 1) {

      throw new Error(
        'Codigo interno duplicado no cadastro.'
      );

    }

    return codeMatches[0] || null;

  }

  /* =====================================================
     QUANTIDADE NO CARRINHO
     ===================================================== */

  function getQuantity(productId) {

    const cart = DH?.state?.cart || [];

    return cart
      .filter(item => {

        return String(item.product_id) ===
          String(productId);

      })
      .reduce((total, item) => {

        return total + (
          Number(item.quantity) || 0
        );

      }, 0);

  }

  /* =====================================================
     VERIFICACAO DE DEPENDENCIAS
     ===================================================== */

  function dependenciesReady() {

    const app = window.DH;

    return !!(
      app &&
      app.state &&
      Array.isArray(app.state.cart) &&
      Array.isArray(app.state.products) &&
      app.cart &&
      typeof app.cart.render === 'function' &&
      typeof app.cart.recalc === 'function' &&
      app.productPicker &&
      typeof app.productPicker.pick === 'function' &&
      app.productSearch &&
      typeof app.productSearch.onToggleNoStock === 'function' &&
      $('view-form') &&
      $('product-search-wrap') &&
      $('product-pick-add') &&
      $('product-pick-qty')
    );

  }

  /* =====================================================
     PROCESSAMENTO DO CODIGO
     ===================================================== */

  function scan(rawCode) {

    if (!initialized || busy || !saleIsOpen()) {
      return false;
    }

    const code = String(
      rawCode ?? ''
    ).trim();

    if (
      code.length < config.minLength ||
      code.length > config.maxLength
    ) {

      notify('Informe um codigo valido.', false);
      beep(false);

      return false;

    }

    if (!dependenciesReady()) {

      notify(
        'Aguarde o carregamento dos produtos.',
        false
      );

      beep(false);

      return false;

    }

    DH = window.DH;

    busy = true;

    try {

      const product = findProduct(code);

      if (!product) {

        notify(
          'Produto nao encontrado: ' + code,
          false
        );

        beep(false);

        return false;

      }

      const addButton = $('product-pick-add');
      const quantityInput = $('product-pick-qty');

      const before = getQuantity(product.id);

      /* Utiliza o seletor original do Lumen. */

      DH.productPicker.pick(product);

      quantityInput.value = '1';

      quantityInput.dispatchEvent(
        new Event('input', {
          bubbles: true
        })
      );

      quantityInput.dispatchEvent(
        new Event('change', {
          bubbles: true
        })
      );

      /* Mantem as validacoes originais de estoque. */

      DH.productSearch.onToggleNoStock();

      if (addButton.disabled) {

        notify(
          'Inclusao bloqueada. Verifique o estoque.',
          false
        );

        beep(false);

        return false;

      }

      /* Aciona a inclusao original do produto. */

      addButton.click();

      const after = getQuantity(product.id);

      if (after !== before + 1) {

        notify(
          'Produto nao incluido. Verifique os avisos.',
          false
        );

        beep(false);

        return false;

      }

      const cartItem = DH.state.cart.find(item => {

        return String(item.product_id) ===
          String(product.id);

      });

      const unitPrice =
        cartItem?.unit_price ?? product.price;

      notify(
        product.name +
        ' | ' + formatMoney(unitPrice) +
        ' | Qtd: ' + after,
        true
      );

      beep(true);

      console.info(
        '[Lumen PDV] Produto incluido:',
        product.name,
        '| Quantidade:',
        after
      );

      return true;

    } catch (error) {

      console.error(
        '[Lumen PDV] Erro na leitura:',
        error
      );

      notify(
        error.message || 'Erro na leitura.',
        false
      );

      beep(false);

      return false;

    } finally {

      busy = false;

    }

  }

  /* =====================================================
     FOCO DO LEITOR
     ===================================================== */

  function focus() {

    if (
      !initialized ||
      !saleIsOpen() ||
      !visible(input)
    ) {
      return false;
    }

    input.focus({
      preventScroll: true
    });

    return true;

  }

  /* =====================================================
     PROCESSAR CAMPO
     ===================================================== */

  function processInput() {

    if (!input || busy) return;

    const code = input.value.trim();

    if (!code) {

      focus();

      return;

    }

    scan(code);

    input.value = '';

    focus();

  }

  /* =====================================================
     CRIACAO DA INTERFACE
     ===================================================== */

  function createScanner() {

    const searchWrap = $('product-search-wrap');

    if (!searchWrap) return false;

    if ($('pdv-scanner-field')) {

      console.warn(
        '[Lumen PDV] Campo ja existente.'
      );

      return false;

    }

    const wrapper = document.createElement('div');

    wrapper.id = 'pdv-scanner-field';

    wrapper.className = 'pdv-scanner-field';

    wrapper.innerHTML = `

      <div class="pdv-scanner-head">

        <label for="pdv-barcode-input">
          Leitura rápida de produtos
        </label>

        <span class="pdv-scanner-status">
          PDV ATIVO
        </span>

      </div>

      <div class="pdv-scanner-controls">

        <input
          id="pdv-barcode-input"
          type="text"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          maxlength="64"
          placeholder="Leia ou digite o código de barras..."
          aria-label="Código de barras"
        />

        <button
          type="button"
          id="pdv-barcode-add"
        >
          Adicionar
        </button>

      </div>

      <div
        id="pdv-scanner-feedback"
        role="status"
        aria-live="polite"
      >
        Aguardando leitura do produto.
      </div>

    `;

    searchWrap.prepend(wrapper);

    input = $('pdv-barcode-input');

    feedback = $('pdv-scanner-feedback');

    input.addEventListener('keydown', event => {

      if (event.isComposing) return;

      if (event.key === 'Enter') {

        event.preventDefault();

        event.stopPropagation();

        if (!event.repeat) {

          processInput();

        }

      }

    });

    $('pdv-barcode-add').addEventListener(
      'click',
      processInput
    );

    return true;

  }

  /* =====================================================
     MONITORAMENTO DA TELA DE VENDA
     ===================================================== */

  function observeSaleView() {

    const view = $('view-form');

    if (!view) return;

    let wasOpen = saleIsOpen();

    observer = new MutationObserver(() => {

      const isOpen = saleIsOpen();

      if (isOpen && !wasOpen) {

        if (input) {
          input.value = '';
        }

        notify(
          'Aguardando leitura do produto.',
          true
        );

        requestAnimationFrame(focus);

      }

      if (!isOpen && wasOpen) {

        if (input) {
          input.value = '';
        }

      }

      wasOpen = isOpen;

    });

    observer.observe(view, {

      attributes: true,

      attributeFilter: [
        'hidden',
        'class',
        'style'
      ]

    });

  }

  /* =====================================================
     INICIALIZACAO
     ===================================================== */

  function initialize() {

    if (initialized) return true;

    if (!dependenciesReady()) return false;

    DH = window.DH;

    DH.pdv = DH.pdv || {};

    if (DH.pdv.scanner?.initialized) {

      console.info(
        '[Lumen PDV] Scanner ja inicializado.'
      );

      return true;

    }

    if (!createScanner()) {

      return false;

    }

    initialized = true;

    DH.pdv.scanner = {

      version: VERSION,

      initialized: true,

      config,

      scan,

      focus,

      findProduct

    };

    observeSaleView();

    if (saleIsOpen()) {

      requestAnimationFrame(focus);

    }

    console.info(
      '[Lumen PDV] Scanner V' +
      VERSION +
      ' inicializado com sucesso.'
    );

    return true;

  }

  /* =====================================================
     AGUARDAR CARREGAMENTO DO LUMEN
     ===================================================== */

  function waitForDependencies() {

    const startedAt = Date.now();

    function attempt() {

      try {

        if (initialize()) {

          return;

        }

        if (
          Date.now() - startedAt >=
          config.initializationTimeout
        ) {

          console.error(
            '[Lumen PDV] Tempo limite de inicializacao.'
          );

          console.table({

            DH: !!window.DH,

            state: !!window.DH?.state,

            products: Array.isArray(
              window.DH?.state?.products
            ),

            cart: !!window.DH?.cart,

            productPicker: !!window.DH?.productPicker,

            productSearch: !!window.DH?.productSearch,

            viewForm: !!$('view-form'),

            productSearchWrap: !!$('product-search-wrap')

          });

          return;

        }

        setTimeout(
          attempt,
          config.retryInterval
        );

      } catch (error) {

        console.error(
          '[Lumen PDV] Falha na inicializacao:',
          error
        );

      }

    }

    attempt();

  }

  /* =====================================================
     BOOT
     ===================================================== */

  if (document.readyState === 'loading') {

    document.addEventListener(
      'DOMContentLoaded',
      waitForDependencies,
      { once: true }
    );

  } else {

    waitForDependencies();

  }

})();