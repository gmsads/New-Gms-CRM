/**
 * WorkdaySummaryService
 * Classifies entire shift into exact categories (`Office Time`, `Travel Time`, `Client Time`, `Idle Time`, `Break Time`, `Unknown Time`)
 * and generates the `DailySummary` collection records.
 */

const DailySummary = require('../models/dailySummary.model');
const LocationSegment = require('../models/locationSegment.model');
const StopHistory = require('../models/stopHistory.model');
const WorkdaySession = require('../models/workdaySession.model');

class WorkdaySummaryService {
  /** One person's day, added up from its shifts, journeys and stops. Reads only. */
  async compute({ userId, dateString }) {
    const query = { userId, dateString };
    const [sessions, found, stops] = await Promise.all([
      WorkdaySession.find(query).sort({ loginTime: 1 }).lean(),
      LocationSegment.find(query).lean(),
      StopHistory.find(query).lean(),
    ]);

    // A day's pieces stay inside that day, and time on the road is not also time at a stop.
    // Older records had stops that ran on for days, or through the journeys after them.
    const dayEnd = new Date(`${dateString}T23:59:59.999Z`).getTime();
    const pieces = found.map((g) => {
      const from = new Date(g.startTime).getTime();
      return { ...g, from, to: Math.max(from, Math.min(from + (g.durationMinutes || 0) * 60000, dayEnd)) };
    });
    const journeys = pieces.filter((g) => g.segmentType === 'TRAVEL');
    const segments = pieces.map((g) => {
      const onRoad = g.segmentType === 'TRAVEL' ? 0 : journeys.reduce((s, j) => s + Math.max(0, Math.min(g.to, j.to) - Math.max(g.from, j.from)), 0);
      return { ...g, durationMinutes: Math.max(0, Math.round((g.to - g.from - onRoad) / 60000)) };
    });

    let officeMinutes = 0;
    let travelMinutes = 0;
    let clientMinutes = 0;
    let breakMinutes = 0;
    let idleMinutes = 0;
    let unknownMinutes = 0;

    // 1. Sum up segment durations by category
    for (const seg of segments) {
      const dur = seg.durationMinutes || 0;
      if (seg.segmentType === 'TRAVEL') {
        travelMinutes += dur;
      } else if (seg.segmentType === 'IDLE') {
        idleMinutes += dur;
      } else {
        // STOP segment
        switch (seg.category) {
          case 'Office Time':
            officeMinutes += dur;
            break;
          case 'Client Time':
            clientMinutes += dur;
            break;
          case 'Break Time':
            breakMinutes += dur;
            break;
          case 'Idle Time':
            idleMinutes += dur;
            break;
          default:
            unknownMinutes += dur;
            break;
        }
      }
    }

    // 2. Count stop categories
    const stopCategoriesCount = {
      clientOffice: 0,
      office: 0,
      restaurant: 0,
      petrolPump: 0,
      bank: 0,
      mall: 0,
      unknown: 0
    };

    for (const st of stops) {
      switch (st.category) {
        case 'Client Office':
          stopCategoriesCount.clientOffice++;
          break;
        case 'Office':
          stopCategoriesCount.office++;
          break;
        case 'Restaurant':
          stopCategoriesCount.restaurant++;
          break;
        case 'Petrol Pump':
          stopCategoriesCount.petrolPump++;
          break;
        case 'Bank':
          stopCategoriesCount.bank++;
          break;
        case 'Mall':
          stopCategoriesCount.mall++;
          break;
        default:
          stopCategoriesCount.unknown++;
          break;
      }
    }

    const totalWorkingMinutes = officeMinutes + travelMinutes + clientMinutes + breakMinutes + idleMinutes + unknownMinutes;
    const totalKm = Number(found.reduce((s, g) => s + Math.max(0, g.distanceKm || 0), 0).toFixed(2));

    const breakdownMinutes = {
      office: officeMinutes,
      travel: travelMinutes,
      client: clientMinutes,
      break: breakMinutes,
      idle: idleMinutes,
      unknown: unknownMinutes
    };

    // First login and last logout of the day (someone may log out for lunch and in again)
    const last = sessions[sessions.length - 1];
    const ended = Boolean(last) && last.status !== 'ACTIVE';
    return {
      sessionId: last ? last._id : null,
      loginTime: sessions[0] ? sessions[0].loginTime : null,
      logoutTime: ended ? last.logoutTime : null,
      totalWorkingMinutes,
      distanceTravelledKm: totalKm,
      numberOfStops: stops.length,
      breakdownMinutes,
      stopCategoriesCount,
      isComplete: ended,
    };
  }

  /**
   * Work the day out again and save it, on the DailySummary and on the shift itself.
   */
  async generateOrUpdateSummary({ userId, dateString, sessionId }) {
    if (!userId || !dateString) return null;
    const day = await this.compute({ userId, dateString });
    const b = day.breakdownMinutes;
    const shift = sessionId || day.sessionId;
    if (shift) {
      // Only the figures: the shift itself may be changing at this moment.
      await WorkdaySession.updateOne({ _id: shift }, {
        $set: {
          metrics: {
            totalWorkingMinutes: day.totalWorkingMinutes,
            distanceTravelledKm: day.distanceTravelledKm,
            numberOfStops: day.numberOfStops,
            officeMinutes: b.office,
            travelMinutes: b.travel,
            clientMinutes: b.client,
            breakMinutes: b.break,
            idleMinutes: b.idle,
            unknownMinutes: b.unknown,
          },
        },
      });
    }
    return await DailySummary.findOneAndUpdate({ userId, dateString }, { $set: day }, { upsert: true, returnDocument: 'after' });
  }

  /**
   * A saved day ready to show. Days saved before shifts were closed properly can hold more hours
   * than anyone works in a day; those are worked out again for the screen, and the record is left as it is.
   */
  async fair(saved) {
    if (!saved || (saved.totalWorkingMinutes || 0) <= 16 * 60) return saved;
    const day = await this.compute({ userId: saved.userId?._id || saved.userId, dateString: saved.dateString });
    return { ...saved, ...day };
  }
}

module.exports = new WorkdaySummaryService();
