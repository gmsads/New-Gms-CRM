import { useState } from 'react';
import api from '../../services/api';
import Modal from '../../components/ui/Modal';
import DateInput from '../../components/ui/DateInput';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { DayCalendar, PayLines } from './parts';
import { MARK_AS, istToday, niceDay, plural, roleName, rs } from './payFormat';

/** One person's month: every day, every line of the pay, and what HR can change. */
export default function PersonSheet({ row, month, label, token, canEdit, own, settings, onClose, onSaved, goTo }) {
  const [picked, setPicked] = useState(() => new Set());
  const [as, setAs] = useState('PRESENT');
  const [reason, setReason] = useState('');
  const [more, setMore] = useState({ overtimeHours: row.change.overtimeHours || '', tds: row.change.tds || '', lastDay: row.change.lastDay || '' });
  const [outReason, setOutReason] = useState(row.outReason || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const today = istToday();
  const lastKey = row.days[row.days.length - 1].key;
  const settled = row.days.filter((d) => d.fixed);

  const run = async (fn, done) => {
    setBusy(true); setErr(''); setMsg('');
    try { await fn(); await onSaved(); setMsg(done); } catch (e) { setErr(e.message || 'Could not save.'); } finally { setBusy(false); }
  };
  const mark = (value) => run(async () => { await api.post(`/payroll/months/${month}/days`, { employees: [row.employee.id], dates: [...picked], as: value, reason }, token); setPicked(new Set()); setReason(''); }, 'Days saved.');
  const change = (body, done) => run(() => api.put(`/payroll/months/${month}/people/${row.employee.id}`, body, token), done);
  const canPick = (d) => d.key <= today && !['NOT_JOINED', 'LEFT'].includes(d.state);

  return (
    <Modal open onClose={onClose} title={`${row.employee.name}, ${label}`} size="lg">
      <div className="space-y-6">
        <div className="grid gap-6 md:grid-cols-2">
          <section aria-label="Pay">
            <p className="text-sm text-paper-600">{roleName(row.employee.role)}{row.employee.code ? `, ${row.employee.code}` : ''}</p>
            <PayLines p={row} />
            <p className="mt-2 text-xs text-paper-600">One day is {rs(row.perDay)} ({rs(row.salary)} ÷ {row.basis} days). {row.lateDays ? `Late on ${plural(row.lateDays, 'day')}${settings.lateFine ? '' : ', shown only, not cut'}.` : ''}</p>
            {row.employer?.length > 0 && <p className="mt-1 text-xs text-paper-600">The company also pays {row.employer.map((e) => `${rs(e.amount)} ${e.label}`).join(', ')}.</p>}
            {row.problems.map((p) => <p key={p.code} className="mt-2 rounded-xl bg-gold-50 px-3 py-2 text-sm text-gold-900">{p.text}.{p.code === 'SALARY' && <> <button type="button" className="font-semibold underline" onClick={() => goTo('salaries')}>Set the salary</button></>}</p>)}
            {row.notes.map((n) => <p key={n} className="mt-2 text-sm text-paper-700">{n}.</p>)}
          </section>
          <section aria-label="Days">
            {row.director ? <p className="text-sm text-paper-700">Directors do not check in, so attendance does not change this salary.</p>
              : <DayCalendar days={row.days} picked={picked} canPick={canPick} onPick={canEdit ? (k) => setPicked((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; }) : null} />}
            {canEdit && !row.director && (picked.size === 0
              ? <p className="mt-3 text-sm text-paper-700">Tap days to change what they count as.</p>
              : (
                <form className="mt-3 space-y-3 rounded-2xl bg-paper-50 p-3" onSubmit={(e) => { e.preventDefault(); mark(as); }}>
                  <Field label={`Count ${plural(picked.size, 'day')} as`}><select className={inputCls} value={as} onChange={(e) => setAs(e.target.value)}>{MARK_AS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
                  <Field label="Reason" hint="Admin sees this before approving."><input className={inputCls} required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
                  <div className="flex flex-wrap gap-2"><button type="submit" className={btnPrimary} disabled={busy}>Save days</button>{settled.some((d) => picked.has(d.key)) && <button type="button" className={btnQuiet} disabled={busy} onClick={() => mark('CLEAR')}>Back to attendance</button>}<button type="button" className={btnQuiet} onClick={() => setPicked(new Set())}>Cancel</button></div>
                </form>
              ))}
            {settled.length > 0 && (
              <div className="mt-3">
                <h3 className="text-sm font-semibold text-ink-950">Settled by HR</h3>
                <ul className="mt-1 space-y-0.5 text-sm text-paper-700">{settled.map((d) => <li key={d.key}>{niceDay(d.key)}: {d.note}</li>)}</ul>
              </div>
            )}
          </section>
        </div>

        {canEdit && (
          <section aria-label="Other changes" className="space-y-4 border-t border-paper-200 pt-5">
            <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); change(more, 'Saved.'); }}>
              <Field label="Overtime hours" hint={settings.overtime?.mode === 'OFF' ? 'Overtime pay is off in Settings.' : ''}><input type="number" inputMode="decimal" min="0" max="400" step="0.25" className={inputCls} value={more.overtimeHours} onChange={(e) => setMore({ ...more, overtimeHours: e.target.value })} /></Field>
              <Field label="Income tax to cut (₹)" hint="TDS, if your accountant asks for it."><input type="number" inputMode="numeric" min="0" step="1" className={inputCls} value={more.tds} onChange={(e) => setMore({ ...more, tds: e.target.value })} /></Field>
              <Field label="Last working day" hint="Only if they left this month."><DateInput aria-label="Last working day" min={`${month}-01`} max={lastKey} value={more.lastDay} onChange={(e) => setMore({ ...more, lastDay: e.target.value })} className={inputCls} /></Field>
              <div className="flex flex-wrap gap-2 sm:col-span-3"><button type="submit" className={btnPrimary} disabled={busy}>Save</button>{row.change.lastDay && <button type="button" className={btnQuiet} disabled={busy} onClick={() => { setMore({ ...more, lastDay: '' }); change({ lastDay: '' }, 'Last day removed.'); }}>Remove last day</button>}</div>
            </form>
            {row.out
              ? <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-paper-50 p-3 text-sm text-paper-800"><span className="flex-1">Left out this month: {row.outReason}</span><button type="button" className={btnQuiet} disabled={busy} onClick={() => change({ leaveOut: false }, 'Back in this month.')}>Put back</button></div>
              : (
                <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); change({ leaveOut: true, leaveOutReason: outReason }, 'Left out this month.'); }}>
                  <Field label="Leave this person out this month" className="flex-1"><input className={inputCls} required placeholder="Reason, for example a test login" maxLength={300} value={outReason} onChange={(e) => setOutReason(e.target.value)} /></Field>
                  <button type="submit" className={btnQuiet} disabled={busy}>Leave out</button>
                </form>
              )}
          </section>
        )}
        {own && <p className="text-sm text-paper-700">This is your own salary, so only Admin can change it.</p>}
        <FormError>{err}</FormError>
        <p role="status" className="text-sm font-medium text-go-700">{msg}</p>
      </div>
    </Modal>
  );
}
