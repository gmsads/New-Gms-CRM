/**
 * appWebhook.controller.js
 * Messages from Razorpay (a payment link was paid), Outpero (an AI call ended)
 * and Exotel (a phone call was answered, ended, or is coming in).
 * Checked, saved, answered, and only then worked on.
 */
const { save } = require('../../domains/integration/leadIntake.service');
const razorpay = require('../../domains/integration/razorpay.service');
const outpero = require('../../domains/integration/outpero.service');
const { decrypt, isEncrypted } = require('../../utils/secretBox');
const { open, same, later, failed } = require('./leadWebhook.controller').tools;

exports.razorpay = async (req, res) => {
  try {
    const ok = await open(res, 'RAZORPAY');
    if (!ok) return undefined;
    if (!razorpay.signedOk(req.rawBody, req.get('x-razorpay-signature'), ok.secret)) return res.status(401).json({ message: 'The signature is not valid.' });
    const event = razorpay.readEvent(req.body);
    const row = event && await save('RAZORPAY', event.data, { externalId: event.externalId });
    res.status(200).json({ status: 'ok' });
    later(row);
  } catch (err) { if (!res.headersSent) failed(res, err); }
  return undefined;
};

exports.outpero = async (req, res) => {
  try {
    const ok = await open(res, 'OUTPERO', 'hookSecret');
    if (!ok) return undefined;
    if (!same(req.params.secret, ok.secret)) return res.status(404).json({ message: 'Not found.' });
    const stored = ok.doc.config.signSecret;
    if (isEncrypted(stored) && outpero.signedOk(req, decrypt(stored)) !== true) return res.status(401).json({ message: 'The signature is not valid.' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (!Object.keys(body).length) return res.status(200).json({ message: 'This link is working. Nothing was sent.' });
    const row = await save('OUTPERO', body, { externalId: outpero.callId(body) });
    res.status(200).json({ status: 'ok' });
    later(row);
  } catch (err) { if (!res.headersSent) failed(res, err); }
  return undefined;
};

// Exotel does not sign its messages, so the private part of the link is what proves them.
const exotel = (work) => async (req, res) => {
  try {
    const ok = await open(res, 'EXOTEL', 'hookSecret');
    if (!ok) return undefined;
    if (!same(req.params.secret, ok.secret)) return res.status(404).json({ message: 'Not found.' });
    return res.status(200).json(await work({ ...req.query, ...(req.body && typeof req.body === 'object' ? req.body : {}) }, ok.doc) || { status: 'ok' });
  } catch (err) { return failed(res, err); }
};
const calls = require('../../domains/telecrm/services/calls.service');
exports.exotelStatus = exotel((d) => calls.onStatus(d));
exports.exotelIncoming = exotel((d, doc) => calls.onIncoming(d, doc));
exports.exotelEnded = exotel((d) => calls.onIncomingEnded(d));
