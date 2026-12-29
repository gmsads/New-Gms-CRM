/**
 * Shared rules for "finished" and "on time" in the design, printing and fitting reports.
 */
const endOfDay = (d) => new Date(new Date(d).setHours(23, 59, 59, 999));

/**
 * True when the job was really done in the CRM. Every step taken here is written to the job's
 * log; orders brought in from an old sheet arrive already finished, with no log, and would
 * otherwise show as printed on time in one minute by nobody.
 */
const doneHere = (workflow) => (workflow?.auditLogs || []).length > 0;

/** true or false when there is a due date, null when there is none to compare with. */
const onTime = (finishedAt, due) => (due ? new Date(finishedAt) <= endOfDay(due) : null);

module.exports = { doneHere, onTime };
