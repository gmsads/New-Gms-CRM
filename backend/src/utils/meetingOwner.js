/**
 * Whose meeting it was, for reports. A meeting whose day had already passed when the work was
 * handed over stays with the person who had it then; every other meeting is with its owner now.
 */
const field = { $cond: [{ $and: [{ $ifNull: ['$firstOwner', false] }, { $lt: ['$date', '$handedAt'] }] }, '$firstOwner', { $ifNull: ['$assignedTo', '$createdBy'] }] };
const ownerOf = (a) => (a.firstOwner && a.date < a.handedAt ? a.firstOwner : a.assignedTo || a.createdBy);

module.exports = { field, ownerOf };
