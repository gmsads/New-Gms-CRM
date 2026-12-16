import DateInput from '../../../components/ui/DateInput';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Landmark, Wallet, Banknote, Plus, Pencil, Lock } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import api from '../../../services/api';
import Modal from '../../../components/ui/Modal';
import { SkeletonLoader } from '../../../components/ui/ResponsiveComponents';
import { Field, FormError, Segmented } from '../components/money';
import { inr, fmtDate, maskAcc, inputCls, btnPrimary, btnQuiet, PAY_ROLES, todayISO } from '../components/moneyUtils';

const TYPE_ICON = { Bank: Landmark, Cash: Banknote, 'UPI / Wallet': Wallet };
const TYPES = ['Bank', 'Cash', 'UPI / Wallet'];

function AccountForm({ open, onClose, onSaved, token, account }) {
  const blank = () => ({
    name: account?.name || '', type: account?.type || 'Bank', bankName: account?.bankName || '',
    accountHolder: account?.accountHolder || '', accountNumber: account?.accountNumber || '', ifsc: account?.ifsc || '',
    branchName: account?.branchName || '', upiId: account?.upiId || '',
    openingBalance: account ? String(account.openingBalance ?? 0) : '', openingDate: account?.openingDate ? account.openingDate.slice(0, 10) : todayISO(),
    notes: account?.notes || '',
  });
  const [form, setForm] = useState(blank);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [openKey, setOpenKey] = useState(0);
  if (open && openKey === 0) { setOpenKey(1); setForm(blank()); setError(''); }
  if (!open && openKey !== 0) setOpenKey(0);
  const set = (p) => setForm((f) => ({ ...f, ...p }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const body = { ...form, openingBalance: Number(form.openingBalance) || 0 };
      if (account) await api.patch(`/bank-accounts/${account._id}`, body, token);
      else await api.post('/bank-accounts', body, token);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'The account was not saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={account ? `Edit ${account.name}` : 'Add an account'} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Kind of account">
          <Segmented options={TYPES} value={form.type} onChange={(t) => set({ type: t })} />
        </Field>
        <Field label="Name" hint="The name your team will pick when paying, for example HDFC Current">
          <input className={inputCls} required maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        {form.type === 'Bank' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Bank"><input className={inputCls} value={form.bankName} onChange={(e) => set({ bankName: e.target.value })} /></Field>
              <Field label="Branch"><input className={inputCls} value={form.branchName} onChange={(e) => set({ branchName: e.target.value })} /></Field>
            </div>
            <Field label="Account holder"><input className={inputCls} value={form.accountHolder} onChange={(e) => set({ accountHolder: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Account number"><input className={inputCls} inputMode="numeric" value={form.accountNumber} onChange={(e) => set({ accountNumber: e.target.value })} /></Field>
              <Field label="IFSC"><input className={`${inputCls} uppercase`} value={form.ifsc} onChange={(e) => set({ ifsc: e.target.value })} /></Field>
            </div>
          </>
        )}
        {form.type === 'UPI / Wallet' && (
          <Field label="UPI ID or wallet number"><input className={inputCls} value={form.upiId} onChange={(e) => set({ upiId: e.target.value })} /></Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Opening balance (₹)"><input className={inputCls} type="number" inputMode="decimal" step="0.01" value={form.openingBalance} onChange={(e) => set({ openingBalance: e.target.value })} /></Field>
          <Field label="As on"><DateInput className={inputCls} value={form.openingDate} onChange={(e) => set({ openingDate: e.target.value })} /></Field>
        </div>
        <FormError>{error}</FormError>
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose} className={`${btnQuiet} flex-1`}>Cancel</button>
          <button type="submit" disabled={saving} className={`${btnPrimary} flex-1`}>{saving ? 'Saving…' : account ? 'Save changes' : 'Add account'}</button>
        </div>
      </form>
    </Modal>
  );
}

function AccountCard({ a, canEdit, onEdit, onClose, onReopen }) {
  const Icon = TYPE_ICON[a.type] || Landmark;
  const sub = a.type === 'Bank'
    ? [a.bankName, maskAcc(a.accountNumber), a.ifsc].filter(Boolean).join('  ·  ')
    : a.type === 'UPI / Wallet' ? a.upiId : 'Cash in hand';
  return (
    <article className={`rounded-2xl border bg-white p-5 ${a.isActive ? 'border-paper-200' : 'border-dashed border-paper-300 opacity-70'}`}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink-50 text-ink-700"><Icon className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-paper-900 truncate">{a.name}{!a.isActive && <span className="ml-2 text-xs font-medium text-paper-500">Closed</span>}</h3>
          <p className="text-sm text-paper-500 truncate">{sub || a.type}</p>
        </div>
        {canEdit && (
          <div className="flex gap-1">
            <button type="button" onClick={onEdit} aria-label={`Edit ${a.name}`} className="rounded-lg p-2 text-paper-500 hover:bg-paper-100 hover:text-paper-900"><Pencil className="h-4 w-4" /></button>
            {a.isActive
              ? <button type="button" onClick={onClose} aria-label={`Close ${a.name}`} title="Close account" className="rounded-lg p-2 text-paper-500 hover:bg-paper-100 hover:text-stop-700"><Lock className="h-4 w-4" /></button>
              : <button type="button" onClick={onReopen} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-ink-700 hover:bg-ink-50">Reopen</button>}
          </div>
        )}
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-paper-100 pt-4">
        <div><dt className="text-xs text-paper-500">Opening</dt><dd className="mt-0.5 font-semibold text-paper-900 tabular-nums">{inr(a.openingBalance)}</dd></div>
        <div><dt className="text-xs text-paper-500">Paid out this month</dt><dd className="mt-0.5 font-semibold text-paper-900 tabular-nums">{inr(a.paidOutThisMonth)}</dd></div>
        <div><dt className="text-xs text-paper-500">Paid out in all</dt><dd className="mt-0.5 font-semibold text-paper-900 tabular-nums">{inr(a.paidOut)}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-paper-500">
        {a.payments ? `${a.payments} vendor ${a.payments === 1 ? 'payment' : 'payments'}, last on ${fmtDate(a.lastPaidAt)}` : 'No vendor payments from this account yet'}
      </p>
    </article>
  );
}

export default function BankAccounts() {
  const { user } = useAuth();
  const canEdit = PAY_ROLES.includes(user.role);
  const [accounts, setAccounts] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // null closed, {} new, account to edit
  const [notice, setNotice] = useState('');

  const load = useCallback(() => {
    api.get('/bank-accounts', user.token)
      .then((r) => { setAccounts(r.data?.accounts || []); setError(''); })
      .catch((e) => { setAccounts([]); setError(e.message || 'Could not load accounts.'); });
  }, [user.token]);
  useEffect(() => { load(); }, [load]);

  const closeAccount = async (a) => {
    if (!window.confirm(`Close "${a.name}"? It won't be offered for new payments. Its history stays.`)) return;
    try {
      const r = await api.delete(`/bank-accounts/${a._id}`, user.token);
      setNotice(r?.message || `"${a.name}" was removed.`);
      load();
    } catch (e) { setNotice(e.message); }
  };
  const reopen = async (a) => {
    try { await api.patch(`/bank-accounts/${a._id}`, { isActive: true }, user.token); load(); } catch (e) { setNotice(e.message); }
  };

  const active = (accounts || []).filter((a) => a.isActive);
  const closed = (accounts || []).filter((a) => !a.isActive);
  const monthOut = active.reduce((s, a) => s + a.paidOutThisMonth, 0);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-paper-900">Bank accounts</h1>
          <p className="mt-1 text-sm text-paper-500">
            Where the company's money is kept. Every vendor payment says which account it came from.
          </p>
        </div>
        {canEdit && <button type="button" onClick={() => setEditing({})} className={btnPrimary}><Plus className="h-4 w-4" /> Add account</button>}
      </header>

      {notice && <p className="rounded-xl border border-paper-200 bg-paper-50 px-4 py-2.5 text-sm text-paper-700">{notice}</p>}
      {error && <FormError>{error}</FormError>}

      {accounts === null ? <SkeletonLoader /> : accounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-paper-300 bg-white p-10 text-center">
          <Landmark className="mx-auto h-8 w-8 text-paper-400" />
          <h2 className="mt-3 font-semibold text-paper-900">Add your bank accounts</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-paper-500">Add each bank account and the office cash box, so payments to vendors and labour can be tracked by account.</p>
          {canEdit && <button type="button" onClick={() => setEditing({})} className={`${btnPrimary} mt-5`}><Plus className="h-4 w-4" /> Add account</button>}
        </div>
      ) : (
        <>
          <p className="text-sm text-paper-600">
            <span className="font-semibold text-paper-900 tabular-nums">{inr(monthOut)}</span> paid to vendors this month from {active.length} {active.length === 1 ? 'account' : 'accounts'}.{' '}
            <Link to="/vendors/payments" className="font-medium text-ink-700 hover:underline">See vendor payments</Link>
          </p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {active.map((a) => <AccountCard key={a._id} a={a} canEdit={canEdit} onEdit={() => setEditing(a)} onClose={() => closeAccount(a)} />)}
          </div>
          {closed.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold text-paper-600">Closed accounts</h2>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {closed.map((a) => <AccountCard key={a._id} a={a} canEdit={canEdit} onEdit={() => setEditing(a)} onReopen={() => reopen(a)} />)}
              </div>
            </section>
          )}
          <p className="text-xs text-paper-500">Client payments aren't linked to these accounts yet, so the amounts above show money paid out, not a live balance.</p>
        </>
      )}

      <AccountForm open={editing !== null} onClose={() => setEditing(null)} onSaved={load} token={user.token} account={editing?._id ? editing : null} />
    </div>
  );
}
