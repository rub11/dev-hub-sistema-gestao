(function () {
  'use strict';

  function iniciar() {
    const $ = id => document.getElementById(id);
    const view = $('view-form');

    const cabecalho = view &&
      view.querySelector('.page-head--with-back');

    if (!cabecalho) {
      console.error('[Lumen Central] Cabeçalho não encontrado.');
      return;
    }

    if ($('lumen-central-v2')) return;

    const grupos = [
      'Caixa',
      'Produtos e vendas',
      'Fiscal e operações',
      'Pagamentos',
      'Finalização e segurança'
    ];

    const nomes = [
      // CAIXA
      'Abertura de caixa',
      'Identificação do operador e terminal',
      'Registro de fundo inicial',
      'Fechamento de caixa',
      'Conferência de valores e divergências',
      'Sangria',
      'Suprimento',
      'Relatório detalhado de fechamento',
      'Pausa e retorno do operador',
      'Histórico de movimentações',

      // PRODUTOS E VENDAS
      'Leitura de código de barras',
      'Pesquisa manual de produtos',
      'Consulta de preço e estoque',
      'Adição de produtos ao carrinho',
      'Alteração de quantidade',
      'Cancelamento de item',
      'Cancelamento de venda',
      'Cálculo automático dos totais',
      'Identificação automática por CPF',
      'Venda sem identificação do consumidor',

      // FISCAL E OPERAÇÕES
      'Central de funções',
      'Atalhos de teclado',
      'Autenticação individual do fiscal',
      'Chamados fiscais pelo computador',
      'Aprovação e recusa de operações',
      'Desconto por produto',
      'Desconto geral',
      'Alteração autorizada de preço',
      'Auditoria de operações',
      'Trocas e devoluções autorizadas',

      // PAGAMENTOS
      'Abertura e congelamento do checkout',
      'Consulta de formas de pagamento ativas',
      'Pagamento em dinheiro',
      'Cálculo automático de troco',
      'Pagamento em Pix com confirmação manual',
      'Cartão de débito',
      'Cartão de crédito à vista',
      'Crédito parcelado conforme regras da empresa',
      'Pagamentos com múltiplas formas',
      'Confirmação e cancelamento de pagamentos pendentes',

      // FINALIZAÇÃO E SEGURANÇA
      'Finalização segura da venda',
      'Baixa automática de estoque',
      'Integração com o financeiro',
      'Impressão térmica de comprovantes',
      'Emissão fiscal aplicável ao estabelecimento',
      'Relatório de vendas por forma de pagamento',
      'Recuperação de operações interrompidas',
      'Proteção contra operações duplicadas',
      'Segurança de permissões e isolamento multiempresa',
      'Monitoramento de erros operacionais'
    ];

    function criar(tag, texto) {
      const el = document.createElement(tag);

      if (texto !== undefined) {
        el.textContent = texto;
      }

      return el;
    }

    function botao(texto) {
      const el = criar('button', texto);
      el.type = 'button';
      return el;
    }

    // ESTILIZAÇÃO DA CENTRAL

    const css = criar('style');

    css.textContent = [
      '#lumen-central-launch-v2{margin-left:auto;flex-shrink:0}',

      '#lumen-central-launch-v2[hidden]{display:none!important}',

      '#lumen-central-v2{box-sizing:border-box;width:min(760px,94vw);max-height:88vh;padding:24px;border:1px solid #353b40;border-radius:16px;background:#15191c;color:#f5f5f5;font:inherit;overflow:auto}',

      '#lumen-central-v2::backdrop{background:rgba(0,0,0,.72)}',

      '#lumen-central-v2 header,#lumen-central-v2 article{display:flex;align-items:center;justify-content:space-between;gap:12px}',

      '#lumen-central-v2 h2{font-size:23px;margin:0}',

      '#lumen-central-v2 input,#lumen-central-v2 select{box-sizing:border-box;width:100%;margin:8px 0;padding:12px;background:#20262b;color:#fff;border:1px solid #3d444b;border-radius:8px}',

      '#lumen-central-v2 article{border:1px solid #30363b;border-radius:9px;padding:12px;margin:8px 0}',

      '#lumen-central-v2 small{display:block;margin-top:5px;color:#b3bdc5}',

      '#lumen-central-v2 button{padding:9px 13px;border:0;border-radius:7px;background:#fa7b1b;color:#171717;font-weight:700;cursor:pointer;flex-shrink:0}',

      '#lumen-central-v2 button:disabled{background:#272d32;color:#9ca5ad;cursor:not-allowed}',

      '#lumen-central-v2 p{white-space:pre-line;color:#c6cdd4;margin:12px 0}'

    ].join('\n');

    document.head.appendChild(css);

    // BOTÃO NA TELA NOVA VENDA

    const acesso = botao('Funções (F9)');

    acesso.id = 'lumen-central-launch-v2';
    acesso.className = 'btn btn--ghost';
    acesso.hidden = true;

    cabecalho.appendChild(acesso);

    // CRIAÇÃO DA JANELA

    const dialogo = criar('dialog');

    dialogo.id = 'lumen-central-v2';
    dialogo.setAttribute(
      'aria-labelledby',
      'lumen-central-titulo'
    );

    const topo = criar('header');
    const titulo = criar('h2', 'Central de Operações');

    titulo.id = 'lumen-central-titulo';

    const fechar = botao('Fechar');

    topo.append(titulo, fechar);

    const busca = criar('input');

    busca.type = 'search';
    busca.placeholder = 'Pesquisar função ou código...';
    busca.setAttribute('aria-label', 'Pesquisar função');

    const filtro = criar('select');

    filtro.setAttribute('aria-label', 'Categoria');

    ['Todas as funções'].concat(grupos)
      .forEach((grupo, i) => {
        const opcao = criar('option', grupo);
        opcao.value = String(i - 1);
        filtro.appendChild(opcao);
      });

    const contador = criar('p');
    const detalhe = criar('p');
    const lista = criar('section');

    detalhe.setAttribute('aria-live', 'polite');

    dialogo.append(
      topo,
      busca,
      filtro,
      contador,
      detalhe,
      lista
    );

    document.body.appendChild(dialogo);

    // VALIDAÇÃO DO CONTEXTO DO PDV

    function contextoValido() {
      const s = window.DH && window.DH.state;

      return Boolean(
        s &&
        s.perms &&
        s.perms.create === true &&
        !view.hidden &&
        s.formMode === 'create' &&
        !s.editingSaleId &&
        !s.correctingSaleId &&
        !s.editingQuoteId &&
        !s.convertingFromQuote
      );
    }

    function podeUsar() {
      return contextoValido() &&
        !window.DH.state.submitting;
    }

    function visivel(el) {
      return Boolean(
        el &&
        !el.closest('[hidden]') &&
        el.getClientRects().length &&
        getComputedStyle(el).visibility !== 'hidden'
      );
    }

    function outroModalAberto() {
      return Array.from(
        document.querySelectorAll(
          '.modal, .dh-pp-backdrop, [role="dialog"], dialog[open]'
        )
      ).some(el =>
        el !== dialogo &&
        !dialogo.contains(el) &&
        visivel(el)
      );
    }

    function alvo(id) {
      const el = $(id);

      return visivel(el) && !el.disabled
        ? el
        : null;
    }

    // DISPONIBILIDADE DAS FUNÇÕES

    function disponivel(n) {
      if (!podeUsar()) return false;

      const etapa = view.dataset.pdvStep;

      if (n === 11) {
        return etapa === 'items' &&
          !!alvo('pdv-barcode-input');
      }

      if (n === 12 || n === 13) {
        return etapa === 'items' &&
          !!alvo('open-product-picker');
      }

      if (n === 19) {
        return etapa === 'customer' &&
          !!alvo('open-customer-picker');
      }

      if (n === 18) {
        return !!$('total-subtotal') &&
          !!$('total-total');
      }

      return n === 21 || n === 22;
    }

    let destino = null;

    // EXECUÇÃO DOS ATALHOS EXISTENTES

    function executar(n) {
      if (
        !dialogo.open ||
        !disponivel(n) ||
        outroModalAberto()
      ) return;

      if (n === 18) {

        detalhe.textContent =
          'Subtotal: ' +
          $('total-subtotal').textContent.trim() +
          '\nTotal: ' +
          $('total-total').textContent.trim() +
          '\nValores exibidos no formulário.';

      } else if (n === 21) {

        busca.value = '';
        filtro.value = '-1';
        detalhe.textContent = '';

        renderizar();
        busca.focus();

      } else if (n === 22) {

        detalhe.textContent =
          'F2 — Leitor de produtos\n' +
          'F8 — Subtotal\n' +
          'F9 — Central de funções\n' +
          'Esc — Fechar';

      } else {

        destino = n === 11
          ? 'pdv-barcode-input'
          : n === 19
            ? 'open-customer-picker'
            : 'open-product-picker';

        dialogo.close();
      }
    }

    dialogo.addEventListener('close', () => {
      const id = destino;
      destino = null;

      if (
        !id ||
        !podeUsar() ||
        outroModalAberto()
      ) return;

      const el = alvo(id);

      if (!el) return;

      if (id === 'pdv-barcode-input') {
        el.focus();
      } else {
        el.click();
      }
    });

    // PESQUISA

    function normalizar(texto) {
      return texto
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    }

    function renderizar() {
      lista.replaceChildren();

      const termo = normalizar(busca.value.trim());
      const grupo = Number(filtro.value);

      let quantidade = 0;

      nomes.forEach((nome, i) => {
        const n = i + 1;
        const codigo = String(n).padStart(3, '0');
        const categoria = Math.floor(i / 10);

        if (
          grupo !== -1 &&
          grupo !== categoria
        ) return;

        const texto = normalizar(
          codigo + ' ' +
          nome + ' ' +
          grupos[categoria]
        );

        if (!texto.includes(termo)) return;

        quantidade++;

        const linha = criar('article');
        const info = criar('div');

        const ativo = disponivel(n);

        const atalho = [
          11, 12, 13, 18, 19, 21, 22
        ].includes(n);

        const status = ativo
          ? n === 19
            ? 'Busca existente; CPF automático pendente'
            : 'Atalho disponível'
          : atalho
            ? 'Indisponível nesta etapa'
            : 'Em desenvolvimento';

        info.append(
          criar('strong', codigo + ' — ' + nome),
          criar('small', status)
        );

        const acao = botao(
          ativo ? 'Abrir' : 'Bloqueado'
        );

        acao.disabled = !ativo;

        acao.addEventListener('click', () => {
          executar(n);
        });

        linha.append(info, acao);
        lista.appendChild(linha);
      });

      contador.textContent =
        quantidade + ' de ' +
        nomes.length + ' funções';

      if (!quantidade) {
        lista.appendChild(
          criar('p', 'Nenhuma função encontrada.')
        );
      }
    }

    // ABERTURA E FECHAMENTO

    function abrir() {
      if (
        !podeUsar() ||
        dialogo.open ||
        outroModalAberto()
      ) return false;

      busca.value = '';
      filtro.value = '-1';
      detalhe.textContent = '';

      renderizar();

      dialogo.showModal();
      busca.focus();

      return true;
    }

    function atualizar() {
      acesso.hidden = !contextoValido();
      acesso.disabled = !podeUsar();

      if (dialogo.open && !podeUsar()) {
        dialogo.close();
      }
    }

    acesso.addEventListener('click', abrir);

    fechar.addEventListener('click', () => {
      dialogo.close();
    });

    busca.addEventListener('input', renderizar);

    filtro.addEventListener('change', renderizar);

    // ATALHO F9

    document.addEventListener('keydown', e => {

      if (
        e.key !== 'F9' ||
        e.repeat ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey
      ) return;

      if (dialogo.open) {
        e.preventDefault();
        dialogo.close();

      } else if (abrir()) {
        e.preventDefault();
      }

    }, true);

    // MONITORAMENTO DA TELA DE VENDAS

    new MutationObserver(atualizar).observe(view, {
      attributes: true,
      attributeFilter: [
        'hidden',
        'data-pdv-step'
      ]
    });

    const tituloVenda =
      cabecalho.querySelector('.page-head__title');

    if (tituloVenda) {
      new MutationObserver(atualizar).observe(
        tituloVenda,
        {
          childList: true,
          subtree: true
        }
      );
    }

    atualizar();

    console.log(
      '[Lumen Central] V2 carregada: ' +
      nomes.length +
      ' funções.'
    );
  }

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      iniciar,
      { once: true }
    );
  } else {
    iniciar();
  }

})();