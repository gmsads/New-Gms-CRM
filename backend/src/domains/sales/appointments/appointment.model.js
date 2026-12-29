const mongoose = require('mongoose');

const appointmentSchema = new mongoose.Schema({
  prospect: { type: mongoose.Schema.Types.ObjectId, ref: 'Prospect', required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // Sales Exec
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Field/Sales Exec
  handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // hears how it went, when the person who booked it has left or is away
  firstOwner: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // had it before a handover; see utils/meetingOwner
  handedAt: { type: Date },                                          // start of the day it was handed over
  managerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Supervising Manager
  
  // Auto-populated for denormalization/quick access
  businessName: { type: String },
  contactPerson: { type: String },
  phone: { type: String },

  date: { type: Date, required: true },
  time: { type: String, required: true }, // e.g., "10:30 AM"
  meetingType: { 
    type: String, 
    enum: ['Office Meeting', 'Site Visit', 'Online Meeting', 'Client Visit'], 
    default: 'Office Meeting' 
  },
  venue: { type: String, required: true },
  priority: { 
    type: String, 
    enum: ['High', 'Medium', 'Low'], 
    default: 'Medium' 
  },

  status: { 
    type: String, 
    enum: [
      'PENDING', 'SCHEDULED', 'RESCHEDULED', 'IN_PROGRESS', 
      'FOLLOWUP_REQUIRED', 'CLIENT_NOT_AVAILABLE', 'CANCELLED', 
      'SALE_CONFIRMED', 'LOST'
    ], 
    default: 'PENDING' 
  },
  
  remark: { type: String },
  executiveRemark: { type: String },
  assigneeRemark: { type: String },
  nextFollowUpDate: { type: Date },

  assignedAt: { type: Date },

  // Enterprise Workflow Enhancements
  cancellationRemark: { type: String },
  closingRemark: { type: String },
  linkedOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  // Who marked it Sale confirmed (empty when the system closed it after an order).
  closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  closedAt: { type: Date },
  // Set when the order came in after the field executive met the client: they share the sale.
  fieldCredited: { type: Boolean, default: false },
  
  gpsLocation: {
    latitude: { type: Number },
    longitude: { type: Number },
    accuracy: { type: Number },
    timestamp: { type: Date }
  },
  
  photos: [{
    fileUrl: { type: String, required: true },
    fileName: { type: String },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    uploadTime: { type: Date, default: Date.now }
  }],

  // Escalation System
  isOverdue: { type: Boolean, default: false },
  escalationLevel: { type: Number, default: 0 }, // 0: None, 1: Manager, 2: Admin
  lastEscalatedAt: { type: Date },

}, { timestamps: true, optimisticConcurrency: true });

const softDeletePlugin = require('../../../utils/softDelete.plugin');
appointmentSchema.plugin(softDeletePlugin);

module.exports = mongoose.models.Appointment || mongoose.model('Appointment', appointmentSchema);
