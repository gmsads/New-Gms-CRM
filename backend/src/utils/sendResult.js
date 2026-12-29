const { createAuditLog } = require('../guards/audit.helper');

/** Wrap a service call: { success, data }, plain error words, and one line in the audit log (never an amount). */
module.exports = (tag) => (fn, action) => async (req, res) => {
  try {
    const data = await fn(req);
    if (action) await createAuditLog({ action, performedBy: req.user, targetEmployee: data?.employee || undefined, req });
    res.json({ success: true, data });
  } catch (e) {
    if (e.name === 'CastError') return res.status(404).json({ success: false, message: 'Not found.' });
    if (!e.statusCode) console.error(`[${tag}]`, e.message);
    return res.status(e.statusCode || 500).json({ success: false, message: e.statusCode ? e.message : 'Something went wrong. Please try again.' });
  }
};
