import { useCallback, useEffect, useState } from 'react';
import { dial } from '../../modules/calls/openCall';
import { Send, Phone, CalendarCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { clientUpdatesApi } from '../../services/api';
import DateInput from '../../components/ui/DateInput';
import { primary, quiet } from '../vendors/bits';

const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

function LateOrder({ row, onDecide }) {
  const [newDate, setNewDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const decide = async (action) => {
    if (action === 'approve' && !newDate) { setError('Pick the new date first.'); return; }
    setBusy(true); setError('');
    try { await onDecide(row, action, newDate); } catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <li className="min-w-0 space-y-4 rounded-2xl bg-white p-4 ring-1 ring-paper-200 sm:p-5">
      <div>
        <h2 className="break-words text-lg font-semibold text-ink-950">{row.client}</h2>
        <p className="text-sm text-paper-600">{row.orderNumber}{row.deliveryDate ? `, promised for ${day(row.deliveryDate)}` : ''}</p>
      </div>
      <ul className="space-y-2">
        {row.jobs.map((j, i) => (
          <li key={i} className="rounded-xl bg-gold-50 px-3 py-2 text-sm text-gold-800">
            <b className="font-semibold">{j.where} is late:</b> {j.item}<span className="block">{j.reason}{j.note ? `, ${j.note}` : ''}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-paper-600">The client sees only the new date, not the reason.</p>
      <div>
        <span className="mb-1 block text-sm font-medium text-ink-900">New date for the client</span>
        <DateInput aria-label={`New date for ${row.orderNumber}`} value={newDate} min={todayIST()} onChange={(e) => { setNewDate(e.target.value); setError(''); }} className="h-11 rounded-xl border border-paper-200 px-3" />
      </div>
      {row.noMessage && <p className="rounded-xl bg-paper-100 px-3 py-2 text-sm text-ink-900">No WhatsApp message will go: {row.noMessage.charAt(0).toLowerCase() + row.noMessage.slice(1)}. The tracking page will still show the new date.</p>}
      {error && <p role="alert" className="rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">{error}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={() => decide('approve')} disabled={busy} className={`${primary} sm:order-2`}>
          {row.noMessage ? <CalendarCheck className="h-4 w-4" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}{busy ? 'Saving…' : row.noMessage ? 'Save new date' : 'Send to client'}
        </button>
        <button type="button" onClick={() => decide('dismiss')} disabled={busy} className={quiet}>Don't tell the client</button>
      </div>
      {row.phone && <a href={`tel:${row.phone}`} onClick={dial} className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-ink-700 underline-offset-2 hover:underline"><Phone className="h-4 w-4" aria-hidden="true" />Call {row.phone}</a>}
    </li>
  );
}

/** For managers: decide what a client hears when printing or fitting is late. */
export default function ClientUpdates() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const load = useCallback(() => clientUpdatesApi.delays(user.token).then((r) => { setRows(r.data); setError(''); }).catch((e) => setError(e.message || 'Could not load.')), [user.token]);
  useEffect(() => { load(); }, [load]);

  const decide = async (row, action, newDate) => {
    let res;
    try { res = await clientUpdatesApi.decide(row.orderId, { action, newDate, delayedAt: row.delayedAt }, user.token); } catch (e) {
      if (e.status !== 409) throw e;
      res = e; // decided by someone else meanwhile: say so and refresh
    }
    setDone(`${row.orderNumber}: ${res.message}`);
    await load();
    window.dispatchEvent(new Event('refreshSidebarStats'));
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-bold text-ink-950">Late orders</h1>
        <p className="mt-1 text-sm text-paper-600">Printing or fitting said these are late. Nothing goes to the client until you decide.</p>
      </header>
      {done && <p role="status" className="rounded-xl bg-go-50 px-4 py-3 text-sm text-go-800">{done}</p>}
      {error && <div role="alert" className="rounded-xl bg-stop-50 px-4 py-3 text-sm text-stop-700">{error} <button type="button" onClick={load} className="ml-2 min-h-[44px] font-semibold underline">Try again</button></div>}
      {!rows ? !error && <p className="py-16 text-center text-sm text-paper-600">Loading…</p>
        : rows.length === 0 ? <div className="rounded-2xl border border-dashed border-paper-300 px-6 py-14 text-center"><p className="font-semibold text-ink-950">Nothing to decide</p><p className="mt-1 text-sm text-paper-600">When a job is marked late, it shows here.</p></div>
          : <ul className="grid items-start gap-3 lg:grid-cols-2">{rows.map((r) => <LateOrder key={r.orderId + r.delayedAt} row={r} onDecide={decide} />)}</ul>}
    </div>
  );
}
