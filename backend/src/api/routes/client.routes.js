const express = require('express');
const router = express.Router();
const { getClients, getClient, createClient, updateClient, deleteClient } = require('../controllers/client.controller');
const client360Controller = require('../controllers/client360.controller');
const { protect, authorize } = require('../../guards/auth.guard');
const { ownClientPhone } = require('../../domains/sales/clientAccess');

router.use(protect);

router.route('/')
  .get(getClients)
  .post(authorize('ADMIN', 'SALES_MANAGER', 'SALES_EXEC'), createClient);

// Client 360 / Ledger routes (Mobile-based lookup)
// Full client history for the client ledger pop-up (team-scoped).
router.get('/mobile/:phone/history', async (req, res, next) => {
  try {
    const { getClientHistory } = require('../../domains/sales/clientHistory.service');
    const out = await getClientHistory(req.params.phone, req.user);
    if (out.status !== 200) return res.status(out.status).json({ success: false, message: out.message });
    res.json({ success: true, data: out.data });
  } catch (err) { next(err); }
});
// The ledger given to the client: orders, services, payments and balance. Scoped like the history above.
router.get('/mobile/:phone/statement', async (req, res, next) => {
  try {
    const { getClientStatement } = require('../../domains/sales/clientStatement.service');
    const out = await getClientStatement(req.params.phone, req.user);
    if (out.status !== 200) return res.status(out.status).json({ success: false, message: out.message });
    res.json({ success: true, data: out.data });
  } catch (err) { next(err); }
});
router.get('/mobile/:phone/ledger', ownClientPhone, client360Controller.getLedgerSummaryByMobile);
router.get('/mobile/:phone/prospect', ownClientPhone, client360Controller.getProspectsByMobile);
router.get('/mobile/:phone/followups', ownClientPhone, client360Controller.getFollowupsByMobile);
router.get('/mobile/:phone/appointments', ownClientPhone, client360Controller.getAppointmentsByMobile);
router.get('/mobile/:phone/orders', ownClientPhone, client360Controller.getOrdersByMobile);
router.get('/mobile/:phone/payments', ownClientPhone, client360Controller.getPaymentsByMobile);
router.get('/mobile/:phone/timeline', ownClientPhone, client360Controller.getTimelineByMobile);
router.get('/mobile/:phone/documents', ownClientPhone, client360Controller.getDocumentsByMobile);

router.route('/:id')
  .get(getClient)
  .put(authorize('ADMIN', 'SALES_MANAGER', 'SALES_EXEC'), updateClient)
  .delete(authorize('ADMIN', 'SALES_MANAGER'), deleteClient);

module.exports = router;
