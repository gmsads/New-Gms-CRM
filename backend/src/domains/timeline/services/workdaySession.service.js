/**
 * WorkdaySessionEngine (workdaySession.service.js)
 * Manages active workday sessions from Login to Logout.
 * Operates purely as a parallel background service without altering authentication or role logic.
 */

const WorkdaySession = require('../models/workdaySession.model');
const TimelineEvent = require('../models/timelineEvent.model');
const LocationSegment = require('../models/locationSegment.model');
const StopHistory = require('../models/stopHistory.model');
const workdaySummaryService = require('./workdaySummary.service');

const dayOf = (d) => new Date(d).toISOString().split('T')[0];
const minutes = (from, to) => Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000));

// Shifts are closed for people within two days. Older ones, left open before this existed, stay as they are.
const recentFrom = (d) => dayOf(new Date(d).getTime() - 2 * 86400000);

class WorkdaySessionEngine {
  /**
   * Get currently active session for an employee
   */
  async getActiveSession(userId) {
    if (!userId) return null;
    return await WorkdaySession.findOne({ userId, status: 'ACTIVE' }).sort({ loginTime: -1 });
  }

  /**
   * The open shift a location belongs to. A shift is one day: if yesterday's was never logged
   * out it is closed at its last location, and null means "start a new one".
   * A location that arrives late, from a day before the open shift, returns false: leave it alone.
   */
  async sessionFor(userId, timestamp) {
    const day = dayOf(timestamp);
    const open = await WorkdaySession.find({ userId, status: 'ACTIVE', dateString: { $gte: recentFrom(timestamp) } }).sort({ loginTime: -1 });
    if (open.some((s) => s.dateString > day)) return false;
    for (const s of open.filter((x) => x.dateString < day)) await this.closeForgotten(s);
    return open.find((s) => s.dateString === day) || null;
  }

  /** Close a shift nobody logged out of, at its last known location (never later than its own day). */
  async closeForgotten(session) {
    const dayEnd = new Date(`${session.dateString}T23:59:59.999Z`);
    const seen = Math.max(new Date(session.loginTime).getTime(), new Date(session.lastLocation?.timestamp || 0).getTime());
    session.logoutTime = new Date(Math.min(seen, Math.max(dayEnd.getTime(), new Date(session.loginTime).getTime())));
    session.status = 'AUTO_CLOSED';
    // Two locations can arrive together: only the first one closes the shift.
    const won = await WorkdaySession.updateOne({ _id: session._id, status: 'ACTIVE' }, { $set: { status: session.status, logoutTime: session.logoutTime } });
    if (!won.modifiedCount) return session;
    await this.closeOpenPieces(session);
    await TimelineEvent.create({
      sessionId: session._id,
      userId: session.userId,
      timestamp: session.logoutTime,
      eventType: 'LOGOUT',
      title: 'Workday closed automatically',
      description: 'No logout was recorded, so the day ends at the last known location.',
      dateString: session.dateString,
      location: { category: 'Unknown' },
    });
    await workdaySummaryService.generateOrUpdateSummary({ userId: session.userId, dateString: session.dateString, sessionId: session._id });
    return session;
  }

  /** End the stop or travel still open when a shift ends. */
  async closeOpenPieces(session) {
    const end = session.logoutTime;
    const [segments, stops] = await Promise.all([
      LocationSegment.find({ sessionId: session._id, endTime: null }),
      StopHistory.find({ sessionId: session._id, departureTime: null }),
    ]);
    for (const g of segments) {
      g.endTime = new Date(Math.max(g.startTime, end));
      if (g.startTime <= end) g.durationMinutes = Math.min(g.durationMinutes || 0, minutes(g.startTime, end));
      await g.save();
    }
    for (const p of stops) {
      p.departureTime = new Date(Math.max(p.arrivalTime, end));
      p.durationMinutes = minutes(p.arrivalTime, p.departureTime);
      await p.save();
    }
  }

  /**
   * Called asynchronously when an employee logs in via CRM login API or opens PWA
   */
  async onEmployeeLogin(user, req = {}, at = new Date()) {
    if (!user || !user._id) return null;

    // Check if employee role is eligible for timeline tracking (Field Exec, Sales Mgr, Operation Mgr, Branch Head, etc.)
    const eligibleRoles = [
      'FIELD_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 
      'BRANCH_HEAD', 'BRANCH_MANAGER', 'SALES_EXEC', 'SR_SALES_EXEC'
    ];
    if (user.role && !eligibleRoles.includes(user.role)) {
      return null;
    }

    const userId = user._id;
    const dateString = dayOf(at);

    // Today's open shift, if there is one. A forgotten one from an earlier day is closed here.
    let session = await this.sessionFor(userId, at);
    if (session === false) return null;

    if (!session) {
      session = await WorkdaySession.create({
        userId,
        role: user.role,
        branch: user.homeBranch || null,
        department: user.department || 'Operations',
        loginTime: at,
        status: 'ACTIVE',
        dateString,
        deviceInfo: req.headers ? req.headers['user-agent'] : 'Web/Mobile Client'
      });

      // Create initial LOGIN timeline event
      await TimelineEvent.create({
        sessionId: session._id,
        userId,
        timestamp: session.loginTime,
        eventType: 'LOGIN',
        title: 'Workday started (login)',
        description: `Logged in as ${user.name || user.username} (${user.role})`,
        dateString,
        location: {
          category: 'Office'
        }
      });
    }

    return session;
  }

  /**
   * Called when employee logs out or ends shift
   */
  async onEmployeeLogout(userId, finalPing = null) {
    if (!userId) return null;

    const session = await WorkdaySession.findOne({ userId, status: 'ACTIVE', dateString: { $gte: recentFrom(new Date()) } }).sort({ loginTime: -1 });
    if (!session) return null;

    // Logging out today from a shift forgotten on an earlier day
    if (session.dateString < dayOf(new Date())) return await this.closeForgotten(session);

    const logoutTime = new Date();
    session.logoutTime = logoutTime;
    session.status = 'COMPLETED';

    if (finalPing) {
      session.lastLocation = {
        latitude: finalPing.latitude,
        longitude: finalPing.longitude,
        address: finalPing.locationName || '',
        timestamp: logoutTime,
        batteryEnd: finalPing.batteryLevel
      };
    }
    await session.save();
    await this.closeOpenPieces(session);

    // Log LOGOUT timeline event
    await TimelineEvent.create({
      sessionId: session._id,
      userId,
      timestamp: logoutTime,
      eventType: 'LOGOUT',
      title: 'Workday ended (logout)',
      description: `Shift completed. Total duration: ${Math.round((logoutTime - session.loginTime) / 60000)} minutes`,
      dateString: session.dateString,
      location: finalPing ? {
        latitude: finalPing.latitude,
        longitude: finalPing.longitude,
        address: finalPing.locationName || '',
        category: 'Office'
      } : { category: 'Office' }
    });

    // Finalize workday summary
    await workdaySummaryService.generateOrUpdateSummary({
      userId,
      dateString: session.dateString,
      sessionId: session._id
    });

    return session;
  }

  /** Close the shifts left open yesterday or the day before. */
  async autoCloseStaleSessions() {
    const stale = await WorkdaySession.find({ status: 'ACTIVE', dateString: { $gte: recentFrom(new Date()), $lt: dayOf(new Date()) } }).limit(500);
    for (const s of stale) {
      await this.closeForgotten(s).catch((err) => console.error('[Shifts] Could not close a shift:', err.message));
    }
    return stale.length;
  }

  /** Check once at start, then every hour. */
  start() {
    const run = () => this.autoCloseStaleSessions().catch((err) => console.error('[Shifts]', err.message));
    run();
    setInterval(run, 3600000).unref();
  }
}

module.exports = new WorkdaySessionEngine();
