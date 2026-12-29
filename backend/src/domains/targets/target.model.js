const mongoose = require('mongoose');
const { windowOf } = require('./targetDates');

const targetHistorySchema = new mongoose.Schema({
  action: { type: String, required: true }, // e.g., 'CREATED', 'UPDATED', 'PROGRESS_UPDATED'
  performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  timestamp: { type: Date, default: Date.now },
  notes: { type: String },
  previousValue: { type: mongoose.Schema.Types.Mixed },
  newValue: { type: mongoose.Schema.Types.Mixed }
}, { _id: false });

const targetSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
  },
  branch: {
    type: String, // Or ObjectId if branch is a ref
    required: true,
  },
  department: {
    type: String,
    required: true,
  },
  employee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  role: {
    type: String,
    required: true,
  },
  targetType: {
    type: String,
    enum: [
      'Revenue Target', 
      'Conversion Target', 
      'Collection Target', 
      'Calls Target', 
      'Appointments Target', 
      'Quotations Target', 
      'Client Visits Target', 
      'Team Performance Target', 
      'Follow-Up Target'
    ],
    required: true,
  },
  category: {
    type: String,
    enum: ['Activity', 'Performance', 'Strategic'],
    required: true,
  },
  difficultyLevel: {
    type: String,
    enum: ['Fresher', 'Junior', 'Mid-Level', 'Senior', 'Manager'],
    required: true,
  },
  period: {
    type: String,
    enum: ['Monthly', 'Quarterly', 'Yearly'],
    required: true,
  },
  startDate: {
    type: Date,
    required: true,
  },
  endDate: {
    type: Date,
    required: true,
  },
  targetValue: {
    type: Number,
    required: true,
    min: 0,
  },
  achievedValue: {
    type: Number,
    default: 0,
    min: 0,
  },
  weightage: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  notes: {
    type: String,
  },
  status: {
    type: String,
    enum: ['Pending', 'In Progress', 'Achieved', 'Overachieved', 'Missed', 'Expired'],
    default: 'Pending',
  },
  assignedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  history: [targetHistorySchema],
}, { timestamps: true });

// Virtual for progress percentage
targetSchema.virtual('progressPercent').get(function() {
  if (this.targetValue === 0) return 0;
  return Math.min(100, Math.round((this.achievedValue / this.targetValue) * 100));
});

// Virtual for achievement score
targetSchema.virtual('achievementScore').get(function() {
  if (this.targetValue === 0) return 0;
  const ratio = this.achievedValue / this.targetValue;
  return Number(((ratio * this.weightage)).toFixed(2));
});

// Ensure virtuals are included in JSON/Object conversions
targetSchema.set('toJSON', { virtuals: true });
targetSchema.set('toObject', { virtuals: true });

// The status always follows the figures and the dates, so raising a reached target or
// extending an ended one opens it again. The last day counts in full.
targetSchema.pre('save', function() {
  const reached = this.targetValue > 0 && this.achievedValue >= this.targetValue;
  if (reached) this.status = this.achievedValue > this.targetValue ? 'Overachieved' : 'Achieved';
  else if (this.endDate && windowOf(this).end <= new Date()) this.status = this.achievedValue > 0 ? 'Missed' : 'Expired';
  else this.status = this.achievedValue > 0 ? 'In Progress' : 'Pending';
});

module.exports = mongoose.model('Target', targetSchema);
