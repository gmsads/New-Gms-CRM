// Desk time: how long each person spent Calling, in After Call Work, Available, in Meetings,
// on Break and at Lunch, from the Lead Desk working-session bar, over a chosen period.
const mongoose = require('mongoose');
const WorkingSession = require('../domains/telecrm/models/workingSession.model');
const { periodWindow } = require('./performanceReport.service');
const { today } = require('../domains/telecrm/services/liveStatus.service');

// Working states first, then time away. Offline is not desk time.
const PARTS = [
  { key: 'Calling', label: 'On calls', working: true },
  { key: 'AfterCallWork', label: 'After call work', working: true },
  { key: 'Available', label: 'Available', working: true },
  { key: 'Meeting', label: 'Meetings', working: true },
  { key: 'Break', label: 'Break', working: false },
  { key: 'Lunch', label: 'Lunch', working: false },
  { key: 'Idle', label: 'Idle', working: false },
];
const keyOf = (status) => (status === 'After Call Work' ? 'AfterCallWork' : status);

function emptyTotals() {
  return Object.fromEntries(PARTS.map((p) => [p.key, 0]));
}

// Add one day's session; today's current status keeps running until now.
function addSession(totals, s, now, todayKey) {
  PARTS.forEach((p) => { totals[p.key] += s.durations?.[p.key] || 0; });
  if (s.date === todayKey && s.currentStatus && s.currentStatus !== 'Offline') {
    const k = keyOf(s.currentStatus);
    if (totals[k] !== undefined) totals[k] += Math.max(0, Math.floor((now - new Date(s.lastStatusChange)) / 1000));
  }
}

function summarise(totals, days) {
  const working = PARTS.filter((p) => p.working).reduce((a, p) => a + totals[p.key], 0);
  const away = PARTS.filter((p) => !p.working).reduce((a, p) => a + totals[p.key], 0);
  return {
    totals,
    days,
    onDesk: working + away,
    working,
    away,
    perDay: days ? Math.round((working + away) / days) : 0,
  };
}

async function sessionsFor(userIds, period, tz) {
  const win = periodWindow(period, tz);
  const query = { date: { $gte: win.firstKey, $lte: win.lastKey } };
  if (userIds) query.userId = { $in: userIds.map((i) => new mongoose.Types.ObjectId(String(i))) };
  const sessions = await WorkingSession.find(query).select('userId date durations currentStatus lastStatusChange loginTime logoutTime').lean();
  return { win, sessions };
}

// One person: totals plus a line per day (newest first).
async function deskTimeFor(userId, period, tz) {
  const { win, sessions } = await sessionsFor([userId], period, tz);
  const now = new Date();
  const todayKey = today(now);
  const totals = emptyTotals();
  const daysList = sessions
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map((s) => {
      const t = emptyTotals();
      addSession(t, s, now, todayKey);
      addSession(totals, s, now, todayKey);
      return { date: s.date, ...summarise(t, 1), status: s.date === todayKey ? s.currentStatus : null, loginTime: s.loginTime, logoutTime: s.logoutTime };
    });
  return { parts: PARTS, period: { key: win.key, label: win.label, from: win.firstKey, to: win.lastKey }, ...summarise(totals, sessions.length), daysList };
}

// Everyone in the list: one row each, busiest on the desk first.
async function deskTimeTeam(people, period, tz) {
  const { win, sessions } = await sessionsFor(people.map((p) => p._id), period, tz);
  const now = new Date();
  const todayKey = today(now);
  const byUser = new Map(people.map((p) => [String(p._id), { person: p, totals: emptyTotals(), days: 0, status: null }]));
  sessions.forEach((s) => {
    const row = byUser.get(String(s.userId));
    if (!row) return;
    addSession(row.totals, s, now, todayKey);
    row.days += 1;
    if (s.date === todayKey) row.status = s.currentStatus;
  });
  const rows = [...byUser.values()].map((r) => ({
    _id: r.person._id, name: r.person.name, role: r.person.role, profileImage: r.person.profileImage,
    status: r.status, ...summarise(r.totals, r.days),
  }));
  rows.sort((a, b) => b.onDesk - a.onDesk || a.name.localeCompare(b.name));
  return { parts: PARTS, period: { key: win.key, label: win.label, from: win.firstKey, to: win.lastKey }, rows };
}

module.exports = { deskTimeFor, deskTimeTeam, PARTS };
