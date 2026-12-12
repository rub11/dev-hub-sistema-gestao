/* =========================================================
   DEV HUB · Gestão · user-modal.js
   ========================================================= */
(function () {
  'use strict';

  const Gestao = window.Gestao = window.Gestao || {};
  
  const modal = document.getElementById('user-modal');
  const form = document.getElementById('user-form');
  const titleEl = document.getElementById('user-modal-title');
  const nameInput = document.getElementById('user-form-name');
  const passwordInput = document.getElementById('user-password');
  const roleSelect = document.getElementById('user-form-role');
  const feedback = document.getElementById('user-form-feedback');
  const submitBtn = document.getElementById('user-save-btn');
  const closeBtns = modal ? modal.querySelectorAll('[data-close-modal]') : [];

  // Elementos do Custom Select
  const roleSelectWrap = document.getElementById('user-role-select');
  const roleTrigger = roleSelectWrap ? roleSelectWrap.querySelector('.dh-select-trigger') : null;
  const roleMenu = roleSelectWrap ? roleSelectWrap.querySelector('.dh-select-menu') : null;

  // Máscara para o PIN
  if (passwordInput) {
    passwordInput.addEventListener('input', function () {
      this.value = this.value.replace(/\D/g, '').slice(0, 6);
    });
  }

  // Lógica do Custom Select
  if (roleTrigger) {
    roleTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = roleMenu.classList.contains('is-open');
      document.querySelectorAll('.dh-select-menu').forEach(m => m.classList.remove('is-open'));
      if (!isOpen) roleMenu.classList.add('is-open');
    });
  }
  document.addEventListener('click', () => {
    if (roleMenu) roleMenu.classList.remove('is-open');
  });

  function showFeedback(msg) {
    if (!feedback) return;
    feedback.textContent = msg;
    feedback.hidden = false;
  }

  function clearFeedback() {
    if (!feedback) return;
    feedback.textContent = '';
    feedback.hidden = true;
  }

  function setLoading(isLoading) {
    if (!submitBtn) return;
    submitBtn.disabled = isLoading;
    submitBtn.classList.toggle('is-loading', isLoading);
    const label = submitBtn.querySelector('.btn__label');
    if (label) label.textContent = isLoading ? 'Criando...' : 'Criar usuário';
  }

  function open() {
    if (!modal) return;
    form.reset();
    clearFeedback();
    if (titleEl) titleEl.textContent = 'Criar novo usuário';
    
    // Popula o Custom Select
    if (roleMenu) {
      roleMenu.innerHTML = '';
      if (document.getElementById('user-form-role')) document.getElementById('user-form-role').value = '';
      roleTrigger.querySelector('span').textContent = 'Selecione um perfil…';

      const baseRoles = [
        { value: 'user', label: 'Funcionário' },
        { value: 'gestor', label: 'Gestor' },
        { value: 'admin', label: 'Administrador' }
      ];
      
      const customRoles = (Gestao.state && Gestao.state.roleTypes) ? Gestao.state.roleTypes : [];
      const slugsAdicionados = new Set();
      const allRoles = [...baseRoles];

      customRoles.forEach(r => {
        if (!r.slug || slugsAdicionados.has(r.slug)) return;
        slugsAdicionados.add(r.slug);
        allRoles.push({ value: r.slug, label: `${r.label} (${r.base_role || 'base'})` });
      });

      allRoles.forEach(role => {
        const opt = document.createElement('div');
        opt.className = 'dh-select-option';
        opt.textContent = role.label;
        opt.dataset.value = role.value;
        
        opt.addEventListener('click', (e) => {
          e.stopPropagation();
          document.getElementById('user-form-role').value = role.value;
          roleTrigger.querySelector('span').textContent = role.label;
          roleMenu.classList.remove('is-open');
        });
        
        roleMenu.appendChild(opt);
      });
    }

    modal.hidden = false;
    setTimeout(() => { if(nameInput) nameInput.focus(); }, 100);
  }

  function close() {
    if (!modal) return;
    modal.hidden = true;
  }

  function setup() {
    closeBtns.forEach(btn => btn.addEventListener('click', close));

    const newBtn = document.getElementById('new-user-btn');
    if (newBtn && !newBtn.__bound) {
      newBtn.addEventListener('click', open);
      newBtn.__bound = true;
    }

    if (form && !form.__bound) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        clearFeedback();

        const name = nameInput.value.trim();
        const pin = passwordInput.value.trim();
        const role = document.getElementById('user-form-role').value;
        
        let orgId = null;
        try {
          const Auth = window.Auth;
          const stored = Auth.getStoredUser();
          if (stored && stored.organization_id) {
            orgId = stored.organization_id;
          } else if (Gestao.state && Gestao.state.currentOrgId) {
            orgId = Gestao.state.currentOrgId;
          }
        } catch (err) {}

        if (!orgId) { showFeedback('Erro: Não foi possível identificar a sua empresa.'); return; }
        if (!name) { showFeedback('Informe o nome completo.'); return; }
        if (pin.length !== 6) { showFeedback('A senha deve ter exatamente 6 dígitos numéricos.'); return; }
        if (!role) { showFeedback('Selecione um perfil.'); return; }

        setLoading(true);

        const fakeEmail = `user_${Date.now()}_${Math.floor(Math.random() * 1000)}@${orgId.substring(0,8)}.devhub.local`;

        try {
          // Chama a Edge Function
const { data, error } = await window.db.functions.invoke('create-login-user', {

          body: { name, email: fakeEmail, role, pin, organization_id: orgId }
          });

          // NOVO: Tratamento detalhado de erro da Edge Function
          if (error) {
            console.error('[Edge Function Error]', error);
            let msg = error.message || 'Erro desconhecido';
            
            // Tenta extrair a mensagem real que a function devolveu
            if (error.context && typeof error.context.json === 'function') {
              try {
                const body = await error.context.json();
                if (body && body.error) msg = body.error;
              } catch (e) {}
            }
            throw new Error(msg);
          }
          
          if (data && data.error) throw new Error(data.error);

          close();
          setLoading(false);
          
          alert(`✅ Usuário criado com sucesso!\n\nNome: ${name}\nLogin de Acesso: ${data.login_code}\nSenha: ${pin}\n\nEntregue essas credenciais ao funcionário.`);

          if (Gestao.members && typeof Gestao.members.load === 'function') {
            Gestao.members.load();
          } else {
            window.location.reload();
          }

        } catch (err) {
          console.error('[Gestão] Erro ao criar usuário:', err);
          showFeedback(err.message || 'Erro ao criar usuário. Tente novamente.');
          setLoading(false);
        }
      });
      form.__bound = true;
    }
  }

  Gestao.userModal = { setup, open, close };

})();