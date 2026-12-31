const mongoose = require('mongoose');

const quotationTemplateSchema = new mongoose.Schema({
  name: { type: String, required: true, default: 'Default Template' },
  isDefault: { type: Boolean, default: false },
  
  companyName: { type: String, required: true },
  logoUrl: { type: String },
  address: { type: String },
  gstNumber: { type: String },
  gstin: { type: String },
  panNumber: { type: String },
  regNumber: { type: String },
  contactEmail: { type: String },
  contactPhone: { type: String },
  email: { type: String },
  mobile: { type: String },
  alternateMobile: { type: String },
  website: { type: String },
  tagline: { type: String },
  city: { type: String },
  state: { type: String },
  country: { type: String, default: 'India' },
  pincode: { type: String },
  cin: { type: String },
  msme: { type: String },
  
  // Branding Extras
  sealUrl: { type: String },
  watermarkUrl: { type: String },
  footerLogoUrl: { type: String },
  // Pictures kept but switched off on quotations and invoices.
  hiddenImages: [{ type: String, enum: ['logoUrl', 'authorizedSignatureUrl', 'sealUrl', 'watermarkUrl'] }],
  
  bankDetails: {
    accountName: { type: String },
    bankName: { type: String },
    accountNumber: { type: String },
    ifscCode: { type: String },
    branch: { type: String },
  },
  
  // Phase 1: Multiple Bank Accounts Master
  bankAccounts: [{
    accountName: { type: String },
    bankName: { type: String },
    branch: { type: String },
    accountNumber: { type: String },
    ifsc: { type: String },
    upiId: { type: String },
    qrCodeUrl: { type: String },
    active: { type: Boolean, default: true },
    isDefault: { type: Boolean, default: false }
  }],
  
  qrCode: {
    enabled: { type: Boolean, default: false },
    upiId: { type: String },
    imageUrl: { type: String }, // uploaded scan-to-pay QR picture (optional)
  },
  defaultValidityDays: { type: Number, default: 15 },
  
  termsAndConditions: [{ type: String }],
  footerText: { type: String },
  footerNotes: { type: String },
  authorizedSignatureUrl: { type: String },

  // Quotation document design chosen by admin
  docStyle: { type: String, enum: ['classic', 'band', 'minimal'], default: 'classic' },
  accentColor: { type: String, default: '#1d4ed8', match: /^#[0-9a-fA-F]{6}$/ },
  // Company letterhead (from an uploaded PDF, Word file or image), printed behind the quotation
  letterhead: {
    enabled: { type: Boolean, default: false },
    imageUrl: { type: String },
    fileName: { type: String },
    fileType: { type: String, enum: ['pdf', 'docx', 'image'] },
    pages: { type: Number },
    topMm: { type: Number, min: 0, max: 150, default: 40 },
    bottomMm: { type: Number, min: 0, max: 120, default: 25 }
  },

  // Phase 1: Quotation Settings
  quotationSettings: {
    prefix: { type: String, default: 'QT-' },
    startNumber: { type: Number, default: 1000 },
    validityDays: { type: Number, default: 15 },
    termsAndConditions: { type: String },
    footerText: { type: String },
    defaultNotes: { type: String }
  },

  // Phase 1: Invoice Settings
  invoiceSettings: {
    prefix: { type: String, default: 'INV-' },
    startNumber: { type: Number, default: 1000 },
    termsAndConditions: { type: String },
    footerText: { type: String },
    defaultBankAccountId: { type: mongoose.Schema.Types.ObjectId }
  },

  // Phase 1: Generic Document Numbering
  documentNumbering: {
    quotation: {
      prefix: { type: String, default: 'QT-' },
      startNumber: { type: Number, default: 1000 }
    },
    invoice: {
      prefix: { type: String, default: 'INV-' },
      startNumber: { type: Number, default: 1000 }
    },
    order: {
      prefix: { type: String, default: 'ORD-' },
      startNumber: { type: Number, default: 1000 }
    },
    receipt: {
      prefix: { type: String, default: 'REC-' },
      startNumber: { type: Number, default: 1000 }
    },
    purchaseOrder: {
      prefix: { type: String, default: 'PO-' },
      startNumber: { type: Number, default: 1000 }
    },
    deliveryChallan: {
      prefix: { type: String, default: 'DC-' },
      startNumber: { type: Number, default: 1000 }
    }
  },

  // Phase 7: Tax & GST Settings
  taxSettings: {
    enableGst: { type: Boolean, default: true },
    defaultGstRate: { type: Number, default: 18 },
    hsnCode: { type: String },
    sacCode: { type: String },
    stateCode: { type: String },
    gstSlabs: [{
      rate: { type: Number },
      active: { type: Boolean, default: true },
      description: { type: String }
    }]
  },
  
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('QuotationTemplate', quotationTemplateSchema);
// Quotations do not keep their own copy of these: they always show the company's current pictures.
module.exports.PICTURE_FIELDS = ['logoUrl', 'authorizedSignatureUrl', 'sealUrl', 'watermarkUrl', 'hiddenImages'];
