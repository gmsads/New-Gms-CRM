// The two names on an order (backend/src/services/orderPeople.service.js):
// who closed it, which never changes, and who handles it now, when that is somebody else.
import { niceDay } from '../modules/payroll/payFormat';

/** Same list as USERS in backend/src/services/handover.service.js. */
export const CAN_ASSIGN = ['ADMIN', 'MD_CEO', 'CEO', 'MD', 'COO', 'HR', 'BRANCH_HEAD', 'SR_SALES_MANAGER', 'SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];

const shortDay = (d) => niceDay(d).replace(/ \d{4}$/, '');

/** "Left", "On leave till 8 Jan", "Not active", or nothing for someone at work. */
export const stateText = (p) => (!p ? '' : p.state === 'LEFT' ? 'Left' : p.state === 'INACTIVE' ? 'Not active' : p.state === 'AWAY' ? `On leave till ${shortDay(p.until)}` : '');

/** The person who closed the order; older data without `people` still has the name on the order. */
export const closerOf = (order) => order?.people?.closer || (order?.salesExec?.name ? { name: order.salesExec.name, role: order.salesExec.role } : typeof order?.salesExec === 'string' && order.salesExec ? { name: order.salesExec } : null);

/** "since 5 Jan 2027", "for now", or nothing. */
export const sinceText = (people) => (people?.temporary ? 'for now' : people?.since ? `since ${niceDay(people.since)}` : '');

/** The name for lists and Excel: who to go to about this order today. */
export const handledByName = (order) => (order?.people?.needsPerson ? 'Needs a new person' : (order?.people?.handler || closerOf(order))?.name || '');
