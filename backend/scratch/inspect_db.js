const mongoose = require('mongoose');
const Order = require('../src/domains/orders/order.model');
const User = require('../src/domains/users/user.model');

async function inspect() {
  const MONGO_URI = process.env.MONGO_URI; // was a hard-coded Atlas URI with credentials (removed in security audit)
  await mongoose.connect(MONGO_URI);
  console.log('Connected to Atlas DB');

  try {
    const order = await Order.findOne({ orderNumber: 'ORD-2026-0001' })
      .populate('designAssignedTo', 'name email role')
      .populate('salesExec', 'name email')
      .populate('operationsManager', 'name email');
    console.log(JSON.stringify(order, null, 2));
  } catch (err) {
    console.error(err);
  } finally {
    await mongoose.disconnect();
  }
}

inspect();
