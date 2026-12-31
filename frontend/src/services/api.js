/**
 * api.js — Central API service layer
 * All backend calls go through here.
 * Usage: import api from '../services/api';
 *        const data = await api.get('/prospects', token);
 */

import { flagPasswordChange } from '../utils/passwordGate';

const BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const request = async (method, path, body, token) => {
  const isFormData = body instanceof FormData;
  const headers = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
  });

  let data = {};
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (e) {
      data = { message: text };
    }
  }
  if (!res.ok) {
    if (res.status === 401) {
      localStorage.removeItem('gms_user');
      window.location.href = '/login';
    }
    if (res.status === 403) flagPasswordChange(data);
    let errorMsg = data.message || `HTTP ${res.status}`;
    if (data.errors && typeof data.errors === 'object') {
      const fieldErrors = Object.values(data.errors).filter(Boolean).join(', ');
      if (fieldErrors) {
        errorMsg = `${errorMsg}: ${fieldErrors}`;
      }
    }
    const err = new Error(errorMsg);
    err.status = res.status;
    err.code   = data.code;
    err.data   = data;
    throw err;
  }
  return data;
};

const api = {
  get:    (path, token)        => request('GET',    path, null, token),
  post:   (path, body, token)  => request('POST',   path, body, token),
  put:    (path, body, token)  => request('PUT',    path, body, token),
  patch:  (path, body, token)  => request('PATCH',  path, body, token),
  delete: (path, token)        => request('DELETE', path, null, token),
};

// ── Named endpoint helpers ────────────────────────────────────────────────────

// Auth
export const authApi = {
  login:          (login, password) => api.post('/auth/login', { login, password }),
  me:             (token)           => api.get('/auth/me', token),
  changePassword: (currentPassword, newPassword, token) =>
    api.post('/auth/change-password', { currentPassword, newPassword }, token),
  resetPassword:  (employeeId, token) =>
    api.post(`/auth/reset-password/${employeeId}`, {}, token),
};

// Employees (HR)
export const employeeApi = {
  list:           (params, token)   => api.get(`/employees?${new URLSearchParams(params)}`, token),
  get:            (id, token)       => api.get(`/employees/${id}`, token),
  create:         (data, token)     => api.post('/employees', data, token),
  update:         (id, data, token) => api.put(`/employees/${id}`, data, token),
  changeStatus:   (id, status, reason, token) =>
    api.put(`/employees/${id}/status`, { status, reason }, token),
  resetPassword:  (id, token)       =>
    api.post(`/employees/${id}/reset-password`, {}, token),
  updateTarget:   (id, data, token) =>
    api.patch(`/employees/${id}/target`, data, token),
  masterProfile:  (id, token)       => api.get(`/employees/${id}/master-profile`, token),
  delete:         (id, token)       => api.delete(`/employees/${id}`, token),
};

// Helper to chunk bulk import payloads into batches of 100 to prevent 504 Gateway Timeouts
// An order can take several rows, so a batch never ends in the middle of one.
const orderKey = (row) => String(row?.['Order ID'] || row?.['Order Number'] || row?.['Order No'] || row?.orderNumber || row?.['Serial Number'] || row?.['S.No'] || '').trim().toLowerCase();
const chunkOrderRecords = (records, targetChunkSize = 100) => {
  if (!Array.isArray(records) || records.length <= targetChunkSize) return [records];
  const chunks = [];
  let currentChunk = [];
  
  for (let i = 0; i < records.length; i++) {
    const row = records[i];
    currentChunk.push(row);
    if (currentChunk.length >= targetChunkSize) {
      const next = orderKey(records[i + 1]);
      // a row without an order number may continue this order, so keep going
      if (next && next !== orderKey(row)) {
        chunks.push(currentChunk);
        currentChunk = [];
      }
    }
  }
  if (currentChunk.length > 0) chunks.push(currentChunk);
  return chunks;
};

const runChunkedImport = async (endpoint, data, token, isOrder = false, size = 100) => {
  if (!Array.isArray(data) || data.length <= size) {
    return api.post(endpoint, data, token);
  }
  const chunks = isOrder ? chunkOrderRecords(data, 100) : (() => {
    const res = [];
    for (let i = 0; i < data.length; i += size) res.push(data.slice(i, i + size));
    return res;
  })();

  let totalSuccess = 0;
  let totalFailed = 0;
  const allErrors = [];
  const unknownExecutives = new Set();
  let noGst = 0;
  const extra = { merged: 0, alreadyThere: 0, reassigned: 0, toDesign: 0, toPrinting: 0, toFitting: 0 };

  for (const chunk of chunks) {
    const res = await api.post(endpoint, chunk, token);
    if (res && res.success) {
      totalSuccess += res.successCount || 0;
      totalFailed += res.failedCount || 0;
      for (const k of Object.keys(extra)) extra[k] += res[k] || 0;
      if (Array.isArray(res.errors)) allErrors.push(...res.errors);
      (res.unknownExecutives || []).forEach((n) => unknownExecutives.add(n));
      noGst += res.noGst || 0;
    } else {
      throw new Error(res?.message || 'Bulk import failed on chunk');
    }
  }

  return {
    success: true,
    successCount: totalSuccess,
    failedCount: totalFailed,
    errors: allErrors,
    ...extra,
    unknownExecutives: [...unknownExecutives],
    noGst
  };
};

// Prospects (Sales)
export const prospectApi = {
  list:        (params, token)   => api.get(`/prospects?${new URLSearchParams(params)}`, token),
  stats:       (p1, p2) => {
    const token = typeof p1 === 'string' ? p1 : p2;
    const params = typeof p1 === 'string' ? {} : (p1 || {});
    return api.get(`/prospects/stats?${new URLSearchParams(params)}`, token);
  },
  searchPhone: (params, token)   => api.get(`/prospects/search?${new URLSearchParams(params)}`, token),
  create:      (data, token)     => api.post('/prospects', data, token),
  bulkImport:  (data, token)     => runChunkedImport('/prospects/bulk', data, token, false, 1000),
  update:      (id, data, token) => api.patch(`/prospects/${id}`, data, token),
  moveStage:   (id, data, token) => api.patch(`/prospects/${id}/stage`, data, token),
  addInteraction: (id, data, token) => api.post(`/prospects/${id}/interactions`, data, token),
  delete:      (id, token)       => api.delete(`/prospects/${id}`, token),
};

// Follow-ups
export const followupApi = {
  list:     (params, token)   => api.get(`/followups?${new URLSearchParams(params)}`, token),
  create:   (data, token)     => api.post('/followups', data, token),
  complete: (id, data, token) => api.patch(`/followups/${id}/complete`, data, token),
};


// Orders
export const orderApi = {
  list:           (params, token)   => api.get(`/orders?${new URLSearchParams(params)}`, token),
  searchClient:   (params, token)    => api.get(`/orders/search?${new URLSearchParams(params)}`, token),
  clientCheck:    (params, token)   => api.get(`/orders/client-check?${new URLSearchParams(params)}`, token),
  returning:      (params, token)   => api.get(`/orders/returning?${new URLSearchParams(params)}`, token),
  get:            (id, token)       => api.get(`/orders/${id}`, token),
  stats:          (p1, p2) => {
    const token = typeof p1 === 'string' ? p1 : p2;
    const params = typeof p1 === 'string' ? {} : (p1 || {});
    return api.get(`/orders/stats?${new URLSearchParams(params)}`, token);
  },
  create:         (data, token)     => api.post('/orders', data, token),
  update:         (id, data, token) => api.patch(`/orders/${id}`, data, token),
  updateClient:   (id, data, token) => api.patch(`/orders/${id}/client-details`, data, token),
  changeType:     (id, orderType, token) => api.patch(`/orders/${id}/order-type`, { orderType }, token),
  delete:         (id, token)       => api.delete(`/orders/${id}`, token),
  bulkImport:     (data, token)     => runChunkedImport('/orders/bulk', data, token, true),
  confirm:        (id, token)       => api.post(`/orders/${id}/confirm`, {}, token),
  updateStatus:   (id, data, token) => api.patch(`/orders/${id}/status`, data, token),
  approveAdvance: (id, token)       => api.post(`/orders/${id}/approve-advance`, {}, token),
  addPayment:     (id, data, token) => api.post(`/orders/${id}/payments`, data, token),
  settle:         (id, data, token) => api.post(`/orders/${id}/settle`, data, token),
  undoSettle:     (id, rowId, data, token) => api.post(`/orders/${id}/settle/${rowId}/undo`, data, token),
  updateLineItem: (id, itemIndex, data, token) => api.patch(`/orders/${id}/line-items/${itemIndex}`, data, token),
  deleteLineItem: (id, itemIndex, token) => api.delete(`/orders/${id}/line-items/${itemIndex}`, token),
  verify:         (id, token)       => api.post(`/orders/${id}/verify`, {}, token),
};

// Payments
export const paymentApi = {
  list:     (params, token)   => api.get(`/payments?${new URLSearchParams(params)}`, token),
  pending:  (token)           => api.get('/payments/pending', token),
  get:      (id, token)       => api.get(`/payments/${id}`, token),
  create:   (data, token)     => api.post('/payments', data, token),
  verify:   (id, token)       => api.post(`/payments/${id}/verify`, {}, token),
  reject:   (id, note, token) => api.post(`/payments/${id}/reject`, { rejectionNote: note }, token),
};

// Appointments
export const appointmentApi = {
  list:         (p1, p2) => {
    const token = typeof p1 === 'string' ? p1 : p2;
    const params = typeof p1 === 'string' ? {} : (p1 || {});
    const cleanParams = Object.fromEntries(Object.entries(params).filter(([_, v]) => v != null));
    return api.get(`/appointments?${new URLSearchParams(cleanParams)}`, token);
  },
  stats:        (p1, p2) => {
    const token = typeof p1 === 'string' ? p1 : p2;
    const params = typeof p1 === 'string' ? {} : (p1 || {});
    return api.get(`/appointments/stats?${new URLSearchParams(params)}`, token);
  },
  workload:     (token)           => api.get('/appointments/workload', token),
  create:       (data, token)     => api.post('/appointments', data, token),
  assign:       (id, data, token) => api.patch(`/appointments/${id}/assign`, data, token),
  updateStatus: (id, data, token) => api.patch(`/appointments/${id}/status`, data, token),
  updateRemark: (id, data, token) => api.post(`/appointments/${id}/remarks`, data, token),
  linkOrder:    (id, data, token) => api.post(`/appointments/${id}/link-order`, data, token),
};


// Approvals (Low Advance)
export const approvalApi = {
  list:    (params, token)   => api.get(`/approvals?${new URLSearchParams(params)}`, token),
  stats:   (token)           => api.get('/approvals/stats', token),
  approve: (id, data, token) => api.post(`/approvals/${id}/approve`, data, token),
  reject:  (id, data, token) => api.post(`/approvals/${id}/reject`, data, token),
};

// Leaves
export const leaveApi = {
  list:          (params, token) => api.get(`/leaves?${new URLSearchParams(params)}`, token),
  create:        (data, token)   => api.post('/leaves', data, token),
  hrReview:      (id, data, token) => api.put(`/leaves/${id}/hr-review`, data, token),
  adminOverride: (id, data, token) => api.put(`/leaves/${id}/admin-override`, data, token),
};

export const analyticsApi = {
  getStats: (params, token) => api.get(`/analytics/stats?${new URLSearchParams(params)}`, token),
  dashboardSummary: (params, token) => api.get(`/analytics/dashboard-summary?${new URLSearchParams(params)}`, token),
  sidebarBadges: (token) => api.get('/analytics/sidebar-badges', token),
  teamPerformance: (params, token) => api.get(`/analytics/team-performance?${new URLSearchParams(params)}`, token),
  managerBoard: (params, token) => api.get(`/analytics/manager-board?${new URLSearchParams(params)}`, token),
};

export const targetApi = {
  mine:           (token)           => api.get('/targets/mine', token),
  list:           (params, token)   => api.get(`/targets?${new URLSearchParams(params)}`, token),
  analytics:      (params, token)   => api.get(`/targets/analytics?${new URLSearchParams(params)}`, token),
  assign:         (data, token)     => api.post('/targets', data, token),
  update:         (id, data, token) => api.patch(`/targets/${id}`, data, token),
  updateProgress: (id, data, token) => api.patch(`/targets/${id}/progress`, data, token),
};

export const permissionApi = {
  available: (token) => api.get('/permissions/available', token),
  assigned:  (token) => api.get('/permissions/assigned', token),
  getUserPermissions: (userId, token) => api.get(`/permissions/user/${userId}`, token),
  assign:    (data, token) => api.post('/permissions/assign', data, token),
  revoke:    (id, token)   => api.delete(`/permissions/revoke/${id}`, token),
};

export const brochureApi = {
  list:       (params, token) => api.get(`/brochures?${new URLSearchParams(params)}`, token),
  categories: (token)         => api.get('/brochures/categories', token),
  history:    (token)         => api.get('/brochures/history', token),
  create:     (data, token)   => api.post('/brochures', data, token),
  update:     (id, data, token) => api.patch(`/brochures/${id}`, data, token),
  delete:     (id, token)     => api.delete(`/brochures/${id}`, token),
  send:       (data, token)   => api.post('/brochures/send', data, token),
};

export const productApi = {
  list:   (token)       => api.get('/products', token),
  getCategories: (token) => api.get('/products/categories', token),
  create: (data, token) => api.post('/products', data, token),
  getClientTypes: (token) => api.get('/products/client-types', token),
  createClientType: (data, token) => api.post('/products/client-types', data, token),
  deleteClientType: (id, token) => api.delete(`/products/client-types/${id}`, token),
  update: (id, data, token) => api.patch(`/products/${id}`, data, token),
  uploadImage: (file, token) => {
    const body = new FormData();
    body.append('productImage', file);
    return api.post('/products/image', body, token);
  },
  // { rows, mode: 'update' | 'skip', createCategories, dryRun }: dryRun only checks the rows.
  importRows: (data, token) => api.post('/products/import', data, token),
};

export const quotationApi = {
  list:           (params, token) => api.get(`/quotations?${new URLSearchParams(params)}`, token),
  create:         (data, token)   => api.post('/quotations', data, token),
  bulkImport:     (data, token)   => runChunkedImport('/quotations/bulk', data, token),
  getTemplate:    (token)         => api.get('/quotations/template', token),
  updateTemplate: (data, token)   => api.post('/quotations/template', data, token),
  getById:        (id, token)     => api.get(`/quotations/${id}`, token),
  update:         (id, data, token) => api.patch(`/quotations/${id}`, data, token),
  updateStatus:   (id, data, token) => api.patch(`/quotations/${id}/status`, data, token),
};

export const invoiceApi = {
  // Leave out empty filters: URLSearchParams would send the word "undefined" and match nothing.
  list:     (params, token) => api.get(`/invoices?${new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== ''))}`, token),
  getById:  (id, token)     => api.get(`/invoices/${id}`, token),
  generate: (orderId, token) => api.post('/invoices', { orderId }, token),
  cancel:   (id, reason, token) => api.post(`/invoices/${id}/cancel`, { reason }, token),
};

// ── Vendors ───────────────────────────────────────────────────────────────────
export const vendorApi = {
  list:     (params, token)   => api.get(`/vendors?${new URLSearchParams(params)}`, token),
  get:      (id, token)       => api.get(`/vendors/${id}`, token),
  create:   (data, token)     => api.post('/vendors', data, token),
  update:   (id, data, token) => api.patch(`/vendors/${id}`, data, token),
  delete:   (id, token)       => api.delete(`/vendors/${id}`, token),
};

// Vendors and vehicles added by the service team, and their approval
export const vendorRequestApi = {
  list:   (token)           => api.get('/vendor-approvals/vendors', token),
  create: (data, token)     => api.post('/vendor-approvals/vendors', data, token),
  update: (id, data, token) => api.patch(`/vendor-approvals/vendors/${id}`, data, token),
  remove: (id, token)       => api.delete(`/vendor-approvals/vendors/${id}`, token),
};
export const vehicleApi = {
  list:   (token)           => api.get('/vehicles', token),
  create: (data, token)     => api.post('/vehicles', data, token),
  update: (id, data, token) => api.put(`/vehicles/${id}`, data, token),
  remove: (id, token)       => api.delete(`/vehicles/${id}`, token),
};
// What clients are told: tracking link, WhatsApp permission, late orders
export const clientUpdatesApi = {
  order:         (id, token)       => api.get(`/client-updates/orders/${id}`, token),
  setPermission: (id, whatsappOptIn, token) => api.patch(`/client-updates/orders/${id}`, { whatsappOptIn }, token),
  delays:        (token)           => api.get('/client-updates/delays', token),
  decide:        (id, data, token) => api.post(`/client-updates/delays/${id}`, data, token),
};
export const paymentLinkApi = {
  list:   (orderId, token)         => api.get(`/orders/${orderId}/payment-links`, token),
  create: (orderId, amount, token) => api.post(`/orders/${orderId}/payment-links`, { amount }, token),
  act:    (orderId, id, what, token) => api.post(`/orders/${orderId}/payment-links/${id}/${what}`, {}, token), // check or cancel
};
export const inboxApi = {
  list:         (query, token)      => api.get(`/inbox${query}`, token),
  count:        (token)             => api.get('/inbox/count', token),
  thread:       (id, before, token) => api.get(`/inbox/${id}${before ? `?before=${encodeURIComponent(before)}` : ''}`, token),
  reply:        (id, text, token)   => api.post(`/inbox/${id}/messages`, { text }, token),
  take:         (id, token)         => api.post(`/inbox/${id}/take`, {}, token),
  done:         (id, token)         => api.post(`/inbox/${id}/done`, {}, token),
  people:       (token)             => api.get('/inbox/people', token),
  assign:       (id, userId, token) => api.patch(`/inbox/${id}/assign`, { userId }, token),
  settings:     (token)             => api.get('/inbox/settings', token),
  saveSettings: (data, token)       => api.put('/inbox/settings', data, token),
  tryQuestion:  (question, token)   => api.post('/inbox/settings/try', { question }, token),
  // A file a client sent. It needs the login, so it cannot be a plain link.
  file: async (messageId, token) => {
    const res = await fetch(`${BASE}/inbox/files/${messageId}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Could not open this file.');
    return res.blob();
  },
};
// HR asks to delete an employee; Admin, CEO, MD or the branch head decides.
export const clientApprovalApi = {
  count:  (token)                          => api.get('/client-approvals/count', token),
  order:  (id, what, note, token)          => api.post(`/client-approvals/orders/${id}/${what}`, { note }, token),
  settle: (id, request, what, note, token) => api.post(`/client-approvals/settle/${id}/${request}/${what}`, { note }, token),
};

export const employeeDeleteApi = {
  count:   (token)                   => api.get('/employee-removals/count', token),
  ask:     (employee, reason, token) => api.post('/employee-removals', { employee, reason }, token),
  approve: (id, note, token)         => api.post(`/employee-removals/${id}/approve`, { note }, token),
  reject:  (id, note, token)         => api.post(`/employee-removals/${id}/reject`, { note }, token),
  cancel:  (id, note, token)         => api.post(`/employee-removals/${id}/cancel`, {}, token),
  restore: (employee, token)         => api.post(`/employee-removals/restore/${employee}`, {}, token),
};

export const promotionApi = {
  count:   (token)           => api.get('/promotions/count', token),
  ask:     (body, token)     => api.post('/promotions', body, token),
  approve: (id, note, token) => api.post(`/promotions/${id}/approve`, { note }, token),
  reject:  (id, note, token) => api.post(`/promotions/${id}/reject`, { note }, token),
  cancel:  (id, note, token) => api.post(`/promotions/${id}/cancel`, {}, token),
};

export const teamWorkApi = {
  add: (body, token) => api.post('/team-work', body, token),
};

export const vendorApprovalApi = {
  count:  (token) => api.get('/vendor-approvals/count', token),
  queue:  (token) => api.get('/vendor-approvals/queue', token),
  decide: (kind, id, decision, note, token) => api.post(`/vendor-approvals/${kind}/${id}/${decision}`, { note }, token),
};

export const vendorCategoryApi = {
  list:     (token)           => api.get('/vendors/categories', token),
  create:   (data, token)     => api.post('/vendors/categories', data, token),
  update:   (id, data, token) => api.patch(`/vendors/categories/${id}`, data, token),
  delete:   (id, token)       => api.delete(`/vendors/categories/${id}`, token),
};

export const vendorAssignmentApi = {
  list:     (params, token)   => api.get(`/vendors/assignments?${new URLSearchParams(params)}`, token),
  create:   (data, token)     => api.post('/vendors/assignments', data, token),
  update:   (id, data, token) => api.patch(`/vendors/assignments/${id}`, data, token),
  delete:   (id, token)       => api.delete(`/vendors/assignments/${id}`, token),
};

export const vendorPaymentApi = {
  list:     (params, token)   => api.get(`/vendors/payments?${new URLSearchParams(params)}`, token),
  create:   (data, token)     => api.post('/vendors/payments', data, token),
  update:   (id, data, token) => api.patch(`/vendors/payments/${id}`, data, token),
  delete:   (id, token)       => api.delete(`/vendors/payments/${id}`, token),
};

export const teamApi = {
  create: (data, token) => api.post('/teams', data, token),
  list:   (token) => api.get('/teams', token),
  update: (id, data, token) => api.patch(`/teams/${id}`, data, token),
  delete: (id, token) => api.delete(`/teams/${id}`, token),
};

// One design job, its status, and moving work between designers.
export const designJobApi = {
  get:      (orderId, itemIndex, token) => api.get(`/design/services/${orderId}/${itemIndex}`, token),
  setStatus: (orderId, itemIndex, body, token) => api.patch(`/design/services/${orderId}/${itemIndex}/status`, body, token),
  assign:   (orderId, itemIndex, body, token) => api.patch(`/design/services/${orderId}/${itemIndex}/assign`, body, token),
  assignMany: (body, token) => api.post('/design/assign', body, token),
  board:    (token) => api.get('/design/assignment-board', token),
  me:       (token) => api.get('/design/me', token),
  team:     (token) => api.get('/design/team', token),
  saveSettings: (body, token) => api.put('/design/settings', body, token),
  setAway:  (body, token) => api.post('/design/away', body, token),
  clearAway: (userId, date, token) => api.delete(`/design/away/${userId}/${date}`, token),
  setEstimate: (orderId, itemIndex, body, token) => api.patch(`/design/services/${orderId}/${itemIndex}/estimate`, body, token),
  addRemark: (orderId, itemIndex, body, token) => api.post(`/design/services/${orderId}/${itemIndex}/remarks`, body, token),
  transfer: (body, token) => api.post('/design/transfer', body, token),
  assignWaiting: (token) => api.post('/design/assign-waiting', {}, token),
};
// Production: print jobs, quality check and handover to the service team.
const pj = (orderId, itemIndex, what = '') => `/production/jobs/${orderId}/${itemIndex}${what}`;
export const productionApi = {
  jobs:     (token) => api.get('/production/jobs', token),
  job:      (orderId, itemIndex, token) => api.get(pj(orderId, itemIndex), token),
  team:     (token) => api.get('/production/team', token),
  activity: (params, token) => api.get(`/production/activity?${new URLSearchParams(params)}`, token),
  reports:  (params, token) => api.get(`/production/reports?${new URLSearchParams(params || {})}`, token),
  assign:   (orderId, itemIndex, body, token) => api.post(pj(orderId, itemIndex, '/assign'), body, token),
  start:    (orderId, itemIndex, token) => api.post(pj(orderId, itemIndex, '/start'), {}, token),
  addPhoto: (orderId, itemIndex, file, token) => { const f = new FormData(); f.append('photo', file); return api.post(pj(orderId, itemIndex, '/photos'), f, token); },
  sendToQc: (orderId, itemIndex, token) => api.post(pj(orderId, itemIndex, '/send-qc'), {}, token),
  qc:       (orderId, itemIndex, body, token) => api.post(pj(orderId, itemIndex, '/qc'), body, token),
  handover: (orderId, itemIndex, token) => api.post(pj(orderId, itemIndex, '/handover'), {}, token),
  delay:    (orderId, itemIndex, body, token) => api.post(pj(orderId, itemIndex, '/delay'), body, token),
  clearDelay: (orderId, itemIndex, token) => api.delete(pj(orderId, itemIndex, '/delay'), token),
};
// Service: fitting and delivery at the client's site.
const sj = (orderId, itemIndex, what = '') => `/service/jobs/${orderId}/${itemIndex}${what}`;
export const serviceApi = {
  jobs:      (token) => api.get('/service/jobs', token),
  job:       (orderId, itemIndex, token) => api.get(sj(orderId, itemIndex), token),
  resources: (token) => api.get('/service/resources', token),
  activity:  (params, token) => api.get(`/service/activity?${new URLSearchParams(params)}`, token),
  reports:   (params, token) => api.get(`/service/reports?${new URLSearchParams(params || {})}`, token),
  transfer:  (orderId, itemIndex, serviceExecutiveId, token) => api.post(sj(orderId, itemIndex, '/transfer'), { serviceExecutiveId }, token),
  schedule:  (orderId, itemIndex, body, token) => api.post(sj(orderId, itemIndex, '/schedule'), body, token),
  start:     (orderId, itemIndex, token) => api.post(sj(orderId, itemIndex, '/start'), {}, token),
  addPhoto:  (orderId, itemIndex, type, file, token) => { const f = new FormData(); f.append('type', type); f.append('photo', file); return api.post(sj(orderId, itemIndex, '/photos'), f, token); },
  signoff:   (orderId, itemIndex, token) => api.post(sj(orderId, itemIndex, '/signoff'), {}, token),
  complete:  (orderId, itemIndex, body, token) => api.post(sj(orderId, itemIndex, '/complete'), body, token),
  delay:     (orderId, itemIndex, body, token) => api.post(sj(orderId, itemIndex, '/delay'), body, token),
  clearDelay: (orderId, itemIndex, token) => api.delete(sj(orderId, itemIndex, '/delay'), token),
};
// Designer reports: performance, productivity, client follow-up, approval proofs.
export const designReportApi = {
  stats:     (params, token) => api.get(`/design/reports/stats?${new URLSearchParams(params || {})}`, token),
  clients:   (params, token) => api.get(`/design/reports/clients?${new URLSearchParams(params || {})}`, token),
  proofs:    (params, token) => api.get(`/design/reports/proofs?${new URLSearchParams(params || {})}`, token),
  designers: (token)         => api.get('/design/designers', token),
};

export const visitApi = {
  list:          (params, token) => api.get(`/visits?${new URLSearchParams(params)}`, token),
  fieldSummary:  (params, token) => api.get(`/visits/field-summary?${new URLSearchParams(params || {})}`, token),
  getDailyReports: (params, token) => api.get(`/visits/daily-reports?${new URLSearchParams(params)}`, token),
  recordPing:    (data, token)   => api.post('/visits/location-ping', data, token),
  getPings:      (params, token) => api.get(`/visits/location-pings?${new URLSearchParams(params)}`, token),
  create:        (data, token)   => api.post('/visits', data, token),
  checkIn:       (id, data, token) => api.patch(`/visits/${id}/check-in`, data, token),
  checkOut:      (id, data, token) => api.patch(`/visits/${id}/check-out`, data, token),
  update:        (id, data, token) => api.patch(`/visits/${id}`, data, token),
  made:          (params, token) => api.get(`/visits/made?${new URLSearchParams(params || {})}`, token),
  detail:        (id, token)     => api.get(`/visits/${id}`, token),
  record:        (id, data, token) => api.post(`/visits/${id}/record`, data, token),
  makeProspect:  (id, data, token) => api.post(`/visits/${id}/prospect`, data, token),
};

export const dailyWorkApi = {
  getEnterpriseDailyWork: (params, token) => api.get(`/reports/daily-work?${new URLSearchParams(params)}`, token),
};

export default api;

// The server answers /health itself, outside /api. Returns how long it took as well.
export const serverHealth = async () => {
  const started = performance.now();
  const res = await fetch(`${BASE.replace(/\/api\/?$/, '')}/health`, { cache: 'no-store' });
  if (!res.ok) throw new Error('The server did not answer.');
  return { data: { ...(await res.json()), ms: Math.round(performance.now() - started) } };
};
