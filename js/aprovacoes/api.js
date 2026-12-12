/* =========================================================
   DEV HUB · Aprovacoes · api
   ========================================================= */
(function () {
  'use strict';

  const { db, state } = window.Appr;

  async function loadCurrentUser() {
    try {
      const { data: u } = await db().auth.getUser();
      if (u && u.user) {
        const { data: prof } = await db().from('profiles')
          .select('id, name, email, role, organization_id, is_platform_admin')
          .eq('id', u.user.id)
          .maybeSingle();
        
        state.currentUser = prof || { id: u.user.id, name: u.user.email };
        state.isPlatformAdmin = Boolean(prof && prof.is_platform_admin === true);
        state.orgId = prof ? prof.organization_id : null;
        state.userRole = prof ? prof.role : null;
      }
    } catch (e) {
      console.warn('[aprovacoes] loadCurrentUser:', e);
    }
  }

  async function loadPending() {
    // 1. Busca as solicitações de aprovação
    const { data: requests, error: reqError } = await db().from('approval_requests')
      .select('*')
      .eq('organization_id', state.orgId)
      .eq('status', 'pending')
      .order('created_at', { ascending: true });

    if (reqError) throw reqError;
    if (!requests || requests.length === 0) return [];

    // 2. Busca os nomes dos solicitantes (requested_by)
    const userIds = [...new Set(requests.map(r => r.requested_by))].filter(Boolean);
    let profilesMap = {};
    
    if (userIds.length > 0) {
      const { data: profiles, error: profError } = await db().from('profiles')
        .select('id, name')
        .in('id', userIds);

      if (!profError && profiles) {
        profilesMap = profiles.reduce((acc, p) => {
          acc[p.id] = p.name;
          return acc;
        }, {});
      }
    }

    // 3. Mescla os dados (sem depender de joins do Supabase)
    return requests.map(req => ({
      ...req,
      requester_name: profilesMap[req.requested_by] || 'Desconhecido'
    }));
  }

  async function approvePurchase(requestId, purchaseId) {
    const { error: e1 } = await db().from('approval_requests').update({
      status: 'approved',
      approver_id: state.currentUser.id,
      updated_at: new Date().toISOString()
    }).eq('id', requestId);
    if (e1) throw e1;

    const { error: e2 } = await db().from('purchases').update({
      status: 'aprovada',
      approved_by: state.currentUser.id,
      approved_by_name: state.currentUser.name
    }).eq('id', purchaseId);
    if (e2) throw e2;

    await db().from('purchase_events').insert([{
      purchase_id: purchaseId,
      event: 'Aprovação concedida',
      actor_id: state.currentUser.id,
      actor_name: state.currentUser.name
    }]);
  }

  async function rejectPurchase(requestId, purchaseId, reason) {
    const { error: e1 } = await db().from('approval_requests').update({
      status: 'rejected',
      approver_id: state.currentUser.id,
      decision_notes: reason,
      updated_at: new Date().toISOString()
    }).eq('id', requestId);
    if (e1) throw e1;

    const { error: e2 } = await db().from('purchases').update({
      status: 'rejeitada',
      approved_by: state.currentUser.id,
      approved_by_name: state.currentUser.name
    }).eq('id', purchaseId);
    if (e2) throw e2;

    await db().from('purchase_events').insert([{
      purchase_id: purchaseId,
      event: 'Compra rejeitada',
      actor_id: state.currentUser.id,
      actor_name: state.currentUser.name,
      payload: { notes: reason }
    }]);
  }

  async function loadPendingSales() {
    const { data, error } = await db().from('sales')
      .select(`
        id, sale_number, customer_id, subtotal, discount, total,
        payment_method, status, notes, created_at, created_by_name,
        requires_approval, corrected_from_id,
        customers (name)
      `)
      .eq('status', 'pending_approval')
      .order('created_at', { ascending: true })
      .limit(300);

    if (error) throw error;
    return data || [];
  }

  async function fetchSaleItems(saleId) {
    const { data, error } = await db()
      .from('sale_items')
      .select('id, product_id, product_name, quantity, unit_price, subtotal')
      .eq('sale_id', saleId)
      .order('created_at');
    if (error) throw error;
    return data || [];
  }

  async function approveSale(saleId, password) {
    const { error } = await db().rpc('approve_sale', {
      p_sale_id: saleId,
      p_password: password
    });
    if (error) throw error;
  }

  async function rejectSale(saleId, password, reason) {
    const { error } = await db().rpc('reject_sale', {
      p_sale_id: saleId,
      p_password: password,
      p_reason: reason
    });
    if (error) throw error;
  }

  Object.assign(window.Appr, {
    loadCurrentUser,
    loadPending,
    approvePurchase,
    rejectPurchase,
    loadPendingSales,
    fetchSaleItems,
    approveSale,
    rejectSale
  });

})();