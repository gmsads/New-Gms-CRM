const Settings = require('../../domains/settings/settings.model');

const { NEW_ROLES, NEW_DEPARTMENTS } = require('../../domains/hr/positions');

// Pre-seed defaults if not exist
const DEFAULT_ROLES = ['CEO','COO','BRANCH_HEAD','SALES_EXEC','SALES_MANAGER','FIELD_EXEC','OPERATION_EXEC','OPERATION_MANAGER','PRODUCTION_MANAGER','PRODUCTION_EXEC','DESIGNER','SERVICE_MANAGER','SERVICE_EXEC','IT','ACCOUNTS','AGENT','VENDOR','HR'];
const DEFAULT_DEPTS = ['Sales','Operations','Design & Creative','Field','IT','Accounts','Human Resources','Vendor Management','Management'];

const getSettings = async () => {
  let settings = await Settings.findOne({ type: 'GLOBAL' });
  if (!settings) {
    try { settings = await Settings.create({ type: 'GLOBAL', roles: DEFAULT_ROLES, departments: DEFAULT_DEPTS }); } catch (err) {
      if (err.code !== 11000) throw err; // another request created it at the same moment
      settings = await Settings.findOne({ type: 'GLOBAL' });
    }
  }
  return settings;
};

// Settings saved before these teams existed do not list them, so they are added on the way out.
const withNew = (settings) => {
  const s = settings.toObject();
  const add = (list, extra) => [...new Set([...list, ...extra.filter((x) => !(s.removed || []).includes(x))])];
  return { ...s, roles: add(s.roles || [], NEW_ROLES), departments: add(s.departments || [], NEW_DEPARTMENTS) };
};
exports.currentLists = async () => withNew(await getSettings());

exports.getGlobalSettings = async (req, res) => {
  try {
    const settings = await getSettings();
    res.json(withNew(settings));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.addRole = async (req, res) => {
  try {
    const { role } = req.body;
    if (!role) return res.status(400).json({ message: 'Role is required' });
    const formattedRole = role.trim().toUpperCase().replace(/\s+/g, '_');
    
    const settings = await getSettings();
    if (!settings.roles.includes(formattedRole)) {
      settings.roles.push(formattedRole);
      settings.removed.pull(formattedRole);
      await settings.save();
    }
    res.json({ message: 'Role added successfully', settings: withNew(settings) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.removeRole = async (req, res) => {
  try {
    const { role } = req.body;
    const settings = await getSettings();
    settings.roles = settings.roles.filter(r => r !== role);
    if (NEW_ROLES.includes(role)) settings.removed.addToSet(role);
    await settings.save();
    res.json({ message: 'Role removed successfully', settings: withNew(settings) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.addDepartment = async (req, res) => {
  try {
    const { department } = req.body;
    if (!department) return res.status(400).json({ message: 'Department is required' });
    const formattedDept = department.trim();
    
    const settings = await getSettings();
    if (!settings.departments.includes(formattedDept)) {
      settings.departments.push(formattedDept);
      settings.removed.pull(formattedDept);
      await settings.save();
    }
    res.json({ message: 'Department added successfully', settings: withNew(settings) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.removeDepartment = async (req, res) => {
  try {
    const { department } = req.body;
    const settings = await getSettings();
    settings.departments = settings.departments.filter(d => d !== department);
    if (NEW_DEPARTMENTS.includes(department)) settings.removed.addToSet(department);
    await settings.save();
    res.json({ message: 'Department removed successfully', settings: withNew(settings) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
