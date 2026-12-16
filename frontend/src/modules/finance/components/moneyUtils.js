import { useEffect, useState } from 'react';
import api from '../../../services/api';

/* Helpers shared by bank accounts, vendor payments and the vendor ledger. */

const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const inr = (n) => inrFmt.format(Number(n) || 0);
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const maskAcc = (n) => (n ? `•••• ${String(n).slice(-4)}` : '');

export const PAY_ROLES = ['ACCOUNTS', 'ADMIN', 'MD_CEO'];
export const JOB_ROLES = ['ACCOUNTS', 'ADMIN', 'MD_CEO', 'OPERATION_MANAGER'];

export const inputCls = 'w-full rounded-xl border border-paper-200 bg-white px-3 py-2.5 text-sm text-paper-900 placeholder:text-paper-400 focus:outline-none focus:ring-2 focus:ring-ink-500/30 focus:border-ink-500 disabled:bg-paper-50 disabled:text-paper-500';
export const btnPrimary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-ink-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500/40 disabled:opacity-50';
export const btnQuiet = 'inline-flex items-center justify-center gap-2 rounded-xl border border-paper-200 bg-white px-4 py-2.5 text-sm font-semibold text-paper-700 hover:bg-paper-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500/40 disabled:opacity-50';

export function useBankAccounts(token, enabled = true) {
  const [accounts, setAccounts] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    api.get('/bank-accounts', token)
      .then((r) => live && setAccounts(r.data?.accounts || []))
      .catch(() => live && setAccounts([]));
    return () => { live = false; };
  }, [token, enabled]);
  return accounts;
}
