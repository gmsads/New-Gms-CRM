const escapeRegex = require('../../utils/escapeRegex');
const mongoose = require('mongoose');
const User = require('../../domains/users/user.model');
const Approval = require('../../domains/hr/approval.model');
const Notification = require('../../domains/hr/notification.model');
const { createAuditLog } = require('../../guards/audit.helper');

// ── Helper: notify admins ────────────────────────────────────────
const notifyAdmins = async (type, title, message, relatedEntity) => {
  const admins = await User.find({ role: { $in: ['ADMIN', 'MD_CEO'] }, status: 'ACTIVE' }).select('_id');
  const notifications = admins.map(admin => ({
    recipient: admin._id, type, title, message, priority: 'HIGH', relatedEntity,
  }));
  if (notifications.length) await Notification.insertMany(notifications);
};

// ── GET /api/employees ───────────────────────────────────────────
exports.getEmployees = async (req, res) => {
  try {
    const { status, role, department, search, reportingManager, page = 1, limit = 1000 } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (role) filter.role = role;
    if (department) filter.department = department;
    if (reportingManager) filter.reportingManager = reportingManager;
    if (search) {
      filter.$or = [
        { name: { $regex: escapeRegex(search), $options: 'i' } },
        { email: { $regex: escapeRegex(search), $options: 'i' } },
        { username: { $regex: escapeRegex(search), $options: 'i' } },
      ];
    }
    const skip = (page - 1) * limit;
    const authorizedFullAccess = ['HR', 'ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'BRANCH_HEAD'];
    const hasFullAccess = req.user && authorizedFullAccess.includes(req.user.role);
    const isSimple = req.query.simple === 'true' || req.query.dropdown === 'true' || !hasFullAccess;
    let query = User.find(filter);
    if (isSimple) {
      query = query.select('_id name email role department status').sort('name');
    } else {
      // Sales managers and branch heads get the directory, not HR files (ID documents, family contacts).
      const hrFields = ['HR', 'ADMIN', 'MD_CEO'].includes(req.user.role) ? '' : ' -documents -parentGuardianName -parentGuardianContact -inactiveRemark -exitReason';
      query = query.select('-password -aadhaarNumber -currentSalary -passwordResetToken' + hrFields)
        .populate('createdBy', 'name role')
        .populate('approvedBy', 'name role')
        .populate('reportingManager', 'name role')
        .sort('-createdAt');
    }
    let [employees, total] = await Promise.all([
      query.skip(skip).limit(Number(limit)).lean(),
      User.countDocuments(filter),
    ]);

    // Sort employees by Role as requested: CEO, MD, COO, MANAGERS, and Executives
    const roleOrder = [
      'CEO', 'MD_CEO', 'COO', 'ADMIN', 'HR',
      'SR_SALES_MANAGER', 'SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER', 'BRANCH_HEAD',
      'SR_SALES_EXEC', 'SALES_EXEC', 'FIELD_EXEC', 'OPERATION_EXEC', 'PRODUCTION_EXEC', 'SERVICE_EXEC',
      'DESIGNER', 'AGENT', 'VENDOR', 'IT', 'ACCOUNTS'
    ];
    
    employees.sort((a, b) => {
      let indexA = roleOrder.indexOf(a.role);
      let indexB = roleOrder.indexOf(b.role);
      if (indexA === -1) indexA = 999;
      if (indexB === -1) indexB = 999;
      
      if (indexA !== indexB) {
        return indexA - indexB;
      }
      return 0; // retain original sort order for ties
    });

    res.json({ employees, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Admin-level accounts (CEO/MD become ADMIN at runtime). Only admin-level users may change them;
// otherwise HR could reset a CEO's password to the default and log in with admin rights.
const PRIVILEGED_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'MD'];
// e.g. GMS@k3Xq9vTz: random, shown once to HR, must be changed at first login.
const newTempPassword = () => `GMS@${require('crypto').randomBytes(6).toString('base64url')}`;
const isAdminLevel = (user) => ['ADMIN', 'MD_CEO'].includes(user?.role);
const guardPrivilegedTarget = (req, res, target) => {
  if (PRIVILEGED_ROLES.includes(target.role) && !isAdminLevel(req.user)) {
    res.status(403).json({ message: 'Only an Admin or MD/CEO can change Admin, CEO or MD accounts.' });
    return false;
  }
  return true;
};

// ── GET /api/employees/:id ───────────────────────────────────────
exports.getEmployee = async (req, res) => {
  try {
    const employee = await User.findById(req.params.id)
      .select('-password -passwordResetToken')
      .populate('createdBy', 'name role')
      .populate('approvedBy', 'name role')
      .populate('lastModifiedBy', 'name role')
      .populate('reportingManager', 'name role');
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    // Aadhaar and PAN stay hidden; the edit screen only needs to know they are saved.
    const ids = await User.findById(req.params.id).select('+aadhaarNumber +panNumber').lean();
    const { aadhaarNumber, panNumber, ...rest } = employee.toObject();
    const last4 = (v) => (v ? String(v).slice(-4) : '');
    res.json({ ...rest, savedIds: { aadhaar: last4(ids?.aadhaarNumber), pan: last4(ids?.panNumber) } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── POST /api/employees ──────────────────────────────────────────
// Admin/HR/MD_CEO creates employee → status: ACTIVE immediately (no approval queue)
exports.createEmployee = async (req, res) => {
  try {
    const {
      name, email, phone, role, department,
      dateOfJoining, experience, employmentType, hrNotes,
      alternatePhone, parentGuardianName, parentGuardianContact, panNumber, aadhaarNumber,
    } = req.body;

    // Validation
    if (!name || !email || !phone || !role || !department) {
      return res.status(400).json({ message: 'Name, email, phone, role, and department are required.' });
    }

    // Role escalation check — only ADMIN/MD_CEO can assign ADMIN/MD_CEO roles
    if (!isAdminLevel(req.user) && PRIVILEGED_ROLES.includes(role)) {
      return res.status(403).json({ message: `You cannot assign the '${role}' role.` });
    }

    // Duplicate check
    const existing = await User.findOne({ $or: [{ email }, { phone }] });
    if (existing) {
      const field = existing.email === email ? 'email' : 'phone';
      return res.status(409).json({ message: `An employee with this ${field} already exists.` });
    }

    let documents = [];
    let profileImage = undefined;
    if (req.files) {
      if (req.files.documents) {
        documents = req.files.documents.map(f => `/uploads/employees/documents/${f.filename}`);
      }
      if (req.files.profileImage && req.files.profileImage.length > 0) {
        profileImage = `/uploads/employees/profiles/${req.files.profileImage[0].filename}`;
      }
    }

    // Admin / HR / MD_CEO → create directly as ACTIVE (they have authority)
    // Random per-account temporary password (a shared default let anyone log in before the employee did).
    const DEFAULT_PASSWORD = newTempPassword();
    const employee = await User.create({
      name, email, phone, role, department,
      dateOfJoining: dateOfJoining || undefined,
      experience:    experience    || undefined,
      employmentType: employmentType || 'FULL_TIME',
      alternatePhone, parentGuardianName, parentGuardianContact, panNumber, aadhaarNumber,
      documents,
      profileImage,
      status:         'ACTIVE',
      createdBy:      req.user._id,
      password:       DEFAULT_PASSWORD,
      mustChangePassword: true,
      // username auto-generated by pre('validate') hook → emp-0001, emp-0002 …
    });

    // Audit log (non-blocking)
    createAuditLog({
      action: 'EMPLOYEE_CREATED', performedBy: req.user,
      targetEmployee: employee,
      newValue: { name, role, department, status: 'ACTIVE' },
      notes: hrNotes || `Created by ${req.user.role}: ${req.user.name}`,
      req,
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: `${name} has been added as ${role} and is now ACTIVE.`,
      employee: {
        _id:        employee._id,
        name:       employee.name,
        employeeId: employee.username,
        email:      employee.email,
        role:       employee.role,
        status:     employee.status,
        department: employee.department,
      },
      loginCredentials: {
        employeeId:  employee.username,
        password:    DEFAULT_PASSWORD,
        note:        'Share these credentials with the employee. They must change password on first login.',
      },
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// ── PUT /api/employees/:id ───────────────────────────────────────
exports.updateEmployee = async (req, res) => {
  try {
    const employee = await User.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    if (!guardPrivilegedTarget(req, res, employee)) return;

    // 1. Process standard profile updates
    const allowedUpdates = [
      'name', 'email', 'phone', 'department', 'experience', 'dateOfJoining', 'employmentType', 'profileImage',
      'alternatePhone', 'parentGuardianName', 'parentGuardianContact', 'panNumber', 'aadhaarNumber'
    ];
    const previousValue = {};
    const changedFields = [];
    allowedUpdates.forEach(field => {
      if (req.body[field] !== undefined && String(req.body[field]) !== String(employee[field])) {
        previousValue[field] = employee[field];
        employee.set(field, req.body[field]);
        changedFields.push(field);
      }
    });

    // Reporting manager: who this person reports to. Decides which managers see and
    // set their targets, visits and team reports. 'none' clears it.
    if (req.body.reportingManager !== undefined) {
      const raw = String(req.body.reportingManager || '').trim();
      const next = raw && raw !== 'none' ? raw : null;
      if (String(next) !== String(employee.reportingManager || null)) {
        if (next) {
          if (!mongoose.isValidObjectId(next)) return res.status(400).json({ message: 'Pick a valid reporting manager.' });
          if (next === String(employee._id)) return res.status(400).json({ message: 'A person cannot report to themselves.' });
          const boss = await User.findById(next).select('reportingManager name').lean();
          if (!boss) return res.status(400).json({ message: 'That reporting manager no longer exists.' });
          // Walk up the chain: the new manager must not (directly or indirectly) report to this person.
          let up = boss.reportingManager; let hops = 0;
          while (up && hops < 20) {
            if (String(up) === String(employee._id)) return res.status(400).json({ message: `${boss.name} already reports to ${employee.name}, so this would make a loop.` });
            up = (await User.findById(up).select('reportingManager').lean())?.reportingManager; hops += 1;
          }
        }
        previousValue.reportingManager = employee.reportingManager || null;
        employee.reportingManager = next;
        changedFields.push('reportingManager');
      }
    }
    if (req.files) {
      if (req.files.documents && req.files.documents.length > 0) {
        const newDocs = req.files.documents.map(f => `/uploads/employees/documents/${f.filename}`);
        employee.documents = [...(employee.documents || []), ...newDocs];
        changedFields.push('documents');
      }
      if (req.files.profileImage && req.files.profileImage.length > 0) {
        employee.profileImage = `/uploads/employees/profiles/${req.files.profileImage[0].filename}`;
        changedFields.push('profileImage');
      }
    }

    if (changedFields.length > 0) {
      employee.lastModifiedBy = req.user._id;
      await employee.save();

      await createAuditLog({
        action: 'PROFILE_UPDATED', performedBy: req.user,
        targetEmployee: employee, previousValue,
        newValue: Object.fromEntries(changedFields.map((f) => [f, employee.get(f)])),
        changedFields, req,
      });
    }

    let roleMsg = '';
    // 2. Process role escalation / change
    if (req.body.role && req.body.role !== employee.role) {
      const restricted = ['ADMIN', 'MD_CEO', 'CEO', 'MD']; // CEO/MD get ADMIN rights at runtime
      if (!['ADMIN', 'MD_CEO'].includes(req.user.role) && restricted.includes(req.body.role)) {
        return res.status(403).json({ message: 'Role escalation denied.' });
      }
      // Role changes require approval
      const approval = await Approval.create({
        type: 'ROLE_CHANGE',
        targetEmployee: employee._id,
        initiatedBy: req.user._id,
        status: 'PENDING',
        previousValue: { role: employee.role },
        newValue: { role: req.body.role },
        hrNotes: req.body.changeReason || 'Role change requested',
      });
      await notifyAdmins('APPROVAL_REQUESTED', 'Role Change Pending Approval',
        `${req.user.name} wants to change ${employee.name}'s role from ${employee.role} to ${req.body.role}.`,
        { entityType: 'Approval', entityId: approval._id });
      
      roleMsg = ' Role change submitted for Admin approval.';
    }

    res.json({ message: `Employee updated successfully.${roleMsg}`, employee });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// ── PUT /api/employees/:id/status ────────────────────────────────
// Admin/MD changes status (INACTIVE, SUSPENDED, REACTIVATION)
exports.changeStatus = async (req, res) => {
  try {
    const { status, reason, inactiveReason, suspendFrom, suspendTo, resignationDate, inactiveRemark } = req.body;
    const employee = await User.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    if (!guardPrivilegedTarget(req, res, employee)) return;

    if (!['ACTIVE', 'INACTIVE', 'SUSPENDED', 'PROBATION'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status value.' });
    }

    const previousStatus = employee.status;
    employee.status = status;
    
    if (status === 'INACTIVE' || status === 'SUSPENDED') {
      if (inactiveReason) employee.inactiveReason = inactiveReason;
      if (suspendFrom) employee.suspendFrom = suspendFrom;
      if (suspendTo) employee.suspendTo = suspendTo;
      if (resignationDate) employee.resignationDate = resignationDate;
      if (inactiveRemark) employee.inactiveRemark = inactiveRemark;
    } else if (status === 'ACTIVE') {
      // Clear inactivity tracking when reactivated
      employee.inactiveReason = undefined;
      employee.suspendFrom = undefined;
      employee.suspendTo = undefined;
      employee.resignationDate = undefined;
      employee.inactiveRemark = undefined;
    }
    // Payroll stops paying from the leaving date, so someone who is back must not keep the old one.
    if (status === 'ACTIVE' || status === 'PROBATION') {
      employee.exitDate = undefined;
      employee.exitReason = undefined;
    }

    employee.lastModifiedBy = req.user._id;
    await employee.save();

    const actionMap = {
      INACTIVE: 'EMPLOYEE_DEACTIVATED', SUSPENDED: 'EMPLOYEE_SUSPENDED',
      ACTIVE: 'EMPLOYEE_REACTIVATED', PROBATION: 'STATUS_CHANGED',
    };
    
    // Construct notes for audit log
    let auditNotes = reason || '';
    if (status !== 'ACTIVE') {
      if (inactiveReason) auditNotes += ` [Reason: ${inactiveReason}]`;
      if (inactiveRemark) auditNotes += ` [Remark: ${inactiveRemark}]`;
    }

    await createAuditLog({
      action: actionMap[status] || 'STATUS_CHANGED', performedBy: req.user,
      targetEmployee: employee, previousValue: { status: previousStatus },
      newValue: { status, inactiveReason, suspendFrom, suspendTo, resignationDate, inactiveRemark }, req, notes: auditNotes.trim() || 'N/A',
    });

    // Notify HR
    const hrs = await User.find({ role: 'HR', status: 'ACTIVE' }).select('_id');
    await Notification.insertMany(hrs.map(hr => ({
      recipient: hr._id, type: 'APPROVAL_GRANTED',
      title: `Employee Status Changed: ${employee.name}`,
      message: `${employee.name}'s status changed to ${status}. Reason: ${reason || 'N/A'}`,
      priority: 'HIGH',
    })));

    res.json({ message: `Employee status changed to ${status}.` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── DELETE /api/employees/:id (soft delete — Admin only) ─────────
exports.deleteEmployee = async (req, res) => {
  try {
    const employee = await User.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });

    const previousStatus = employee.status;
    employee.status = 'INACTIVE';
    employee.exitDate = new Date();
    employee.exitReason = req.body.reason || 'Permanently deactivated by Admin';
    employee.lastModifiedBy = req.user._id;
    await employee.save();

    await createAuditLog({
      action: 'EMPLOYEE_DEACTIVATED', performedBy: req.user,
      targetEmployee: employee, previousValue: { status: previousStatus },
      newValue: { status: 'INACTIVE' }, req, notes: req.body.reason,
    });

    res.json({ message: 'Employee deactivated (soft deleted).' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── POST /api/employees/:id/reset-password ─────────────────────────────────
// HR or Admin resets to a new random temporary password, forces change on next login
exports.resetEmployeePassword = async (req, res) => {
  try {
    const employee = await User.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: 'Employee not found.' });

    // Restrict HR from resetting Admin/MD_CEO/CEO/MD passwords
    if (!guardPrivilegedTarget(req, res, employee)) return;

    const tempPassword          = newTempPassword();
    employee.password           = tempPassword;
    employee.mustChangePassword = true;
    employee.lastModifiedBy     = req.user._id;
    await employee.save();

    await createAuditLog({
      action: 'PASSWORD_RESET',
      performedBy: req.user,
      targetEmployee: employee,
      notes: `Password reset to a temporary password by ${req.user.role}: ${req.user.name}`,
      req,
    });

    res.json({
      success: true,
      message: `Password for ${employee.name} (${employee.username}) has been reset. Share the temporary password below.`,
      employeeId: employee.username,
      tempPassword,
      note: 'Employee must change this password on their next login.',
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
// ── PATCH /api/employees/:id/target ──────────────────────────────────────────
exports.updateTarget = async (req, res) => {
  try {
    const { target, month } = req.body;
    if (target === undefined) return res.status(400).json({ message: 'Target value is required.' });

    // Permissions check
    const allowedRoles = ['ADMIN', 'MD_CEO', 'SALES_MANAGER'];
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to assign targets.' });
    }

    const employee = await User.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: 'Employee not found.' });

    const previousTarget = employee.monthlyTarget;
    employee.monthlyTarget = Number(target);
    if (month) employee.targetMonth = month;
    employee.lastModifiedBy = req.user._id;
    await employee.save();

    await createAuditLog({
      action: 'TARGET_ASSIGNED', performedBy: req.user,
      targetEmployee: employee,
      previousValue: { monthlyTarget: previousTarget },
      newValue: { monthlyTarget: target, targetMonth: month },
      req,
    });

    res.json({ success: true, message: `Target of ₹${target} assigned to ${employee.name}.`, employee });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── GET /api/employees/:id/master-profile ────────────────────────
exports.getMasterProfile = async (req, res) => {
  try {
    const employee = await User.findById(req.params.id)
      .select('-password -passwordResetToken')
      .populate('createdBy', 'name role')
      .populate('reportingManager', 'name role');
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    
    // In a real implementation, we would aggregate data from:
    // Compensation, Leaves, Attendance, HRDocuments, Training, etc.
    const masterProfile = {
      employee,
      compensation: null,
      documents: [],
      trainings: [],
      leaves: [],
      attendance: []
    };
    res.json(masterProfile);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

