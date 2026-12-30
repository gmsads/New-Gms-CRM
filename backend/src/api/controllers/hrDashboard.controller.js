const User = require('../../domains/users/user.model');
const JobOpening = require('../../domains/hr/jobOpening.model');
const Candidate = require('../../domains/hr/candidate.model');
const Leave = require('../../domains/hr/leave.model');

const DAY = 24 * 60 * 60 * 1000;
// Vendor and agent logins are not employees. Payroll leaves them out too.
const STAFF = { role: { $nin: ['VENDOR', 'AGENT'] } };

exports.getDashboardStats = async (req, res) => {
  try {
    const now = Date.now();
    const [totalEmployees, activeEmployees, exitsLastYear, openJobs, newCandidates, newJoinees, pendingLeaves] = await Promise.all([
      User.countDocuments({ ...STAFF, removedAt: null }),
      User.countDocuments({ ...STAFF, status: { $in: ['ACTIVE', 'PROBATION'] } }),
      User.countDocuments({ ...STAFF, exitDate: { $gte: new Date(now - 365 * DAY) } }),
      JobOpening.countDocuments({ status: 'OPEN' }),
      Candidate.countDocuments({ status: 'APPLIED' }),
      User.countDocuments({ ...STAFF, removedAt: null, dateOfJoining: { $gte: new Date(now - 30 * DAY) } }),
      Leave.countDocuments({ status: 'PENDING' }),
    ]);

    const alerts = [];
    if (pendingLeaves > 0) {
      alerts.push({ type: 'warning', title: 'Pending Leave Requests', message: `${pendingLeaves} leave request(s) are awaiting a decision.` });
    }
    if (newCandidates > 0) {
      alerts.push({ type: 'success', title: 'New Applicants', message: `${newCandidates} candidate(s) have applied and need screening.` });
    }

    res.json({
      // Shape consumed by modules/hr/pages/HRDashboard.jsx
      workforce: {
        total: totalEmployees,
        active: activeEmployees,
        attrition: totalEmployees ? `${((exitsLastYear / totalEmployees) * 100).toFixed(1)}%` : '0%',
      },
      recruitment: { openRoles: openJobs, newJoinees },
      // Payroll figures are salary data (admin-only); not exposed on the HR dashboard.
      compensation: { payroll: null, incentives: null },
      alerts,
      // Flat fields kept for backwards compatibility
      totalEmployees, openJobs, newCandidates, pendingLeaves,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
