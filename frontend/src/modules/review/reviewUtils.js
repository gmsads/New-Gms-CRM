import { useEffect, useMemo, useState } from 'react';

/* Words and helpers for the finance, report and audit screens. */

export const PAGE = 25;
// Whole rupees stay short; anything with paise shows both digits.
const money = (digits) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: digits, maximumFractionDigits: digits });
const whole = money(0);
const paise = money(2);
export const rs = (n) => { const v = Math.round((Number(n) || 0) * 100) / 100; return (Number.isInteger(v) ? whole : paise).format(v); };
const IST = { timeZone: 'Asia/Kolkata' };
export const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { ...IST, day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const time = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { ...IST, hour: 'numeric', minute: '2-digit' }) : '');

const sentence = (s) => { const t = String(s).replace(/_/g, ' ').toLowerCase().trim(); return t ? t[0].toUpperCase() + t.slice(1) : '—'; };
const ROLES = { MD_CEO: 'MD / CEO', CEO: 'CEO', MD: 'MD', COO: 'COO', HR: 'HR', IT: 'IT', SALES_EXEC: 'Sales executive', SR_SALES_EXEC: 'Senior sales executive', SERVICE_EXEC: 'Service executive', PRODUCTION_EXEC: 'Production executive', OPERATION_EXEC: 'Operations executive', FIELD_EXEC: 'Field executive', OPERATION_MANAGER: 'Operations manager', SR_SALES_MANAGER: 'Senior sales manager' };
export const roleName = (r) => (r ? ROLES[r] || sentence(r) : '');

const ACTIONS = {
  LOGIN: 'Signed in', PROFILE_UPDATED: 'Employee details changed', PASSWORD_CHANGED: 'Changed own password', PASSWORD_RESET: 'Password reset for employee',
  EMPLOYEE_CREATED: 'Employee added', EMPLOYEE_DEACTIVATED: 'Employee made inactive', EMPLOYEE_SUSPENDED: 'Employee suspended', EMPLOYEE_REACTIVATED: 'Employee made active again',
  APPROVAL_GRANTED: 'Low advance approved', APPROVAL_REJECTED: 'Low advance rejected', ADVANCE_EXCEPTION_APPROVED: 'Low advance approved',
  LEAVE_HR_APPROVED: 'Leave approved by HR', LEAVE_HR_REJECTED: 'Leave rejected by HR', LEAVE_ADMIN_APPROVED: 'Leave approved by Admin', LEAVE_ADMIN_REJECTED: 'Leave rejected by Admin',
  LEAVE_SUBMITTED: 'Leave asked for', SALARY_DECIDED: 'Salary change decided', ADVANCE_DECIDED: 'Salary advance decided', SALARY_APPROVED: 'Salary change approved', SALARY_REJECTED: 'Salary change rejected',
  ADVANCE_APPROVED: 'Salary advance approved', ADVANCE_REJECTED: 'Salary advance rejected', PAYMENT_AUTO_VERIFIED: 'Online payment verified automatically', REFUND_WITHDRAWN: 'Refund request taken back',
  EMPLOYEE_DELETED: 'Employee deleted', EMPLOYEE_DELETE_REQUESTED: 'Asked to delete an employee', EMPLOYEE_DELETE_REJECTED: 'Employee delete not approved', EMPLOYEE_DELETE_CANCELLED: 'Employee delete request cancelled', EMPLOYEE_RESTORED: 'Deleted employee brought back',
  ORDER_SETTLED: 'Order balance settled', ORDER_SETTLEMENT_UNDONE: 'Order settlement undone', ORDER_SETTLEMENT_REQUESTED: 'Asked to settle an order balance', ORDER_SETTLEMENT_REJECTED: 'Order settlement not approved', ORDER_SETTLEMENT_CANCELLED: 'Order settlement request cancelled',
  CLIENT_ORDER_APPROVED: 'Order approved for a client with old dues', CLIENT_ORDER_REJECTED: 'Order not approved for a client with old dues',
  DELAY_APPROVED: 'New delivery date approved', DELAY_DISMISSED: 'Late order: client not told',
};
export const actionName = (a) => ACTIONS[a] || sentence(a);
/** "SALARY_DECIDED" with its decision becomes "SALARY_APPROVED". */
export const actionOf = (r) => (r.decision ? r.action.replace('DECIDED', r.decision) : r.action);
export const actionTone = (a) => (/REJECT|DECLIN|DEACTIV|SUSPEND|DELETE/.test(a) ? 'stop' : /APPROV|VERIFIED|REACTIV/.test(a) ? 'go' : 'plain');

const FIELDS = { panNumber: 'PAN', aadhaarNumber: 'Aadhaar', currentSalary: 'Salary', gstNumber: 'GST number', salesExec: 'Sales person', lineItems: 'Items', clientSnapshot: 'Client details', timeline: 'History', grandTotal: 'Total' };
export const fieldNames = (list = []) => {
  const names = [...new Set(list.map((f) => FIELDS[f] || sentence(String(f).split('.').pop().replace(/([a-z])([A-Z])/g, '$1 $2'))))];
  return names.length > 6 ? `${names.slice(0, 6).join(', ')} and ${names.length - 6} more` : names.join(', ');
};

/** "Chrome on Windows" from the browser's long description. */
export const deviceName = (ua = '') => {
  if (!ua) return '';
  const app = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Other app';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${app} on ${os}` : app;
};

export const STAGES = [
  ['Draft', 'Draft'], ['Pending_Approval', 'Waiting for approval'], ['Confirmed', 'Confirmed'], ['Design_Pending', 'Design not started'],
  ['Design_InProgress', 'Design in progress'], ['Design_Review', 'Design with client'], ['Design_Approved', 'Design approved'], ['In_Production', 'In production'],
  ['Ready_To_Deliver', 'Ready to deliver'], ['Delivered', 'Delivered'], ['Completed', 'Completed'], ['Cancelled', 'Cancelled'],
];

/** Filters that go back to page 1 when changed. The search box waits until typing stops. */
export function useFilters(start = {}) {
  const [f, setF] = useState({ search: '', from: '', to: '', page: 1, ...start });
  const [search, setSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSearch(f.search.trim()), 350);
    return () => clearTimeout(t);
  }, [f.search]);
  const query = useMemo(() => {
    const q = new URLSearchParams();
    Object.entries({ ...f, search }).forEach(([k, v]) => v && q.set(k, v));
    return q.toString();
  }, [f, search]);
  const set = (patch) => setF((old) => ({ ...old, page: 1, ...patch }));
  return { f, set, query };
}
