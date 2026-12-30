const mongoose = require('mongoose');

const promotionSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    promotedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    
    previousRole: { type: String, required: true },
    newRole: { type: String, required: true },
    previousPosition: { type: String },
    newPosition: { type: String },
    // PROMOTION is a step up; ROLE_CHANGE is a move or a correction and gets no promotion letter.
    kind: { type: String, enum: ['PROMOTION', 'ROLE_CHANGE'], default: 'PROMOTION' },
    askedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reports: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // people who began reporting to them
    
    previousHierarchyLevel: { type: Number },
    newHierarchyLevel: { type: Number },
    
    previousReportingManager: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    newReportingManager: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    
    previousDepartment: { type: String },
    newDepartment: { type: String },

    previousTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },
    newTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },

    reason: { type: String, required: true },
    effectiveDate: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Promotion', promotionSchema);
