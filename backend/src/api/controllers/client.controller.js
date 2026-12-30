const mongoose = require('mongoose');
const Client = require('../../domains/sales/client.model');
const { clientScope } = require('../../domains/sales/clientAccess');
const { getAccessibleUserIds } = require('../../utils/team.helper');
const safeBody = require('../../utils/safeBody');
const { applyWhatsAppOptIn } = require('../../utils/whatsappOptIn.helper');

// One client, only if this person may see it. null for a bad id or someone else's client.
const ownClient = async (req) => (mongoose.isValidObjectId(req.params.id)
  ? { $and: [{ _id: req.params.id }, await clientScope(req.user)] }
  : null);
const notFound = (res) => res.status(404).json({ message: 'Client not found' });

// GET /api/clients
exports.getClients = async (req, res) => {
  try {
    const clients = await Client.find(await clientScope(req.user)).populate('assignedTo', 'name email').sort('-createdAt');
    res.json(clients);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/clients/:id
exports.getClient = async (req, res) => {
  try {
    const own = await ownClient(req);
    const client = own && await Client.findOne(own).populate('assignedTo', 'name email');
    if (!client) return notFound(res);
    res.json(client);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/clients
exports.createClient = async (req, res) => {
  try {
    // An executive's new client is their own; a manager may hand it to someone, otherwise it is theirs.
    const isExec = ['SALES_EXEC', 'SR_SALES_EXEC'].includes(req.user.role);
    const data = safeBody(req.body, { deny: isExec ? ['assignedTo', 'totalSpend'] : [] });
    if (!data.assignedTo && (await getAccessibleUserIds(req.user)) !== null) data.assignedTo = req.user._id;
    const client = await Client.create(applyWhatsAppOptIn(data));
    res.status(201).json(client);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// PUT /api/clients/:id
exports.updateClient = async (req, res) => {
  try {
    const own = await ownClient(req);
    const existing = own && await Client.findOne(own).select('assignedTo whatsappOptIn').lean();
    if (!existing) return notFound(res);
    const isExec = !['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER'].includes(req.user.role);
    if (isExec) {
      if (existing.assignedTo && String(existing.assignedTo) !== String(req.user._id)) {
        return res.status(403).json({ message: 'You can only update clients assigned to you.' });
      }
    }
    // totalSpend is derived from orders; execs also cannot reassign ownership.
    let changes = safeBody(req.body, { deny: isExec ? ['assignedTo', 'totalSpend'] : [] });
    if (Object.prototype.hasOwnProperty.call(changes, 'whatsappOptIn') || 'whatsappOptInAt' in changes || 'whatsappOptInSource' in changes) {
      changes = applyWhatsAppOptIn(changes, existing);
    }
    const client = await Client.findOneAndUpdate(own, changes, { new: true, runValidators: true });
    if (!client) return notFound(res);
    res.json(client);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// DELETE /api/clients/:id
exports.deleteClient = async (req, res) => {
  try {
    const own = await ownClient(req);
    const client = own && await Client.findOneAndDelete(own);
    if (!client) return notFound(res);
    res.json({ message: 'Client removed' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
