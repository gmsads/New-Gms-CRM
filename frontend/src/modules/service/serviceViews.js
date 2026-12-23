// Which service jobs each page shows. Shared by the manager's and the executive's screens.
import { isToday } from './manager/svcFormat';

const open = (j) => j.stage !== 'done';
const soon = (j) => { if (!j.due) return false; const d = new Date(); d.setDate(d.getDate() + 2); d.setHours(23, 59, 59, 999); return new Date(j.due) <= d; };

export const PICK = {
  queue: (j) => j.stage === 'waiting',
  scheduled: (j) => j.stage === 'scheduled',
  active: (j) => j.stage === 'onsite',
  signoff: (j) => j.stage === 'signoff',
  delayed: (j) => open(j) && !!j.delayed,
  completed: (j) => j.stage === 'done',
  'due-today': (j) => open(j) && (j.dueToday || isToday(j.schedule)),
  overdue: (j) => j.late,
  risks: (j) => open(j) && (j.late || !!j.delayed || soon(j)),
};
