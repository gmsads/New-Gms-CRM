const escapeRegex = require('../../utils/escapeRegex');
const mongoose = require('mongoose');
const appointmentRepo = require('../../repositories/appointment.repository');
const Prospect = require('../../domains/sales/prospects/prospect.model');
const Notification = require('../../domains/notifications/notification.model');
const AppointmentRemark = require('../../domains/sales/appointments/appointmentRemark.model');
const AppointmentTimeline = require('../../domains/sales/appointments/appointmentTimeline.model');
const Appointment = require('../../domains/sales/appointments/appointment.model');
const auditWorkflow = require('./auditWorkflow.service');
const eventBus = require('./eventBus'); // Will create this next
const { getAccessibleUserIds } = require('../../utils/team.helper');
const fieldCredit = require('../fieldCredit.service');

class AppointmentWorkflowService {
  async createAppointment(data, user, reqContext = {}) {
    const { prospectId, date, time, venue, meetingType, priority, managerId, forceCreate, remark, executiveRemark, assignedTo } = data;
    const creatorId = user._id;

    // Feature 1: Date Validation (>= today)
    const apptDate = new Date(date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (apptDate < today) {
      throw new Error('Appointment date cannot be in the past.');
    }

    // Feature 2: Sales Executive Assignment Strip
    let finalAssignedTo = assignedTo;
    if (user.role === 'SALES_EXEC' || user.role === 'SR_SALES_EXEC') {
      finalAssignedTo = null; // Always Pending Assignment
    }

    const prospect = await Prospect.findById(prospectId);
    if (!prospect) throw new Error('Prospect not found');

    if (!forceCreate) {
      const existing = await appointmentRepo.findWithDetails({
        prospect: prospectId,
        status: { $in: ['PENDING', 'SCHEDULED', 'RESCHEDULED'] }
      });
      if (existing && existing.length > 0) {
        const err = new Error('Appointment already exists for this prospect.');
        err.code = 'DUPLICATE_APPOINTMENT';
        err.existingAppointment = existing[0];
        throw err;
      }
    }

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      // NOTE: appointmentRepo needs to support sessions.
      // Using standard model directly here for session support or assume repo accepts session if we pass it?
      // For safety, let's use the Model directly for transactional creates or pass { session } if repo supports it.
      // I'll assume standard mongoose methods

      const appointment = new Appointment({
        prospect: prospect._id,
        createdBy: creatorId,
        assignedTo: finalAssignedTo,
        managerId,
        businessName: prospect.company,
        contactPerson: prospect.name,
        phone: prospect.phone,
        date,
        time,
        venue,
        meetingType: meetingType || 'Office Meeting',
        priority: priority || 'Medium',
        status: 'PENDING',
        executiveRemark: executiveRemark || remark || '',
        remark: executiveRemark || remark || ''
      });
      await appointment.save({ session });

      await AppointmentTimeline.create([{
        appointmentId: appointment._id,
        actor: creatorId,
        action: 'CREATED',
        newState: { status: 'PENDING' }
      }], { session });

      await Prospect.findByIdAndUpdate(prospectId, {
        stage: 'Appointment',
        appointmentCreated: true,
        $push: {
          interactions: {
            type: 'Meeting',
            date: new Date(),
            notes: `Appointment scheduled for ${new Date(date).toLocaleDateString()} at ${time}`
          }
        }
      }, { session });

      await session.commitTransaction();
      session.endSession();

      // Emit events after successful commit
      if (eventBus) eventBus.emit('APPOINTMENT_CREATED', { appointment, creatorId, reqContext });

      await auditWorkflow.log({
        action: 'APPOINTMENT_CREATED',
        performedBy: creatorId,
        targetModel: 'Appointment',
        targetId: appointment._id,
        newValue: appointment,
        ipAddress: reqContext.ipAddress,
        userAgent: reqContext.userAgent,
        device: reqContext.device
      });

      return appointment;
    } catch (err) {
      await session.abortTransaction();
      session.endSession();
      throw err;
    }
  }

  async listAppointments(user, filter = {}) {
    const { salesExec, search, minimal, ...rest } = filter;
    const query = { ...rest };

    // Clean up empty string values from rest that might break mongoose
    Object.keys(query).forEach(key => {
      if (query[key] === '') delete query[key];
    });

    // Each condition must hold on its own: a search never widens whose appointments are shown.
    const and = [];
    if (search) {
      and.push({ $or: [
        { businessName: new RegExp(escapeRegex(search), 'i') },
        { contactPerson: new RegExp(escapeRegex(search), 'i') },
        { phone: new RegExp(escapeRegex(search), 'i') }
      ] });
    }

    const accessibleIds = await getAccessibleUserIds(user);
    if (accessibleIds) {
      const accessibleStrIds = accessibleIds.map(id => id.toString());

      if (query.createdBy && !accessibleStrIds.includes(query.createdBy.toString())) {
        query.createdBy = { $in: accessibleIds }; // Enforce intersection
      }
      if (query.assignedTo && !accessibleStrIds.includes(query.assignedTo.toString())) {
        query.assignedTo = { $in: accessibleIds }; // Enforce intersection
      }
      // Without a person asked for, or with one the viewer may not see: the viewer's own team.
      const mayPick = salesExec && accessibleStrIds.includes(salesExec.toString());
      if (salesExec ? !mayPick : !query.createdBy && !query.assignedTo) {
        and.push({ $or: [{ createdBy: { $in: accessibleIds } }, { assignedTo: { $in: accessibleIds } }, { handledBy: { $in: accessibleIds } }] });
      } else if (salesExec) {
        and.push({ $or: [{ createdBy: salesExec }, { assignedTo: salesExec }, { handledBy: salesExec }] });
      }
    } else if (salesExec) {
      and.push({ $or: [{ createdBy: salesExec }, { assignedTo: salesExec }, { handledBy: salesExec }] });
    }
    // Meetings someone booked, or took over from the person who booked them.
    if (query.createdBy && !query.createdBy.$ne) { and.push({ $or: [{ createdBy: query.createdBy }, { handledBy: query.createdBy }] }); delete query.createdBy; }
    if (and.length) query.$and = and;

    if (minimal === 'true') {
      const results = await appointmentRepo.find(query, {
        select: '_id date startTime createdAt status',
        lean: true
      });
      return results;
    }

    return await appointmentRepo.findWithDetails(query);
  }

  async assignAppointment(id, assignedTo, assignerId, reqContext = {}) {
    const oldAppt = await Appointment.findById(id);
    if (!oldAppt) throw new Error('Appointment not found');

    const previousState = { status: oldAppt.status, assignedTo: oldAppt.assignedTo };

    oldAppt.assignedTo = assignedTo;
    oldAppt.assignedAt = new Date();
    oldAppt.status = 'SCHEDULED';
    await oldAppt.save();

    await AppointmentTimeline.create({
      appointmentId: oldAppt._id,
      actor: assignerId,
      action: 'ASSIGNED',
      previousState,
      newState: { status: 'SCHEDULED', assignedTo }
    });

    // Side effect: notification
    await Notification.create({
      recipient: assignedTo,
      sender: assignerId,
      type: 'Appointment',
      title: 'New Appointment Assigned',
      message: `You have been assigned to a meeting with ${oldAppt.businessName} on ${new Date(oldAppt.date).toLocaleDateString()} at ${oldAppt.time}.`,
      link: '/appointments'
    });

    if (eventBus) eventBus.emit('APPOINTMENT_ASSIGNED', { appointment: oldAppt, assignerId, reqContext });

    await auditWorkflow.trackUpdate('Appointment', oldAppt._id, assignerId, previousState, oldAppt, reqContext);

    return oldAppt;
  }

  async updateStatus(id, newStatus, user, data = {}, reqContext = {}) {
    const oldAppt = await Appointment.findById(id);
    if (!oldAppt) throw new Error('Appointment not found');

    const { closingRemark, cancellationRemark } = data;

    if (newStatus === 'SALE_CONFIRMED' && !closingRemark) {
      throw new Error('Closing remark is required when marking a sale as closed.');
    }
    if (newStatus === 'CANCELLED' && !cancellationRemark) {
      throw new Error('Cancellation remark is required when cancelling an appointment.');
    }

    if (user.role === 'FIELD_EXEC') {
      if (!oldAppt.assignedTo || oldAppt.assignedTo.toString() !== user._id.toString()) {
        throw new Error('Access denied: You can only update your assigned appointments.');
      }
      const allowedStatuses = ['FOLLOWUP_REQUIRED', 'SALE_CONFIRMED', 'CANCELLED'];
      if (!allowedStatuses.includes(newStatus)) {
        throw new Error(`Access denied: Field Executives can only set status to ${allowedStatuses.join(', ')}`);
      }
    }

    const validTransitions = {
      'PENDING': ['SCHEDULED', 'CANCELLED'],
      'SCHEDULED': ['IN_PROGRESS', 'RESCHEDULED', 'CANCELLED'],
      'RESCHEDULED': ['IN_PROGRESS', 'CANCELLED'],
      'IN_PROGRESS': ['FOLLOWUP_REQUIRED', 'SALE_CONFIRMED', 'LOST', 'CLIENT_NOT_AVAILABLE'],
      'FOLLOWUP_REQUIRED': ['SCHEDULED', 'CANCELLED', 'SALE_CONFIRMED', 'LOST'],
      'CLIENT_NOT_AVAILABLE': ['RESCHEDULED', 'CANCELLED'],
      'CANCELLED': [],
      'SALE_CONFIRMED': [],
      'LOST': []
    };

    if (validTransitions[oldAppt.status] && !validTransitions[oldAppt.status].includes(newStatus)) {
      if (!['ADMIN', 'MD_CEO'].includes(user.role)) {
        throw new Error(`Invalid transition from ${oldAppt.status} to ${newStatus}`);
      }
    }

    const previousState = { status: oldAppt.status };
    oldAppt.status = newStatus;

    if (newStatus === 'SALE_CONFIRMED') { oldAppt.closingRemark = closingRemark; oldAppt.closedBy = user._id; oldAppt.closedAt = new Date(); }
    if (newStatus === 'CANCELLED') oldAppt.cancellationRemark = cancellationRemark;

    await oldAppt.save();
    if (newStatus === 'SALE_CONFIRMED') await fieldCredit.creditForAppointment(oldAppt);

    await AppointmentTimeline.create({
      appointmentId: oldAppt._id,
      actor: user._id,
      action: 'STATUS_CHANGED',
      previousState,
      newState: { status: newStatus }
    });

    if (eventBus) eventBus.emit('APPOINTMENT_STATUS_CHANGED', { appointment: oldAppt, actorId: user._id, reqContext });

    await Notification.create({
      recipient: oldAppt.handledBy || oldAppt.createdBy,
      sender: user._id,
      type: 'Appointment',
      title: 'Appointment Status Updated',
      message: `${oldAppt.businessName} appointment status changed to ${newStatus}.`,
      link: '/appointments'
    });

    await auditWorkflow.trackUpdate('Appointment', oldAppt._id, user._id, previousState, oldAppt, reqContext);

    if (newStatus === 'SALE_CONFIRMED' && eventBus) {
      eventBus.emit('SALE_CLOSED_EVENT', { appointment: oldAppt, actorId: user._id, reqContext });
    }
    if (newStatus === 'CANCELLED' && eventBus) {
      eventBus.emit('APPOINTMENT_CANCELLED_EVENT', { appointment: oldAppt, actorId: user._id, reqContext });
    }

    return oldAppt;
  }

  async addRemark(id, data, user, reqContext = {}) {
    const { outcomeType, notes, nextActionDate, remark, assigneeRemark, status, nextFollowUpDate, gpsLocation, photos } = data;
    const oldAppt = await Appointment.findById(id);
    if (!oldAppt) throw new Error('Appointment not found');

    if (user.role === 'FIELD_EXEC') {
      if (!oldAppt.assignedTo || oldAppt.assignedTo.toString() !== user._id.toString()) {
        throw new Error('Access denied: You can only update your assigned appointments.');
      }
    }

    const finalNotes = notes || assigneeRemark || remark || '';
    const finalNextDate = nextActionDate || nextFollowUpDate || null;

    let targetStatus = status || oldAppt.status;

    // Map status from select value back to enum format if lowercase/prospect format is used
    if (targetStatus === 'In-progress') targetStatus = 'IN_PROGRESS';
    else if (targetStatus === 'Sale Closed' || targetStatus === 'Sale Confirmed') targetStatus = 'SALE_CONFIRMED';
    else if (targetStatus === 'Canceled') targetStatus = 'LOST';

    if (user.role === 'FIELD_EXEC') {
      const allowedStatuses = ['FOLLOWUP_REQUIRED', 'SALE_CONFIRMED', 'CANCELLED'];
      if (!allowedStatuses.includes(targetStatus) && targetStatus !== oldAppt.status) {
        throw new Error(`Access denied: Field Executives can only set status to ${allowedStatuses.join(', ')}`);
      }
    }

    let targetOutcome = outcomeType;
    if (!targetOutcome) {
      if (targetStatus === 'SALE_CONFIRMED') targetOutcome = 'Sale Confirmed';
      else if (targetStatus === 'LOST' || targetStatus === 'CANCELLED') targetOutcome = 'Not Interested';
      else if (targetStatus === 'FOLLOWUP_REQUIRED') targetOutcome = 'Need Follow-up';
      else targetOutcome = 'Interested';
    }

    const remarkEntry = await AppointmentRemark.create({
      appointmentId: oldAppt._id,
      addedBy: user._id,
      outcomeType: targetOutcome,
      notes: finalNotes,
      nextActionDate: finalNextDate,
      gpsLocation,
      photos
    });

    if (targetStatus === 'FOLLOWUP_REQUIRED') {
      if (!finalNextDate) throw new Error('Follow-up date is mandatory for follow-up status.');
      if (!finalNotes) throw new Error('Follow-up remark is mandatory for follow-up status.');
    }

    const previousState = {
      status: oldAppt.status,
      remark: oldAppt.remark,
      assigneeRemark: oldAppt.assigneeRemark,
      nextFollowUpDate: oldAppt.nextFollowUpDate
    };

    // Update appointment document
    oldAppt.status = targetStatus;
    oldAppt.assigneeRemark = finalNotes;
    oldAppt.remark = finalNotes;
    oldAppt.nextFollowUpDate = finalNextDate;

    // Only the move into Sale confirmed records who closed it; a later note doesn't change that.
    if (targetStatus === 'SALE_CONFIRMED' && previousState.status !== 'SALE_CONFIRMED') { oldAppt.closingRemark = finalNotes; oldAppt.closedBy = user._id; oldAppt.closedAt = new Date(); }
    if (targetStatus === 'CANCELLED') oldAppt.cancellationRemark = finalNotes;

    await oldAppt.save();
    if (targetStatus === 'SALE_CONFIRMED' && previousState.status !== 'SALE_CONFIRMED') await fieldCredit.creditForAppointment(oldAppt);

    await AppointmentTimeline.create({
      appointmentId: oldAppt._id,
      actor: user._id,
      action: 'STATUS_CHANGED',
      previousState,
      newState: { status: targetStatus, remark: finalNotes, assigneeRemark: finalNotes, nextFollowUpDate: finalNextDate, gpsLocation, photos }
    });

    if (eventBus) eventBus.emit('APPOINTMENT_REMARK_ADDED', { appointment: oldAppt, remark: remarkEntry, actorId: user._id, reqContext });

    await Prospect.findByIdAndUpdate(oldAppt.prospect, {
      lastInteraction: new Date(),
      lastInteractionNote: `Meeting Outcome: ${targetOutcome} - ${finalNotes}`
    });

    await auditWorkflow.log({
      action: 'APPOINTMENT_REMARK_ADDED',
      performedBy: user._id,
      targetModel: 'Appointment',
      targetId: oldAppt._id,
      newValue: { status: targetStatus, remark: finalNotes, nextFollowUpDate: finalNextDate },
      ipAddress: reqContext.ipAddress,
      userAgent: reqContext.userAgent,
      device: reqContext.device
    });

    if (targetStatus === 'SALE_CONFIRMED' && eventBus) {
      eventBus.emit('SALE_CLOSED_EVENT', { appointment: oldAppt, actorId: user._id, reqContext });
    }
    if (targetStatus === 'CANCELLED' && eventBus) {
      eventBus.emit('APPOINTMENT_CANCELLED_EVENT', { appointment: oldAppt, actorId: user._id, reqContext });
    }

    return remarkEntry;
  }

  async rescheduleAppointment(id, data, actorId, reqContext = {}) {
    const { date, time, venue, reason } = data;
    const oldAppt = await Appointment.findById(id);
    if (!oldAppt) throw new Error('Appointment not found');

    const previousState = {
      date: oldAppt.date,
      time: oldAppt.time,
      venue: oldAppt.venue,
      status: oldAppt.status
    };

    oldAppt.date = date || oldAppt.date;
    oldAppt.time = time || oldAppt.time;
    oldAppt.venue = venue || oldAppt.venue;
    oldAppt.status = 'RESCHEDULED';
    await oldAppt.save();

    await AppointmentTimeline.create({
      appointmentId: oldAppt._id,
      actor: actorId,
      action: 'RESCHEDULED',
      previousState,
      newState: {
        date: oldAppt.date,
        time: oldAppt.time,
        venue: oldAppt.venue,
        status: oldAppt.status,
        reason
      }
    });

    if (eventBus) eventBus.emit('APPOINTMENT_RESCHEDULED', { appointment: oldAppt, actorId, reqContext });

    await auditWorkflow.trackUpdate('Appointment', oldAppt._id, actorId, previousState, oldAppt, reqContext);

    return oldAppt;
  }

  // Ties the order raised from an appointment back to it, so the visit shows what it led to.
  async linkOrder(id, orderId, user) {
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(orderId)) throw new Error('Invalid appointment or order id');
    const Order = mongoose.model('Order');
    const [appt, order] = await Promise.all([Appointment.findById(id), Order.findById(orderId).select('_id orderNumber')]);
    if (!appt) throw new Error('Appointment not found');
    if (!order) throw new Error('Order not found');
    const previousState = { linkedOrderId: appt.linkedOrderId || null };
    appt.linkedOrderId = order._id;
    await appt.save();
    await fieldCredit.creditForAppointment(appt);
    await AppointmentTimeline.create({
      appointmentId: appt._id,
      actor: user?._id,
      action: 'ORDER_LINKED',
      previousState,
      newState: { linkedOrderId: order._id, orderNumber: order.orderNumber },
    });
    return appt;
  }

  async getTimeline(appointmentId) {
    return await AppointmentTimeline.find({ appointmentId })
      .populate('actor', 'name role')
      .sort({ createdAt: 1 });
  }

  // scope 'mine': only appointments this user created (their own Appointments menu).
  // scope 'team': the team's appointments, not counting ones this user created.
  async getStats(user, { scope } = {}) {
    try {
      const query = { status: 'PENDING' };
      if (user && scope === 'mine') {
        query.createdBy = user._id;
      } else if (user) {
        const accessibleIds = await getAccessibleUserIds(user);
        if (accessibleIds) {
          query.$or = [
            { createdBy: { $in: accessibleIds } },
            { assignedTo: { $in: accessibleIds } },
            { handledBy: { $in: accessibleIds } }
          ];
        }
      }
      if (user && scope === 'team') query.$and = [{ createdBy: { $ne: user._id } }];
      const pendingCount = await appointmentRepo.countDocuments(query);
      return { pendingCount };
    } catch (err) {
      throw err;
    }
  }

  async getWorkload(user) {
    try {
      // Find all FIELD_EXEC users under this manager/accessible scope
      const accessibleIds = await getAccessibleUserIds(user);
      const User = mongoose.model('User');

      const fieldExecs = await User.find({
        _id: { $in: accessibleIds },
        role: 'FIELD_EXEC',
        status: { $in: ['ACTIVE', 'PROBATION'] }
      }).select('_id name');

      const workload = [];

      for (const exec of fieldExecs) {
        const stats = await Appointment.aggregate([
          { $match: { assignedTo: exec._id, isDeleted: false } },
          {
            $group: {
              _id: null,
              today: {
                $sum: {
                  $cond: [
                    { $eq: [{ $dateToString: { format: "%Y-%m-%d", date: "$date" } }, { $dateToString: { format: "%Y-%m-%d", date: new Date() } }] },
                    1, 0
                  ]
                }
              },
              pending: { $sum: { $cond: [{ $in: ["$status", ["SCHEDULED", "RESCHEDULED"]] }, 1, 0] } },
              completed: { $sum: { $cond: [{ $in: ["$status", ["IN_PROGRESS", "SALE_CONFIRMED", "LOST"]] }, 1, 0] } },
              followup: { $sum: { $cond: [{ $eq: ["$status", "FOLLOWUP_REQUIRED"] }, 1, 0] } },
              cancelled: { $sum: { $cond: [{ $eq: ["$status", "CANCELLED"] }, 1, 0] } }
            }
          }
        ]);

        workload.push({
          execId: exec._id,
          name: exec.name,
          stats: stats[0] || { today: 0, pending: 0, completed: 0, followup: 0, cancelled: 0 }
        });
      }

      return workload;
    } catch (err) {
      throw err;
    }
  }
}

module.exports = new AppointmentWorkflowService();
