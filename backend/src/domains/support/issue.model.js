// A problem raised by an employee, routed to the manager or team that can fix it.
const mongoose = require('mongoose');

const ISSUE_STATUSES = ['Open', 'In progress', 'Resolved', 'Closed'];
const ISSUE_PRIORITIES = ['Low', 'Normal', 'Urgent'];

const replySchema = new mongoose.Schema({
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, trim: true, maxlength: 2000 },
  status: { type: String, enum: ISSUE_STATUSES }, // set when the reply also changed the status
  at: { type: Date, default: Date.now },
}, { _id: true });

const issueSchema = new mongoose.Schema({
  number: { type: String, index: true },
  raisedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  category: { type: String, required: true },
  subject: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, required: true, trim: true, maxlength: 4000 },
  priority: { type: String, enum: ISSUE_PRIORITIES, default: 'Normal' },
  status: { type: String, enum: ISSUE_STATUSES, default: 'Open', index: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  assignedRole: { type: String, index: true }, // everyone with this role can pick it up (HR, IT, ACCOUNTS, ADMIN)
  replies: [replySchema],
  resolvedAt: Date,
}, { timestamps: true });

issueSchema.index({ assignedTo: 1, status: 1, createdAt: -1 });

issueSchema.statics.STATUSES = ISSUE_STATUSES;
issueSchema.statics.PRIORITIES = ISSUE_PRIORITIES;

module.exports = mongoose.models.Issue || mongoose.model('Issue', issueSchema);
