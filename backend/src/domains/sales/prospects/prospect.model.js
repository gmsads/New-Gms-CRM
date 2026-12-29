const mongoose = require('mongoose');

const prospectSchema = new mongoose.Schema(
  {
    // Basic Info
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true, trim: true },
    email: { type: String, trim: true },
    company: { type: String, trim: true },

    // Source tracking
    source: {
      type: String,
      enum: ['India mart', 'Just dial', 'TradeIndia', 'Sulekha', 'Google ads', 'Referral', 'Website', 'Meta (Facebook/Instagram)', 'Walk-in', 'Field visit', 'Other'],
      default: 'Other',
    },

    // Sales pipeline stage
    stage: {
      type: String,
      enum: ['Lead', 'Prospect', 'Follow-up', 'Appointment', 'Proposal', 'Negotiation', 'Won', 'Lost'],
      default: 'Lead',
    },

    // Priority / temperature
    priority: { type: String, enum: ['Hot', 'Warm', 'Cold', 'Expected in next month'], default: 'Cold' },

    // Status / Lifecycle
    status: {
      type: String,
      enum: ['In-progress', 'Canceled', 'Sale Confirmed', 'Order Confirmed', 'Active', 'Pending', 'Completed'],
      default: 'In-progress'
    },
    cancelReason: { type: String },

    // Client/Prospect Type (drives quotation pricing)
    clientType: { 
      type: String, 
      default: 'Retail' 
    },

    // Requirements gathered during call
    requirement: {
      service: { type: String },
      services: { type: [String], default: undefined }, // the same products one by one (a name may hold a comma)
      type: { type: String, enum: ['Boards', 'Banners', 'Digital Marketing', 'Hoarding', 'Standees', 'Brochures', 'Social Media', 'Video Ads', 'Other'], default: 'Other' },
      quantity: { type: Number },
      location: { type: String },
      timeline: { type: String },
      budget: { type: String },
      hasDesign: { type: Boolean, default: false },
      notes: { type: String },
    },

    // Interaction metadata
    lastInteraction: { type: Date },
    lastInteractionNote: { type: String },
    interactions: [{
      type: { type: String, default: 'Other' },
      date: { type: Date, default: Date.now },
      notes: { type: String }
    }],
    nextFollowUpDate: { type: Date },
    nextAction: {
      type: String,
      enum: ['Call Back', 'Send Brochure', 'Send Quotation', 'Schedule Meeting', 'Follow Up', 'None'],
      default: 'Call Back',
    },

    // Assignment
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    // WhatsApp actions sent
    whatsappActions: [{
      action: { type: String, enum: ['Brochure', 'Quotation', 'Appointment', 'OrderConfirmation', 'Verification'] },
      sentAt: { type: Date, default: Date.now },
    }],

    // WhatsApp opt-in (required before automatic WhatsApp messages are sent)
    whatsappOptIn: { type: Boolean, default: false },
    whatsappOptInAt: { type: Date },
    whatsappOptInSource: { type: String, trim: true }, // e.g. 'Order form', 'Verbal on call', 'WhatsApp reply'

    // Linked objects
    relatedClient: { type: mongoose.Schema.Types.ObjectId, ref: 'Client' },
    linkedOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    tags: [{ type: String }],
    probability: { type: Number, min: 0, max: 100, default: 30 }, // % chance of conversion

    // Enterprise Workflow Additions
    alternateMobile: { type: String, trim: true },
    address: { type: String },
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
    shippingSameAsBilling: { type: Boolean, default: true },
    panNumber: { type: String, trim: true },
    birthDate: { type: Date },
    anniversaryDate: { type: Date },
    
    geoLocation: {
      lat: { type: Number },
      lng: { type: Number }
    },
    createdDate: { type: Date, default: Date.now },
    estimatedBudget: { type: Number },
    currentStatus: { type: String },
    remarks: { type: String },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    
    // Status tracking flags
    brochureSent: { type: Boolean, default: false },
    quotationSent: { type: Boolean, default: false },
    appointmentCreated: { type: Boolean, default: false },

    gstNumber: { type: String, trim: true },
    convertedToOrder: { type: Boolean, default: false },
    convertedDate: { type: Date },

    // Set by a work handover only, so reports keep past credit with the person who earned it.
    firstOwner: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // had it before it was first handed over
    wonBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }       // had it when it was won
  },
  { timestamps: true, optimisticConcurrency: true }
);

prospectSchema.pre('save', function () {
  if (this.isModified('whatsappOptIn')) {
    this.whatsappOptInAt = this.whatsappOptIn ? (this.whatsappOptInAt || new Date()) : undefined;
  }
});

const softDeletePlugin = require('../../../utils/softDelete.plugin');
prospectSchema.plugin(softDeletePlugin);

prospectSchema.index({ assignedTo: 1, stage: 1 });
prospectSchema.index({ assignedTo: 1, createdDate: -1 });
prospectSchema.index({ client: 1 });
prospectSchema.index({ isDeleted: 1 });

// Text index for search optimization
prospectSchema.index({ name: 'text', company: 'text', email: 'text', phone: 'text' });

module.exports = mongoose.models.Prospect || mongoose.model('Prospect', prospectSchema);
