/* =========================================================
   DEV HUB · Vendas · Impressão de Comprovante 80mm
   ========================================================= */
(function () {
  'use strict';

  const DH = window.DH;

  async function printReceipt(saleId, paymentMethodDetails, changeAmount) {
    try {
      // Busca dados da venda
      const { data: sale, error: sErr } = await window.db
        .from('sales').select('*, customers(name)').eq('id', saleId).single();
      if (sErr) throw sErr;

      // Busca itens e pagamentos
      const { data: items } = await window.db.from('sale_items').select('*').eq('sale_id', saleId);
      const { data: payments } = await window.db.from('sale_payments').select('*').eq('sale_id', saleId).order('sort_order');

      // Pega os dados da empresa (organização)
      let org = { name: 'DEV HUB', cnpj: '', address: '', phone: '' };
      try {
        const { data: profile } = await window.db.from('profiles').select('organization_id').eq('id', sale.created_by).maybeSingle();
        if (profile && profile.organization_id) {
          const { data: orgData } = await window.db.from('organizations').select('*').eq('id', profile.organization_id).maybeSingle();
          if (orgData) {
            org.name = orgData.name || org.name;
            org.cnpj = orgData.cnpj || orgData.cpf_cnpj || '';
            org.address = orgData.address || '';
            org.phone = orgData.phone || '';
          }
        }
      } catch (e) {
        console.warn('Não foi possível buscar dados da empresa.', e);
      }

      const formatBRL = (val) => Number(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      const dt = new Date(sale.created_at);
      const dateStr = dt.toLocaleDateString('pt-BR') + ' ' + dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

      let itemsHtml = '';
      items.forEach(it => {
        itemsHtml += `
          <div style="display:flex; justify-content:space-between; font-size: 11px; margin-bottom: 2px;">
            <span style="flex:1; padding-right:4px;">${it.quantity}x ${it.product_name}</span>
            <span style="white-space:nowrap;">${formatBRL(it.subtotal)}</span>
          </div>
          <div style="font-size: 10px; color: #555; margin-bottom: 4px;">UN: ${formatBRL(it.unit_price)}</div>
        `;
      });

      let payHtml = '';
      payments.forEach(p => {
        payHtml += `<div style="display:flex; justify-content:space-between; font-size: 11px;">
          <span>${DH.utils.paymentLabel(p.payment_method)}</span>
          <span>${formatBRL(p.amount)}</span>
        </div>`;
      });

      const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>Comprovante Venda ${DH.utils.formatSaleNumber(sale)}</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  body {
    font-family: 'Courier New', Courier, monospace;
    width: 72mm;
    margin: 0 auto;
    padding: 4mm 0;
    color: #000;
    background: #fff;
  }
  .center { text-align: center; }
  .bold { font-weight: bold; }
  .divider { border-top: 1px dashed #000; margin: 8px 0; }
  .header { margin-bottom: 8px; }
  .header h1 { font-size: 14px; margin: 0 0 4px; }
  .header p { font-size: 10px; margin: 0; line-height: 1.2; }
  .info { font-size: 10px; margin-bottom: 8px; }
  .totals { margin-top: 8px; font-size: 12px; }
  .totals div { display: flex; justify-content: space-between; margin-bottom: 4px; }
  .troco { font-size: 14px; font-weight: bold; margin-top: 6px; margin-bottom: 6px;}
  .footer { font-size: 9px; margin-top: 16px; text-align: center; }
  @media print { body { margin: 0; } .no-print { display: none !important; } }
  
  /* Estilo para a barra de ações (Tela) */
  .no-print { 
    position: fixed; top: 16px; right: 16px; display: flex; gap: 8px; 
    background: #fff; padding: 10px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);
  }
  .no-print button { 
    padding: 8px 16px; border-radius: 6px; border: 1px solid #d0d5dd; 
    background: #fff; cursor: pointer; font: inherit; font-weight: 600; font-size: 14px;
  }
  .no-print button.primary { background: #3b82f6; color: #fff; border-color: #3b82f6; }
</style>
</head>
<body>

  <!-- Controles na tela (ocultos na impressão) -->
  <div class="no-print">
    <button onclick="window.close()">Fechar</button>
    <button class="primary" onclick="window.print()">🖨️ Imprimir Agora</button>
  </div>

  <div class="center header">
    <h1>${org.name}</h1>
    ${org.cnpj ? `<p>CNPJ: ${org.cnpj}</p>` : ''}
    ${org.address ? `<p>${org.address}</p>` : ''}
    ${org.phone ? `<p>Tel: ${org.phone}</p>` : ''}
  </div>

  <div class="divider"></div>

  <div class="info">
    <div><span class="bold">Venda:</span> ${DH.utils.formatSaleNumber(sale)}</div>
    <div><span class="bold">Data:</span> ${dateStr}</div>
    <div><span class="bold">Operador:</span> ${sale.created_by_name || 'Sistema'}</div>
    <div><span class="bold">Cliente:</span> ${sale.customers?.name || 'Consumidor Final'}</div>
  </div>

  <div class="divider"></div>

  <div class="bold" style="font-size:11px; margin-bottom:4px;">ITENS</div>
  ${itemsHtml}

  <div class="divider"></div>

  <div class="totals">
    <div><span>Subtotal:</span><span>${formatBRL(sale.subtotal)}</span></div>
    ${Number(sale.discount) > 0 ? `<div><span>Desconto:</span><span>-${formatBRL(sale.discount)}</span></div>` : ''}
    <div class="bold" style="font-size: 13px;"><span>TOTAL:</span><span>${formatBRL(sale.total)}</span></div>
  </div>

  <div class="divider"></div>

  <div class="bold" style="font-size:11px; margin-bottom:4px;">PAGAMENTOS</div>
  ${payHtml}
  
  ${(Number(changeAmount) > 0 || (sale.change_amount && Number(sale.change_amount) > 0)) ? `
  <div class="divider"></div>
  <div class="totals troco">
    <span>TROCO:</span><span>${formatBRL(changeAmount || sale.change_amount)}</span>
  </div>
  ` : ''}

  <div class="divider"></div>

  <div class="footer">
    DOCUMENTO SEM VALOR FISCAL.<br>
    ESTE COMPROVANTE NÃO SUBSTITUI DOCUMENTO FISCAL.
  </div>

</body>
</html>`;

      const win = window.open('', '_blank', 'width=400,height=700');
      if (!win) {
        alert('Bloqueador de pop-up impediu a visualização do comprovante. Habilite pop-ups para este site.');
        return;
      }
      win.document.open();
      win.document.write(html);
      win.document.close();

    } catch (err) {
      console.error('[DEV HUB] Erro ao gerar comprovante:', err);
      if (DH.toast) DH.toast('Erro ao gerar comprovante.', 'error');
    }
  }

  DH.receipt = { print: printReceipt };
})();