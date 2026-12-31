/** Company-number calls: the call button, the call list, recordings and reports. All need a login. */
const mongoose = require('mongoose');
const LeadCall = require('../models/leadCall.model');
const AuditService = require('../services/audit.service');
const calls = require('../services/calls.service');
const reports = require('../services/callReports.service');
const recordings = require('../services/callRecordings.service');
const { callScope, limitCalls } = require('../../../utils/callScope');
const { sendPrivate } = require('../../../utils/objectStorage');

const run = (work) => async (req, res) => {
  try { res.json({ success: true, data: await work(req) }); } catch (err) {
    if (!err.statusCode) console.error('[Calls]', err);
    res.status(err.statusCode || 500).json({ success: false, code: err.code && typeof err.code === 'string' ? err.code : undefined, message: err.statusCode ? err.message : 'Something went wrong. Try again.' });
  }
};
const found = (v) => { if (!v) throw Object.assign(new Error('This call was not found.'), { statusCode: 404 }); return v; };

exports.ready = run((req) => calls.ready(req.user));
exports.lookup = run((req) => calls.lookup(req.user, String(req.query.phone || '')));
exports.start = run((req) => calls.start(req.user, req.body || {}));
exports.one = run(async (req) => found(await calls.current(req.user, req.params.id)));
exports.note = run((req) => calls.saveNote(req.user, req.params.id, req.body?.note, req.body?.result, req.body || {}));
exports.about = run((req) => calls.saveAbout(req.user, req.params.id, req.body || {}));
exports.after = run((req) => calls.afterCall(req.user, req.params.id));
exports.lead = run((req) => calls.newLead(req.user, req.params.id, req.body || {}));
exports.dismiss = run((req) => calls.dismissMissed(req.user, req.params.id));
exports.list = run((req) => reports.list(req.user, req.query));
exports.report = run((req) => reports.report(req.user, req.query));

/** The recording itself. Only for the people who may hear this call, and each opening is written down. */
exports.recording = async (req, res) => {
  try {
    const call = mongoose.isValidObjectId(req.params.id) && await LeadCall.findOne(limitCalls({ _id: req.params.id }, await callScope(req.user))).lean();
    const file = call && recordings.fileOf(call);
    if (!file) return res.status(404).json({ success: false, message: 'There is no recording for this call.' });
    if (!req.headers.range || /^bytes=0-/.test(req.headers.range)) {
      AuditService.log({ userId: req.user._id, userName: req.user.name, action: 'CALL_RECORDING_OPENED', targetId: call._id, targetModel: 'LeadCall', newValue: { staff: call.callerName, phone: call.phone10 } })?.catch?.((err) => console.error('[Calls] audit:', err.message));
    }
    const day = new Date(new Date(call.startTime || call.createdAt).getTime() + 5.5 * 3600e3).toISOString().slice(0, 16).replace(/[T:]/g, '-');
    return await sendPrivate(req, res, file.key, { type: file.type, ...(req.query.download && { downloadAs: `call-${call.phone10 || 'client'}-${day}.${file.ext}` }) });
  } catch (err) {
    console.error('[Calls] recording:', err);
    return res.headersSent ? res.destroy() : res.status(500).json({ success: false, message: 'The recording could not be opened. Try again.' });
  }
};
