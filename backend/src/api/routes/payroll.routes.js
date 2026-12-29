const express = require('express');
const router = express.Router();
const { protect, authorize, hrOnly, adminOnly } = require('../../guards/auth.guard');
const { createAuditLog } = require('../../guards/audit.helper');
const payroll = require('../../services/payroll.service');
const dues = require('../../services/finalDues.service');

// Who sees what: HR and Admin / MD see salaries. Accounts sees only approved names and the amount to pay.
// Everyone else sees only their own payslips. The person is always taken from the login, never from the address.
const PAYERS = authorize('ACCOUNTS', 'ADMIN', 'MD_CEO');
const MONEY = authorize('HR', 'ACCOUNTS', 'ADMIN', 'MD_CEO');

router.use(protect);
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const send = (fn, action) => async (req, res) => {
  try {
    const data = await fn(req);
    // The audit log is widely readable in the CRM, so it records who did what and never an amount.
    if (action) await createAuditLog({ action, performedBy: req.user, targetEmployee: data?.employee || undefined, newValue: { month: req.params.month, ...(action.endsWith('_DECIDED') && { decision: data?.status }) }, req });
    res.json({ success: true, data });
  } catch (e) {
    if (e.name === 'CastError') return res.status(404).json({ success: false, message: 'Not found.' });
    if (!e.statusCode) console.error('[PAYROLL]', e.message);
    return res.status(e.statusCode || 500).json({ success: false, message: e.statusCode ? e.message : 'Something went wrong. Please try again.' });
  }
};

// Own payslips
router.get('/me', send((r) => payroll.mine(r.user)));
router.get('/payslips/:id', send((r) => payroll.payslip(r.params.id, r.user)));

// Settings
router.get('/settings', hrOnly, send(() => payroll.getSettings()));
router.put('/settings', adminOnly, send((r) => payroll.saveSettings(r.body, r.user), 'PAYROLL_SETTINGS_CHANGED'));
router.put('/settings/holidays', hrOnly, send((r) => payroll.saveHolidays(r.body?.holidays, r.user), 'PAYROLL_HOLIDAYS_CHANGED'));

// Salaries
router.get('/salaries', hrOnly, send(() => payroll.listSalaries()));
router.post('/salaries', hrOnly, send((r) => payroll.proposeSalary(r.body, r.user), 'SALARY_SET'));
router.post('/salaries/:id/decide', adminOnly, send((r) => payroll.decideSalary(r.params.id, r.body, r.user), 'SALARY_DECIDED'));

// Advances
router.get('/advances', MONEY, send((r) => payroll.listAdvances(r.user)));
router.post('/advances', hrOnly, send((r) => payroll.askAdvance(r.body, r.user), 'ADVANCE_ASKED'));
router.post('/advances/:id/decide', adminOnly, send((r) => payroll.decideAdvance(r.params.id, r.body, r.user), 'ADVANCE_DECIDED'));
router.post('/advances/:id/give', PAYERS, send((r) => payroll.giveAdvance(r.params.id, r.body, r.user), 'ADVANCE_GIVEN'));
router.post('/advances/:id/undo', PAYERS, send((r) => payroll.undoAdvance(r.params.id, r.user), 'ADVANCE_UNDONE'));

// People leaving: what they still owe, and salary not paid
router.get('/dues', MONEY, send(() => dues.list()));
router.post('/dues/advances/:id', PAYERS, send((r) => dues.settleAdvance(r.params.id, r.body, r.user), 'ADVANCE_SETTLED'));
router.post('/dues/advances/:id/undo/:ref', PAYERS, send((r) => dues.undoSettle(r.params.id, r.params.ref, r.user), 'ADVANCE_SETTLE_UNDONE'));
router.post('/dues/charges/:asset/:id', PAYERS, send((r) => dues.settleCharge(r.params.asset, r.params.id, r.body, r.user), 'ASSET_CHARGE_SETTLED'));

// Months
router.get('/to-pay', PAYERS, send(() => payroll.toPay()));
router.get('/months', hrOnly, send(() => payroll.months()));
router.get('/months/:month', hrOnly, send((r) => payroll.getMonth(r.params.month)));
router.post('/months/:month/days', hrOnly, send((r) => payroll.settleDays(r.params.month, r.body, r.user), 'PAYROLL_DAYS_SETTLED'));
router.put('/months/:month/people/:employee', hrOnly, send((r) => payroll.changePerson(r.params.month, r.params.employee, r.body, r.user), 'PAYROLL_PERSON_CHANGED'));
router.post('/months/:month/send', hrOnly, send((r) => payroll.send(r.params.month, r.user), 'PAYROLL_SENT'));
router.post('/months/:month/back', hrOnly, send((r) => payroll.sendBack(r.params.month, r.body, r.user), 'PAYROLL_SENT_BACK'));
router.post('/months/:month/approve', adminOnly, send((r) => payroll.approve(r.params.month, r.user, r.body?.sentAt), 'PAYROLL_APPROVED'));
router.post('/months/:month/reopen', adminOnly, send((r) => payroll.reopen(r.params.month, r.body, r.user), 'PAYROLL_REOPENED'));
router.post('/months/:month/pay', PAYERS, send((r) => payroll.pay(r.params.month, r.body, r.user), 'PAYROLL_PAID'));
router.post('/months/:month/pay/:batch/undo', PAYERS, send((r) => payroll.undoPay(r.params.month, r.params.batch, r.user), 'PAYROLL_PAYMENT_UNDONE'));

module.exports = router;
