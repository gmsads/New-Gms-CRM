// Performance report endpoints. Everyone can see their own report; managers can see
// their team's; management (ADMIN / MD_CEO / CEO / COO / HR) can see anyone's.
// Executives never see other people, even when they lead a team.
const mongoose = require('mongoose');
const User = require('../../domains/users/user.model');
const { performanceUserIds, canViewPerformance, PERFORMANCE_FULL_ROLES, PERFORMANCE_MANAGER_ROLES } = require('../../utils/performanceScope');
const { deskTimeFor, deskTimeTeam } = require('../../services/deskTime.service');
const { reportFor, scoreFor } = require('../../services/performanceReport.service');

const { yearFor, salaryPaid } = require('../../services/performanceYear.service');

const HIDDEN_ROLES = ['VENDOR'];

// ?month=YYYY-MM | ?year=YYYY | ?from=YYYY-MM-DD&to=YYYY-MM-DD
const periodOf = (q) => ({ month: q.month, year: q.year, from: q.from, to: q.to });
const TEAM_LIMIT = 300;
const AT_ONCE = 6; // people worked out side by side, so a big team loads quickly without flooding the database
const NOT_RANKED = ['ADMIN', 'MD_CEO', 'CEO', 'IT'];
const SALARY_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'HR']; // the same people who see salaries in Payroll

// People the viewer may look at (self first).
async function visiblePeople(viewer) {
  const ids = await performanceUserIds(viewer);
  const filter = { status: { $nin: ['INACTIVE', 'SUSPENDED', 'TERMINATED'] }, role: { $nin: HIDDEN_ROLES } };
  if (ids !== null) filter._id = { $in: ids.map((i) => new mongoose.Types.ObjectId(i)) };
  const people = await User.find(filter).select('name role department profileImage').sort({ name: 1 }).limit(500).lean();
  const me = String(viewer._id);
  return [...people.filter((p) => String(p._id) === me), ...people.filter((p) => String(p._id) !== me)];
}

exports.getReport = async (req, res, next) => {
  try {
    const target = req.query.employee || req.user._id;
    if (!mongoose.isValidObjectId(target)) return res.status(400).json({ message: 'Invalid employee.' });
    if (!(await canViewPerformance(req.user, target))) return res.status(403).json({ message: 'You can only see your own or your team\'s performance.' });
    const data = await reportFor(target, periodOf(req.query), req.query.tz);
    if (!data) return res.status(404).json({ message: 'Employee not found.' });
    res.json({ success: true, data });
  } catch (err) { next(err); }
};

exports.getPeople = async (req, res, next) => {
  try {
    const people = await visiblePeople(req.user);
    res.json({ success: true, data: people });
  } catch (err) { next(err); }
};

// Ranked scores for everyone the viewer can see (only when that is more than themselves).
exports.getTeam = async (req, res, next) => {
  try {
    const people = (await visiblePeople(req.user)).filter((p) => !['ADMIN', 'MD_CEO', 'CEO', 'IT'].includes(p.role));
    if (people.length <= 1) return res.json({ success: true, data: [] });
    const rows = [];
    const list = people.slice(0, TEAM_LIMIT);
    const scores = [];
    for (let i = 0; i < list.length; i += AT_ONCE) {
      scores.push(...await Promise.all(list.slice(i, i + AT_ONCE).map((p) => scoreFor(p._id, periodOf(req.query), req.query.tz))));
    }
    for (const [i, p] of list.entries()) {
      const s = scores[i];
      const a = s.attendance || {};
      rows.push({
        _id: p._id, name: p.name, role: p.role, department: p.department, profileImage: p.profileImage,
        score: s.score, level: s.level, sales: s.sales, target: s.target.target, targetPercent: s.target.percent, collected: s.collected, calls: s.calls,
        // Team view extras
        orders: s.orders, pending: s.pending, connected: s.connected, talkMinutes: s.talkMinutes,
        pace: { value: s.target.paceValue, aheadBy: s.target.aheadBy, neededPerDay: s.target.neededPerDay, daysLeft: s.target.workingDaysLeft },
        meetings: s.pipeline.meetings, meetingsHeld: s.pipeline.meetingsHeld, followupsDone: s.pipeline.followupsDone, followupsMissed: s.pipeline.followupsMissed,
        prospectsAdded: s.pipeline.prospectsAdded, won: s.pipeline.prospectsWon, quotations: s.pipeline.quotations,
        leadsAssigned: s.leads.assigned, leadsUncontacted: s.leads.uncontacted,
        attendance: { tracked: a.tracked, worked: a.workedDays, expected: a.expectedDays, late: a.lateDays, leave: a.leaveDays, absent: a.absentDays },
        factors: s.factors,
      });
    }
    rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.sales - a.sales);
    res.json({ success: true, data: rows, truncated: people.length > TEAM_LIMIT });
  } catch (err) { next(err); }
};

/** ?year=YYYY, with &employee= for one person or without it for everyone the viewer can see. */
exports.getYear = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const { employee, year, tz } = req.query;
    if (year && !/^20\d{2}$/.test(String(year))) return res.status(400).json({ message: 'Invalid year.' });
    if (employee) {
      if (!mongoose.isValidObjectId(employee)) return res.status(400).json({ message: 'Invalid employee.' });
      if (!(await canViewPerformance(req.user, employee))) return res.status(403).json({ message: 'You can only see your own or your team\'s performance.' });
      const person = await User.findById(employee).select('name role department profileImage dateOfJoining').lean();
      if (!person) return res.status(404).json({ message: 'Employee not found.' });
      const data = await yearFor([person._id], year, tz);
      const salary = SALARY_ROLES.includes(req.user.role) ? { salary: await salaryPaid(person._id, data.year) } : {};
      return res.json({ success: true, data: { ...data, person: { dateOfJoining: person.dateOfJoining || null, ...salary }, people: data.people.map((p) => ({ ...person, ...p })) } });
    }
    const people = (await visiblePeople(req.user)).filter((p) => !NOT_RANKED.includes(p.role));
    const data = await yearFor(people.map((p) => p._id), year, tz);
    const byId = new Map(people.map((p) => [String(p._id), p]));
    res.json({ success: true, data: { ...data, people: data.people.map((p) => ({ ...byId.get(p.id), ...p })) } });
  } catch (err) { next(err); }
};

// Desk time (calls, meetings, breaks, lunch) is for leaders only: management sees everyone,
// managers their team. Executives don't get it, not even their own.
const isDeskLeader = (u) => PERFORMANCE_FULL_ROLES.includes(u?.role) || PERFORMANCE_MANAGER_ROLES.includes(u?.role);
const NOT_LEADER = 'Desk time is only for HR, management and managers.';

exports.getDeskTime = async (req, res, next) => {
  try {
    if (!isDeskLeader(req.user)) return res.status(403).json({ message: NOT_LEADER });
    const target = req.query.employee || req.user._id;
    if (!mongoose.isValidObjectId(target)) return res.status(400).json({ message: 'Invalid employee.' });
    if (!(await canViewPerformance(req.user, target))) return res.status(403).json({ message: 'You can only see your team\'s desk time.' });
    const data = await deskTimeFor(target, periodOf(req.query), req.query.tz);
    res.json({ success: true, data });
  } catch (err) { next(err); }
};

exports.getDeskTimeTeam = async (req, res, next) => {
  try {
    if (!isDeskLeader(req.user)) return res.status(403).json({ message: NOT_LEADER });
    const people = (await visiblePeople(req.user)).filter((p) => !['ADMIN', 'MD_CEO', 'CEO', 'IT'].includes(p.role));
    const data = await deskTimeTeam(people, periodOf(req.query), req.query.tz);
    res.json({ success: true, data });
  } catch (err) { next(err); }
};