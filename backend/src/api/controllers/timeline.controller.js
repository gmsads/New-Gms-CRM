/**
 * Timeline Controller (timeline.controller.js)
 * Additive API endpoints for Workforce Intelligence, continuous shift tracking, and enterprise reports.
 */

const workdaySessionService = require('../../domains/timeline/services/workdaySession.service');
const timelineEngine = require('../../domains/timeline/services/timelineEngine.service');
const analyticsService = require('../../domains/timeline/services/analytics.service');
const LocationPing = require('../../domains/field/visits/locationPing.model');

/**
 * POST /api/timeline/workday/login
 * Explicitly or automatically trigger workday start (`09:00 Login`)
 */
exports.startWorkdaySession = async (req, res) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const session = await workdaySessionService.onEmployeeLogin(user, req);
    res.status(200).json({ success: true, data: session });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/timeline/workday/logout
 * Finalize workday session (`17:48 Logout`), compute total hours, distance, and stops
 */
exports.endWorkdaySession = async (req, res) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { latitude, longitude, batteryLevel, locationName } = req.body || {};
    let finalPing = null;
    if (latitude && longitude) {
      finalPing = { latitude: Number(latitude), longitude: Number(longitude), batteryLevel, locationName };
    }

    const session = await workdaySessionService.onEmployeeLogout(user._id, finalPing);
    res.status(200).json({ success: true, data: session });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/timeline/workday/ping
 * Adaptive background GPS ping containing speed, heading, battery, and internet status
 */
// The phone's own time for the ping, so pings queued offline land when they were taken.
// Anything unparseable, in the future, or older than a day falls back to now.
const pingTime = (v) => {
  const now = Date.now();
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) && t <= now + 60000 && t >= now - 86400000 ? new Date(Math.min(t, now)) : new Date(now);
};

exports.recordWorkdayPing = async (req, res) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { latitude, longitude, accuracy, speed, heading, batteryLevel, internetStatus, locationName } = req.body;
    if (!latitude || !longitude) {
      return res.status(400).json({ success: false, message: 'latitude and longitude are required' });
    }

    // Record into existing LocationPing collection so all CRM tracking features also receive it!
    const pingDoc = await LocationPing.create({
      userId: user._id,
      role: user.role,
      latitude: Number(latitude),
      longitude: Number(longitude),
      accuracy: accuracy ? Number(accuracy) : 0,
      timestamp: pingTime(req.body.timestamp),
      status: speed > 3 ? 'Moving (Adaptive Tracking)' : 'Stationary (Adaptive Tracking)',
      locationName: locationName || `${Number(latitude).toFixed(4)}, ${Number(longitude).toFixed(4)}`,
      batteryLevel: batteryLevel ? Number(batteryLevel) : null,
      deviceInfo: req.headers['user-agent'] || 'PWA Engine'
    });

    // The LocationPing post-save hook already hands the ping to timelineEngine; calling it here too
    // processed every ping twice (doubled distance, duplicate stops).

    res.status(201).json({ success: true, data: pingDoc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/timeline/live-status
 * Get live status of all eligible on-field / sales workforce employees
 */
exports.getLiveStatus = async (req, res) => {
  try {
    const { branch, role } = req.query;
    const liveData = await analyticsService.getLiveWorkforceStatus({ branch, role });
    res.status(200).json({ success: true, data: liveData });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Location history is personal data: executives may open only their own day, managers their
 * team (getManagedUserIds), full-access roles anyone. Returns true when allowed.
 */
const WORKFORCE_ROLES = ['ADMIN', 'MD_CEO', 'COO', 'BRANCH_HEAD', 'BRANCH_MANAGER', 'OPERATION_MANAGER', 'HR'];
const canSeeTimeline = async (req, res, userId) => {
  const mongoose = require('mongoose');
  if (!mongoose.isValidObjectId(userId)) {
    res.status(400).json({ success: false, message: 'Invalid employee.' });
    return false;
  }
  if (String(userId) === String(req.user._id)) return true;
  // Workforce-monitoring roles (the ones allowed on live status and playback) keep company-wide access.
  if (WORKFORCE_ROLES.includes(req.user.role)) return true;
  const { getManagedUserIds } = require('../../utils/team.helper');
  const managed = await getManagedUserIds(req.user);
  if (managed === null || managed.includes(String(userId))) return true;
  res.status(403).json({ success: false, message: 'You can only view location history for yourself or your team.' });
  return false;
};

/**
 * GET /api/timeline/employee/:userId/daily
 * Get comprehensive daily timeline, stop history, and shift breakdown for an employee
 */
exports.getEmployeeDailyTimeline = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!(await canSeeTimeline(req, res, userId))) return;
    const { dateString } = req.query;
    const targetDate = dateString || new Date().toISOString().split('T')[0];

    const timelineData = await analyticsService.getEmployeeDailyTimeline({
      userId,
      dateString: targetDate
    });

    res.status(200).json({ success: true, data: timelineData });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/timeline/playback/:userId
 * Get route coordinates, speed profile, and timestamped segments for interactive replay
 */
exports.getRoutePlayback = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!(await canSeeTimeline(req, res, userId))) return;
    const { dateString } = req.query;
    const targetDate = dateString || new Date().toISOString().split('T')[0];

    const timelineData = await analyticsService.getEmployeeDailyTimeline({
      userId,
      dateString: targetDate
    });

    res.status(200).json({ success: true, data: timelineData ? timelineData.playback : null });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/timeline/reports/:reportType
 * Generate data for any of the 6 requested enterprise workforce reports
 */
exports.generateReports = async (req, res) => {
  try {
    const { reportType } = req.params;
    const { startDate, endDate, userId, role } = req.query;

    const reportData = await analyticsService.generateEnterpriseReport({
      reportType,
      startDate,
      endDate,
      userId,
      role
    });

    res.status(200).json({ success: true, data: reportData });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── Field Tracking (raw pings -> stops, travel, gaps). Scope decided in the service.
const fieldTracking = require('../../services/fieldTracking.service');

exports.getFieldBoard = async (req, res) => {
  try {
    res.json({ success: true, data: await fieldTracking.getBoard(req.user, req.query.date) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getFieldDay = async (req, res) => {
  try {
    const data = await fieldTracking.getDay(req.user, req.params.userId, req.query.date);
    if (data.error) return res.status(data.error).json({ success: false, message: data.message });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};