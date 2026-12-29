const mongoose = require('mongoose');

const hrDocumentSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    candidate: { type: mongoose.Schema.Types.ObjectId, ref: 'Candidate' }, // for offer letters
    documentType: {
      type: String,
      enum: [
        'OFFER_LETTER',
        'APPOINTMENT_LETTER',
        'EXPERIENCE_LETTER',
        'RELIEVING_LETTER',
        'HIKE_LETTER',
        'SALARY_CERTIFICATE',
        'PROMOTION_LETTER',
        'TRANSFER_LETTER',
        'WARNING_LETTER',
      ],
      required: true,
    },
    refNo: { type: String, unique: true, sparse: true }, // GMS/HR/2026/0001
    salaryRecord: { type: mongoose.Schema.Types.ObjectId, ref: 'SalaryRecord' }, // the approved raise a hike letter is about
    fileUrl: { type: String }, // S3 or local path if saved
    // The letter exactly as it was made: it never changes when the person's record changes later.
    contentData: { type: mongoose.Schema.Types.Mixed },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelNote: { type: String },
    sentViaEmail: { type: Boolean, default: false },
  },
  { timestamps: true }
);
hrDocumentSchema.index({ employee: 1, documentType: 1 });

module.exports = mongoose.model('HRDocument', hrDocumentSchema);
