const mongoose = require('mongoose');

const person = { type: mongoose.Schema.Types.ObjectId, ref: 'User' };

/**
 * One person leaving the company.
 *   NOTICE     resigned, still working until the last day
 *   LEFT       sign-in is off; assets, money or letters may still be open
 *   CLOSED     everything is settled
 *   WITHDRAWN  they stayed
 * Older rows use other names; `statusOf` reads them.
 */
const exitProcessSchema = new mongoose.Schema(
  {
    employee: { ...person, required: true, unique: true },
    resignationDate: { type: Date, required: true },
    proposedLastDay: { type: Date }, // the last working day
    exitType: { type: String, enum: ['RESIGNED', 'TERMINATED', 'RETIRED', 'CONTRACT_ENDED'], default: 'RESIGNED' },
    reason: { type: String },
    status: {
      type: String,
      enum: ['NOTICE', 'LEFT', 'CLOSED', 'WITHDRAWN', 'SUBMITTED', 'MANAGER_REVIEWED', 'HR_APPROVED', 'EXIT_INTERVIEW_COMPLETED', 'SETTLED'],
      default: 'NOTICE',
    },
    exitInterviewNotes: { type: String },
    startedBy: person,
    startedAt: { type: Date },
    leftAt: { type: Date },
    closedAt: { type: Date },
    closedBy: person,
    closeNote: { type: String }, // why it was closed with something still open
    remindedOn: { type: String }, // the day HR was last reminded
    history: { type: [mongoose.Schema.Types.Mixed], default: [] }, // earlier exits of someone who came back
  },
  { timestamps: true }
);

const OLD = { SUBMITTED: 'NOTICE', MANAGER_REVIEWED: 'NOTICE', HR_APPROVED: 'NOTICE', EXIT_INTERVIEW_COMPLETED: 'NOTICE', SETTLED: 'CLOSED' };
exitProcessSchema.statics.statusOf = (s) => OLD[s] || s;
exitProcessSchema.statics.DONE = ['SETTLED', 'CLOSED', 'WITHDRAWN'];

module.exports = mongoose.model('ExitProcess', exitProcessSchema);
