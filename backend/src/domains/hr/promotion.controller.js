const User = require('../users/user.model');
const Promotion = require('./promotion.model');

exports.promoteEmployee = async (req, res) => {
  try {
    const { employeeId: bodyEmpId, newRole, newHierarchyLevel, newReportingManager, newDepartment, newTeam, reason } = req.body;
    const employeeId = bodyEmpId || req.params.id;

    if (typeof newRole !== 'string' || !newRole.trim()) {
      return res.status(400).json({ success: false, message: 'Choose the new role.' });
    }

    const employee = await User.findById(employeeId);
    if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' });

    // Only admin-level users (ADMIN, MD_CEO; CEO/MD are mapped to ADMIN by protect()) may grant or
    // change admin-level roles, or promote themselves. Without this, HR could make itself ADMIN.
    const PRIVILEGED = ['ADMIN', 'MD_CEO', 'CEO', 'MD'];
    const actorIsAdmin = ['ADMIN', 'MD_CEO'].includes(req.user.role);
    if (!actorIsAdmin) {
      if (PRIVILEGED.includes(newRole) || PRIVILEGED.includes(employee.role)) {
        return res.status(403).json({ success: false, message: 'Only an Admin or MD/CEO can grant or change Admin, CEO or MD roles.' });
      }
      if (String(employee._id) === String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'You cannot promote yourself.' });
      }
    }

    // Track old data
    const promotionLog = new Promotion({
      employee: employeeId,
      promotedBy: req.user._id,
      previousRole: employee.role,
      newRole,
      previousHierarchyLevel: employee.hierarchyLevel,
      newHierarchyLevel,
      previousReportingManager: employee.reportingManager,
      newReportingManager,
      previousDepartment: employee.department,
      newDepartment: newDepartment || employee.department,
      previousTeam: employee.teamId,
      newTeam: newTeam || employee.teamId,
      reason
    });

    await promotionLog.save();

    // Update Employee
    employee.role = newRole;
    if (newHierarchyLevel !== undefined) employee.hierarchyLevel = newHierarchyLevel;
    if (newReportingManager) employee.reportingManager = newReportingManager;
    if (newDepartment) employee.department = newDepartment;
    if (newTeam) employee.teamId = newTeam;

    await employee.save();

    res.status(200).json({ success: true, data: employee, message: 'Employee promoted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getPromotionHistory = async (req, res) => {
  try {
    const history = await Promotion.find({ employee: req.params.id })
      .populate('promotedBy', 'name role')
      .populate('newReportingManager', 'name role')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: history });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
