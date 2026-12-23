const mongoose = require('mongoose');
const { approvalFields } = require('../../vendors/approval');

const vehicleSchema = new mongoose.Schema({
  vehicleNumber: { type: String, required: true, unique: true },
  vehicleType: { type: String },
  ownership: { type: String, enum: ['Own', 'Vendor'], default: 'Own' },
  vendor: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
  driverName: { type: String },
  driverMobile: { type: String },
  capacity: { type: String },
  ratePerDay: { type: Number, default: 0 },
  notes: { type: String },
  ...approvalFields,
  status: {
    type: String,
    enum: ['Available', 'In Transit', 'Maintenance', 'Unavailable'],
    default: 'Available'
  },
  assignedService: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('Vehicle', vehicleSchema);
