const mongoose = require('mongoose');

// ─── Line Item ────────────────────────────────────────────────────────────────
const lineItemSchema = new mongoose.Schema({
  productId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  description: { type: String, required: true },
  isCustom:    { type: Boolean },                                // "Customization Required" on the order form
  customization: { type: String },
  quantity:    { type: Number, required: true, min: 1 },
  unit:        { type: String, default: 'pcs' },
  unitPrice:   { type: Number, required: true, min: 0 },
  discount:    { type: Number, default: 0, min: 0, max: 100 }, // %
  gstRate:     { type: Number, default: 18, min: 0 },           // %
  amount:      { type: Number },                                 // computed
  deliveryDate:{ type: Date },                                   // line item level fallback
  installedQuantity: { type: Number, default: 0 },
  remainingQuantity: { type: Number, default: function() { return this.quantity; } },
  // Legacy fields (deprecated)
  designerStatus: { type: String },
  designFileUrl: { type: String },

  // New Service-Level Designer Workflow
  designerWorkflow: {
    workflowType: { 
      type: String, 
      enum: ['DESIGN_CREATED', 'CLIENT_UPLOADED'],
      default: 'DESIGN_CREATED'
    },
    currentStatus: { 
      type: String,
      default: 'Assigned'
    },
    statusHistory: [{
      status: String,
      changedAt: { type: Date, default: Date.now },
      changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      note: String
    }],
    assignedDesigners: [{
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      assignedAt: { type: Date, default: Date.now },
      role: { type: String, default: 'PRIMARY' }
    }],
    startedAt: Date,
    completedAt: Date,
    approvalUploadedAt: Date,
    revisionCount: { type: Number, default: 0 },
    waitingClientSince: Date,
    priority: { type: String, enum: ['Low', 'Normal', 'High', 'Urgent'], default: 'Normal' },
    deadline: Date,
    requirements: String,
    // How big the design is, and the time it should take (minutes). Set by a manager.
    size: { type: String, enum: ['Simple', 'Medium', 'Complex'] },
    estimateMinutes: Number,
    // How the current designer got the job: Auto, Manager, Transfer, Self (started an unassigned job).
    assignedHow: String,
    // Short notes on the job: delays, client issues, anything the team should know. Newest last.
    remarks: [{
      tag: { type: String, enum: ['Delay', 'Client issue', 'Waiting for info', 'Note'], default: 'Note' },
      text: { type: String, maxlength: 300 },
      by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      byName: String,
      at: { type: Date, default: Date.now }
    }]
  },

  serviceFiles: [{
    type: { 
      type: String, 
      enum: ['DEMO', 'FINAL', 'SOURCE', 'APPROVAL_PROOF', 'CLIENT_REFERENCE', 'CLIENT_UPLOAD'] 
    },
    fileUrl: String,
    fileName: String, // the name the file had on the designer's computer
    fileSize: Number, // bytes
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    uploadedAt: { type: Date, default: Date.now },
    version: { type: Number, default: 1 },
    notes: String
  }],
  // New Service-Level Production Workflow
  productionWorkflow: {
    status: {
      type: String,
      enum: [
        'Pending Production',
        'Scheduled',
        'Printing Started',
        'Printing',
        'Fabrication In Progress',
        'Production In Progress',
        'QC Pending',
        'Pending QC',
        'QC Check',
        'Rework In Progress',
        'Production Completed',
        'Completed',
        'Issues/Delayed',
        'Ready For Service'
      ],
      default: 'Pending Production'
    },
    productionManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    productionExecutiveId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    assignedMachine: { type: String },
    estimatedCompletion: { type: Date },
    startedAt: { type: Date },
    actualCompletion: { type: Date },
    qcCompletedAt: { type: Date },

    producedQuantity: { type: Number, default: 0 },
    damagedQuantity: { type: Number, default: 0 },

    qcStatus: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
    qcRemarks: { type: String },

    reworkRequired: { type: Boolean, default: false },
    reworkCount: { type: Number, default: 0 },
    reworkHistory: [{
      reason: String,
      requestedAt: { type: Date, default: Date.now },
      requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
    }],

    isDelayed: { type: Boolean, default: false },
    delayedAt: { type: Date },
    delayReason: {
      type: String,
      enum: ['Busy Schedule', 'Machine Failure', 'Labour Issue', 'Material Shortage', 'Vendor Delay', 'Client Delay', 'Design Change', 'Other']
    },
    delayNote: { type: String, maxlength: 300 },
    delayedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    handoverStatus: {
      type: String,
      enum: ['Pending', 'Ready For Service', 'Handed Over'],
      default: 'Pending'
    },

    proofs: [{
      url: String,
      type: { type: String },
      uploadedAt: { type: Date, default: Date.now },
      uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
    }],
    issues: [{
      description: String,
      type: { type: String },
      reportedAt: { type: Date, default: Date.now },
      reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      resolved: { type: Boolean, default: false }
    }],
    auditLogs: [{
      action: String,
      previousStatus: String,
      newStatus: String,
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      role: String,
      remarks: String,
      timestamp: { type: Date, default: Date.now }
    }]
  },

  // New Service-Level Field Operations Workflow
  serviceWorkflow: {
    status: {
      type: String,
      enum: [
        'Pending Service',
        'Scheduled',
        'Labour Assigned',
        'Vendor Assigned',
        'In Transit',
        'Installation Started',
        'Installation In Progress',
        'Installation Completed',
        'Client Confirmation Pending',
        'Service Completed'
      ],
      default: 'Pending Service'
    },
    serviceManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    serviceExecutiveId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
    labourIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Labour' }],
    vehicleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle' },
    
    scheduleDate: { type: Date },
    startedAt: { type: Date },
    completedAt: { type: Date },
    siteAddress: { type: String, maxlength: 300 },
    scheduleNote: { type: String, maxlength: 300 },

    // Running late: a flag on any stage, with every delay kept for the reports.
    isDelayed: { type: Boolean, default: false },
    delayReason: { type: String },
    delayNote: { type: String, maxlength: 300 },
    delayedAt: { type: Date },
    delays: [{
      reason: String,
      note: String,
      at: { type: Date, default: Date.now },
      by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      clearedAt: Date
    }],

    // Who at the client accepted the finished work.
    clientConfirmation: {
      name: String,
      note: String,
      at: Date,
      by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
    },

    proofs: [{
      type: { type: String, enum: ['BEFORE', 'DURING', 'AFTER', 'SIGNATURE'] },
      url: String,
      uploadedAt: { type: Date, default: Date.now },
      uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
    }],
    
    auditLogs: [{
      action: String,
      previousStatus: String,
      newStatus: String,
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      role: String,
      remarks: String,
      timestamp: { type: Date, default: Date.now }
    }]
  },

  operationStatus: {
    type: String,
    enum: ['operation update pending', 'reached to operation', 'work-in progress', 'completed'],
    default: 'operation update pending'
  },
  operationFileUrl: { type: String },
  serviceStatus: {
    type: String,
    enum: ['service update pending', 'reached to service', 'work-in progress', 'completed', 'payment pending'],
    default: 'service update pending'
  },
  serviceFileUrl: { type: String }
}, { _id: true });


// ─── Payment Record (embedded) ────────────────────────────────────────────────
const paymentRecordSchema = new mongoose.Schema({
  amount:       { type: Number, required: true },
  method:       { type: String, enum: ['Cash', 'UPI', 'PhonePe', 'GPay', 'Bank Transfer', 'Cheque', 'Razorpay', 'Other'], required: true },
  chequeNumber: { type: String },
  notes:        { type: String },
  proofUrl:     { type: String },          // uploaded screenshot/receipt
  receivedAt:   { type: Date, default: Date.now },
  receivedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  verifiedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  verifiedAt:   { type: Date },
  paymentId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
  status:       { type: String, enum: ['Pending', 'Verified', 'Rejected'], default: 'Pending' },
  rejectionNote:{ type: String },
}, { _id: true, timestamps: true });

// ─── Order Schema ─────────────────────────────────────────────────────────────
const orderSchema = new mongoose.Schema({
  // ── Identity
  orderNumber: { type: String, unique: true }, // ORD-2026-0001

  // ── Linked Records
  prospect:    { type: mongoose.Schema.Types.ObjectId, ref: 'Prospect' },
  client:      { type: mongoose.Schema.Types.ObjectId, ref: 'Client' },
  quotation:   { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation' },

  // ── Client snapshot (denormalized for history)
  clientSnapshot: {
    name:    String,
    phone:   String,
    company: String,
    email:   String,
    alternateMobile: String,
    address: String,
    billingAddress: {
      line1: String,
      line2: String,
      landmark: String,
      area: String,
      district: String,
      city: String,
      state: String,
      pincode: String,
      country: { type: String, default: 'India' }
    },
    shippingAddress: {
      line1: String,
      line2: String,
      landmark: String,
      area: String,
      district: String,
      city: String,
      state: String,
      pincode: String,
      country: { type: String, default: 'India' }
    },
    gstin: String,
    panNumber: String,
    birthDate: Date,
    anniversaryDate: Date,
    state: String,
    placeOfSupply: String,
    pincode: String
  },

  orderDate: { type: Date }, // typed on the form; reports go by createdAt, the day it was entered
  orderType: { type: String }, // retail, renewal, agent, etc.

  // ── Purchase Order
  isPO: { type: Boolean, default: false },
  poNumber: { type: String, default: null },
  poDate: { type: Date, default: null },
  poDocument: { type: String, default: null },

  // ── Line Items & Financials
  lineItems:     [lineItemSchema],
  subtotal:      { type: Number, default: 0 },
  totalDiscount: { type: Number, default: 0 },
  totalGST:      { type: Number, default: 0 },
  grandTotal:    { type: Number, default: 0 },

  // ── Payment tracking
  totalPaid:     { type: Number, default: 0 },
  balanceDue:    { type: Number, default: 0 },
  paymentRecords:[paymentRecordSchema],

  // ── Settlement: money the client will not pay, given up by Accounts or Admin.
  // It is never money received, so it stays out of totalPaid and paymentRecords.
  settledAmount: { type: Number, default: 0 }, // worked out on save from the rows below
  settlements: [{
    amount: { type: Number, required: true },
    reason: { type: String, required: true, maxlength: 500 },
    fault: { type: String, enum: ['OURS', 'CLIENT', 'BOTH'] }, // whose fault the loss was; older rows have none
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: String,
    byRole: String,
    at: { type: Date, default: Date.now },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // set when it was above the asker's limit
    approvedByName: String,
    undoneAt: Date,
    undoneBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    undoneByName: String,
    undoneReason: { type: String, maxlength: 500 },
  }],
  // Settlements above the asker's limit. The balance stays pending until CEO, MD or Admin approves.
  settleRequests: [{
    amount: { type: Number, required: true },
    reason: { type: String, required: true, maxlength: 500 },
    fault: { type: String, enum: ['OURS', 'CLIENT', 'BOTH'], required: true },
    status: { type: String, enum: ['Waiting', 'Approved', 'Rejected', 'Cancelled'], default: 'Waiting' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: String,
    byRole: String,
    at: { type: Date, default: Date.now },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedByName: String,
    decidedAt: Date,
    note: { type: String, maxlength: 500 },
  }],
  // The client has old dues or an earlier settlement, so this order needs a yes (see clientRisk.service).
  clientHold: {
    type: new mongoose.Schema({
      status: { type: String, enum: ['Waiting', 'Approved', 'Rejected'] },
      amount: Number, // overdue + settled, compared with the approver's limit
      overdue: Number,
      settled: Number,
      ours: Number, // the settled part that was our fault
      orderValue: Number,
      phones: [String], // the numbers that were checked: typing another one later does not lose the record
      gsts: [String],
      askedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      askedByName: String,
      askedAt: Date,
      decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      decidedByName: String,
      decidedAt: Date,
      note: { type: String, maxlength: 500 },
    }, { _id: false }),
    default: undefined,
  },

  paymentStatus: {
    type: String,
    enum: ['Unpaid', 'Partial', 'Paid', 'Settled', 'Refunded'],
    default: 'Unpaid',
  },

  // ── Advance enforcement
  advanceRequired:    { type: Number, default: 0 }, // calculated (50% of grand total)
  advancePaid:        { type: Number, default: 0 },
  advanceApproved:    { type: Boolean, default: false }, // admin override for low advance
  advanceApprovedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

  // ── Order status (pipeline)
  status: {
    type: String,
    enum: [
      'Draft',           // being filled by sales exec
      'Pending_Approval',// advance < 50%, waiting admin
      'Confirmed',       // order locked, advance ok
      'Design_Pending',  // design required, not started
      'Design_InProgress',
      'Design_Review',   // demo shared with client
      'Design_Approved', // client approved design
      'In_Production',   // ops executing
      'Ready_To_Deliver',
      'Delivered',
      'Completed',       // payment full + client review done
      'Cancelled',
    ],
    default: 'Draft',
  },

  // ── Design workflow
  designRequired: { type: Boolean, default: false },
  designStatus: {
    type: String,
    enum: ['Not_Required', 'Pending', 'In_Progress', 'Demo_Shared', 'Approved', 'Completed'],
    default: 'Not_Required',
  },
  designFileUrl:    { type: String },   // client-provided design
  designRequestedAt:{ type: Date },
  designAssignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  designApprovedAt: { type: Date },
  designNotes:      { type: String },
  
  // ── Verification
  verificationStatus: {
    type: String,
    enum: ['None', 'Pending', 'Verified'],
    default: 'None',
  },
  verifiedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  verifiedByName: { type: String },
  verifiedByRole: { type: String },
  verifiedAt:     { type: Date },

  // ── Delivery
  deliveryDate:     { type: Date }, // Master commitment date
  deliveryTimeline: { type: String },
  deliveryAddress:  { type: String },
  deliveredAt:      { type: Date },
  deliveryProofUrl: { type: String },

  // ── Staff assignment
  salesExec:     { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // Looks after the order now, when the seller has left or is away. The sale still counts for salesExec.
  handledBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  salesManager:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // Field executive who closed the meeting that led to this order. They share the
  // sales credit: fieldShare of the value counts to them, the rest to salesExec.
  fieldExec:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  fieldShare:       { type: Number, default: 0, min: 0, max: 1 },
  fieldAppointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
  operationsManager: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  serviceManager: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  operationsExec:{ type: mongoose.Schema.Types.ObjectId, ref: 'User' },

  // ── WhatsApp notifications sent
  notificationsSent: [{
    type:   { type: String, enum: ['OrderConfirmation', 'DesignUpdate', 'PaymentReceipt', 'DeliveryUpdate'] },
    sentAt: { type: Date, default: Date.now },
    sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  }],

  // ── Client feedback
  clientReview:  { type: String },
  clientRating:  { type: Number, min: 1, max: 5 },
  reviewedAt:    { type: Date },

  // ── Activity timeline (immutable event log)
  timeline: [{
    event:     { type: String, required: true },
    detail:    { type: String },
    by:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byRole:    { type: String },
    at:        { type: Date, default: Date.now },
  }],

  notes:      { type: String },
  cancelledAt:{ type: Date },
  cancelReason:{ type: String },

}, { timestamps: true, optimisticConcurrency: true });

const softDeletePlugin = require('../../utils/softDelete.plugin');
orderSchema.plugin(softDeletePlugin);

// ─── Indexes ──────────────────────────────────────────────────────────────────
orderSchema.index({ salesExec: 1, status: 1 });
orderSchema.index({ handledBy: 1 }, { sparse: true });
orderSchema.index({ 'clientSnapshot.phone': 1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ 'clientHold.status': 1 }, { sparse: true });
orderSchema.index({ 'settleRequests.status': 1 }, { sparse: true });

// ─── Pre-save logic ────────────────────────────────────────────────────────────
orderSchema.pre('save', async function () {
  // Whatever tried to move it, a held order does not start before someone approves the client.
  if (['Waiting', 'Rejected'].includes(this.clientHold?.status) && !['Draft', 'Pending_Approval', 'Cancelled'].includes(this.status)) {
    throw Object.assign(new Error('This order is waiting for client approval, because the client has old dues.'), { statusCode: 409, status: 409 });
  }

  // Compute line item amounts
  let subtotal = 0, totalDiscount = 0, totalGST = 0;
  this.lineItems.forEach(item => {
    const base       = item.quantity * item.unitPrice;
    const disc       = base * (item.discount / 100);
    const afterDisc  = base - disc;
    const gst        = afterDisc * (item.gstRate / 100);
    item.amount      = afterDisc + gst;
    subtotal        += afterDisc;
    totalDiscount   += disc;
    totalGST        += gst;
  });

  this.subtotal      = parseFloat(subtotal.toFixed(2));
  this.totalDiscount = parseFloat(totalDiscount.toFixed(2));
  this.totalGST      = parseFloat(totalGST.toFixed(2));
  this.grandTotal    = parseFloat((subtotal + totalGST).toFixed(2));

  this.advanceRequired = parseFloat((this.grandTotal * 0.5).toFixed(2));

  // Recompute totals from payment records (only verified payments)
  const verified    = this.paymentRecords.filter(p => p.status === 'Verified');
  this.totalPaid    = verified.reduce((s, p) => s + p.amount, 0);
  
  // Advance paid should strictly be verified payments now, per user request
  this.advancePaid  = this.totalPaid; // Because all verified payments contribute to totalPaid
  
  // If the client pays after all, or the order value drops, the settled part shrinks by itself.
  const unpaid = Math.max(0, this.grandTotal - this.totalPaid);
  const givenUp = (this.settlements || []).filter(s => !s.undoneAt).reduce((s, x) => s + x.amount, 0);
  this.settledAmount = parseFloat(Math.min(givenUp, unpaid).toFixed(2));
  this.balanceDue   = parseFloat(Math.max(0, unpaid - this.settledAmount).toFixed(2));

  if (this.totalPaid >= this.grandTotal)        this.paymentStatus = 'Paid';
  else if (this.settledAmount > 0 && this.balanceDue === 0) this.paymentStatus = 'Settled';
  else if (this.totalPaid > 0)                  this.paymentStatus = 'Partial';
  else                                          this.paymentStatus = 'Unpaid';

  // Check if all service items are completed
  const allItemsCompleted = this.lineItems.length > 0 && this.lineItems.every(item => item.serviceWorkflow && item.serviceWorkflow.status === 'Service Completed');
  if (allItemsCompleted && this.status !== 'Completed') {
    this.status = 'Completed';
    this.addTimelineEvent('Order Completed', 'All service items completed automatically', null);
  }
});

// ─── Instance method: push timeline event ────────────────────────────────────
orderSchema.methods.addTimelineEvent = function (event, detail, user) {
  this.timeline.push({
    event,
    detail,
    by:     user?._id,
    byRole: user?.role,
    at:     new Date(),
  });
};

module.exports = mongoose.model('Order', orderSchema);
