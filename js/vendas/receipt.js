/* LUMEN · Comprovante não fiscal · 58/80 mm */
(function () {
  'use strict';

  const DH = window.DH;

  const labels = {
    cash: 'Dinheiro',
    pix: 'Pix',
    debit_card: 'Cartão de débito',
    credit_card: 'Cartão de crédito',
    check: 'Cheque',
    meal_voucher: 'Vale alimentação',
    food_voucher: 'Vale refeição',
    boleto: 'Boleto',
    transfer: 'Transferência',
    other: 'Outro'
  };

  const esc = value => String(value ?? '').replace(
    /[&<>"']/g,
    c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[c]
  );

  const cents = value => {
    if (value == null || value === '') return null;

    const n = Number(value);

    return Number.isFinite(n) && n >= 0
      ? Math.round(n * 100)
      : null;
  };

  const money = value => value == null
    ? 'Não informado'
    : (value / 100).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL'
      });

  function normalize(list) {
    return (Array.isArray(list) ? list : [])
      .filter(p =>
        p &&
        typeof p.payment_method === 'string' &&
        p.payment_method &&
        cents(p.amount) != null
      )
      .map(p => ({
        code: p.payment_method,
        amount: cents(p.amount),
        installments: Number(p.installment_count) || 1
      }));
  }

  function label(code) {
    return labels[code] ||
      DH.utils.paymentLabel(code) ||
      code;
  }

  function line(name, value, cls = '') {
    return '<div class="line ' + cls + '"><span>' +
      esc(name) + '</span><strong>' +
      esc(value) + '</strong></div>';
  }

  async function printReceipt(
    saleId,
    paymentMethodDetails,
    changeAmount
  ) {

    const win = window.open(
      '',
      '_blank',
      'width=480,height=750'
    );

    if (!win) {
      alert('Permita pop-ups para imprimir o comprovante.');
      return;
    }

    win.opener = null;
    win.document.title = 'Lumen — comprovante';

    win.document.body.textContent =
      'Carregando comprovante...';

    try {

      const { data: sale, error: sErr } =
        await window.db
          .from('sales')
          .select('*, customers(name)')
          .eq('id', saleId)
          .single();

      if (sErr || !sale) {
        throw sErr || new Error('Venda não encontrada.');
      }

      const [itemsResult, paymentsResult] =
        await Promise.all([

          window.db
            .from('sale_items')
            .select('*')
            .eq('sale_id', saleId),

          window.db
            .from('sale_payments')
            .select('*')
            .eq('sale_id', saleId)
            .order('sort_order')

        ]);

      if (itemsResult.error) {
        throw itemsResult.error;
      }

      if (
        !Array.isArray(itemsResult.data) ||
        !itemsResult.data.length
      ) {
        throw new Error('Itens da venda não encontrados.');
      }

      // Utiliza a empresa vinculada à venda.
      let org = null;

      if (sale.organization_id) {

        const { data, error } = await window.db
          .from('organizations')
          .select('*')
          .eq('id', sale.organization_id)
          .maybeSingle();

        if (!error) {
          org = data;
        }

      }

      const storedPayments = normalize(paymentsResult.data);

      const suppliedPayments = normalize(paymentMethodDetails);

      const payments = storedPayments.length
        ? storedPayments
        : suppliedPayments;

      const total = cents(sale.total);

      const storedChange = cents(sale.change_amount);

      const suppliedChange = cents(changeAmount);

      const change = storedChange ?? suppliedChange;

      const paid = payments.length
        ? payments.reduce((sum, p) => sum + p.amount, 0)
        : null;

      const received = paid == null || change == null
        ? null
        : paid + change;

      const warnings = [];

      if (!org) {
        warnings.push('Empresa do registro não disponível.');
      }

      if (paymentsResult.error || !storedPayments.length) {
        warnings.push(
          suppliedPayments.length
            ? 'Pagamentos informados na finalização; registro detalhado não disponível.'
            : 'Detalhamento dos pagamentos não disponível.'
        );
      }

      if (
        storedChange != null &&
        suppliedChange != null &&
        storedChange !== suppliedChange
      ) {
        warnings.push(
          'Troco informado diverge do registro; confira a venda.'
        );
      }

      if (
        total != null &&
        paid != null &&
        paid !== total
      ) {
        warnings.push(
          'Total dos pagamentos diverge do total da venda.'
        );
      }

      if (
        change != null &&
        change > 0 &&
        !payments.some(p => p.code === 'cash')
      ) {
        warnings.push(
          'Troco registrado sem pagamento em dinheiro.'
        );
      }

      const customer = Array.isArray(sale.customers)
        ? sale.customers[0]
        : sale.customers;

      const itemsHtml = itemsResult.data.map(it => `
        <div class="item">

          <strong>${esc(it.product_name)}</strong>

          ${line(
            it.quantity + ' x ' + money(cents(it.unit_price)),
            money(cents(it.subtotal))
          )}

        </div>
      `).join('');

      const payHtml = payments.length
        ? payments.map(p => line(
            label(p.code) +
              (p.installments > 1
                ? ' (' + p.installments + 'x)'
                : ''),
            money(p.amount)
          )).join('')
        : line(
            'Forma registrada',
            sale.payment_method
              ? label(sale.payment_method)
              : 'Não informada'
          );

      win.document.open();

      win.document.write(`
<!doctype html>
<html lang="pt-BR">

<head>

<meta charset="utf-8">

<meta name="viewport"
      content="width=device-width, initial-scale=1">

<title>
  Comprovante ${esc(DH.utils.formatSaleNumber(sale))}
</title>

<style>

  @page {
    margin: 0;
  }

  * {
    box-sizing: border-box;
  }

  html, body {
    color: #000;
    background: #fff;
    margin: 0;
  }

  body {
    font: 700 12px/1.35 Arial, sans-serif;
  }

  #receipt {
    width: 48mm;
    margin: 0 auto;
    padding: 2mm 0 4mm;
    overflow-wrap: anywhere;
  }

  body.wide #receipt {
    width: 72mm;
  }

  h1 {
    font-size: 16px;
    line-height: 1.15;
    margin: 1mm 0;
  }

  h2 {
    font-size: 12px;
    margin: 1mm 0;
  }

  p {
    margin: 1mm 0;
  }

  .center {
    text-align: center;
  }

  .rule {
    border-top: 2px dashed #000;
    margin: 2mm 0;
  }

  .line {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 3mm;
    margin: 1mm 0;
  }

  .line > strong {
    flex-shrink: 0;
    text-align: right;
  }

  .item {
    margin: 0 0 2mm;
  }

  .grand {
    font-size: 16px;
  }

  .change {
    font-size: 16px;
    border-top: 2px solid #000;
    padding-top: 2mm;
  }

  .note {
    font-size: 11px;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    padding: 12px;
    border-bottom: 1px solid #ccc;
  }

  .toolbar button {
    padding: 8px 12px;
    font: inherit;
    cursor: pointer;
  }

  @media print {

    .toolbar {
      display: none !important;
    }

    * {
      color: #000 !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    #receipt {
      margin: 0 auto;
    }

    .item {
      break-inside: avoid;
    }

  }

</style>

</head>

<body>

<div class="toolbar">

  <button id="paper58">58 mm</button>
  <button id="paper80">80 mm</button>
  <button id="print">Imprimir</button>
  <button id="close">Fechar</button>

</div>

<main id="receipt">

  <header class="center">

    <h1>${esc(org?.name || 'LUMEN')}</h1>

    ${
      org?.cnpj || org?.cpf_cnpj
        ? '<p>CNPJ/CPF: ' +
          esc(org.cnpj || org.cpf_cnpj) + '</p>'
        : ''
    }

    ${
      org?.address
        ? '<p>' + esc(org.address) + '</p>'
        : ''
    }

    ${
      org?.phone
        ? '<p>Tel: ' + esc(org.phone) + '</p>'
        : ''
    }

    <p>COMPROVANTE NÃO FISCAL</p>

  </header>

  <div class="rule"></div>

  <p>Venda: ${esc(DH.utils.formatSaleNumber(sale))}</p>

  <p>Data: ${esc(DH.utils.formatDateTime(sale.created_at))}</p>

  <p>Operador: ${esc(sale.created_by_name || 'Não informado')}</p>

  <p>Cliente: ${esc(customer?.name || 'Consumidor final')}</p>

  <div class="rule"></div>

  <h2>ITENS DA VENDA</h2>

  ${itemsHtml}

  <div class="rule"></div>

  ${line('Subtotal', money(cents(sale.subtotal)))}

  ${line('Desconto', money(cents(sale.discount)))}

  ${line('TOTAL', money(total), 'grand')}

  <div class="rule"></div>

  <h2>PAGAMENTOS</h2>

  ${payHtml}

  ${line('Recebido', money(received))}

  ${line('TROCO', money(change), 'change')}

  ${
    warnings.length
      ? '<div class="rule"></div>' +
        warnings.map(w =>
          '<p class="note">' + esc(w) + '</p>'
        ).join('')
      : ''
  }

  <div class="rule"></div>

  <p class="center note">
    DOCUMENTO SEM VALOR FISCAL.
  </p>

</main>

</body>
</html>
      `);

      win.document.close();

      win.document.getElementById('paper58').onclick = () =>
        win.document.body.classList.remove('wide');

      win.document.getElementById('paper80').onclick = () =>
        win.document.body.classList.add('wide');

      win.document.getElementById('print').onclick = () =>
        win.print();

      win.document.getElementById('close').onclick = () =>
        win.close();

    } catch (err) {

      console.error(
        '[LUMEN] Erro ao emitir comprovante:',
        err
      );

      if (!win.closed) {
        win.document.body.textContent =
          'Não foi possível carregar o comprovante. Confira a venda e tente novamente.';
      }

      if (DH.toast) {
        DH.toast(
          'Erro ao gerar comprovante.',
          'error'
        );
      }

    }

  }

  DH.receipt = {
    print: printReceipt
  };

})();