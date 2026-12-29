const mongoose = require('mongoose');

const quotationItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  name: { type: String, required: true },
  description: { type: String },
  quantity: { type: Number, default: 1 },
  unitCost: { type: Number, required: true },
  totalCost: { type: Number, required: true },
  isCustomPrice: { type: Boolean, default: false },
  originalPrice: { type: Number } // Store the system price if overridden
});

const quotationSchema = new mongoose.Schema({
  quotationId: { type: String, unique: true },
  prospect: { type: mongoose.Schema.Types.ObjectId, ref: 'Prospect', required: true },
  executive: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // follows it up now, when the maker has left or is away
  
  quotationDate: { type: Date }, // the date typed on the quotation
  // Client details changed on this quotation only. A detail not set here comes from the prospect.
  clientSnapshot: {
    company: { type: String, maxlength: 300 },
    name: { type: String, maxlength: 300 },
    contactPerson: { type: String, maxlength: 300 },
    address: { type: String, maxlength: 1000 },
    phone: { type: String, maxlength: 40 },
    gstin: { type: String, maxlength: 20 },
    panNumber: { type: String, maxlength: 20 }
  },

  items: [quotationItemSchema],
  
  subtotal: { type: Number, required: true },
  discount: {
    type: { type: String, enum: ['FLAT', 'PERCENT'], default: 'FLAT' },
    value: { type: Number, default: 0 },
    amount: { type: Number, default: 0 }
  },
  
  tax: {
    enabled: { type: Boolean, default: true },
    rate: { type: Number, default: 18 },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    amount: { type: Number, default: 0 }
  },
  
  additionalCharges: [{
    name: { type: String, required: true },
    amount: { type: Number, required: true }
  }],
  
  totalAmount: { type: Number, required: true },
  
  status: { 
    type: String, 
    enum: ['Draft', 'Sent', 'Viewed', 'Approved', 'Rejected', 'Converted to Order'],
    default: 'Draft'
  },
  
  requiresApproval: { type: Boolean, default: false },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  
  templateSnapshot: { type: mongoose.Schema.Types.Mixed }, // Store template state at time of creation
  
  validUntil: { type: Date },
  terms: { type: String },
  notes: { type: String },
  
  pdfUrl: { type: String },
  whatsappSentAt: { type: Date },
  
  convertedToOrder: { type: Boolean, default: false },
  convertedOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  convertedAt: { type: Date },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  sentAt: { type: Date },
  lastModifiedAt: { type: Date },
  activityLogs: [{
    action: { type: String },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    timestamp: { type: Date, default: Date.now },
    notes: { type: String }
  }]
}, { timestamps: true, optimisticConcurrency: true });

const softDeletePlugin = require('../../../utils/softDelete.plugin');
quotationSchema.plugin(softDeletePlugin);

module.exports = mongoose.model('Quotation', quotationSchema);
