const mongoose = require('mongoose');

const leadCallSchema = new mongoose.Schema(
  {
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead' },
    // Empty only for a client's call that nobody picked up.
    callerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    callerName: { type: String },
    
    calleePhone: { type: String, required: true },
    companyName: { type: String },
    
    provider: {
      type: String,
      enum: ['Exotel', 'Knowlarity', 'MyOperator', 'Ozonetel', 'Airtel IQ', 'Twilio', 'Android Companion', 'Mock Provider', 'Own phone'],
      default: 'Own phone'
    },
    providerCallId: { type: String },
    
    callStatus: {
      type: String,
      enum: [
        'Connected', 'Busy', 'Call Waiting', 'No Answer', 
        'Not Reachable', 'Switched Off', 'Wrong Number', 
        'Rejected', 'Failed', 'Missed', 'Voicemail',
        'Dialled',    // started, and the result is not known yet
        'Not Placed'  // our own phone was not answered, or the calling company refused: the client was not called
      ],
      default: 'Dialled'
    },
    
    durationSeconds: { type: Number, default: 0 },
    recordingUrl: { type: String, default: null },
    
    startTime: { type: Date, default: Date.now },
    endTime: { type: Date },
    
    remarks: { type: String, trim: true },
    
    // Disposition Checkboxes
    interested: { type: Boolean, default: false },
    needMeeting: { type: Boolean, default: false },
    needQuotation: { type: Boolean, default: false },
    convertedToProspect: { type: Boolean, default: false },

    // Enterprise Lifecycle & Metrics (Additive)
    ringStart: { type: Date },
    connectedTime: { type: Date },
    talkDuration: { type: Number, default: 0 },
    ringDuration: { type: Number, default: 0 },
    acwSeconds: { type: Number, default: 0 },
    direction: { type: String, enum: ['Inbound', 'Outbound'], default: 'Outbound' },
    device: { type: String, default: 'Web/Mobile App' },
    networkType: { type: String, default: '4G/WiFi' },
    callCost: { type: Number, default: 0 },
    providerConfirmed: { type: Boolean, default: false },
    businessDisposition: { type: String, trim: true },

    // Enterprise Additive Lifecycle Tracking & Recording Metadata
    callLifecycleStage: {
      type: String,
      enum: ['Idle', 'Initiated', 'Ringing', 'Connected', 'Busy', 'No Answer', 'Failed', 'Cancelled', 'Missed', 'Completed', 'Disposition Pending', 'Disposed'],
      default: 'Initiated'
    },
    stageTimestamps: {
      idleAt: { type: Date },
      initiatedAt: { type: Date, default: Date.now },
      ringingAt: { type: Date },
      connectedAt: { type: Date },
      busyAt: { type: Date },
      noAnswerAt: { type: Date },
      failedAt: { type: Date },
      cancelledAt: { type: Date },
      missedAt: { type: Date },
      completedAt: { type: Date },
      dispositionPendingAt: { type: Date },
      disposedAt: { type: Date }
    },
    callStartTime: { type: Date },
    callConnectTime: { type: Date },
    callEndTime: { type: Date },
    totalDuration: { type: Number, default: 0 },
    uploadTime: { type: Date },
    uploadStatus: {
      type: String,
      enum: ['PENDING', 'PROCESSING', 'SUCCESS', 'FAILED'],
      default: 'SUCCESS'
    },
    recordingSize: { type: Number, default: 0 },
    recordingFormat: { type: String, default: 'mp3' },
    storageProvider: { type: String, default: 'LOCAL' },
    checksum: { type: String },

    // See services/callRules.js for what timeSource means.
    timeSource: { type: String, enum: ['provider', 'phone', 'none'] },
    phone10: { type: String },
    // Own phone, nobody measured it: how long the CRM was out of sight. A guess, kept apart from durationSeconds.
    aboutSeconds: { type: Number },
    aboutEndTime: { type: Date },
    // The GMS Calls phone app proves which call it is reporting with this one-time code.
    phoneRef: { type: String, select: false },
    phoneReportedAt: { type: Date },
    contactName: { type: String },
    nameHidden: { type: Boolean, default: false }, // the caller may not see whose number this is
    prospectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Prospect' },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    note: { type: String, trim: true },
    problem: { type: String },
    leadStatusBefore: { type: String },

    live: { type: Boolean },          // going on now
    settledAt: { type: Date },        // the final result is known
    checkedAt: { type: Date },        // last time the calling company was asked about it

    // A client's call: who it rang, and whether a missed one was answered later.
    offeredTo: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: undefined },
    needsCallback: { type: Boolean },
    calledBackAt: { type: Date },
    calledBackBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    // The recording is copied from the calling company into our own private storage.
    recordingKey: { type: String },
    recordingExpected: { type: Boolean }, // recording was on when the call started
    recordingState: { type: String, enum: ['waiting', 'saved', 'gone'] },
    recordingSource: { type: String, select: false },
    recordingTries: { type: Number },
    recordingNextAt: { type: Date }
  },
  { timestamps: true }
);

leadCallSchema.index({ leadId: 1, createdAt: -1 });
leadCallSchema.index({ callerId: 1, createdAt: -1 });
leadCallSchema.index({ callStatus: 1 });
leadCallSchema.index({ callLifecycleStage: 1 });
leadCallSchema.index({ providerCallId: 1 });
leadCallSchema.index({ startTime: -1 });
leadCallSchema.index({ phoneRef: 1 }, { partialFilterExpression: { phoneRef: { $type: 'string' } } });
leadCallSchema.index({ phone10: 1, startTime: -1 });
leadCallSchema.index({ needsCallback: 1, startTime: -1 }, { partialFilterExpression: { needsCallback: true } });
leadCallSchema.index({ recordingNextAt: 1 }, { partialFilterExpression: { recordingState: 'waiting' } });
// One call at a time for each person, and one record for each call at Exotel.
leadCallSchema.index({ callerId: 1 }, { name: 'one_live_call', unique: true, partialFilterExpression: { live: true, direction: 'Outbound' } });
leadCallSchema.index({ provider: 1, providerCallId: 1 }, { name: 'one_exotel_call', unique: true, partialFilterExpression: { provider: 'Exotel', providerCallId: { $type: 'string' } } });

module.exports = mongoose.models.LeadCall || mongoose.model('LeadCall', leadCallSchema);
