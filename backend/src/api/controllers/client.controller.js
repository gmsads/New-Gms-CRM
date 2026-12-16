const Client = require('../../domains/sales/client.model');
const safeBody = require('../../utils/safeBody');
const { applyWhatsAppOptIn } = require('../../utils/whatsappOptIn.helper');

// GET /api/clients
exports.getClients = async (req, res) => {
  try {
    const clients = await Client.find().populate('assignedTo', 'name email').sort('-createdAt');
    res.json(clients);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/clients/:id
exports.getClient = async (req, res) => {
  try {
    const client = await Client.findById(req.params.id).populate('assignedTo', 'name email');
    if (!client) return res.status(404).json({ message: 'Client not found' });
    res.json(client);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/clients
exports.createClient = async (req, res) => {
  try {
    const client = await Client.create(applyWhatsAppOptIn(safeBody(req.body)));
    res.status(201).json(client);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// PUT /api/clients/:id
exports.updateClient = async (req, res) => {
  try {
    const isExec = !['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER'].includes(req.user.role);
    if (isExec) {
      // Sales execs could previously edit any client in the company.
      const existing = await Client.findById(req.params.id).select('assignedTo').lean();
      if (!existing) return res.status(404).json({ message: 'Client not found' });
      if (existing.assignedTo && String(existing.assignedTo) !== String(req.user._id)) {
        return res.status(403).json({ message: 'You can only update clients assigned to you.' });
      }
    }
    // totalSpend is derived from orders; execs also cannot reassign ownership.
    let changes = safeBody(req.body, { deny: isExec ? ['assignedTo', 'totalSpend'] : [] });
    if (Object.prototype.hasOwnProperty.call(changes, 'whatsappOptIn') || 'whatsappOptInAt' in changes || 'whatsappOptInSource' in changes) {
      const current = await Client.findById(req.params.id).select('whatsappOptIn').lean();
      changes = applyWhatsAppOptIn(changes, current);
    }
    const client = await Client.findByIdAndUpdate(req.params.id, changes, { new: true, runValidators: true });
    if (!client) return res.status(404).json({ message: 'Client not found' });
    res.json(client);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// DELETE /api/clients/:id
exports.deleteClient = async (req, res) => {
  try {
    const client = await Client.findByIdAndDelete(req.params.id);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    res.json({ message: 'Client removed' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
