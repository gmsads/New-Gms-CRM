import React, { useEffect, useState } from 'react';
import { useAppointments } from '../../../hooks/useAppointments';
import { AppointmentsPage } from '../workspaces/AppointmentsPage';
import { useAuth } from '../../../../../context/AuthContext';
import { AssignAppointmentModal, UpdateAppointmentRemarkModal, CreateOrderModal } from '../../Panels';
import { orderApi } from '../../../../../services/api';
import { appointmentApi } from '../../../../../services/api';
import { heldMessage } from '../../../../../utils/settle';
import { useLocation } from 'react-router-dom';
import DashFilterNote from '../../../../../components/ui/DashFilterNote';
import { readDash, inDashPeriod, dashPerson, APPT_GROUPS } from '../../../../../utils/dashLink';

export const AppointmentsContainer = ({ globalFilters, isTeamMode }) => {
  const { user } = useAuth();
  const { appointments: allAppointments, loading, fetchAppointments } = useAppointments();
  const location = useLocation();
  const dash = readDash(location.search);
  const who = dashPerson(dash, user);
  // Narrowed by a dashboard chart click: period and status group.
  const appointments = (allAppointments || []).filter((a) => {
    if (!inDashPeriod(a.date || a.createdAt || a.startTime, dash)) return false;
    const g = APPT_GROUPS[dash.appt];
    if (g && !(g.includes(a.status) || (dash.appt === 'pending' && !a.status))) return false;
    return true;
  });
  const [showAssign, setShowAssign] = useState(null);
  const [showCreateOrder, setShowCreateOrder] = useState(null);

  // My Appointments: only what I created. Team mode: the team's. Reloads keep the same filter.
  const reload = React.useCallback(() => {
    if (!user) return;
    // From the dashboard: every meeting this person booked or was given, as the dashboard counts them.
    fetchAppointments(who ? { salesExec: who } : isTeamMode
      ? { salesExec: globalFilters?.employee, search: globalFilters?.search }
      : { createdBy: user._id });
  }, [fetchAppointments, globalFilters, isTeamMode, user, who]);
  useEffect(() => { reload(); }, [reload]);

  const handleAssign = (apt) => setShowAssign(apt);
  const handleCreateOrder = (apt) => setShowCreateOrder(apt);

  const [savingOrder, setSavingOrder] = useState(false);
  const handleOrderSubmit = async (orderData) => {
    if (savingOrder) return; // a second tap while saving would create a duplicate order
    setSavingOrder(true);
    try {
      const res = await orderApi.create(orderData, user.token);
      // The server returns the new order as `data` (older code read `order`).
      const order = res.data || res.order;
      if (res.success) {
        if (order?._id) {
          await appointmentApi.linkOrder(showCreateOrder._id, { orderId: order._id }, user.token)
            .catch((e) => alert(`Order ${order.orderNumber || ''} was created, but linking it to this appointment failed: ${e.message}`));
        }
        setShowCreateOrder(null);
        reload();
        if (heldMessage(order)) alert(heldMessage(order));
      }
    } catch (err) {
      alert(err.message || 'Failed to create order');
    } finally {
      setSavingOrder(false);
    }
  };

  return (
    <>
      <div className="mb-4 empty:hidden"><DashFilterNote count={appointments.length} /></div>
      <AppointmentsPage 
        appointments={appointments} 
        loading={loading} 
        onAssign={handleAssign} 
        onCreateOrder={handleCreateOrder}
        isTeamMode={isTeamMode}
      />
      {showAssign && (
        <AssignAppointmentModal 
          appointment={showAssign} 
          onClose={() => setShowAssign(null)} 
          onAssigned={() => reload()} 
        />
      )}
      {showCreateOrder && (
        <CreateOrderModal 
          client={showCreateOrder.prospect}
          executiveName={showCreateOrder.assignedTo?.name || user.name}
          onClose={() => setShowCreateOrder(null)}
          onSubmit={handleOrderSubmit}
        />
      )}
    </>
  );
};
