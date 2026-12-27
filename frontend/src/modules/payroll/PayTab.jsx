import { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';
import Modal from '../../components/ui/Modal';
import { FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet } from '../finance/components/moneyUtils';
import PaidFrom from './PaidFrom';
import { Chip, Empty } from './parts';
import { istToday, niceDay, plural, rs } from './payFormat';

const GOVT = { PF: 'Provident fund', ESI: 'ESI', PT: 'Professional tax', TDS: 'Income tax (TDS)' };

function MonthToPay({ m, token, reload }) {
  const due = m.people.filter((p) => !p.paid);
  const [off, setOff] = useState(() => new Set());
  const [paying, setPaying] = useState(false);
  const [v, setV] = useState({ account: '', method: 'Bank Transfer', date: istToday() });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const chosen = due.filter((p) => !off.has(p.id));
  const total = chosen.reduce((s, p) => s + p.net, 0);
  const batches = [...new Set(m.people.filter((p) => p.paid).map((p) => p.batch))].map((b) => ({ b, list: m.people.filter((p) => p.batch === b) }));
  const pay = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post(`/payroll/months/${m.month}/pay`, { payslips: chosen.map((p) => p.id), ...v }, token); setPaying(false); setOff(new Set()); await reload(); } catch (x) { setErr(x.message || 'Could not save.'); }
    setBusy(false);
  };
  const undo = async (b, list) => {
    if (!window.confirm(`Undo this payment for ${plural(list.length, 'person', 'people')}? It is also taken out of the cash book.`)) return;
    setBusy(true); setErr('');
    try { await api.post(`/payroll/months/${m.month}/pay/${b}/undo`, {}, token); await reload(); } catch (x) { setErr(x.message || 'Could not undo it.'); }
    setBusy(false);
  };
  return (
    <section aria-label={m.label} className="rounded-3xl bg-white ring-1 ring-paper-200">
      <div className="flex flex-wrap items-center gap-3 px-4 pb-3 pt-5 sm:px-5">
        <div className="min-w-0 flex-1"><h2 className="text-lg font-semibold text-ink-950">{m.label}</h2><p className="text-sm text-paper-600">{due.length ? `${rs(due.reduce((s, p) => s + p.net, 0))} to pay to ${plural(due.length, 'person', 'people')}` : 'Everyone is paid'}</p></div>
        {due.length > 0 ? <button type="button" className={btnPrimary} disabled={!chosen.length} onClick={() => setPaying(true)}>Mark {rs(total)} paid</button> : <Chip tone="go">Paid</Chip>}
      </div>
      {!paying && err && <div className="px-5 pb-3"><FormError>{err}</FormError></div>}
      {due.length > 0 && (
        <ul className="divide-y divide-paper-100 border-t border-paper-100">
          <li><label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 text-sm font-medium text-paper-700 sm:px-5"><input type="checkbox" className="h-5 w-5 accent-ink-600" checked={!off.size} onChange={() => setOff(off.size ? new Set() : new Set(due.map((p) => p.id)))} />Everyone</label></li>
          {due.map((p) => <li key={p.id}><label className="flex min-h-12 cursor-pointer items-center gap-3 px-4 sm:px-5"><input type="checkbox" className="h-5 w-5 accent-ink-600" checked={!off.has(p.id)} onChange={() => setOff((s) => { const n = new Set(s); if (!n.delete(p.id)) n.add(p.id); return n; })} /><span className="min-w-0 flex-1 truncate font-medium text-ink-950">{p.name} <span className="font-normal text-paper-600">{p.code}</span></span><span className="font-semibold tabular-nums text-ink-950">{rs(p.net)}</span></label></li>)}
        </ul>
      )}
      {batches.map(({ b, list }) => (
        <details key={b} className="border-t border-paper-100 px-4 py-3 sm:px-5">
          <summary className="cursor-pointer text-sm text-paper-800"><span className="font-semibold">{rs(list.reduce((s, p) => s + p.net, 0))}</span> paid to {plural(list.length, 'person', 'people')} on {niceDay(list[0].paidOn)}, {list[0].method}{list[0].account ? ` from ${list[0].account}` : ''}</summary>
          <ul className="mt-2 space-y-1 text-sm">{list.map((p) => <li key={p.id} className="flex justify-between gap-4"><span className="truncate">{p.name}</span><span className="tabular-nums">{rs(p.net)}</span></li>)}</ul>
          <button type="button" className={`${btnQuiet} mt-3`} disabled={busy} onClick={() => undo(b, list)}>Undo this payment</button>
        </details>
      ))}
      {m.govt.length > 0 && (
        <div className="border-t border-paper-100 px-4 py-3 text-sm text-paper-700 sm:px-5">
          <p className="font-semibold text-ink-950">Still to be paid to the government</p>
          {m.govt.map((g) => <p key={g.code}>{GOVT[g.code]}: {rs(g.staff + g.company)}{g.company ? ` (${rs(g.staff)} from staff, ${rs(g.company)} from the company)` : ''}</p>)}
          <p className="mt-1 text-paper-600">When you pay these, add them in the cash book.</p>
        </div>
      )}
      {paying && (
        <Modal open onClose={() => setPaying(false)} title={`${m.label} salaries`} size="sm">
          <form onSubmit={pay} className="space-y-4">
            <p className="text-sm text-paper-700">{rs(total)} to {plural(chosen.length, 'person', 'people')}.</p>
            <PaidFrom token={token} value={v} onChange={setV} />
            <FormError>{err}</FormError>
            <div className="flex justify-end gap-2"><button type="button" className={btnQuiet} onClick={() => setPaying(false)}>Cancel</button><button type="submit" className={btnPrimary} disabled={busy || !v.account}>{busy ? 'Saving…' : 'Mark as paid'}</button></div>
          </form>
        </Modal>
      )}
    </section>
  );
}

export default function PayTab({ token }) {
  const [months, setMonths] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => { try { setMonths((await api.get('/payroll/to-pay', token)).data); setErr(''); } catch (e) { setErr(e.message || 'Could not load.'); } }, [token]);
  useEffect(() => { load(); }, [load]);
  if (!months) return err ? <FormError>{err}</FormError> : <Empty>Loading…</Empty>;
  if (!months.length) return <Empty>No approved salaries yet. A month appears here once Admin approves it.</Empty>;
  return <div className="space-y-5">{months.map((m) => <MonthToPay key={m.month} m={m} token={token} reload={load} />)}</div>;
}
