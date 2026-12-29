(function () {
  'use strict';

  const DH = window.DH = window.DH || {};

  let janela;
  let formulario;
  let modo, identificador, pin, aviso, rotulo;

  function criarJanela() {
    const css = document.createElement('style');

    css.textContent = [
      '#lumen-abertura{box-sizing:border-box;width:min(460px,94vw);max-height:90vh;overflow:auto;padding:26px;border:1px solid #3a4046;border-radius:16px;background:#15191c;color:#f5f5f5;font:inherit;margin:auto}',

      '#lumen-abertura::backdrop{background:rgba(0,0,0,.75)}',

      '#lumen-abertura h2{margin:0 0 8px;font-size:23px}',

      '#lumen-abertura p{color:#b9c2ca;line-height:1.5;margin:0 0 16px}',

      '#lumen-abertura label{display:block;font-size:13px;font-weight:600;margin-top:14px}',

      '#lumen-abertura input,#lumen-abertura select{width:100%;box-sizing:border-box;padding:12px;margin-top:6px;background:#20262b;color:#fff;border:1px solid #40474f;border-radius:8px;font:inherit}',

      '#lumen-abertura input:focus,#lumen-abertura select:focus{outline:2px solid #fa7b1b}',

      '#lumen-abertura .abertura-acoes{display:flex;gap:10px;margin-top:20px}',

      '#lumen-abertura button{flex:1;padding:12px;border:1px solid #40474f;border-radius:8px;background:#242a2f;color:#fff;font:inherit;font-weight:700;cursor:pointer}',

      '#lumen-abertura button[type=submit]{background:#fa7b1b;color:#171717;border-color:#fa7b1b}',

      '#lumen-abertura-aviso{color:#fdba74!important;margin-top:14px!important;margin-bottom:0!important}'

    ].join('\n');

    document.head.appendChild(css);

    janela = document.createElement('dialog');
    janela.id = 'lumen-abertura';

    janela.setAttribute(
      'aria-labelledby',
      'lumen-abertura-titulo'
    );

    janela.innerHTML = [

      '<h2 id="lumen-abertura-titulo">Abertura de caixa</h2>',

      '<p>Identifique o operador responsável por esse PDV.</p>',

      '<form id="lumen-abertura-form" autocomplete="off">',

      '<label for="lumen-abertura-modo">Forma de identificação</label>',

      '<select id="lumen-abertura-modo">',

      '<option value="codigo">Código do funcionário</option>',

      '<option value="cracha">Crachá (leitor QR / código de barras)</option>',

      '</select>',

      '<label id="lumen-abertura-rotulo" for="lumen-abertura-id">Código do funcionário</label>',

      '<input id="lumen-abertura-id" type="text" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" placeholder="00000" required autocomplete="off">',

      '<label for="lumen-abertura-pin">PIN de operação (4 dígitos)</label>',

      '<input id="lumen-abertura-pin" type="password" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="••••" required autocomplete="off">',

      '<p id="lumen-abertura-aviso" role="status">Modo de desenvolvimento: use apenas dados de teste. A validação ainda não está conectada.</p>',

      '<div class="abertura-acoes">',

      '<button type="button" id="lumen-abertura-cancelar">Cancelar</button>',

      '<button type="submit">Identificar operador</button>',

      '</div>',

      '</form>'

    ].join('');

    document.body.appendChild(janela);

    const $ = id => document.getElementById(id);

    formulario = $('lumen-abertura-form');
    modo = $('lumen-abertura-modo');
    identificador = $('lumen-abertura-id');
    pin = $('lumen-abertura-pin');
    rotulo = $('lumen-abertura-rotulo');
    aviso = $('lumen-abertura-aviso');

    function atualizarModo() {
      const cracha = modo.value === 'cracha';

      identificador.value = '';
      pin.value = '';

      rotulo.textContent = cracha
        ? 'Leia ou informe o código do crachá'
        : 'Código do funcionário';

      identificador.inputMode = cracha
        ? 'text'
        : 'numeric';

      identificador.maxLength = cracha ? 256 : 5;

      identificador.placeholder = cracha
        ? 'Aguardando leitura...'
        : '00000';

      if (cracha) {
        identificador.removeAttribute('pattern');
      } else {
        identificador.setAttribute(
          'pattern',
          '[0-9]{5}'
        );
      }
    }

    modo.addEventListener('change', () => {
      atualizarModo();
      identificador.focus();
    });

    identificador.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        pin.focus();
      }
    });

    formulario.addEventListener('submit', e => {
      e.preventDefault();

      if (!formulario.reportValidity()) return;

      pin.value = '';

      aviso.textContent =
        'Validação do Supabase pendente. ' +
        'Nenhum operador foi autenticado e o caixa continua fechado.';

      pin.focus();
    });

    $('lumen-abertura-cancelar')
      .addEventListener('click', () => {
        janela.close();
      });

    janela.addEventListener('close', () => {
      formulario.reset();
      atualizarModo();
    });
  }

  DH.pdvAbertura = Object.freeze({

    sessaoValidada() {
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

      aviso.textContent =
        'Modo de desenvolvimento: use apenas dados de teste. ' +
        'A validação ainda não está conectada.';

      janela.showModal();
      identificador.focus();
    }

  });

  console.log(
    '[Lumen PDV] Interface de abertura de caixa carregada.'
  );

})();