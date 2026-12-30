const escapeRegex = require('../../utils/escapeRegex');
const Order = require('../../domains/orders/order.model');
const Prospect = require('../../domains/sales/prospects/prospect.model');
const User = require('../../domains/users/user.model');
const OrderApproval = require('../../domains/approvals/approval.model');
const Payment = require('../../domains/payments/payment.model');
const mongoose = require('mongoose');
const { NOT_HELD } = require('../../services/orderAttention');

exports.getDashboardStats = async (req, res) => {
  try {
    const { month, year, area } = req.query;
    const filter = { status: { $ne: 'Cancelled' }, ...NOT_HELD };

    // ... [existing temporal and area filter logic remains] ...

    // ── Apply Temporal Filters ────────────────────────────────────────────────
    if (year) {
      const y = parseInt(year);
      if (month) {
        const m = parseInt(month) - 1; // 0-indexed
        filter.createdAt = {
          $gte: new Date(y, m, 1),
          $lt: new Date(y, m + 1, 1)
        };
      } else {
        filter.createdAt = {
          $gte: new Date(y, 0, 1),
          $lt: new Date(y + 1, 0, 1)
        };
      }
    }

    // ── Apply Area Filter ─────────────────────────────────────────────────────
    if (area) {
      filter.deliveryAddress = { $regex: escapeRegex(area), $options: 'i' };
    }

    // ── Trend Data Calculation (Weekly & Monthly) ─────────────────────────────
    let targetYear = year ? parseInt(year) : new Date().getFullYear();
    let targetMonth = month ? parseInt(month) : new Date().getMonth() + 1; // 1-12

    // 3 Months range
    const endDate3m = new Date(targetYear, targetMonth, 1);
    const startDate3m = new Date(targetYear, targetMonth - 3, 1);

    // 1 Month range
    const startDate1m = new Date(targetYear, targetMonth - 1, 1);
    const endDate1m = new Date(targetYear, targetMonth, 1);

    // ── Main Metrics Aggregation ──────────────────────────────────────────────
    const [baseAgg, orderApprovals, paymentApprovals, monthlyStatsRaw, weeklyStatsRaw] = await Promise.all([
      // Facet for 1-pass execution
      Order.aggregate([
        { $match: filter },
        {
          $facet: {
            mainStats: [
              {
                $group: {
                  _id: null,
                  totalSales: { $sum: '$grandTotal' },
                  totalPaid: { $sum: '$totalPaid' },
                  totalPending: { $sum: '$balanceDue' },
                  count: { $sum: 1 }
                }
              }
            ],
            productStats: [
              { $unwind: '$lineItems' },
              {
                $group: {
                  _id: '$lineItems.description',
                  quantity: { $sum: { $ifNull: ['$lineItems.quantity', 1] } },
                  revenue: { $sum: { $ifNull: ['$lineItems.amount', { $multiply: ['$lineItems.quantity', '$lineItems.unitPrice'] }] } }
                }
              },
              // Tie-breakers make the order deterministic: sorting on quantity alone returned
              // tied products in a different order on every request. No top-10 cut here, or
              // "least" would just be ranks 6-10 instead of the lowest sellers.
              { $sort: { quantity: -1, revenue: -1, _id: 1 } },
              { $limit: 500 }
            ],
            clientStats: [
              {
                $group: {
                  _id: '$clientSnapshot.company',
                  orders: { $sum: 1 },
                  revenue: { $sum: '$grandTotal' }
                }
              },
              { $sort: { revenue: -1, _id: 1 } },
              { $limit: 10 }
            ],
            execStats: [
              {
                $group: {
                  _id: '$salesExec',
                  revenue: { $sum: '$grandTotal' },
                  orders: { $sum: 1 }
                }
              },
              {
                $lookup: {
                  from: 'users',
                  localField: '_id',
                  foreignField: '_id',
                  as: 'user'
                }
              },
              { $unwind: '$user' },
              {
                $project: {
                  name: '$user.name',
                  revenue: 1,
                  orders: 1
                }
              },
              { $sort: { revenue: -1, _id: 1 } }
            ]
          }
        }
      ], { allowDiskUse: true }),

      // Governance Items
      OrderApproval.countDocuments({ status: 'Pending' }),
      Payment.countDocuments({ status: 'Pending' }),

      // Monthly Stats (Last 3 Months)
      Order.aggregate([
        { $match: { status: { $ne: 'Cancelled' }, ...NOT_HELD, createdAt: { $gte: startDate3m, $lt: endDate3m } } },
        {
          $group: {
            _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
            revenue: { $sum: '$grandTotal' },
            orders: { $sum: 1 }
          }
        }
      ]),

      // Weekly Stats (Current Month)
      Order.aggregate([
        { $match: { status: { $ne: 'Cancelled' }, ...NOT_HELD, createdAt: { $gte: startDate1m, $lt: endDate1m } } },
        {
          $group: {
            _id: { day: { $dayOfMonth: '$createdAt' } },
            revenue: { $sum: '$grandTotal' },
            orders: { $sum: 1 }
          }
        }
      ])
    ]);

    const { mainStats, productStats, clientStats, execStats } = baseAgg[0];

    const stats = mainStats[0] || { totalSales: 0, totalPaid: 0, totalPending: 0, count: 0 };

    // Sort products for top/least
    // Non-overlapping: top is the first 5, least comes from what remains (lowest first).
    const topProducts = productStats.slice(0, 5);
    const leastProducts = productStats.slice(5).slice(-5).reverse();

    // Process Weekly Data
    const weeklyTrends = [
      { name: 'Week 1', revenue: 0, orders: 0 },
      { name: 'Week 2', revenue: 0, orders: 0 },
      { name: 'Week 3', revenue: 0, orders: 0 },
      { name: 'Week 4', revenue: 0, orders: 0 },
      { name: 'Week 5', revenue: 0, orders: 0 }
    ];

    if (weeklyStatsRaw) {
      weeklyStatsRaw.forEach(stat => {
        const day = stat._id.day;
        let weekIdx = 0;
        if (day > 28) weekIdx = 4;
        else if (day > 21) weekIdx = 3;
        else if (day > 14) weekIdx = 2;
        else if (day > 7) weekIdx = 1;

        weeklyTrends[weekIdx].revenue += stat.revenue || 0;
        weeklyTrends[weekIdx].orders += stat.orders || 0;
      });
    }

    // Process Monthly Data
    const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const monthlyTrends = [];
    for(let i=2; i>=0; i--) {
      // Create a date for the target month going backwards
      // For targetMonth (1-12), new Date(y, m-1, 1) is current month
      const d = new Date(targetYear, targetMonth - 1 - i, 1);
      const mName = monthNames[d.getMonth()];
      const y = d.getFullYear();
      const label = `${mName} ${y}`;

      const found = monthlyStatsRaw ? monthlyStatsRaw.find(s => s._id.year === y && s._id.month === d.getMonth() + 1) : null;
      monthlyTrends.push({
        name: label,
        revenue: found ? found.revenue : 0,
        orders: found ? found.orders : 0
      });
    }

    res.json({
      success: true,
      data: {
        financials: {
          totalSales: stats.totalSales,
          totalPaid: stats.totalPaid,
          totalPending: stats.totalPending,
          orderCount: stats.count
        },
        pendingApprovals: orderApprovals + paymentApprovals,
        products: {
          top: topProducts,
          least: leastProducts
        },
        clients: clientStats,
        executives: execStats,
        weeklyTrends,
        monthlyTrends
      }
    });
  } catch (err) {
    console.error('[ANALYTICS_ERROR]', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/analytics/dashboard-summary ─────────────────────────────────────
// Grouped totals for the main dashboard (see services/dashboardSummary.service.js).
const dashboardSummary = require('../../services/dashboardSummary.service');

exports.getDashboardSummary = async (req, res) => {
  try {
    const data = await dashboardSummary.getDashboardSummary(req.user, req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/analytics/sidebar-badges ────────────────────────────────────────
exports.getSidebarBadges = async (req, res) => {
  try {
    const data = await dashboardSummary.getSidebarBadges(req.user);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/analytics/team-performance: per-person totals and targets for a period.
exports.getTeamPerformance = async (req, res) => {
  try {
    const data = await dashboardSummary.getTeamPerformance(req.user, req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/analytics/manager-board?scope=own|team: a manager's own work, or their team's.
const managerBoard = require('../../services/managerBoard.service');

exports.getManagerBoard = async (req, res) => {
  try {
    const data = await managerBoard.getManagerBoard(req.user, req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

// ── Owner's Daily Report (owner roles only; see the route) ────────────────────────────
const ownerDaily = require('../../services/ownerDailyReport.service');

exports.getOwnerDailyReport = async (req, res) => {
  try {
    const data = await ownerDaily.getOwnerDailyReport(req.query.date);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── Daily Sales Executive Report (scope: management all, managers their team, execs themselves)
const salesDaily = require('../../services/salesDailyReport.service');

exports.getSalesDailyReport = async (req, res) => {
  try {
    const data = await salesDaily.getSalesDailyReport(req.user, req.query.date, req.query.employee);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Conversion Analytics: how far the period's leads and prospects got. Scoped in the service.
const conversion = require('../../services/conversionReport.service');
exports.getConversionReport = async (req, res) => {
  try {
    const data = await conversion.getConversionReport(req.user, req.query.from, req.query.to);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// HR Report: one month of attendance, lateness, leave, headcount and hiring. Pay totals only for HR/admin.
const hrReport = require('../../services/hrReport.service');
exports.getHrReport = async (req, res) => {
  try {
    const { month, from, to } = req.query;
    const data = await hrReport.getHrReport(req.user, { month, from, to });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
