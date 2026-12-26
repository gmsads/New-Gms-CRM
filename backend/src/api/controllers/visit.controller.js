const Visit = require('../../domains/field/visits/visit.model');
const LocationPing = require('../../domains/field/visits/locationPing.model');
const User = require('../../domains/users/user.model');
const safeBody = require('../../utils/safeBody');
const { getManagedUserIds } = require('../../utils/team.helper');
const fieldVisits = require('../../services/fieldVisits.service');
const { fieldScope } = require('../../services/fieldTracking.service');
const { madeBetween, isMade, istKey, istStart } = require('../../domains/field/visits/visitRules');

// Set only by the server: the time, place and photos of a visit, and the prospect it became.
const SERVER_FIELDS = ['checkIn', 'checkOut', 'mediaUploads', 'prospect', 'prospectAt', 'prospectBy'];
const reply = (fn, code = 200) => async (req, res) => {
  try {
    res.status(code).json({ success: true, data: await fn(req) });
  } catch (err) {
    if (!err.status && err.name !== 'ValidationError' && err.name !== 'CastError') console.error('Visit error:', err);
    res.status(err.status || (['ValidationError', 'CastError'].includes(err.name) ? 400 : 500)).json({ success: false, message: err.message });
  }
};
const ctxOf = (req) => ({ ipAddress: req.ip, userAgent: req.headers['user-agent'], device: req.headers['user-agent'] });

// Accounts, IT and other office roles have no field team, so they get only their own.
const visitScope = async (user) => (await getManagedUserIds(user)) || fieldScope(user);
const inScope = (scope, id) => !scope || (id && scope.includes(String(id)));
// Only the person on the visit, whoever booked it, or their manager may move it along.
async function canWorkVisit(user, visit) {
  if ([visit.assignedTo, visit.createdBy].some((id) => id && String(id) === String(user._id))) return true;
  return inScope(await visitScope(user), visit.assignedTo);
}

exports.list = async (req, res) => {
  try {
    const { assignedTo, status, date } = req.query;
    const filter = {};
    // Visits are private to the person and the people who manage them.
    const scope = await visitScope(req.user);
    if (assignedTo && !inScope(scope, assignedTo)) return res.json({ success: true, data: [] });
    if (assignedTo) filter.assignedTo = assignedTo;
    else if (scope) filter.$or = [{ assignedTo: { $in: scope } }, { createdBy: req.user._id }];
    if (status && status !== 'All') filter.status = status;
    if (date) {
      const d = new Date(date);
      filter.scheduledDate = { $gte: d, $lt: new Date(d.getTime() + 86400000) };
    }
    const visits = await Visit.find(filter)
      .populate('assignedTo', 'name role email phone department')
      .populate('relatedClient', 'name')
      .sort({ scheduledDate: 1 })
      .populate('prospect', 'phone assignedTo')
      .lean();
    res.json({ success: true, data: visits.map((v) => ({ ...v, made: isMade(v) })) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.create = reply((req) => fieldVisits.create(req.user, safeBody(req.body, { deny: [...SERVER_FIELDS, 'photo'] }), req.body), 201);
exports.record = reply((req) => fieldVisits.record(req.user, req.params.id, req.body || {}));
exports.made = reply((req) => fieldVisits.list(req.user, req.query));
exports.detail = reply((req) => fieldVisits.detail(req.user, req.params.id));
exports.convert = reply((req) => fieldVisits.convert(req.user, req.params.id, req.body || {}, ctxOf(req)));

exports.checkIn = async (req, res) => {
  try {
    const { gpsLat, gpsLng, photo, locationName, userId } = req.body;
    const own = await Visit.findById(req.params.id).select('assignedTo createdBy').lean();
    if (!own) return res.status(404).json({ success: false, message: 'Not found' });
    if (!(await canWorkVisit(req.user, own))) return res.status(403).json({ success: false, message: 'This visit is assigned to someone else.' });
    const visit = await Visit.findByIdAndUpdate(
      req.params.id,
      { status: 'In Progress', checkIn: { time: new Date(), gpsLat, gpsLng, photo } },
      { new: true }
    );
    if (!visit) return res.status(404).json({ success: false, message: 'Not found' });

    // Record a LocationPing for live map tracking
    if (gpsLat && gpsLng) {
      try {
        await LocationPing.create({
          userId: visit.assignedTo || userId || (req.user ? req.user._id : null),
          latitude: gpsLat,
          longitude: gpsLng,
          timestamp: new Date(),
          status: 'At Client Site (Checked In)',
          locationName: locationName || visit.location || visit.businessName || 'Client Location',
          visitId: visit._id
        });
      } catch (pingErr) {
        console.error('Error creating checkIn ping:', pingErr.message);
      }
    }

    res.json({ success: true, data: visit });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.checkOut = async (req, res) => {
  try {
    const { gpsLat, gpsLng, photo, completionNotes, mediaUploads, locationName, userId } = req.body;
    const own = await Visit.findById(req.params.id).select('assignedTo createdBy').lean();
    if (!own) return res.status(404).json({ success: false, message: 'Not found' });
    if (!(await canWorkVisit(req.user, own))) return res.status(403).json({ success: false, message: 'This visit is assigned to someone else.' });
    const visit = await Visit.findByIdAndUpdate(
      req.params.id,
      {
        status: 'Completed',
        checkOut: { time: new Date(), gpsLat, gpsLng, photo },
        completionNotes,
        ...(mediaUploads && { mediaUploads }),
      },
      { new: true }
    );
    if (!visit) return res.status(404).json({ success: false, message: 'Not found' });

    // Record a LocationPing for check-out
    if (gpsLat && gpsLng) {
      try {
        await LocationPing.create({
          userId: visit.assignedTo || userId || (req.user ? req.user._id : null),
          latitude: gpsLat,
          longitude: gpsLng,
          timestamp: new Date(),
          status: 'Checked Out from Client Site',
          locationName: locationName || visit.location || visit.businessName || 'Client Location',
          visitId: visit._id
        });
      } catch (pingErr) {
        console.error('Error creating checkOut ping:', pingErr.message);
      }
    }

    res.json({ success: true, data: visit });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

const VISIT_MANAGER_ROLES = ['ADMIN', 'MD_CEO', 'COO', 'BRANCH_HEAD', 'BRANCH_MANAGER', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER'];

exports.update = async (req, res) => {
  try {
    const existing = await Visit.findById(req.params.id).select('assignedTo createdBy').lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Not found' });

    // Only the assignee, the creator, or a manager may edit a visit (any user could before).
    const uid = String(req.user._id);
    const isManager = VISIT_MANAGER_ROLES.includes(req.user.role) && inScope(await fieldScope(req.user), existing.assignedTo); // of this person
    if (!isManager && String(existing.assignedTo) !== uid && String(existing.createdBy) !== uid) {
      return res.status(403).json({ success: false, message: 'You can only update your own visits.' });
    }

    const changes = safeBody(req.body, { deny: isManager ? SERVER_FIELDS : [...SERVER_FIELDS, 'assignedTo'] }); // execs cannot reassign visits

    const visit = await Visit.findByIdAndUpdate(req.params.id, changes, { new: true, runValidators: true });
    if (!visit) return res.status(404).json({ success: false, message: 'Not found' });
    res.json({ success: true, data: visit });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

// ── Location Ping / Live Route Tracking ─────────────────────────────────────

exports.recordLocationPing = async (req, res) => {
  try {
    const { latitude, longitude, accuracy, status, locationName, visitId, batteryLevel } = req.body;
    const finalUserId = req.user._id; // always the person whose phone it is
    if (!latitude || !longitude) {
      return res.status(400).json({ success: false, message: 'latitude and longitude are required' });
    }

    const ping = await LocationPing.create({
      userId: finalUserId,
      latitude: Number(latitude),
      longitude: Number(longitude),
      accuracy: accuracy ? Number(accuracy) : null,
      timestamp: new Date(),
      status: status || 'Active',
      locationName: locationName || `${Number(latitude).toFixed(4)}, ${Number(longitude).toFixed(4)}`,
      visitId: visitId || null,
      batteryLevel: batteryLevel ? Number(batteryLevel) : null
    });

    res.status(201).json({ success: true, data: ping });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.getLocationPings = async (req, res) => {
  try {
    const { userId, date, dateFrom, dateTo } = req.query;
    const filter = {};
    const scope = await fieldScope(req.user);
    if (userId && !inScope(scope, userId)) return res.status(403).json({ success: false, message: 'You can only see location for yourself or your team.' });
    if (userId) filter.userId = userId;
    else if (scope) filter.userId = { $in: scope };

    if (dateFrom && dateTo) {
      filter.timestamp = { $gte: new Date(dateFrom), $lte: new Date(dateTo) };
    } else if (date) {
      const d = new Date(date);
      filter.timestamp = { $gte: d, $lt: new Date(d.getTime() + 86400000) };
    }

    const pings = await LocationPing.find(filter)
      .populate('visitId', 'title purpose businessName clientName status')
      .sort({ timestamp: 1 })
      .lean();

    res.json({ success: true, data: pings });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── Daily Visit Reports & Live Route Timeline (For Admin & Executive) ───────

exports.getDailyReports = async (req, res) => {
  try {
    const { year, month, executive, specificDate, search, fromDate, toDate } = req.query;

    // 1. Build Date Range
    let startDate = null;
    let endDate = null;

    // Custom dates: whole IST days, From to To (both included).
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    if (DAY.test(fromDate || '') && DAY.test(toDate || '')) {
      const [a, b] = fromDate <= toDate ? [fromDate, toDate] : [toDate, fromDate];
      startDate = new Date(`${a}T00:00:00+05:30`);
      endDate = new Date(new Date(`${b}T00:00:00+05:30`).getTime() + 864e5 - 1);
    }

    if (!startDate && specificDate && specificDate !== 'All Dates' && specificDate.trim() !== '') {
      // Parse yyyy-mm-dd or dd-mm-yyyy
      let d = null;
      if (specificDate.includes('-')) {
        const parts = specificDate.split('-');
        if (parts[0].length === 4) {
          // yyyy-mm-dd
          d = istStart(`${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].slice(0, 2).padStart(2, '0')}`);
        } else {
          // dd-mm-yyyy
          d = istStart(`${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`);
        }
      } else {
        d = new Date(specificDate);
      }
      if (!isNaN(d.getTime())) {
        startDate = istStart(istKey(d));
        endDate = new Date(startDate.getTime() + 864e5 - 1);
      }
    }

    if (!startDate && (!year || year === 'All Years') && (!month || month === 'All Months')) {
      // Default to today (India) if no date specified
      startDate = istStart(istKey(new Date()));
      endDate = new Date(startDate.getTime() + 864e5 - 1);
    } else if (!startDate) {
      // Handle Month/Year filters when specificDate is not set
      const currentYear = (year && year !== 'All Years') ? parseInt(year, 10) : new Date().getFullYear();
      let monthIndex = -1;
      if (month && month !== 'All Months') {
        const monthsMap = {
          'january': 0, 'february': 1, 'march': 2, 'april': 3, 'may': 4, 'june': 5,
          'july': 6, 'august': 7, 'september': 8, 'october': 9, 'november': 10, 'december': 11,
          '01': 0, '02': 1, '03': 2, '04': 3, '05': 4, '06': 5, '07': 6, '08': 7, '09': 8, '10': 9, '11': 10, '12': 11,
          '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5, '7': 6, '8': 7, '9': 8
        };
        monthIndex = monthsMap[month.toString().toLowerCase()] ?? -1;
      }

      if (monthIndex >= 0) {
        const first = (y, m) => istStart(`${y}-${String(m + 1).padStart(2, '0')}-01`);
        startDate = first(currentYear, monthIndex);
        endDate = new Date((monthIndex === 11 ? first(currentYear + 1, 0) : first(currentYear, monthIndex + 1)).getTime() - 1);
      } else if (year && year !== 'All Years') {
        startDate = istStart(`${currentYear}-01-01`);
        endDate = new Date(istStart(`${currentYear + 1}-01-01`).getTime() - 1);
      } else {
        // Fallback today
        startDate = istStart(istKey(new Date()));
        endDate = new Date(startDate.getTime() + 864e5 - 1);
      }
    }

    // 2. Fetch Users
    const userQuery = { isActive: { $ne: false } };
    if (executive && executive !== 'All Executives' && executive !== 'all') {
      userQuery._id = executive;
    } else {
      // Include field executives and sales managers (sales executives are in-house tele team and do calls only)
      userQuery.role = {
        $in: [
          'FIELD_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER'
        ]
      };
    }

    // Sales managers see their own team; places and photos are not for everyone.
    const scope = await fieldScope(req.user);
    if (scope && userQuery._id && !scope.includes(String(userQuery._id))) return res.status(403).json({ success: false, message: 'You can only see visits of your own team.' });
    if (scope && !userQuery._id) userQuery._id = { $in: scope };

    // Hierarchical scoping: If requesting user is Branch Head / Manager, filter users by branch
    if (req.user && ['BRANCH_HEAD', 'BRANCH_MANAGER'].includes(req.user.role) && req.user.branch) {
      userQuery.branch = req.user.branch;
    }

    let users = await User.find(userQuery)
      .select('name email role phone department profilePicture')
      .lean();

    // 3. Fetch Visits & Pings for each user inside date range
    const inRange = { $gte: startDate, $lte: endDate };
    const visitFilter = { $or: [{ scheduledDate: inRange }, { 'checkIn.time': inRange }] };
    if (executive && executive !== 'All Executives' && executive !== 'all') {
      visitFilter.assignedTo = executive;
    }

    const allVisits = await Visit.find(visitFilter)
      .populate('assignedTo', 'name email role phone department')
      .sort({ scheduledDate: 1 })
      .lean();

    const pingFilter = {
      timestamp: { $gte: startDate, $lte: endDate }
    };
    if (executive && executive !== 'All Executives' && executive !== 'all') {
      pingFilter.userId = executive;
    }
    const allPings = await LocationPing.find(pingFilter)
      .sort({ timestamp: 1 })
      .lean();

    // 4. Assemble Report Per Employee
    const reports = users.map(user => {
      const uIdStr = user._id.toString();
      const userVisits = allVisits.filter(v => v.assignedTo && v.assignedTo._id && v.assignedTo._id.toString() === uIdStr);
      const userPings = allPings.filter(p => p.userId && p.userId.toString() === uIdStr);

      const totalVisitsAssigned = userVisits.length;
      const completedCount = userVisits.filter(isMade).length;
      const inProgressCount = userVisits.filter(v => v.status === 'In Progress').length;
      const pendingCount = userVisits.filter(v => !isMade(v) && !['In Progress', 'Cancelled', 'Canceled'].includes(v.status)).length;

      // Calculate time spent at client sites vs elsewhere
      let clientSiteSpentMinutes = 0;
      userVisits.forEach(v => {
        if (v.checkIn && v.checkIn.time && v.checkOut && v.checkOut.time) {
          const diffMs = new Date(v.checkOut.time) - new Date(v.checkIn.time);
          if (diffMs > 0) clientSiteSpentMinutes += Math.round(diffMs / 60000);
        } else if (v.checkIn && v.checkIn.time && v.status === 'In Progress') {
          const diffMs = Date.now() - new Date(v.checkIn.time);
          if (diffMs > 0) clientSiteSpentMinutes += Math.round(diffMs / 60000);
        }
      });

      // Calculate duration from pings labeled 'At Client Site'
      userPings.forEach((p, idx) => {
        if (p.status && p.status.toLowerCase().includes('client site') && idx < userPings.length - 1) {
          const nextP = userPings[idx + 1];
          const diffMs = new Date(nextP.timestamp) - new Date(p.timestamp);
          // If less than 2 hours gap between consecutive pings, count as onsite time if not already counted
          if (diffMs > 0 && diffMs < 7200000 && userVisits.length === 0) {
            clientSiteSpentMinutes += Math.round(diffMs / 60000);
          }
        }
      });

      // Total tracked shift duration from first ping/visit to last ping/visit
      let totalShiftMinutes = 0;
      const timestamps = [
        ...userVisits.map(v => v.checkIn?.time).filter(Boolean),
        ...userVisits.map(v => v.checkOut?.time).filter(Boolean),
        ...userPings.map(p => p.timestamp).filter(Boolean)
      ].map(t => new Date(t).getTime()).sort((a, b) => a - b);

      if (timestamps.length >= 2) {
        totalShiftMinutes = Math.round((timestamps[timestamps.length - 1] - timestamps[0]) / 60000);
      } else if (timestamps.length === 1 && userVisits.length > 0) {
        totalShiftMinutes = clientSiteSpentMinutes;
      }

      const travelOrOtherMinutes = Math.max(0, totalShiftMinutes - clientSiteSpentMinutes);

      // Build unified Live Route Timeline (combining pings + visit checkIn/checkOut points)
      const timelineMap = new Map();

      userPings.forEach(p => {
        timelineMap.set(new Date(p.timestamp).getTime() + Math.random(), {
          id: p._id,
          timestamp: p.timestamp,
          latitude: p.latitude,
          longitude: p.longitude,
          locationName: p.locationName || `Lat ${p.latitude.toFixed(4)}, Lng ${p.longitude.toFixed(4)}`,
          status: p.status || 'En Route',
          activityType: 'Location Ping',
          accuracy: p.accuracy
        });
      });

      userVisits.forEach(v => {
        if (v.checkIn && v.checkIn.time && v.checkIn.gpsLat && v.checkIn.gpsLng) {
          timelineMap.set(new Date(v.checkIn.time).getTime(), {
            id: `checkin-${v._id}`,
            timestamp: v.checkIn.time,
            latitude: v.checkIn.gpsLat,
            longitude: v.checkIn.gpsLng,
            locationName: v.location || v.businessName || v.clientName || `Lat ${v.checkIn.gpsLat.toFixed(4)}`,
            status: 'Checked In at Client Site',
            activityType: 'Check-In',
            visitTitle: v.purpose || v.title,
            businessName: v.businessName || v.clientName,
            photo: v.checkIn.photo
          });
        }
        if (v.checkOut && v.checkOut.time && v.checkOut.gpsLat && v.checkOut.gpsLng) {
          timelineMap.set(new Date(v.checkOut.time).getTime(), {
            id: `checkout-${v._id}`,
            timestamp: v.checkOut.time,
            latitude: v.checkOut.gpsLat,
            longitude: v.checkOut.gpsLng,
            locationName: v.location || v.businessName || v.clientName || `Lat ${v.checkOut.gpsLat.toFixed(4)}`,
            status: 'Checked Out from Client Site',
            activityType: 'Check-Out',
            visitTitle: v.purpose || v.title,
            businessName: v.businessName || v.clientName,
            photo: v.checkOut.photo,
            completionNotes: v.completionNotes
          });
        }
      });

      const liveRouteTimeline = Array.from(timelineMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(entry => entry[1]);

      return {
        employee: {
          _id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          phone: user.phone || 'N/A',
          department: user.department || 'Field & Sales Operations'
        },
        stats: {
          totalVisitsAssigned,
          completedCount,
          inProgressCount,
          pendingCount,
          clientSiteSpentMinutes,
          travelOrOtherMinutes,
          totalShiftMinutes
        },
        visits: userVisits.map((v) => ({ ...v, made: isMade(v) })),
        liveRouteTimeline
      };
    });

    // 5. Apply Search Filter if any
    let finalReports = reports;
    if (search && search.trim() !== '') {
      const q = search.toLowerCase().trim();
      finalReports = reports.filter(r => {
        const matchName = r.employee.name?.toLowerCase().includes(q);
        const matchEmail = r.employee.email?.toLowerCase().includes(q);
        const matchRole = r.employee.role?.toLowerCase().includes(q);
        const matchDept = r.employee.department?.toLowerCase().includes(q);
        const matchPhone = r.employee.phone?.toLowerCase().includes(q);
        const matchVisit = r.visits.some(v =>
          v.businessName?.toLowerCase().includes(q) ||
          v.clientName?.toLowerCase().includes(q) ||
          v.purpose?.toLowerCase().includes(q) ||
          v.location?.toLowerCase().includes(q)
        );
        return matchName || matchEmail || matchRole || matchDept || matchPhone || matchVisit;
      });
    }

    // Sort so executives with visits or pings appear on top by default
    finalReports.sort((a, b) => {
      const aActivity = a.stats.totalVisitsAssigned + a.liveRouteTimeline.length;
      const bActivity = b.stats.totalVisitsAssigned + b.liveRouteTimeline.length;
      return bActivity - aActivity;
    });

    res.json({
      success: true,
      dateRange: { startDate, endDate },
      count: finalReports.length,
      data: finalReports
    });
  } catch (err) {
    console.error('getDailyReports error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// One call for the field dashboard. Today's visits and meetings, live targets, and for
// the chosen period (?from=&to=, default this month): visits done, meetings attended and
// closed, and the sales shared from meetings they closed. ?employee= lets a manager look
// at someone on their team; executives only ever get their own.
exports.fieldSummary = async (req, res) => {
  try {
    const mongoose = require('mongoose');
    const Target = require('../../domains/targets/target.model');
    const Appointment = require('../../domains/sales/appointments/appointment.model');
    const Order = require('../../domains/orders/order.model');
    const { withLiveProgress } = require('./target.controller');
    const emp = req.query.employee || String(req.user._id);
    if (!mongoose.isValidObjectId(emp) || !inScope(await visitScope(req.user), emp)) {
      return res.status(403).json({ success: false, message: 'You can only see your own team.' });
    }
    const empId = new mongoose.Types.ObjectId(emp);
    // India-local day and month boundaries.
    const IST = 330 * 60000;
    const nowL = new Date(Date.now() + IST);
    const dayStart = new Date(Date.UTC(nowL.getUTCFullYear(), nowL.getUTCMonth(), nowL.getUTCDate()) - IST);
    const dayEnd = new Date(dayStart.getTime() + 86400000);
    const monthStart = new Date(Date.UTC(nowL.getUTCFullYear(), nowL.getUTCMonth(), 1) - IST);
    const monthEnd = new Date(Date.UTC(nowL.getUTCFullYear(), nowL.getUTCMonth() + 1, 1) - IST);
    const valid = (d) => (d && !Number.isNaN(new Date(d).getTime()) ? new Date(d) : null);
    const from = valid(req.query.from) || monthStart;
    const to = valid(req.query.to) || monthEnd;
    const inPeriod = { $gte: from, $lt: to };
    const notCancelled = { $nin: ['Cancelled', 'Canceled'] };

    const [todayVisits, monthDone, targets, apptsUpcoming, apptsToday, visitsDone, visitsPlanned, apptStatus, closedByMe, sharedOrders] = await Promise.all([
      Visit.find({ assignedTo: emp, status: notCancelled, $or: [{ scheduledDate: { $gte: dayStart, $lt: dayEnd } }, { 'checkIn.time': { $gte: dayStart, $lt: dayEnd } }] })
        .select('title clientName businessName location status scheduledDate scheduledTimeSlot purpose createdAt checkIn.time checkOut.time mediaUploads prospect').sort({ scheduledDate: 1 }).lean(),
      Visit.countDocuments({ assignedTo: emp, ...madeBetween(monthStart, monthEnd) }),
      Target.find({ employee: emp, status: { $nin: ['Expired', 'Missed'] }, endDate: { $gte: dayStart } })
        .populate('assignedBy', 'name role').sort({ endDate: 1 }).limit(10).lean(),
      Appointment.countDocuments({ assignedTo: emp, date: { $gte: dayStart }, status: { $in: ['PENDING', 'SCHEDULED', 'RESCHEDULED', 'IN_PROGRESS'] } }),
      Appointment.find({ assignedTo: emp, date: { $gte: dayStart, $lt: dayEnd } })
        .select('businessName contactPerson phone date time venue status meetingType createdBy')
        .populate('createdBy', 'name').sort({ date: 1, time: 1 }).limit(20).lean(),
      Visit.countDocuments({ assignedTo: emp, ...madeBetween(from, to) }),
      Visit.countDocuments({ assignedTo: emp, scheduledDate: inPeriod, status: notCancelled }),
      Appointment.aggregate([{ $match: { assignedTo: empId, date: inPeriod } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
      Appointment.countDocuments({ assignedTo: emp, status: 'SALE_CONFIRMED', date: inPeriod, $or: [{ closedBy: emp }, { fieldCredited: true }] }),
      Order.find({ fieldExec: emp, createdAt: inPeriod, status: notCancelled })
        .select('orderNumber clientSnapshot.name clientSnapshot.company grandTotal fieldShare status createdAt salesExec')
        .populate('salesExec', 'name').sort({ createdAt: -1 }).limit(50).lean(),
    ]);
    const live = await Promise.all(targets.map(withLiveProgress));
    const count = (s) => todayVisits.filter((v) => s.includes(v.status)).length;
    const st = Object.fromEntries(apptStatus.map((r) => [r._id, r.n]));
    const sum = (keys) => keys.reduce((a, k) => a + (st[k] || 0), 0);
    // Attended = meetings they recorded an outcome for. A sale the system closed because the
    // order came in first counts as closed by the sales team, not as attended.
    const attended = sum(['IN_PROGRESS', 'FOLLOWUP_REQUIRED', 'LOST', 'CLIENT_NOT_AVAILABLE']) + closedByMe;
    const orderValue = sharedOrders.reduce((a, o) => a + (o.grandTotal || 0), 0);
    const myCredit = sharedOrders.reduce((a, o) => a + (o.grandTotal || 0) * (o.fieldShare || 0), 0);

    res.json({
      success: true,
      data: {
        today: {
          total: todayVisits.length,
          completed: todayVisits.filter(isMade).length,
          inProgress: count(['In Progress']),
          remaining: todayVisits.filter((v) => !isMade(v)).length,
          visits: todayVisits.map((v) => ({ ...v, made: isMade(v) })),
          appointments: apptsToday,
        },
        month: { completed: monthDone, daysLeft: Math.max(1, Math.ceil((monthEnd - Date.now()) / 86400000)) },
        period: {
          from, to,
          visitsDone, visitsPlanned,
          meetings: {
            assigned: sum(Object.keys(st)),
            attended,
            closed: sum(['SALE_CONFIRMED']),
            closedByMe,
            closedByOthers: Math.max(0, sum(['SALE_CONFIRMED']) - closedByMe),
            followUp: sum(['FOLLOWUP_REQUIRED']),
            lost: sum(['LOST']),
            notAvailable: sum(['CLIENT_NOT_AVAILABLE']),
            upcoming: sum(['PENDING', 'SCHEDULED', 'RESCHEDULED']),
            cancelled: sum(['CANCELLED']),
          },
          sales: {
            orders: sharedOrders.length,
            orderValue,
            myCredit,
            list: sharedOrders.map((o) => ({
              _id: o._id, orderNumber: o.orderNumber, status: o.status, createdAt: o.createdAt,
              client: o.clientSnapshot?.company || o.clientSnapshot?.name || 'Client',
              grandTotal: o.grandTotal || 0, share: o.fieldShare || 0, myCredit: (o.grandTotal || 0) * (o.fieldShare || 0),
              salesExec: o.salesExec?.name || '',
            })),
          },
        },
        appointmentsUpcoming: apptsUpcoming,
        targets: live,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};