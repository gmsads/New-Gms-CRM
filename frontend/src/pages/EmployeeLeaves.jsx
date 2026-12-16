import { useMemo, useState } from 'react';
import {
  CalendarDays, CalendarPlus, CheckCircle2, Clock3, XCircle, Undo2, AlertTriangle, X, Plane, Inbox,
} from 'lucide-react';
import DateInput from '../components/ui/DateInput';
import useApi from '../hooks/useApi';

// ── Plain words for the stored values ──────────────────────
const TYPES = {
  CASUAL: { label: 'Casual', hint: 'Personal work, functions' },
  SICK: { label: 'Sick', hint: 'Unwell or a doctor visit' },
  ANNUAL: { label: 'Annual', hint: 'Planned holiday' },
  UNPAID: { label: 'Unpaid', hint: 'No pay for these days' },
  MATERNITY: { label: 'Maternity', hint: '' },
  PATERNITY: { label: 'Paternity', hint: '' },
};
const MAIN_TYPES = ['CASUAL', 'SICK', 'ANNUAL', 'UNPAID'];

const STATUS = {
  PENDING: { label: 'Waiting for HR', tone: 'bg-gold-50 text-gold-800 ring-gold-200', Icon: Clock3, group: 'waiting' },
  HR_APPROVED: { label: 'Approved', tone: 'bg-go-50 text-go-800 ring-go-200', Icon: CheckCircle2, group: 'approved' },
  ADMIN_APPROVED: { label: 'Approved', tone: 'bg-go-50 text-go-800 ring-go-200', Icon: CheckCircle2, group: 'approved' },
  HR_REJECTED: { label: 'Declined', tone: 'bg-stop-50 text-stop-800 ring-stop-200', Icon: XCircle, group: 'declined' },
  ADMIN_REJECTED: { label: 'Declined', tone: 'bg-stop-50 text-stop-800 ring-stop-200', Icon: XCircle, group: 'declined' },
  CANCELLED: { label: 'Withdrawn', tone: 'bg-paper-100 text-paper-600 ring-paper-200', Icon: Undo2, group: 'declined' },
};

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'waiting', label: 'Waiting' },
  { key: 'approved', label: 'Approved' },
  { key: 'declined', label: 'Declined' },
];

// ── Date helpers (dates are stored as plain days at UTC midnight) ──
const pad = (n) => String(n).padStart(2, '0');
const localKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const keyOf = (v) => (v ? String(v).slice(0, 10) : '');
const asDay = (key) => new Date(`${key}T00:00:00Z`);
const fmt = (key, opts) => (key ? asDay(key).toLocaleDateString('en-IN', { timeZone: 'UTC', ...opts }) : '');
const daysBetween = (a, b) => (a && b ? Math.round((asDay(b) - asDay(a)) / 86400000) + 1 : 0);
const plusDays = (key, n) => { const d = asDay(key); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayWord = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
const rangeText = (a, b) => (a === b
  ? fmt(a, { weekday: 'short', day: 'numeric', month: 'short' })
  : `${fmt(a, { day: 'numeric', month: 'short' })} – ${fmt(b, { day: 'numeric', month: 'short', year: 'numeric' })}`);

// ── Balance strip ──────────────────────────────────────────
function BalanceCard({ b }) {
  const t = TYPES[b.type] || { label: b.type };
  const unlimited = b.limit >= 999;
  const pct = unlimited ? 0 : Math.min(100, Math.round((b.used / b.limit) * 100));
  return (
    <div className="rounded-2xl border border-paper-200 bg-white p-4">
      <p className="text-sm font-semibold text-ink-950">{t.label}</p>
      {unlimited ? (
        <p className="mt-2 text-2xl font-bold tabular-nums text-ink-950">{b.used}<span className="ml-1 text-sm font-medium text-paper-500">taken</span></p>
      ) : (
        <p className="mt-2 text-2xl font-bold tabular-nums text-ink-950">{b.remaining}<span className="ml-1 text-sm font-medium text-paper-500">of {b.limit} left</span></p>
      )}
      {!unlimited && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-paper-100" aria-hidden="true">
          <div className="h-full rounded-full bg-ink-600" style={{ width: `${pct}%` }} />
        </div>
      )}
      <p className="mt-2 text-xs text-paper-500">{b.pending ? `${dayWord(b.pending)} waiting for HR` : unlimited ? 'No limit' : `${dayWord(b.used)} used this year`}</p>
    </div>
  );
}

// ── The request form ───────────────────────────────────────
function RequestForm({ balance, today, onSent, onClose }) {
  const { request } = useApi();
  const [type, setType] = useState('CASUAL');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [showMore, setShowMore] = useState(false);

  const end = to || from;
  const days = from && end >= from ? daysBetween(from, end) : 0;
  const bal = balance.find((b) => b.type === type);
  const over = bal && bal.limit < 999 && days > bal.remaining;
  const backwards = from && to && to < from;
  const types = showMore ? Object.keys(TYPES) : MAIN_TYPES;

  const quick = (a, b) => { setFrom(a); setTo(b); setErr(''); };

  const submit = async (e) => {
    e.preventDefault();
    if (!from) return setErr('Pick the first day.');
    if (backwards) return setErr("The last day can't be before the first day.");
    if (!reason.trim()) return setErr('Add a short reason.');
    setBusy(true); setErr('');
    try {
      await request('POST', '/leaves', { leaveType: type, fromDate: from, toDate: end, reason: reason.trim() });
      setFrom(''); setTo(''); setReason('');
      onSent(`Leave request sent for ${dayWord(days)}. HR will review it.`);
    } catch (ex) {
      setErr(ex.message || 'Could not send the request. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-paper-200 bg-white" aria-labelledby="ask-leave">
      <div className="flex items-center justify-between border-b border-paper-100 px-4 py-3 sm:px-5">
        <h2 id="ask-leave" className="flex items-center gap-2 font-semibold text-ink-950"><CalendarPlus className="h-4 w-4 text-paper-400" aria-hidden="true" />Ask for leave</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-paper-500 hover:bg-paper-100 lg:hidden"><X className="h-4 w-4" /></button>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink-900">Type</legend>
          <div className="grid grid-cols-2 gap-2">
            {types.map((k) => {
              const b = balance.find((x) => x.type === k);
              const sel = type === k;
              return (
                <button key={k} type="button" onClick={() => setType(k)} aria-pressed={sel}
                  className={`rounded-xl px-3 py-2.5 text-left ring-1 transition-colors ${sel ? 'bg-ink-700 text-white ring-ink-700' : 'bg-white text-ink-900 ring-paper-200 hover:bg-paper-50'}`}>
                  <span className="block text-sm font-semibold">{TYPES[k].label}</span>
                  <span className={`block text-xs ${sel ? 'text-white/75' : 'text-paper-500'}`}>
                    {b && b.limit < 999 ? `${b.remaining} left` : TYPES[k].hint || 'No limit'}
                  </span>
                </button>
              );
            })}
          </div>
          {!showMore && <button type="button" onClick={() => setShowMore(true)} className="mt-2 text-xs font-semibold text-ink-700 underline">Maternity or paternity</button>}
        </fieldset>

        <div>
          <p className="mb-2 text-sm font-medium text-ink-900">Dates</p>
          <div className="mb-2 flex flex-wrap gap-2">
            {[
              ['Today', today, today],
              ['Tomorrow', plusDays(today, 1), plusDays(today, 1)],
              ['Next 3 days', plusDays(today, 1), plusDays(today, 3)],
            ].map(([label, a, b]) => {
              const on = from === a && end === b;
              return <button key={label} type="button" onClick={() => quick(a, b)} aria-pressed={on} className={`h-8 rounded-full px-3 text-xs ${on ? 'bg-ink-700 font-semibold text-white' : 'bg-paper-50 text-paper-700 ring-1 ring-paper-200 hover:bg-paper-100'}`}>{label}</button>;
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs text-paper-500">First day</span>
              <DateInput value={from} min={today} aria-label="First day of leave" onChange={(e) => { setFrom(e.target.value); setErr(''); }} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-paper-500">Last day</span>
              <DateInput value={to} min={from || today} aria-label="Last day of leave" placeholder={from ? fmt(from, { day: '2-digit', month: '2-digit', year: 'numeric' }) : 'dd/mm/yyyy'} onChange={(e) => { setTo(e.target.value); setErr(''); }} />
            </label>
          </div>
          {days > 0 && !backwards && (
            <div className={`mt-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${over ? 'bg-stop-50 text-stop-800' : 'bg-paper-50 text-ink-900'}`}>
              {over ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-paper-500" aria-hidden="true" />}
              <span>
                <span className="font-semibold">{dayWord(days)}</span>, {rangeText(from, end)}
                {bal && bal.limit < 999 && (
                  <span className="block text-xs opacity-80">{over ? `You have only ${dayWord(bal.remaining)} of ${TYPES[type].label.toLowerCase()} leave left.` : `${dayWord(bal.remaining - days)} of ${TYPES[type].label.toLowerCase()} leave left after this.`}</span>
                )}
              </span>
            </div>
          )}
        </div>

        <label className="block">
          <span className="mb-2 block text-sm font-medium text-ink-900">Reason</span>
          <textarea value={reason} onChange={(e) => { setReason(e.target.value); setErr(''); }} rows={3} maxLength={300}
            placeholder="For example: sister's wedding in Vizag"
            className="w-full rounded-xl border border-paper-200 px-3 py-2 text-sm placeholder:text-paper-400 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink-100" />
        </label>

        {err && <p role="alert" className="flex items-start gap-2 rounded-xl bg-stop-50 px-3 py-2.5 text-sm text-stop-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{err}</p>}

        <button type="submit" disabled={busy || over}
          className="h-11 w-full rounded-xl bg-ink-700 text-sm font-semibold text-white hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? 'Sending…' : days > 0 ? `Send request for ${dayWord(days)}` : 'Send request'}
        </button>
        <p className="text-center text-xs text-paper-500">HR reviews every request. You'll get a notification when they decide.</p>
      </div>
    </form>
  );
}

// ── One request in the list ────────────────────────────────
function LeaveRow({ l, today, onWithdraw, busy }) {
  const s = STATUS[l.status] || STATUS.PENDING;
  const a = keyOf(l.fromDate);
  const b = keyOf(l.toDate);
  const n = l.totalDays || daysBetween(a, b);
  const note = l.adminNotes || l.hrNotes;
  const by = l.adminReviewedBy?.name || l.hrReviewedBy?.name;
  const live = s.group === 'approved' && b >= today;
  const now = live && a <= today;
  return (
    <li className="flex gap-3 px-4 py-4 sm:gap-4 sm:px-5">
      <div className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl ${live ? 'bg-ink-700 text-white' : 'bg-paper-50 text-ink-900 ring-1 ring-paper-200'}`} aria-hidden="true">
        <span className="text-[10px] font-semibold uppercase opacity-75">{fmt(a, { month: 'short' })}</span>
        <span className="text-lg font-bold leading-none tabular-nums">{fmt(a, { day: 'numeric' })}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
          <p className="font-semibold text-ink-950">{TYPES[l.leaveType]?.label || l.leaveType} leave <span className="ml-1 text-sm font-normal text-paper-500">{dayWord(n)}</span></p>
          <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${s.tone}`}>
            <s.Icon className="h-3.5 w-3.5" aria-hidden="true" />{now ? 'On leave now' : s.label}
          </span>
        </div>
        <p className="mt-0.5 text-sm text-paper-600">{rangeText(a, b)}</p>
        {l.reason && <p className="mt-1 line-clamp-2 text-sm text-ink-800">{l.reason}</p>}
        {note && <p className="mt-2 rounded-lg bg-paper-50 px-3 py-2 text-sm text-ink-800 sm:max-w-md"><span className="font-semibold">{by || 'HR'}:</span> {note}</p>}
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <p className="text-xs text-paper-400">Asked on {fmt(keyOf(l.createdAt), { day: 'numeric', month: 'short' })}</p>
          {l.status === 'PENDING' && (
            <button type="button" onClick={() => onWithdraw(l)} disabled={busy} className="-my-1 inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold text-paper-600 ring-1 ring-paper-200 hover:bg-stop-50 hover:text-stop-700 hover:ring-stop-200 disabled:opacity-50"><Undo2 className="h-3.5 w-3.5" aria-hidden="true" />Withdraw</button>
          )}
        </div>
      </div>
    </li>
  );
}

// ── Page ───────────────────────────────────────────────────
const EmployeeLeaves = () => {
  const { data, loading, error, refetch, request } = useApi('/leaves?mine=1&limit=100');
  const { data: balData, refetch: refetchBal } = useApi('/leaves/balance');
  const [today] = useState(() => localKey(new Date()));
  const [filter, setFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const leaves = useMemo(() => data?.leaves || (Array.isArray(data) ? data : []), [data]);
  const balance = balData?.balance || [];
  const shownBalance = balance.filter((b) => MAIN_TYPES.includes(b.type) || b.used || b.pending);

  const next = useMemo(() => leaves
    .filter((l) => STATUS[l.status]?.group === 'approved' && keyOf(l.toDate) >= today)
    .sort((x, y) => keyOf(x.fromDate).localeCompare(keyOf(y.fromDate)))[0], [leaves, today]);

  const counts = useMemo(() => leaves.reduce((m, l) => { const g = STATUS[l.status]?.group; if (g) m[g] = (m[g] || 0) + 1; return m; }, {}), [leaves]);
  const list = filter === 'all' ? leaves : leaves.filter((l) => STATUS[l.status]?.group === filter);

  const reload = () => { refetch(); refetchBal(); };

  const withdraw = async (l) => {
    setBusy(true);
    try {
      await request('PUT', `/leaves/${l._id}/cancel`);
      setMsg({ ok: true, text: 'Request withdrawn.' });
      reload();
    } catch (ex) {
      setMsg({ ok: false, text: ex.message || 'Could not withdraw it. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  const nextA = next && keyOf(next.fromDate);
  const nextB = next && keyOf(next.toDate);
  const nextIn = nextA ? daysBetween(today, nextA) - 1 : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:py-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">My leave</h1>
          <p className="mt-1 text-sm text-paper-500">Ask for days off and see what HR decided.</p>
        </div>
        <button type="button" onClick={() => setFormOpen(true)} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-ink-700 px-5 text-sm font-semibold text-white hover:bg-ink-800 lg:hidden">
          <CalendarPlus className="h-4 w-4" aria-hidden="true" />Ask for leave
        </button>
      </div>

      {msg && (
        <div role="status" className={`flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm ${msg.ok ? 'bg-go-50 text-go-800' : 'bg-stop-50 text-stop-800'}`}>
          <p className="flex items-start gap-2">{msg.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}{msg.text}</p>
          <button type="button" onClick={() => setMsg(null)} aria-label="Dismiss" className="shrink-0 rounded-lg p-1 hover:bg-white/60"><X className="h-4 w-4" /></button>
        </div>
      )}

      {next && (
        <div className="flex items-center gap-4 rounded-2xl bg-gradient-to-br from-ink-800 to-ink-950 px-5 py-4 text-white">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10"><Plane className="h-5 w-5" aria-hidden="true" /></span>
          <div className="min-w-0">
            <p className="text-sm text-white/70">{nextIn <= 0 ? "You're on leave" : nextIn === 1 ? 'Your next leave starts tomorrow' : `Your next leave starts in ${nextIn} days`}</p>
            <p className="font-semibold">{rangeText(nextA, nextB)}, {TYPES[next.leaveType]?.label || next.leaveType}, {dayWord(next.totalDays || daysBetween(nextA, nextB))}</p>
          </div>
        </div>
      )}

      {shownBalance.length > 0 && (
        <section aria-label="Leave left this year">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {shownBalance.map((b) => <BalanceCard key={b.type} b={b} />)}
          </div>
        </section>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[1fr_380px]">
        <section className="overflow-hidden rounded-2xl border border-paper-200 bg-white" aria-labelledby="my-requests">
          <div className="flex flex-col gap-3 border-b border-paper-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <h2 id="my-requests" className="font-semibold text-ink-950">Your requests</h2>
            <div role="tablist" aria-label="Filter requests" className="flex gap-1 overflow-x-auto rounded-xl bg-paper-50 p-1">
              {FILTERS.map((f) => {
                const n = f.key === 'all' ? leaves.length : counts[f.key] || 0;
                const on = filter === f.key;
                return (
                  <button key={f.key} type="button" role="tab" aria-selected={on} onClick={() => setFilter(f.key)}
                    className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs ${on ? 'bg-white font-semibold text-ink-950 shadow-sm ring-1 ring-paper-200' : 'text-paper-600 hover:text-ink-900'}`}>
                    {f.label}<span className="tabular-nums text-paper-400">{n}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="space-y-3 p-5" aria-busy="true">
              {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-paper-100" />)}
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-3 p-10 text-center">
              <p className="text-sm text-stop-700">Couldn't load your leave.</p>
              <button type="button" onClick={reload} className="h-9 rounded-xl px-4 text-sm font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-paper-50">Try again</button>
            </div>
          ) : list.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-paper-50 text-paper-400"><Inbox className="h-6 w-6" aria-hidden="true" /></span>
              <p className="font-semibold text-ink-950">{leaves.length === 0 ? 'No leave asked yet' : 'Nothing here'}</p>
              <p className="max-w-xs text-sm text-paper-500">{leaves.length === 0 ? 'When you need days off, ask here. HR is told right away.' : 'No requests match this filter.'}</p>
            </div>
          ) : (
            <ul className="divide-y divide-paper-100">
              {list.map((l) => <LeaveRow key={l._id} l={l} today={today} onWithdraw={withdraw} busy={busy} />)}
            </ul>
          )}
        </section>

        <div className={`${formOpen ? 'block' : 'hidden'} order-first lg:order-none lg:sticky lg:top-4 lg:block`}>
          <RequestForm balance={balance} today={today} onClose={() => setFormOpen(false)}
            onSent={(text) => { setMsg({ ok: true, text }); setFormOpen(false); setFilter('all'); reload(); }} />
        </div>
      </div>
    </div>
  );
};

export default EmployeeLeaves;
