import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import api from '../../services/api';
import Modal from '../../components/ui/Modal';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import PersonSheet from './PersonSheet';
import { Chip, Empty, MonthPick } from './parts';
import { MARK_AS, plural, rs, roleName, usualMonth, niceDay } from './payFormat';

const STEPS = [['DRAFT', 'HR prepares'], ['SENT', 'Admin approves'], ['APPROVED', 'Accounts pays'], ['PAID', 'Paid']];

function Steps({ status }) {
  const at = STEPS.findIndex(([s]) => s === status);
  return (
    <ol className="grid grid-cols-4 gap-1.5">
      {STEPS.map(([s, label], i) => (
        <li key={s} aria-current={i === at ? 'step' : undefined} className={`border-t-4 pt-1.5 text-xs font-medium sm:text-sm ${i < at || status === 'PAID' ? 'border-go-500 text-go-700' : i === at ? 'border-ink-600 text-ink-800' : 'border-paper-200 text-paper-500'}`}>{label}</li>
      ))}
    </ol>
  );
}

/** One box for a note or a yes: send, approve, send back, open again. */
function Ask({ ask, onClose, onDone }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await ask.run(note.trim()); onDone(); } catch (x) { setErr(x.message || 'Could not do that.'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={ask.title} size="sm">
      <form onSubmit={go} className="space-y-4">
        <p className="text-sm text-paper-700">{ask.text}</p>
        {ask.note && <Field label={ask.note}><textarea className={inputCls} rows={3} maxLength={300} required value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
        <FormError>{err}</FormError>
        <div className="flex justify-end gap-2"><button type="button" className={btnQuiet} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Please wait…' : ask.button}</button></div>
      </form>
    </Modal>
  );
}

function SettleAll({ rows, month, token, onClose, onDone }) {
  const [as, setAs] = useState('PRESENT');
  const [reason, setReason] = useState('');
  const [skip, setSkip] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const chosen = rows.filter((r) => !skip.has(r.employee.id));
  const days = chosen.reduce((s, r) => s + r.count.NOT_MARKED, 0);
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post(`/payroll/months/${month}/days`, { employees: chosen.map((r) => r.employee.id), unmarkedOnly: true, as, reason }, token); onDone(); } catch (x) { setErr(x.message || 'Could not save.'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Days with no attendance" size="sm">
      <form onSubmit={go} className="space-y-4">
        <p className="text-sm text-paper-700">These people have working days with no check-in and no leave. Say what those days were.</p>
        <ul className="max-h-52 divide-y divide-paper-100 overflow-y-auto rounded-xl ring-1 ring-paper-200">
          {rows.map((r) => (
            <li key={r.employee.id}><label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-ink-600" checked={!skip.has(r.employee.id)} onChange={() => setSkip((s) => { const n = new Set(s); if (!n.delete(r.employee.id)) n.add(r.employee.id); return n; })} /><span className="min-w-0 flex-1 truncate font-medium text-ink-950">{r.employee.name}</span><span className="text-paper-600">{plural(r.count.NOT_MARKED, 'day')}</span></label></li>
          ))}
        </ul>
        <Field label="Count these days as"><select className={inputCls} value={as} onChange={(e) => setAs(e.target.value)}>{MARK_AS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Reason" hint="Admin sees this before approving."><input className={inputCls} required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <FormError>{err}</FormError>
        <div className="flex justify-end gap-2"><button type="button" className={btnQuiet} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={busy || !days}>{busy ? 'Saving…' : `Mark ${plural(days, 'day')}`}</button></div>
      </form>
    </Modal>
  );
}

// What is different from a full month, in a few words.
const summary = (r) => {
  if (r.out) return `Left out: ${r.outReason}`;
  const parts = [...r.cuts.map((c) => `${c.label}, ${plural(c.days, 'day')}`), r.lateDays ? `Late ${plural(r.lateDays, 'day')}` : null, ...r.additions.map((a) => a.label), ...r.deductions.filter((d) => d.code !== 'LATE').map((d) => d.label)].filter(Boolean);
  return parts.length ? parts.join('; ') : 'Full month';
};

export default function MonthTab({ token, user, admin, month: asked, setMonth, goTo }) {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked || '') ? asked : usualMonth();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [find, setFind] = useState('');
  const [show, setShow] = useState('all');
  const [open, setOpen] = useState(null);
  const [ask, setAsk] = useState(null);
  const [settling, setSettling] = useState(false);

  // Only the newest request may fill the screen: a slow answer for another month must not show under this one.
  const latest = useRef(0);
  const load = useCallback(async () => {
    latest.current += 1;
    const mine = latest.current;
    try { const r = await api.get(`/payroll/months/${month}`, token); if (mine === latest.current) { setD(r.data); setErr(''); } } catch (e) { if (mine === latest.current) setErr(e.message || 'Could not load this month.'); }
  }, [month, token]);
  useEffect(() => { setD(null); setErr(''); setOpen(null); setAsk(null); load(); }, [load]);

  const rows = useMemo(() => (d?.rows || []).filter((r) => {
    if (show === 'todo' && !r.problems.length) return false;
    if (show === 'changed' && r.net === r.salary && !r.out && !r.lateDays) return false;
    const q = find.trim().toLowerCase();
    return !q || `${r.employee.name} ${r.employee.code} ${roleName(r.employee.role)}`.toLowerCase().includes(q);
  }), [d, find, show]);

  const post = (path) => (note) => api.post(`/payroll/months/${month}/${path}`, { note }, token);
  const draft = d?.status === 'DRAFT';
  // HR cannot settle their own days, so those wait for Admin.
  const unmarked = (d?.rows || []).filter((r) => !r.out && r.count.NOT_MARKED && (admin || r.employee.id !== user?._id));
  const todo = d?.totals.problems || 0;
  const row = open && d?.rows.find((r) => r.employee.id === open);
  const t = d?.totals;

  return (
    <div className="space-y-5">
      <MonthPick month={month} onChange={setMonth} />
      {err && <FormError>{err}</FormError>}
      {!d && !err && <Empty>Working out salaries…</Empty>}
      {d && (
        <>
          <section aria-label="This month" className="space-y-5 rounded-3xl bg-white p-5 ring-1 ring-paper-200">
            <Steps status={d.status} />
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="text-sm text-paper-600">{d.label}, {plural(t.people, 'person', 'people')}</p>
                <p className="font-display text-4xl font-bold tabular-nums text-ink-950">{rs(t.net)}</p>
                <p className="mt-1 text-sm text-paper-700">
                  {rs(t.salary)} salaries{t.cuts ? `, ${rs(t.cuts)} cut for days` : ''}{t.added ? `, ${rs(t.added)} added` : ''}{t.deducted ? `, ${rs(t.deducted)} deducted` : ''}
                </p>
                {d.status !== 'DRAFT' && <p className="mt-1 text-sm text-paper-600">Sent by {d.sentBy || 'HR'} on {niceDay(d.sentAt)}{d.approvedBy ? `. Approved by ${d.approvedBy} on ${niceDay(d.approvedAt)}` : ''}.</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {draft && <button type="button" className={btnPrimary} disabled={!d.finished || todo > 0 || !t.people} onClick={() => setAsk({ title: 'Send for approval', text: `${d.label} salaries for ${plural(t.people, 'person', 'people')}, ${rs(t.net)} in all. The figures are locked until Admin answers.`, button: 'Send for approval', run: post('send') })}>Send for approval</button>}
                {d.status === 'SENT' && <button type="button" className={btnQuiet} onClick={() => setAsk({ title: admin ? 'Send back to HR' : 'Take back', text: 'The month opens again so it can be changed.', note: 'What needs to change?', button: admin ? 'Send back' : 'Take back', run: post('back') })}>{admin ? 'Send back' : 'Take back'}</button>}
                {d.status === 'SENT' && admin && <button type="button" className={btnPrimary} onClick={() => setAsk({ title: 'Approve salaries', text: `Approve ${rs(t.net)} for ${plural(t.people, 'person', 'people')}? Everyone gets their payslip and Accounts can start paying.`, button: 'Approve', run: () => api.post(`/payroll/months/${month}/approve`, { sentAt: d.sentAt }, token) })}>Approve</button>}
                {d.status === 'APPROVED' && admin && <button type="button" className={btnQuiet} onClick={() => setAsk({ title: 'Open this month again', text: 'The payslips are taken back and HR can change the month. Only possible while nobody is paid.', note: 'Why?', button: 'Open again', run: post('reopen') })}>Open again</button>}
                {d.status === 'APPROVED' && admin && <button type="button" className={btnPrimary} onClick={() => goTo('pay')}>Pay salaries</button>}
              </div>
            </div>
            {draft && d.backNote && <p className="rounded-xl bg-gold-50 px-4 py-3 text-sm text-gold-900">Sent back: {d.backNote}</p>}
            {draft && !d.finished && <p className="text-sm text-paper-600">This month is still running, so the figures will change. It can be sent on the last day or later.</p>}
            {draft && todo > 0 && (
              <div className="flex flex-col gap-3 rounded-xl bg-gold-50 px-4 py-3 sm:flex-row sm:items-center">
                <p className="flex flex-1 items-start gap-2 text-sm text-gold-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{plural(todo, 'person needs', 'people need')} something settled before this can be sent.</p>
                <div className="flex flex-wrap gap-2">
                  {show !== 'todo' && <button type="button" className={btnQuiet} onClick={() => setShow('todo')}>Show them</button>}
                  {unmarked.length > 0 && <button type="button" className={btnQuiet} onClick={() => setSettling(true)}>Settle unmarked days</button>}
                </div>
              </div>
            )}
          </section>

          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="relative flex-1"><span className="sr-only">Find a person</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-500" aria-hidden="true" /><input type="search" placeholder="Find a person" value={find} onChange={(e) => setFind(e.target.value)} className={`${inputCls} pl-9`} /></label>
            <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)} className={`${inputCls} sm:w-56`}><option value="all">Everyone</option><option value="todo">Needs settling</option><option value="changed">Not a full month</option></select>
          </div>

          {rows.length === 0 ? <Empty>{d.rows.length ? 'Nobody matches.' : 'No staff in this month.'}</Empty> : (
            <ul aria-label="Salaries" className="divide-y divide-paper-100 overflow-hidden rounded-3xl bg-white ring-1 ring-paper-200">
              {rows.map((r) => (
                <li key={r.employee.id}>
                  <button type="button" onClick={() => setOpen(r.employee.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-paper-50 sm:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink-950">{r.employee.name} <span className="font-normal text-paper-600">{roleName(r.employee.role)}</span></span>
                      <span className="block break-words text-sm text-paper-600">{summary(r)}</span>
                      {r.problems.length > 0 && <span className="mt-1.5 flex flex-wrap gap-1.5">{r.problems.map((p) => <Chip key={p.code} tone="gold">{p.text}</Chip>)}</span>}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={`block font-semibold tabular-nums ${r.net < 0 ? 'text-stop-700' : 'text-ink-950'}`}>{r.out ? 'Not paid' : rs(r.net)}</span>
                      {!r.out && r.net !== r.salary && <span className="block text-sm tabular-nums text-paper-600">of {rs(r.salary)}</span>}
                      {r.payslip && <span className="mt-1 block"><Chip tone={r.payslip.paidOn ? 'go' : 'paper'}>{r.payslip.paidOn ? 'Paid' : 'To pay'}</Chip></span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {row && <PersonSheet key={row.employee.id} row={row} month={month} label={d.label} token={token} canEdit={draft && (admin || row.employee.id !== user?._id)} own={!admin && row.employee.id === user?._id} settings={d.settings} onClose={() => setOpen(null)} onSaved={load} goTo={goTo} />}
      {ask && <Ask ask={ask} onClose={() => { setAsk(null); load(); }} onDone={() => { setAsk(null); load(); }} />}
      {settling && <SettleAll rows={unmarked} month={month} token={token} onClose={() => setSettling(false)} onDone={() => { setSettling(false); load(); }} />}
    </div>
  );
}
