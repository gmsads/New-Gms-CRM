// Salary sums. Nothing here reads the database, so every rule can be checked on its own.
//
// Day rules (settings can change the weekly off, the holidays and how one day's pay is worked out):
//   worked, half day (half pay), paid leave, weekly off and holiday are paid
//   absent and unpaid leave are cut
//   a past working day with no attendance is NOT decided here: it is "not marked", and HR has to settle it
const { lateMinutes, DEFAULT_DAY } = require('./lateness');

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const istKey = (d) => new Date(new Date(d).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
const pad = (n) => String(n).padStart(2, '0');
const daysIn = (month) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
const monthDays = (month) => Array.from({ length: daysIn(month) }, (_, i) => `${month}-${pad(i + 1)}`);
const weekday = (key) => new Date(`${key}T00:00:00Z`).getUTCDay();
const monthLabel = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const r2 = (n) => Math.round(n * 100) / 100;

// What HR can settle a day as, and the state each one becomes.
const FIX_AS = { PRESENT: 'PRESENT', HALF_DAY: 'HALF_DAY', PAID_LEAVE: 'LEAVE', HOLIDAY: 'HOLIDAY', ABSENT: 'ABSENT' };

// How much of the day is not paid.
const UNPAID = { ABSENT: 1, UNPAID_LEAVE: 1, NOT_MARKED: 1, NOT_JOINED: 1, LEFT: 1, HALF_DAY: 0.5, OFF_UNPAID: 1 };
const CUT_LABEL = {
  NOT_JOINED: 'Before joining', LEFT: 'After leaving', ABSENT: 'Absent', UNPAID_LEAVE: 'Unpaid leave',
  HALF_DAY: 'Half days', NOT_MARKED: 'Not marked', OFF_UNPAID: 'Days off with no work in the month',
};

/**
 * Decide every day of the month for one person.
 * @param {object} p  month, settings {weeklyOffs, holidays}, joinKey, lastKey, todayKey, branchDay
 *                    records: Map day -> attendance record, leaves: Map day -> leave type
 *                    fixes: Map day -> {as, reason}, noAttendance: true for directors (never check in)
 */
function decideDays({ month, settings, joinKey, lastKey, todayKey, branchDay = DEFAULT_DAY, records = new Map(), leaves = new Map(), fixes = new Map(), noAttendance = false }) {
  const offs = new Set(settings.weeklyOffs || [0]);
  const holidays = new Map((settings.holidays || []).map((h) => [h.date, h.name]));
  const keys = monthDays(month);
  const lastOfMonth = keys[keys.length - 1];
  // On the last day of the month the salary can already be prepared, so that day must be settled too.
  const open = (k) => k > todayKey || (k === todayKey && k !== lastOfMonth);
  let lateDays = 0; let lateMins = 0; let workedOnOff = 0;

  const days = keys.map((key) => {
    const isOff = offs.has(weekday(key));
    const base = { key, weeklyOff: isOff };
    if (joinKey && key < joinKey) return { ...base, state: 'NOT_JOINED' };
    if (lastKey && key > lastKey) return { ...base, state: 'LEFT' };
    if (noAttendance) return { ...base, state: isOff ? 'WEEKLY_OFF' : 'PRESENT' };

    const fix = fixes.get(key);
    if (fix && FIX_AS[fix.as]) return { ...base, state: FIX_AS[fix.as], fixed: true, note: fix.reason };

    const rec = records.get(key);
    const leave = leaves.get(key);
    const paidLeave = leave && leave !== 'UNPAID';
    const status = rec?.status;
    if (status === 'PRESENT' || status === 'WORK_FROM_HOME' || status === 'HALF_DAY') {
      const mins = lateMinutes(rec, branchDay) || 0;
      if (mins > 0 && !isOff && !holidays.has(key)) { lateDays += 1; lateMins += mins; }
      if (isOff || holidays.has(key)) { workedOnOff += 1; return { ...base, state: isOff ? 'WEEKLY_OFF' : 'HOLIDAY', worked: true, late: 0 }; }
      if (status === 'HALF_DAY' && !paidLeave) return { ...base, state: 'HALF_DAY', late: mins };
      return { ...base, state: 'PRESENT', late: mins };
    }
    if (isOff) return { ...base, state: 'WEEKLY_OFF' };
    if (holidays.has(key)) return { ...base, state: 'HOLIDAY', note: holidays.get(key) };
    if (status === 'HOLIDAY') return { ...base, state: 'HOLIDAY' };
    if (leave) return { ...base, state: paidLeave ? 'LEAVE' : 'UNPAID_LEAVE' };
    if (status === 'LEAVE') return { ...base, state: 'LEAVE', noRequest: true };
    if (status === 'ABSENT') return { ...base, state: 'ABSENT' };
    if (open(key)) return { ...base, state: 'UPCOMING' };
    return { ...base, state: 'NOT_MARKED' };
  });

  // Nobody is paid for Sundays alone: with no worked or paid-leave day in a finished month, days off are not paid.
  const has = (...s) => days.some((d) => s.includes(d.state));
  if (!has('PRESENT', 'HALF_DAY', 'LEAVE', 'UPCOMING') && !workedOnOff && has('ABSENT', 'UNPAID_LEAVE', 'NOT_MARKED')) {
    days.forEach((d) => { if (d.state === 'WEEKLY_OFF' || d.state === 'HOLIDAY') d.state = 'OFF_UNPAID'; });
  }

  const count = {};
  days.forEach((d) => { count[d.state] = (count[d.state] || 0) + 1; });
  return { days, count, lateDays, lateMinutes: lateMins, workedOnOff };
}

/**
 * Turn the decided days into pay. Every amount is a whole rupee and the net is the sum of the lines shown.
 * @param {object} p  salary, decided (from decideDays), settings, extras [{id,type,amount,label}],
 *                    advances [{id, balance, monthly}], overtimeHours, tds, skip {pf, esi, pt}
 */
function workOutPay({ salary, decided, settings, extras = [], advances = [], overtimeHours = 0, tds = 0, skip = {} }) {
  const working = settings.dayBasis === 'WORKING';
  const counted = working ? decided.days.filter((d) => !d.weeklyOff) : decided.days;
  const basis = counted.length;
  const perDay = basis ? salary / basis : 0;

  // Day cuts, one line per reason. Running totals are rounded, so the lines always add up exactly.
  const unpaidBy = {};
  counted.forEach((d) => { if (UNPAID[d.state]) unpaidBy[d.state] = (unpaidBy[d.state] || 0) + UNPAID[d.state]; });
  let run = 0; let cutSoFar = 0;
  const cuts = Object.keys(CUT_LABEL).filter((s) => unpaidBy[s]).map((s) => {
    run += unpaidBy[s];
    const total = run >= basis ? salary : Math.round(perDay * run);
    const amount = total - cutSoFar;
    cutSoFar = total;
    return { code: s, label: CUT_LABEL[s], days: unpaidBy[s], amount };
  });
  const earned = salary - cutSoFar;

  const additions = [];
  const ot = settings.overtime || {};
  if (overtimeHours > 0 && ot.mode && ot.mode !== 'OFF') {
    const hourly = ot.mode === 'FIXED' ? ot.rate : (perDay / (ot.hoursPerDay || 8)) * ot.rate;
    additions.push({ code: 'OVERTIME', label: `Overtime, ${overtimeHours} hours`, amount: Math.round(hourly * overtimeHours) });
  }
  extras.filter((e) => e.type !== 'DEDUCTION').forEach((e) => additions.push({ code: e.type, label: e.label, amount: Math.round(e.amount), ref: e.id }));
  const added = additions.reduce((s, a) => s + a.amount, 0);
  const gross = earned + added;
  // Money given back for bills is not income, so professional tax does not look at it.
  const income = gross - additions.filter((a) => a.code === 'REIMBURSEMENT').reduce((s, a) => s + a.amount, 0);

  const deductions = [];
  const employer = [];
  const { pf = {}, esi = {}, pt = {} } = settings;
  if (pf.on && !skip.pf) {
    const wages = Math.min(earned * ((pf.wagePct || 100) / 100), pf.wageLimit || Infinity);
    deductions.push({ code: 'PF', label: 'Provident fund', amount: Math.round(wages * pf.employeePct / 100) });
    employer.push({ code: 'PF', label: 'Provident fund', amount: Math.round(wages * pf.employerPct / 100) });
  }
  if (esi.on && !skip.esi && (!esi.salaryLimit || salary <= esi.salaryLimit)) {
    deductions.push({ code: 'ESI', label: 'ESI', amount: Math.ceil(r2(earned * esi.employeePct / 100)) });
    employer.push({ code: 'ESI', label: 'ESI', amount: Math.ceil(r2(earned * esi.employerPct / 100)) });
  }
  if (pt.on && !skip.pt) {
    const slab = [...(pt.slabs || [])].sort((a, b) => b.above - a.above).find((s) => income > s.above);
    if (slab) deductions.push({ code: 'PT', label: 'Professional tax', amount: Math.round(slab.amount) });
  }
  if (tds > 0) deductions.push({ code: 'TDS', label: 'Income tax (TDS)', amount: Math.round(tds) });
  const fined = Math.max(0, decided.lateDays - (settings.lateFree || 0));
  if (settings.lateFine > 0 && fined > 0) deductions.push({ code: 'LATE', label: `Late coming, ${fined} ${fined === 1 ? 'day' : 'days'}`, amount: Math.round(fined * settings.lateFine) });
  extras.filter((e) => e.type === 'DEDUCTION').forEach((e) => deductions.push({ code: 'DEDUCTION', label: e.label, amount: Math.round(e.amount), ref: e.id }));

  // Advances come last and never take the pay below zero. What is not taken stays for the next month.
  let left = gross - deductions.reduce((s, d) => s + d.amount, 0);
  advances.forEach((a) => {
    const amount = Math.max(0, Math.min(Math.round(a.monthly), Math.round(a.balance), left));
    if (!amount) return;
    left -= amount;
    deductions.push({ code: 'ADVANCE', label: 'Advance paid back', amount, ref: a.id });
  });

  const shown = (l) => l.filter((x) => x.amount > 0);
  const lines = shown(deductions);
  const deducted = lines.reduce((s, d) => s + d.amount, 0);
  return {
    salary, basis, perDay: r2(perDay), unpaidDays: run, paidDays: basis - run,
    cuts: shown(cuts), cutTotal: cutSoFar, earned, additions: shown(additions), added, gross,
    deductions: lines, deducted, net: gross - deducted, employer: shown(employer),
  };
}

module.exports = { decideDays, workOutPay, monthDays, monthLabel, daysIn, istKey, weekday, MONTH, DAY, FIX_AS };
