import { useEffect, useState } from 'react';
import api from '../../services/api';
import { istToday, niceDay, plural, roleName, rs } from '../payroll/payFormat';

// Words shared by the exit, handover, company items, letters and employee pages.
export { istToday, niceDay, plural, roleName, rs };

export const EXIT = { NOTICE: ['On notice', 'gold'], LEFT: ['Left, still open', 'stop'], CLOSED: ['Finished', 'go'], WITHDRAWN: ['Stayed', 'plain'] };
export const EXIT_TYPES = [['RESIGNED', 'Resigned'], ['TERMINATED', 'Asked to leave'], ['RETIRED', 'Retired'], ['CONTRACT_ENDED', 'Contract ended']];
export const ASSET = { IN_STOCK: ['In stock', 'go'], GIVEN: ['With staff', 'gold'], LOST: ['Lost', 'stop'], RETIRED: ['No longer used', 'plain'] };
export const ASSET_TYPES = ['Laptop', 'Desktop', 'Phone', 'SIM card', 'ID card', 'Access card', 'Keys', 'Vehicle', 'Uniform', 'Tools', 'Other'];
export const CONDITIONS = ['New', 'Good', 'Worn', 'Damaged'];
export const ASSET_ACTION = { ADDED: 'Added', GIVEN: 'Given', RETURNED: 'Taken back', LOST: 'Lost', RETIRED: 'No longer used', BACK_IN_STOCK: 'Back in stock' };
export const CHARGE = { DUE: ['Not paid', 'stop'], PAID: ['Paid', 'go'], SALARY: ['From salary', 'go'], WAIVED: ['Dropped', 'plain'] };
export const LETTERS = [
  ['EXPERIENCE_LETTER', 'Experience letter'], ['RELIEVING_LETTER', 'Relieving letter'], ['HIKE_LETTER', 'Salary hike letter'], ['SALARY_CERTIFICATE', 'Salary certificate'],
  ['PROMOTION_LETTER', 'Promotion letter'], ['OFFER_LETTER', 'Offer letter'], ['APPOINTMENT_LETTER', 'Appointment letter'], ['TRANSFER_LETTER', 'Transfer letter'], ['WARNING_LETTER', 'Warning letter'],
];
export const isAdmin = (u) => ['ADMIN', 'MD_CEO', 'CEO', 'MD'].includes(u?.role);
export const isWorking = (p) => ['ACTIVE', 'PROBATION'].includes(p?.status);

/** Staff for a pick list: working people only, unless `all`. */
export function useStaff(token, { all = false, open = true } = {}) {
  const [people, setPeople] = useState([]);
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    api.get('/employees?limit=1000', token).then((r) => {
      const list = Array.isArray(r) ? r : r.employees || r.data || [];
      if (live) setPeople(list.filter((p) => p.role !== 'VENDOR' && (all || isWorking(p))).sort((a, b) => (a.name || '').localeCompare(b.name || '')));
    }).catch(() => {});
    return () => { live = false; };
  }, [token, all, open]);
  return people;
}

/** What the server says after someone's login or notice changed, in one sentence. */
export const saidOf = (name, r = {}) => [
  r.status === 'NOTICE' ? `${name} is on notice.` : `${name}'s login is off.`,
  r.moved ? `${plural(r.moved, 'record')} went to ${r.manager?.name || 'the manager'} to share out.` : '', r.problem || '',
].filter(Boolean).join(' ');
