/**
 * The GMS Calls phone app says how long a call lasted. No login: the one-time code the CRM made for
 * that call is the key, and it works once, for that number, for two days.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const calls = require('../../domains/telecrm/services/calls.service');

const router = express.Router();
router.post('/report', rateLimit({ windowMs: 60000, limit: 60, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
  try {
    await calls.phoneReport(req.body || {});
    res.json({ success: true });
  } catch (err) {
    if (!err.statusCode) console.error('[Calls] phone app:', err);
    res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : 'Something went wrong. Try again.' });
  }
});
module.exports = router;
