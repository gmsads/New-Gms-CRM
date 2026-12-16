const WorkingSession = require('../models/workingSession.model');

// Statuses a person can pick on the Lead Desk bar. 'Idle' is set by the system only.
const STATUSES = ['Available', 'Calling', 'Break', 'Lunch', 'Meeting', 'After Call Work', 'Offline'];

// Each status's seconds are stored under a field name without spaces.
const durationKey = (status) => (status === 'After Call Work' ? 'AfterCallWork' : status);

// The working day follows the company's clock (India), so a new day starts at local midnight, not 05:30.
const TZ = process.env.APP_TIMEZONE || 'Asia/Kolkata';
const today = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

class LiveStatusService {
  async getTodaySession(userId, userName) {
    const date = today();
    let session = await WorkingSession.findOne({ userId, date });
    if (!session) {
      try {
        session = await WorkingSession.create({
          userId,
          userName: userName || 'Executive',
          date,
          currentStatus: 'Available',
          lastStatusChange: new Date(),
          loginTime: new Date(),
        });
      } catch (err) {
        // Two requests at the same moment: the other one created today's session first.
        if (err.code !== 11000) throw err;
        session = await WorkingSession.findOne({ userId, date });
      }
    }
    return session;
  }

  // Today's session as it stands, without creating one. Nothing yet today means not started.
  async getMine(userId) {
    const session = await WorkingSession.findOne({ userId, date: today() }).lean();
    if (!session) return { currentStatus: null, durations: {}, date: today() };
    return session;
  }

  async updateStatus(userId, userName, newStatus) {
    if (!STATUSES.includes(newStatus)) {
      const err = new Error(`Status must be one of: ${STATUSES.join(', ')}`);
      err.statusCode = 400;
      throw err;
    }
    const session = await this.getTodaySession(userId, userName);
    const now = new Date();
    const elapsedSecs = Math.max(0, Math.floor((now - new Date(session.lastStatusChange)) / 1000));

    const oldStatus = session.currentStatus || 'Available';
    const key = durationKey(oldStatus);
    session.durations[key] = (session.durations[key] || 0) + elapsedSecs;

    session.activityHistory.push({
      status: oldStatus,
      startedAt: session.lastStatusChange,
      endedAt: now,
      durationSeconds: elapsedSecs,
    });

    session.currentStatus = newStatus;
    session.lastStatusChange = now;
    if (newStatus === 'Offline') session.logoutTime = now;
    else if (oldStatus === 'Offline') session.logoutTime = null; // back at work after signing off

    await session.save();
    return session;
  }

  // Live board. userIds = the people this viewer may see (null = everyone).
  async getWallboard(userIds = null) {
    const query = { date: today() };
    if (userIds) query.userId = { $in: userIds };
    const sessions = await WorkingSession.find(query).lean();

    const counts = { Available: 0, Calling: 0, Break: 0, Lunch: 0, Meeting: 0, AfterCallWork: 0, Offline: 0, Idle: 0 };
    sessions.forEach((s) => {
      const key = durationKey(s.currentStatus || 'Offline');
      if (counts[key] !== undefined) counts[key]++;
      else counts.Offline++;
    });

    return { counts, sessions };
  }
}

const service = new LiveStatusService();
service.STATUSES = STATUSES;
service.today = today;
module.exports = service;
