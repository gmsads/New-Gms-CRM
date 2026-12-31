/**
 * callRules.js
 * One meaning of "call made", "connected" and "talk time", used by every report.
 *
 * timeSource says where the talk time came from:
 *   provider  the calling company measured it
 *   phone     the staff member's phone app measured it
 *             (0 seconds means nobody talked; the person then says why)
 *   none      called from the person's own phone, so nobody measured it. The person marks the result.
 *   (absent)  saved before this existed. Their seconds were guessed, so they never count as talk time.
 */
const MEASURED = ['provider', 'phone'];
const OLD_CONNECTED_SECONDS = 30;

/** Outgoing calls that really went to the client. Leaves out ones where our own phone was not answered. */
const MADE = { direction: { $ne: 'Inbound' }, callStatus: { $ne: 'Not Placed' } };

const CONNECTED_IF = { $and: [
  { $eq: ['$callStatus', 'Connected'] },
  { $or: [{ $in: [{ $ifNull: ['$timeSource', ''] }, [...MEASURED, 'none']] }, { $gte: [{ $ifNull: ['$durationSeconds', 0] }, OLD_CONNECTED_SECONDS] }] },
] };
const IS_TIMED = { $in: [{ $ifNull: ['$timeSource', ''] }, MEASURED] };
const TALK = { $cond: [IS_TIMED, { $ifNull: ['$durationSeconds', 0] }, 0] };

/** The same guess as `about` below, for database sums. */
const ABOUT = { $cond: [{ $and: [{ $eq: ['$timeSource', 'none'] }, { $eq: ['$callStatus', 'Connected'] }] }, { $ifNull: ['$aboutSeconds', 0] }, 0] };

/** A guess for a call nobody measured, or null. Never added to talk time. */
const about = (c) => (c.timeSource === 'none' && c.callStatus === 'Connected' && c.aboutSeconds ? c.aboutSeconds : null);
/** The person says why nobody talked: their own phone cannot tell busy from switched off. */
const personSays = (c) => !MEASURED.includes(c.timeSource) || (c.timeSource === 'phone' && !c.durationSeconds);

const measured = (c) => MEASURED.includes(c.timeSource);
const connected = (c) => c.callStatus === 'Connected' && (measured(c) || c.timeSource === 'none' || (c.durationSeconds || 0) >= OLD_CONNECTED_SECONDS);
const talk = (c) => (measured(c) ? c.durationSeconds || 0 : 0);

/** The last ten digits of an Indian number, or '' when it is not one. */
function tenDigits(v) {
  const first = String(v ?? '').slice(0, 60).split(/[,/;]/)[0];
  let d = first.replace(/\D/g, '');
  if (/^\s*\+/.test(first) && !d.startsWith('91')) return '';
  if (d.startsWith('0091')) d = d.slice(4);
  else if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 13 && d.startsWith('910')) d = d.slice(3);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[1-9]\d{9}$/.test(d) ? d : '';
}
const isMobile = (d) => /^[6-9]\d{9}$/.test(d);

module.exports = { MEASURED, MADE, CONNECTED_IF, IS_TIMED, TALK, ABOUT, measured, about, personSays, connected, talk, tenDigits, isMobile };
