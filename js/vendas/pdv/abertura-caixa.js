(function () {
  'use strict';

  const DH = window.DH = window.DH || {};

  let janela;
  let formulario;
  let modo;
  let identificador;
  let pin;
  let aviso;
  let rotulo;
  let etapaTerminal;
  let terminal;
  let operador;
  let botaoConfirmar;
  let carregando = false;
  let requisicao = 0;

  function definirAviso(mensagem) {
    aviso.textContent = mensagem;
  }

  function definirCarregamento(ativo) {
    carregando = ativo;

    modo.disabled = ativo;
    identificador.disabled = ativo;
    pin.disabled = ativo;
    botaoConfirmar.disabled = ativo;

    botaoConfirmar.textContent = ativo
      ? 'Identificando...'
      : 'Identificar operador';
  }

  async function obterContexto() {
    if (!window.db) {
      throw new Error('Conexão com o Supabase indisponível.');
    }

    const {
      data: sessao,
      error: erroSessao
    } = await window.db.auth.getSession();

    if (erroSessao || !sessao?.session?.user) {
      throw new Error('Sessão autenticada indisponível.');
    }

    const { data, error } = await window.db.rpc(
      'lumen_get_access_context'
    );

    if (error) {
      throw new Error(
        'Não foi possível identificar a empresa atual.'
      );
    }

    const contextos = Array.isArray(data)
      ? data
      : data ? [data] : [];

    const contexto = contextos.length === 1
      ? contextos[0]
      : null;

    if (
      !contexto?.organization_id ||
      contexto.user_id !== sessao.session.user.id
    ) {
      throw new Error(
        'Empresa ou conta conectada inválida.'
      );
    }

    return contexto;
  }

  async function listarTerminais(organizacao) {
    const { data, error } = await window.db.rpc(
      'lumen_pdv_v2_list_terminals',
      {
        p_expected_organization_id: organizacao
      }
    );

    if (error) {
      throw new Error(
        'Consulta de terminais indisponível. Verifique as permissões da API.'
      );
    }

    return Array.isArray(data) ? data : [];
  }

  function carregarTerminais(terminais) {
    terminal.replaceChildren();

    const inicial = document.createElement('option');

    inicial.value = '';
    inicial.textContent = 'Selecione o terminal';

    terminal.appendChild(inicial);

    for (const item of terminais) {
      const option = document.createElement('option');

      option.value = item.terminal_id;

      const numero = String(
        item.terminal_number
      ).padStart(2, '0');

      let situacao = 'Ocupado';

      if (item.status === 'available') {
        situacao = 'Disponível';
      } else if (item.recovery_possible === true) {
        situacao = 'Recuperação possível';
      } else {
        option.disabled = true;
      }

      option.textContent =
        `PDV ${numero} — ${item.label} — ${situacao}`;

      terminal.appendChild(option);
    }

    terminal.disabled = terminais.length === 0;
  }

  function atualizarModo() {
    const cracha = modo.value === 'cracha';

    identificador.value = '';
    pin.value = '';

    rotulo.textContent = cracha
      ? 'Código do crachá'
      : 'Código do funcionário';

    identificador.inputMode = cracha
      ? 'text'
      : 'numeric';

    identificador.maxLength = cracha ? 36 : 5;

    identificador.placeholder = cracha
      ? 'Aguardando leitura...'
      : '00000';

    identificador.pattern = cracha
      ? '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
      : '[0-9]{5}';
  }

  function limparJanela() {
    requisicao++;

    formulario.reset();

    formulario.hidden = false;
    etapaTerminal.hidden = true;

    operador.textContent = '';
    terminal.replaceChildren();

    definirCarregamento(false);
    atualizarModo();

    definirAviso(
      'Identifique o operador para consultar os terminais.'
    );
  }

  async function identificarOperador(evento) {
    evento.preventDefault();

    if (carregando) return;

    if (!formulario.reportValidity()) return;

    const tentativa = ++requisicao;

    const forma = modo.value;
    const codigo = identificador.value.trim();
    const senha = pin.value;

    pin.value = '';

    definirCarregamento(true);
    definirAviso('Validando identificação...');

    try {
      const contexto = await obterContexto();

      if (tentativa !== requisicao) return;

      const terminais = await listarTerminais(
        contexto.organization_id
      );

      if (tentativa !== requisicao) return;

      const { data, error } = await window.db.rpc(
        'lumen_identify_pdv_operator',
        {
          p_expected_organization_id:
            contexto.organization_id,

          p_mode: forma,

          p_identifier: codigo,

          p_pin: senha
        }
      );

      if (tentativa !== requisicao) return;

      if (error) {
        throw new Error(
          'Não foi possível validar a identificação.'
        );
      }

      if (data?.ok !== true) {
        definirAviso(
          'Identificação recusada. Confira o código, o PIN e a situação do operador.'
        );

        return;
      }

      const contextoAtual = await obterContexto();

      if (tentativa !== requisicao) return;

      if (
        contextoAtual.organization_id !==
          contexto.organization_id ||

        contextoAtual.user_id !==
          contexto.user_id
      ) {
        throw new Error(
          'O contexto da empresa foi alterado. Identifique-se novamente.'
        );
      }

      operador.textContent =
        data.operator_name || 'Operador identificado';

      carregarTerminais(terminais);

      formulario.hidden = true;
      etapaTerminal.hidden = false;

      definirAviso(
        terminais.length
          ? 'Operador identificado. Selecione um terminal para conferência.'
          : 'Operador identificado, mas não existem terminais ativos.'
      );

      if (terminais.length) terminal.focus();

      // A autorização temporária recebida não é armazenada.
      // A abertura efetiva será integrada na próxima etapa.

    } catch (error) {
      if (tentativa === requisicao) {
        definirAviso(
          error?.message ||
          'Falha na identificação operacional.'
        );
      }

    } finally {
      if (tentativa === requisicao) {
        definirCarregamento(false);

        if (!formulario.hidden) {
          pin.focus();
        }
      }
    }
  }

  function criarJanela() {
    const css = document.createElement('style');

    css.textContent = `
      #lumen-abertura {
        box-sizing: border-box;
        width: min(460px, 94vw);
        max-height: 90vh;
        overflow: auto;
        padding: 26px;
        border: 1px solid #3a4046;
        border-radius: 16px;
        background: #15191c;
        color: #f5f5f5;
        font: inherit;
        margin: auto;
      }

      #lumen-abertura::backdrop {
        background: rgba(0,0,0,.75);
      }

      #lumen-abertura h2 {
        margin: 0 0 8px;
        font-size: 23px;
      }

      #lumen-abertura p {
        color: #b9c2ca;
        line-height: 1.5;
        margin: 0 0 16px;
      }

      #lumen-abertura label {
        display: block;
        font-size: 13px;
        font-weight: 600;
        margin-top: 14px;
      }

      #lumen-abertura input,
      #lumen-abertura select {
        width: 100%;
        box-sizing: border-box;
        padding: 12px;
        margin-top: 6px;
        background: #20262b;
        color: #fff;
        border: 1px solid #40474f;
        border-radius: 8px;
        font: inherit;
      }

      #lumen-abertura input:focus,
      #lumen-abertura select:focus {
        outline: 2px solid #fa7b1b;
      }

      #lumen-abertura .abertura-acoes {
        display: flex;
        gap: 10px;
        margin-top: 20px;
      }

      #lumen-abertura button {
        flex: 1;
        padding: 12px;
        border: 1px solid #40474f;
        border-radius: 8px;
        background: #242a2f;
        color: #fff;
        font: inherit;
        font-weight: 700;
        cursor: pointer;
      }

      #lumen-abertura button[type=submit] {
        background: #fa7b1b;
        color: #171717;
        border-color: #fa7b1b;
      }

      #lumen-abertura button:disabled {
        opacity: .5;
        cursor: not-allowed;
      }

      #lumen-abertura [hidden] {
        display: none !important;
      }

      #lumen-abertura-aviso {
        color: #fdba74 !important;
        margin-top: 14px !important;
        margin-bottom: 0 !important;
      }

      #lumen-abertura-operador {
        color: #4ade80;
        font-size: 18px;
        font-weight: 700;
      }
    `;

    document.head.appendChild(css);

    janela = document.createElement('dialog');

    janela.id = 'lumen-abertura';

    janela.setAttribute(
      'aria-labelledby',
      'lumen-abertura-titulo'
    );

    janela.innerHTML = `

      <h2 id="lumen-abertura-titulo">
        Abertura de caixa
      </h2>

      <p>
        Identifique o operador responsável por esse PDV.
      </p>

      <form id="lumen-abertura-form" autocomplete="off">

        <label for="lumen-abertura-modo">
          Forma de identificação
        </label>

        <select id="lumen-abertura-modo">

          <option value="codigo">
            Código do funcionário
          </option>

          <option value="cracha">
            Crachá (leitor QR / código de barras)
          </option>

        </select>

        <label
          id="lumen-abertura-rotulo"
          for="lumen-abertura-id"
        >
          Código do funcionário
        </label>

        <input
          id="lumen-abertura-id"
          type="text"
          inputmode="numeric"
          maxlength="5"
          pattern="[0-9]{5}"
          placeholder="00000"
          required
          autocomplete="off"
        >

        <label for="lumen-abertura-pin">
          PIN de operação (4 dígitos)
        </label>

        <input
          id="lumen-abertura-pin"
          type="password"
          inputmode="numeric"
          maxlength="4"
          pattern="[0-9]{4}"
          placeholder="••••"
          required
          autocomplete="off"
        >

        <div class="abertura-acoes">

          <button
            type="button"
            id="lumen-abertura-cancelar"
          >
            Cancelar
          </button>

          <button
            type="submit"
            id="lumen-abertura-confirmar"
          >
            Identificar operador
          </button>

        </div>

      </form>

      <section id="lumen-abertura-terminal-etapa" hidden>

        <label>Operador identificado</label>

        <p id="lumen-abertura-operador"></p>

        <label for="lumen-abertura-terminal">
          Terminal de atendimento
        </label>

        <select id="lumen-abertura-terminal"></select>

        <label for="lumen-abertura-fundo">
          Fundo inicial do caixa (R$)
        </label>

        <input
          id="lumen-abertura-fundo"
          type="text"
          inputmode="decimal"
          value="0,00"
          maxlength="16"
        >

        <div class="abertura-acoes">

          <button
            type="button"
            id="lumen-abertura-voltar"
          >
            Voltar
          </button>

          <button type="button" disabled>
            Abrir caixa
          </button>

        </div>

        <p>
          A abertura efetiva será liberada após a integração do carrinho.
        </p>

      </section>

      <p id="lumen-abertura-aviso" role="status">
        Identifique o operador.
      </p>

    `;

    document.body.appendChild(janela);

    const $ = id => document.getElementById(id);

    formulario = $('lumen-abertura-form');
    modo = $('lumen-abertura-modo');
    identificador = $('lumen-abertura-id');
    pin = $('lumen-abertura-pin');
    aviso = $('lumen-abertura-aviso');
    rotulo = $('lumen-abertura-rotulo');

    etapaTerminal = $('lumen-abertura-terminal-etapa');
    terminal = $('lumen-abertura-terminal');
    operador = $('lumen-abertura-operador');

    botaoConfirmar = $('lumen-abertura-confirmar');

    modo.addEventListener('change', () => {
      atualizarModo();
      identificador.focus();
    });

    identificador.addEventListener('keydown', evento => {
      if (evento.key === 'Enter') {
        evento.preventDefault();
        pin.focus();
      }
    });

    formulario.addEventListener(
      'submit',
      identificarOperador
    );

    $('lumen-abertura-cancelar')
      .addEventListener('click', () => {
        janela.close();
      });

    $('lumen-abertura-voltar')
      .addEventListener('click', () => {
        limparJanela();
        $('lumen-abertura-fundo').value = '0,00';
        identificador.focus();
      });

    janela.addEventListener('close', () => {
      limparJanela();
      $('lumen-abertura-fundo').value = '0,00';
    });
  }

  DH.pdvAbertura = Object.freeze({

    sessaoValidada() {
      // Não liberar o formulário legado antes
      // da integração do carrinho operacional.
      return false;
    },

    abrir() {
      if (
        !DH.state ||
        DH.state.perms?.create !== true ||
        DH.state.submitting
      ) return;

      if (!janela) criarJanela();

      if (janela.open) return;

      limparJanela();

      janela.showModal();
      identificador.focus();
    }

  });

  console.log(
    '[Lumen PDV] Abertura operacional integrada.'
  );

})();