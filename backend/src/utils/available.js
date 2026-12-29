/**
 * Staff who can be given new work: they can sign in and are not serving notice.
 * `noticeUntil` is the last working day of someone who is leaving; it is cleared if they stay.
 */
const WORKING = ['ACTIVE', 'PROBATION'];
const AVAILABLE = { status: { $in: WORKING }, noticeUntil: null };
const canTakeWork = (u) => !!u && WORKING.includes(u.status) && !u.noticeUntil && !u.isDeleted;

module.exports = { WORKING, AVAILABLE, canTakeWork };
