import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Plus, Trash2, RefreshCw, Info } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import api from '../../../services/api';
import Modal from '../../../components/ui/Modal';
import DateInput from '../../../components/ui/DateInput';
import { Field, FormError } from '../components/money';
import { inr, inputCls, btnPrimary, btnQuiet, PAY_ROLES, todayISO } from '../components/moneyUtils';

// Cash book: each account's opening and closing balance for a day, and the day's expenses,
// credit given / returned, other income and transfers. Client order payments and vendor
// payments are counted in automatically.

const KIND_HELP = {
  Expense: 'Office spending: rent, fuel, tea, repairs…',
  'Credit given': 'Money lent or advanced to someone',
  'Credit returned': 'Lent money coming back',
  'Other income': 'Money in that is not a client order payment',
  Transfer: 'Moving money between our own accounts, e.g. cash deposited in the bank',
};
const KIND_TONE = {
  Expense: 'bg-stop-50 text-stop-700', 'Credit given': 'bg-gold-50 text-gold-800',
  'Credit returned': 'bg-go-50 text-go-700', 'Other income': 'bg-go-50 text-go-700', Transfer: 'bg-ink-50 text-ink-700',
};
const METHODS = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Other'];
const isOut = (k) => k === 'Expense' || k === 'Credit given';

function EntryModal({ open, onClose, onSaved, token, date, accounts, options }) {
  const live = accounts.filter((a) => a.isActive);
  const blank = () => ({ kind: 'Expense', category: '', amount: '', account: live.find((a) => a.type === 'Cash')?.id || live[0]?.id || '', toAccount: '', party: '', method: 'Cash', note: '', date });
  const [form, setForm] = useState(blank);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (p) => setForm((f) => ({ ...f, ...p }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      await api.post('/cash-book', form, token);
      onSaved();
    } catch (x) { setErr(x.message || 'Could not save.'); } finally { setBusy(false); }
  };
  const partyLabel = { Expense: 'Paid to', 'Credit given': 'Given to', 'Credit returned': 'Returned by', 'Other income': 'Received from' }[form.kind];

  return (
    <Modal open={open} onClose={onClose} title="Add to cash book" size="sm">
      <form onSubmit={submit} className="space-y-4">
        <Field label="What is it?" hint={KIND_HELP[form.kind]}>
          <select className={inputCls} value={form.kind} onChange={(e) => set({ kind: e.target.value })}>
            {options.kinds.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </Field>
        {form.kind === 'Expense' && (
          <Field label="Expense type">
            <select className={inputCls} value={form.category} onChange={(e) => set({ category: e.target.value })} required>
              <option value="">Pick one</option>
              {options.categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)">
            <input className={inputCls} type="number" inputMode="decimal" min="0.01" step="0.01" required value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
          </Field>
          <Field label="Date">
            <DateInput value={form.date} max={todayISO()} onChange={(e) => set({ date: e.target.value })} className={inputCls} />
          </Field>
        </div>
        <div className={form.kind === 'Transfer' ? 'grid grid-cols-2 gap-3' : ''}>
          <Field label={form.kind === 'Transfer' ? 'From account' : isOut(form.kind) ? 'Paid from' : 'Received into'}>
            <select className={inputCls} value={form.account} onChange={(e) => set({ account: e.target.value })} required>
              <option value="">Pick an account</option>
              {live.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          {form.kind === 'Transfer' && (
            <Field label="To account">
              <select className={inputCls} value={form.toAccount} onChange={(e) => set({ toAccount: e.target.value })} required>
                <option value="">Pick an account</option>
                {live.filter((a) => a.id !== form.account).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          )}
        </div>
        {form.kind !== 'Transfer' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={partyLabel}><input className={inputCls} value={form.party} onChange={(e) => set({ party: e.target.value })} maxLength={120} /></Field>
            <Field label="Paid by">
              <select className={inputCls} value={form.method} onChange={(e) => set({ method: e.target.value })}>
                {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
          </div>
        )}
        <Field label="Note"><input className={inputCls} value={form.note} onChange={(e) => set({ note: e.target.value })} maxLength={500} placeholder="Optional" /></Field>
        <FormError>{err}</FormError>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnQuiet} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

function Tile({ label, value, sub, tone = 'text-ink-950' }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-paper-200">
      <div className="text-xs font-medium text-paper-500">{label}</div>
      <div className={`mt-0.5 font-display text-2xl font-bold tabular-nums ${tone}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-paper-500">{sub}</div>}
    </div>
  );
}

export default function CashBook() {
  const { user } = useAuth();
  const token = user?.token;
  const canEdit = PAY_ROLES.includes(user?.role);
  const [date, setDate] = useState(todayISO());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    api.get(`/cash-book?date=${date}`, token)
      .then((r) => { setData(r.data); setError(''); })
      .catch((e) => setError(e.message || 'Could not load the cash book.'));
  }, [date, token]);
  useEffect(() => { load(); }, [load]);

  const remove = async (e) => {
    if (!window.confirm(`Remove this ${e.kind.toLowerCase()} of ${inr(e.amount)}?`)) return;
    try { await api.delete(`/cash-book/${e.id}`, token); load(); } catch (x) { setError(x.message || 'Could not remove it.'); }
  };

  const d = data;
  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-ink-700 text-white"><BookOpen className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-2xl font-bold text-ink-950">Cash book</h1>
            <p className="text-sm text-paper-500">Opening and closing balances, expenses and credit for the day</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateInput value={date} max={todayISO()} onChange={(e) => setDate(e.target.value || todayISO())} aria-label="Day" className="w-40 h-11 rounded-xl border border-paper-200 bg-white px-3 text-sm" />
          <button type="button" onClick={load} className={btnQuiet} aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
          {canEdit && <button type="button" onClick={() => setAdding(true)} className={btnPrimary} disabled={!d?.accounts.some((a) => a.isActive)}><Plus className="h-4 w-4" />Add entry</button>}
        </div>
      </header>

      {error && <div role="alert" className="rounded-2xl bg-stop-50 px-4 py-3 text-sm text-stop-700">{error}</div>}
      {!d && !error && <div className="h-64 animate-pulse rounded-3xl bg-paper-100" />}

      {d && (
        <>
          {d.accounts.length === 0 ? (
            <div className="rounded-3xl bg-gold-50 p-5 text-sm text-gold-900">
              First add your cash box and bank accounts with their opening balance under <Link to="/finance/banks" className="font-semibold underline">Bank accounts</Link>. Then balances and entries will show here.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Tile label="Opening balance" value={inr(d.totals.opening)} sub={`Cash in hand ${inr(d.cashInHand.opening)}`} />
                <Tile label="Money in" value={inr(d.totals.in)} tone="text-go-700" />
                <Tile label="Money out" value={inr(d.totals.out)} tone="text-stop-700" />
                <Tile label="Closing balance" value={inr(d.totals.closing)} sub={`Cash in hand ${inr(d.cashInHand.closing)}`} />
              </div>

              <section className="overflow-hidden rounded-3xl bg-white ring-1 ring-paper-200">
                <h2 className="px-5 pt-4 pb-2 font-semibold text-ink-950">Accounts</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="border-y border-paper-100 text-left text-xs text-paper-500">
                      <th className="px-5 py-2 font-medium">Account</th><th className="px-3 py-2 text-right font-medium">Opening</th>
                      <th className="px-3 py-2 text-right font-medium">In</th><th className="px-3 py-2 text-right font-medium">Out</th>
                      <th className="px-5 py-2 text-right font-medium">Closing</th>
                    </tr></thead>
                    <tbody>
                      {d.accounts.map((a) => (
                        <tr key={a.id} className={`border-b border-paper-100 last:border-0 ${a.isActive ? '' : 'text-paper-400'}`}>
                          <td className="px-5 py-3"><div className="font-semibold text-ink-950">{a.name}</div><div className="text-xs text-paper-500">{a.type}{a.isActive ? '' : ', not in use'}</div></td>
                          {a.notStarted ? <td colSpan={4} className="px-5 py-3 text-right text-xs text-paper-400">Opening date is after this day</td> : (
                            <>
                              <td className="px-3 py-3 text-right tabular-nums">{inr(a.opening)}</td>
                              <td className="px-3 py-3 text-right tabular-nums text-go-700">{a.in ? inr(a.in) : '–'}</td>
                              <td className="px-3 py-3 text-right tabular-nums text-stop-700">{a.out ? inr(a.out) : '–'}</td>
                              <td className="px-5 py-3 text-right font-semibold tabular-nums text-ink-950">{inr(a.closing)}</td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="flex gap-2 border-t border-paper-100 px-5 py-3 text-xs text-paper-500">
                  <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Client order payments are counted in automatically{d.receiptRule.cash ? `: cash to ${d.receiptRule.cash}, other methods to ${d.receiptRule.other}` : ''}. Vendor payments come out of the account they were paid from.</span>
                </p>
              </section>
            </>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Expenses" value={inr(d.expenses.total)} tone={d.expenses.total ? 'text-stop-700' : 'text-ink-950'} sub={`${d.expenses.count} entries, ${inr(d.expenses.monthTotal)} this month`} />
            <Tile label="Credit given" value={inr(d.credit.givenToday)} sub={`${inr(d.credit.outstanding)} not yet returned`} />
            <Tile label="Credit returned" value={inr(d.credit.returnedToday)} tone="text-go-700" />
            <Tile label="Other income" value={inr(d.otherIncome)} tone="text-go-700" />
          </div>

          {d.expenses.byCategory.length > 0 && (
            <section className="rounded-3xl bg-white p-5 ring-1 ring-paper-200">
              <h2 className="mb-3 font-semibold text-ink-950">Expenses by type</h2>
              <ul className="space-y-2">
                {d.expenses.byCategory.map((c) => (
                  <li key={c.category} className="flex items-center gap-3 text-sm">
                    <span className="w-40 shrink-0 truncate text-ink-900">{c.category}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-paper-100"><span className="block h-full rounded-full bg-stop-500" style={{ width: `${(c.amount / d.expenses.total) * 100}%` }} /></span>
                    <span className="w-24 shrink-0 text-right font-semibold tabular-nums">{inr(c.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-3xl bg-white ring-1 ring-paper-200">
            <h2 className="px-5 pt-4 pb-2 font-semibold text-ink-950">Entries {d.isToday ? 'today' : 'on this day'}</h2>
            {d.entries.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-paper-500">Nothing entered for this day.{canEdit ? ' Use "Add entry" to record an expense, credit or transfer.' : ''}</p>
            ) : (
              <ul className="divide-y divide-paper-100">
                {d.entries.map((e) => (
                  <li key={e.id} className="flex items-start gap-3 px-5 py-3">
                    <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${KIND_TONE[e.kind]}`}>{e.kind}</span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-ink-950">{e.category || e.party || (e.kind === 'Transfer' ? `${e.account?.name} to ${e.toAccount?.name}` : e.kind)}</div>
                      <div className="text-xs text-paper-500">
                        {[e.kind !== 'Transfer' && e.category && e.party, e.kind !== 'Transfer' && e.account?.name, e.method, e.note, e.by && `by ${e.by}`].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <span className={`shrink-0 font-semibold tabular-nums ${isOut(e.kind) ? 'text-stop-700' : e.kind === 'Transfer' ? 'text-ink-700' : 'text-go-700'}`}>
                      {isOut(e.kind) ? '−' : e.kind === 'Transfer' ? '' : '+'}{inr(e.amount)}
                    </span>
                    {canEdit && e.fromPayroll && <Link to="/payroll" className="shrink-0 text-sm font-semibold text-ink-700 underline">Payroll</Link>}
                    {canEdit && !e.fromPayroll && (
                      <button type="button" onClick={() => remove(e)} className="shrink-0 rounded-lg p-1.5 text-paper-400 hover:bg-stop-50 hover:text-stop-700" aria-label={`Remove ${e.kind} of ${inr(e.amount)}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {adding && <EntryModal open onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }}
            token={token} date={date} accounts={d.accounts} options={d.options} />}
        </>
      )}
    </div>
  );
}
