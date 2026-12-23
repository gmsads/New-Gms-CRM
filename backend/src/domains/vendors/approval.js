/**
 * Approval for vendors and vehicles added by the service team.
 *
 * The service team adds them from the field; a branch head, COO, CEO, MD or Admin
 * approves. Until then they can't be booked on a job or paid. Records made before this existed have
 * no approvalStatus and count as approved.
 */
const mongoose = require('mongoose');

// CEO and MD become ADMIN in protect(), so they are covered by ADMIN here.
const APPROVER_ROLES = ['ADMIN', 'MD_CEO', 'COO', 'BRANCH_HEAD'];
const REQUESTER_ROLES = ['SERVICE_MANAGER', 'SERVICE_EXEC'];
const WAITING_OR_REJECTED = ['Pending', 'Rejected'];

// Spread into any query that should only see approved records
const APPROVED_ONLY = { $nor: [{ approvalStatus: { $in: WAITING_OR_REJECTED } }] };

const user = { type: mongoose.Schema.Types.ObjectId, ref: 'User' };
const approvalFields = {
  approvalStatus: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Approved' },
  submittedAt: { type: Date },
  decidedBy: user,
  decidedAt: { type: Date },
  decisionNote: { type: String },
};
// Never writable through a normal create or edit
const APPROVAL_KEYS = Object.keys(approvalFields);

module.exports = { APPROVER_ROLES, REQUESTER_ROLES, APPROVED_ONLY, approvalFields, APPROVAL_KEYS };
