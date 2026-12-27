const escapeRegex = require('../../utils/escapeRegex');
const AuditLog = require('../../domains/hr/auditLog.model');

const ADMINS = ['ADMIN', 'MD_CEO'];

// ── GET /api/activities ───────────────────────────────────────────────────────────
exports.getFeed = async (req, res, next) => {
  try {
    const { targetModel, action } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

    // Admin sees everyone. Everybody else sees only what they did themselves.
    const filter = ADMINS.includes(req.user.role) ? {} : { performedBy: req.user._id };
    if (typeof targetModel === 'string' && targetModel) filter.targetModel = targetModel;
    if (typeof action === 'string' && action) filter.action = new RegExp(escapeRegex(action), 'i');

    // The feed says what happened. Old and new values stay in the admin audit log.
    const activities = await AuditLog.find(filter)
      .select('action performedBy performedByRole targetModel targetId changedFields createdAt')
      .populate('performedBy', 'name role')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const total = await AuditLog.countDocuments(filter);

    res.json({
      success: true,
      message: 'Activity feed fetched successfully',
      data: activities,
      meta: {
        total,
        page,
        limit
      },
      errors: null
    });
  } catch (err) {
    next(err);
  }
};
