/**
 * Order fields that only the server sets (through payment verification, approvals,
 * status transitions and assignment rules). Clients must never write them directly
 * when creating or editing an order: sending e.g. paymentRecords:[{status:'Verified'}]
 * used to mark an order paid without any payment being verified.
 */
module.exports = [
  // status and numbering
  'status', 'orderNumber', 'timeline', 'notificationsSent',
  // money (recomputed from line items and verified payments)
  'paymentRecords', 'totalPaid', 'advancePaid', 'balanceDue', 'paymentStatus', 'advanceRequired',
  'settledAmount', 'settlements', 'settleRequests', 'clientHold',
  'subtotal', 'totalDiscount', 'totalGST', 'grandTotal',
  // approvals and verification
  'advanceApproved', 'advanceApprovedBy',
  'verificationStatus', 'verifiedBy', 'verifiedByName', 'verifiedByRole', 'verifiedAt',
  // ownership, assignment and commission credit
  'salesExec', 'handledBy', 'salesManager', 'operationsManager', 'operationsExec', 'serviceManager', 'designAssignedTo',
  'fieldExec', 'fieldShare', 'fieldAppointment',
  // lifecycle stamps set by transitions
  'designApprovedAt', 'deliveredAt', 'deliveryProofUrl', 'cancelledAt', 'cancelReason',
  'clientReview', 'clientRating', 'reviewedAt',
];
