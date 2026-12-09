/* =========================================================
   DEV HUB · Produtos · Consulta EAN (Open Food Facts)
   ========================================================= */
(function () {
  'use strict';

  if (!window.ZXing) {
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/@zxing/library@0.20.0/umd/index.min.js';
    script.async = true;
    document.head.appendChild(script);
  }

  let choiceModal, scannerModal, previewModal, codeReader;
  let currentProductData = null;

  // NOVO: Extração inteligente ignorando nomes inválidos (como "2.0")
  function extractProductName(p) {
    if (!p) return '';
    
    const candidates = [
      p.product_name_pt, p.product_name, 
      p.generic_name_pt, p.generic_name,
      p.abbreviated_product_name
    ];

    for (const key in p) {
      if (key.startsWith('product_name_') && typeof p[key] === 'string') {
        candidates.push(p[key]);
      }
    }

    for (let name of candidates) {
      if (!name || typeof name !== 'string') continue;
      name = name.trim();
      
      // Ignora se for apenas um número, versão (ex: "2.0") ou muito curto (ex: "A")
      if (name.length < 3 || /^\d+(\.\d+)?$/.test(name)) continue;
      
      return name;
    }
    return '';
  }

  const UI = {
    createModals: function() {
      choiceModal = document.createElement('div');
      choiceModal.className = 'modal';
      choiceModal.id = 'choice-modal';
      choiceModal.hidden = true;
      choiceModal.innerHTML = `
        <div class="modal__backdrop" data-close-choice></div>
        <div class="modal__dialog modal__dialog--sm" role="dialog" aria-modal="true">
          <header class="modal__head">
            <h2 class="modal__title">Novo Produto</h2>
            <button type="button" class="icon-btn modal__close" data-close-choice aria-label="Fechar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </header>
          <div class="modal__body" style="display: flex; flex-direction: column; gap: 12px; padding: 24px;">
            <button type="button" class="btn btn--primary" id="btn-choice-manual" style="height: 60px; font-size: 16px;">
              Cadastrar Manualmente
            </button>
            <button type="button" class="btn btn--ghost" id="btn-choice-scan" style="height: 60px; font-size: 16px; border: 2px dashed var(--border-strong);">
              Consultar por Código de Barras
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(choiceModal);

      scannerModal = document.createElement('div');
      scannerModal.className = 'modal';
      scannerModal.id = 'scanner-modal';
      scannerModal.hidden = true;
      scannerModal.innerHTML = `
        <div class="modal__backdrop" data-close-scanner></div>
        <div class="modal__dialog modal__dialog--md" role="dialog" aria-modal="true">
          <header class="modal__head">
            <h2 class="modal__title">Consultar EAN</h2>
            <button type="button" class="icon-btn modal__close" data-close-scanner aria-label="Fechar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </header>
          <div class="modal__body">
            <div style="display: flex; gap: 8px;">
              <input type="text" id="ean-input" class="field-input" placeholder="Digite o código EAN..." style="flex: 1; height: 42px; padding: 0 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface-2); color: var(--text); outline: none;">
              <button type="button" class="btn btn--primary" id="btn-ean-search">Consultar</button>
            </div>
            <div style="text-align: center; margin: 16px 0; color: var(--text-muted); font-size: 13px;">ou</div>
            <button type="button" class="btn btn--ghost" id="btn-camera-start" style="width: 100%; height: 48px;">Abrir Câmera</button>
            <div id="camera-container" style="display: none; margin-top: 16px; border-radius: 12px; overflow: hidden; position: relative;">
              <video id="camera-video" style="width: 100%; display: block;"></video>
              <button type="button" class="btn btn--danger" id="btn-camera-stop" style="position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%);">Parar Câmera</button>
            </div>
            <p id="scanner-feedback" style="margin-top: 12px; text-align: center; font-size: 13px; color: var(--danger); display: none;"></p>
            <div id="scanner-loading" style="display: none; text-align: center; margin-top: 12px; color: var(--text-muted);">Consultando...</div>
          </div>
        </div>
      `;
      document.body.appendChild(scannerModal);

      previewModal = document.createElement('div');
      previewModal.className = 'modal';
      previewModal.id = 'preview-modal';
      previewModal.hidden = true;
      previewModal.innerHTML = `
        <div class="modal__backdrop" data-close-preview></div>
        <div class="modal__dialog modal__dialog--md" role="dialog" aria-modal="true">
          <header class="modal__head">
            <h2 class="modal__title">Produto Encontrado</h2>
            <button type="button" class="icon-btn modal__close" data-close-preview aria-label="Fechar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </header>
          <div class="modal__body" id="preview-body" style="padding: 24px;"></div>
          <footer class="modal__foot">
            <button type="button" class="btn btn--ghost" data-close-preview>Cancelar</button>
            <button type="button" class="btn btn--primary" id="btn-import-data">Importar Dados</button>
          </footer>
        </div>
      `;
      document.body.appendChild(previewModal);

      choiceModal.querySelectorAll('[data-close-choice]').forEach(el => el.addEventListener('click', () => choiceModal.hidden = true));
      choiceModal.querySelector('#btn-choice-manual').addEventListener('click', () => {
        choiceModal.hidden = true;
        window.Produtos.openCreateModal();
      });
      choiceModal.querySelector('#btn-choice-scan').addEventListener('click', () => {
        choiceModal.hidden = true;
        scannerModal.hidden = false;
        document.getElementById('ean-input').focus();
      });

      scannerModal.querySelectorAll('[data-close-scanner]').forEach(el => el.addEventListener('click', closeScanner));
      scannerModal.querySelector('#btn-ean-search').addEventListener('click', () => searchEan(document.getElementById('ean-input').value));
      scannerModal.querySelector('#ean-input').addEventListener('keydown', (e) => { if(e.key === 'Enter') searchEan(e.target.value); });
      scannerModal.querySelector('#btn-camera-start').addEventListener('click', startCamera);
      scannerModal.querySelector('#btn-camera-stop').addEventListener('click', stopCamera);

      previewModal.querySelectorAll('[data-close-preview]').forEach(el => el.addEventListener('click', () => previewModal.hidden = true));
      previewModal.querySelector('#btn-import-data').addEventListener('click', importDataToForm);
    }
  };

  function closeScanner() {
    stopCamera();
    scannerModal.hidden = true;
    document.getElementById('ean-input').value = '';
    document.getElementById('scanner-feedback').style.display = 'none';
    document.getElementById('scanner-loading').style.display = 'none';
  }

  async function searchEan(ean) {
    const cleanEan = String(ean).replace(/\D/g, '');
    if (cleanEan.length < 8) {
      showFeedback('Digite um código EAN válido (8 a 14 dígitos).');
      return;
    }

    document.getElementById('scanner-feedback').style.display = 'none';
    document.getElementById('scanner-loading').style.display = 'block';
    
    try {
      const rawUser = sessionStorage.getItem('devhub_user');
      let orgId = rawUser ? JSON.parse(rawUser).organization_id : null;
      if (!orgId) throw new Error('Sessão inválida.');

      const { data: existing } = await window.db
        .from('products')
        .select('id, name')
        .eq('barcode', cleanEan)
        .eq('organization_id', orgId)
        .maybeSingle();

      if (existing) {
        document.getElementById('scanner-loading').style.display = 'none';
        showFeedback(`Produto já cadastrado como "${existing.name}".`);
        return;
      }

      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${cleanEan}.json`);
      const data = await res.json();

      document.getElementById('scanner-loading').style.display = 'none';

      if (data.status !== 1 || !data.product) {
        showFeedback('Produto não encontrado na base externa.');
        return;
      }

      currentProductData = {
        ean: cleanEan,
        name: extractProductName(data.product),
        brand: data.product.brands || '',
        quantity: data.product.quantity || '',
        categories: data.product.categories || '',
        imageUrl: data.product.image_front_url || data.product.image_url || '',
        ingredients: data.product.ingredients_text_pt || data.product.ingredients_text || ''
      };

      renderPreview(currentProductData);
    } catch (err) {
      console.error(err);
      document.getElementById('scanner-loading').style.display = 'none';
      showFeedback('Erro ao consultar. Verifique sua conexão.');
    }
  }

  function showFeedback(msg) {
    const el = document.getElementById('scanner-feedback');
    el.textContent = msg;
    el.style.display = 'block';
  }

  function renderPreview(prod) {
    const body = document.getElementById('preview-body');
    
    // CORREÇÃO DA IMAGEM: Object-fit contain e container branco flexível
    let imageHtml = '';
    if (prod.imageUrl) {
      imageHtml = `
        <div style="width: 120px; height: 120px; background: #fff; border-radius: 8px; display: flex; align-items: center; justify-content: center; padding: 8px; flex-shrink: 0; border: 1px solid var(--border);">
          <img src="${prod.imageUrl}" style="max-width: 100%; max-height: 100%; object-fit: contain;">
        </div>
      `;
    } else {
      imageHtml = `<div style="width: 120px; height: 120px; display: grid; place-items: center; background: var(--surface-2); border-radius: 8px; color: var(--text-muted); flex-shrink: 0;">Sem Imagem</div>`;
    }

    let cleanCategories = prod.categories ? prod.categories.split(',').slice(0, 3).join(', ') : '';
    let descParts = [];
    if (prod.brand) descParts.push(prod.brand);
    if (prod.quantity) descParts.push(prod.quantity);
    if (cleanCategories) descParts.push(cleanCategories);
    
    // Fallback de nome
    let displayName = prod.name;
    if (!displayName) {
      displayName = prod.brand ? prod.brand + ' (Importado)' : 'Produto sem nome';
    }

    body.innerHTML = `
      <div style="display: flex; gap: 20px; margin-bottom: 20px; align-items: flex-start;">
        ${imageHtml}
        <div style="flex: 1;">
          <h3 style="margin: 0 0 6px; font-size: 18px; font-weight: 600; color: var(--text);">${displayName}</h3>
          <p style="margin: 0 0 8px; font-size: 13px; font-family: monospace; color: var(--text-muted);">EAN: ${prod.ean}</p>
          <p style="margin: 0; font-size: 13.5px; color: var(--text-soft); line-height: 1.4;">${descParts.join(' · ')}</p>
        </div>
      </div>
      
      ${prod.ingredients ? `
      <div style="margin-top: 16px; background: var(--surface-2); padding: 12px 16px; border-radius: 8px;">
        <h4 style="margin: 0 0 6px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted);">Ingredientes</h4>
        <p style="margin: 0; font-size: 13px; color: var(--text-soft); line-height: 1.5;">${prod.ingredients}</p>
      </div>
      ` : ''}

      <p style="margin-top: 24px; font-size: 11px; color: var(--text-muted); text-align: center;">
        Dados consultados no Open Food Facts (ODbL).
      </p>
    `;

    scannerModal.hidden = true;
    previewModal.hidden = false;
  }

  async function importDataToForm() {
    if (!currentProductData) return;

    let imageFile = null;
    if (currentProductData.imageUrl) {
      try {
        const res = await fetch(currentProductData.imageUrl);
        const blob = await res.blob();
        imageFile = new File([blob], 'product.jpg', { type: blob.type || 'image/jpeg' });
      } catch (e) {
        console.warn('Não foi possível baixar a imagem.', e);
      }
    }

    let displayName = currentProductData.name;
    if (!displayName) displayName = currentProductData.brand || 'Produto';

    // Limpa a descrição para não ficar um bloco de texto enorme
    let descLines = [];
    if (currentProductData.brand) descLines.push(`Marca: ${currentProductData.brand}`);
    if (currentProductData.quantity) descLines.push(`Tamanho/Peso: ${currentProductData.quantity}`);
    if (currentProductData.ingredients) descLines.push(`\nIngredientes:\n${currentProductData.ingredients}`);

    const dataToInject = {
      name: displayName,
      description: descLines.join('\n').substring(0, 1000),
      barcode: currentProductData.ean,
      imageFile: imageFile
    };

    previewModal.hidden = true;
    window.Produtos.openCreateModalWithData(dataToInject);
  }

  // --- Câmera (ZXing) ---
  async function startCamera() {
    if (!window.ZXing) {
      alert('A biblioteca da câmera ainda está carregando. Aguarde 2 segundos.');
      return;
    }

    document.getElementById('camera-container').style.display = 'block';
    document.getElementById('btn-camera-start').style.display = 'none';

    try {
      codeReader = new ZXing.BrowserMultiFormatReader();
      const videoInputDevices = await codeReader.listVideoInputDevices();
      if (videoInputDevices.length === 0) {
        alert('Nenhuma câmera encontrada.');
        stopCamera();
        return;
      }

      const selectedDeviceId = videoInputDevices[videoInputDevices.length - 1].deviceId;
      codeReader.decodeFromVideoDevice(selectedDeviceId, 'camera-video', (result, err) => {
        if (result) {
          document.getElementById('ean-input').value = result.text;
          stopCamera();
          searchEan(result.text);
        }
        if (err && !(err instanceof ZXing.NotFoundException)) console.error(err);
      });
    } catch (err) {
      console.error(err);
      alert('Erro ao acessar a câmera.');
      stopCamera();
    }
  }

  function stopCamera() {
    if (codeReader) {
      codeReader.reset();
      codeReader = null;
    }
    document.getElementById('camera-container').style.display = 'none';
    document.getElementById('btn-camera-start').style.display = 'block';
  }

  window.EanScanner = {
    openChoiceModal: () => {
      if (!choiceModal) UI.createModals();
      choiceModal.hidden = false;
    }
  };

})();