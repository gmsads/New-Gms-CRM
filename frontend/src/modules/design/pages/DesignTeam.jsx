// Design team control room for managers and design leads:
// Jobs (assign / move, grouped by client), Team (who is in, workload, time accuracy), Rules (auto-assign).
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search, CheckSquare, Square, MinusSquare, AlertTriangle, Loader2, Users, Inbox, X, Zap, Shuffle, Scale,
  Link2, Clock, CalendarOff, Crown, Settings2, Sparkles, ChevronDown,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { designJobApi } from '../../../services/api';
import { shortDate, PRIORITY_DOT, mins, SIZE_LOOK, weekdayShort, dayNum } from '../reports/designFormat';
import { StatusChip, Empty, LoadError, Skeleton } from '../reports/ReportKit';
import useReport from '../reports/useReport';
import useDesignRole from '../useDesignRole';

const keyOf = (j) => `${j.orderId}:${j.itemIndex}`;
const SIZES = ['Simple', 'Medium', 'Complex'];
const AWAY_REASONS = ['On leave', 'Sick', 'Training', 'Client visit', 'Other work'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SEGMENTS = [
  { key: 'assigned', label: 'Not started', cls: 'bg-paper-300' },
  { key: 'inProgress', label: 'Designing', cls: 'bg-ink-500' },
  { key: 'waitingClient', label: 'With client', cls: 'bg-gold-400' },
  { key: 'revisions', label: 'Changes', cls: 'bg-stop-400' },
];

function Toggle({ on, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-go-600' : 'bg-paper-300'}`}>
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  );
}

function Notice({ msg, onClose }) {
  if (!msg) return null;
  return (
    <div role="status" className={`flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm ${msg.ok ? 'bg-go-50 text-go-800' : 'bg-stop-50 text-stop-800'}`}>
      <div>
        <p>{msg.text}</p>
        {msg.skipped?.length > 0 && <p className="mt-1 text-xs opacity-80">Skipped: {msg.skipped.map((s) => `${s.description || 'a job'} (${s.reason.toLowerCase()})`).join(', ')}</p>}
      </div>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="shrink-0 rounded-lg p-1 hover:bg-white/60"><X className="h-4 w-4" /></button>
    </div>
  );
}

// ── Jobs ─────────────────────────────────────────────────────────────────────
function SizeMenu({ job, sizeMinutes, token, onSaved }) {
  const [busy, setBusy] = useState(false);
  const set = async (size) => {
    setBusy(true);
    try { await designJobApi.setEstimate(job.orderId, job.itemIndex, { size }, token); onSaved(); } catch { /* the list reloads anyway */ } finally { setBusy(false); }
  };
  const look = SIZE_LOOK[job.size];
  return (
    <label className={`relative inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ring-1 ${look ? look.chip : 'bg-white text-paper-500 ring-paper-200 ring-dashed'}`}>
      {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <span className={`h-1.5 w-1.5 rounded-full ${look?.dot || 'bg-paper-300'}`} aria-hidden="true" />}
      {job.size || 'Set size'}
      <ChevronDown className="h-3 w-3 opacity-60" aria-hidden="true" />
      <select aria-label={`Size of ${job.description}`} value={job.size || ''} onChange={(e) => set(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0">
        <option value="" disabled>Set size</option>
        {SIZES.map((s) => <option key={s} value={s}>{s} ({mins(sizeMinutes?.[s])})</option>)}
      </select>
    </label>
  );
}

function TimeBar({ job }) {
  const pct = job.estimateMinutes ? Math.min(100, (job.workedMinutes / job.estimateMinutes) * 100) : 0;
  const over = job.workedMinutes > job.estimateMinutes;
  return (
    <span className="inline-flex items-center gap-2 text-xs text-paper-500" title="Time spent designing, in working hours, of the time expected">
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-paper-100" aria-hidden="true">
        <span className={`block h-full rounded-full ${over ? 'bg-stop-500' : 'bg-ink-500'}`} style={{ width: `${Math.max(pct, job.workedMinutes ? 6 : 0)}%` }} />
      </span>
      <span className={over ? 'font-semibold text-stop-600' : ''}>{mins(job.workedMinutes)} of {mins(job.estimateMinutes)}</span>
    </span>
  );
}

function LoadCard({ d, maxMinutes, active, onPick }) {
  return (
    <button type="button" onClick={onPick} aria-pressed={active}
      className={`w-64 shrink-0 rounded-2xl border p-4 text-left transition-colors sm:w-auto ${active ? 'border-ink-500 bg-ink-50 ring-1 ring-ink-500' : 'border-paper-200 bg-white hover:border-paper-300'} ${d.away ? 'opacity-80' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 font-semibold text-ink-950"><span className="truncate">{d.name}</span>{d.lead && <Crown className="h-3.5 w-3.5 shrink-0 text-gold-500" aria-label="Design lead" />}</p>
        {d.away
          ? <span className="flex shrink-0 items-center gap-1 rounded-full bg-stop-50 px-2 py-0.5 text-[11px] font-semibold text-stop-700"><CalendarOff className="h-3 w-3" aria-hidden="true" />Away</span>
          : <span className="shrink-0 rounded-full bg-go-50 px-2 py-0.5 text-[11px] font-semibold text-go-700">In today</span>}
      </div>
      <p className="mt-2 text-2xl font-bold leading-none tabular-nums text-ink-950">{mins(d.minutes)} <span className="text-sm font-medium text-paper-500">of work left</span></p>
      <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-paper-100" style={{ width: `${Math.max(8, (d.minutes / maxMinutes) * 100)}%` }} aria-hidden="true">
        {SEGMENTS.map((s) => d[s.key] > 0 && <span key={s.key} className={`${s.cls} h-full`} style={{ width: `${(d[s.key] / Math.max(1, d.open)) * 100}%` }} />)}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-paper-500">
        <span>{d.open} {d.open === 1 ? 'job' : 'jobs'}, {d.clients} {d.clients === 1 ? 'client' : 'clients'}</span>
        {d.late > 0 && <span className="font-semibold text-stop-600">{d.late} late</span>}
        {d.urgent > 0 && <span className="font-semibold text-gold-700">{d.urgent} urgent</span>}
      </p>
    </button>
  );
}

function JobsTab({ token, settings }) {
  const [reload, setReload] = useState(0);
  const state = useReport(() => designJobApi.board(token), `board-${reload}`);
  const d = state.data;
  const [show, setShow] = useState('unassigned');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const refresh = () => setReload((n) => n + 1);

  const groups = useMemo(() => {
    if (!d) return [];
    const term = q.trim().toLowerCase();
    const list = d.jobs
      .filter((j) => (show === 'all' ? true : show === 'unassigned' ? !j.designerIds.length : j.designerIds.includes(show)))
      .filter((j) => !term || `${j.description} ${j.client} ${j.clientPerson} ${j.orderNumber} ${j.designerNames.join(' ')}`.toLowerCase().includes(term));
    const map = new Map();
    for (const j of list) {
      if (!map.has(j.clientKey)) map.set(j.clientKey, { key: j.clientKey, client: j.client, person: j.clientPerson, jobs: [] });
      map.get(j.clientKey).jobs.push(j);
    }
    // Every job of the client (not just the ones shown), to spot a client split between designers.
    for (const g of map.values()) {
      const all = d.jobs.filter((j) => j.clientKey === g.key);
      g.designers = [...new Set(all.flatMap((j) => j.designerNames))];
      g.total = all.length;
    }
    return [...map.values()];
  }, [d, show, q]);
  const shown = groups.flatMap((g) => g.jobs);

  const toggle = (jobs, on) => setPicked((s) => { const n = new Set(s); jobs.forEach((j) => (on ? n.add(keyOf(j)) : n.delete(keyOf(j)))); return n; });
  const allOn = shown.length > 0 && shown.every((j) => picked.has(keyOf(j)));
  const maxMinutes = Math.max(60, ...(d?.designers || []).map((x) => x.minutes));
  const targetD = d?.designers.find((x) => String(x._id) === target);

  const submit = async () => {
    if (!target || !picked.size) return;
    setBusy(true); setMsg(null);
    try {
      const body = { designerId: target, note, jobs: [...picked].map((k) => { const [orderId, itemIndex] = k.split(':'); return { orderId, itemIndex: Number(itemIndex) }; }) };
      const r = await designJobApi.assignMany(body, token);
      setMsg({ ok: true, text: r.message, skipped: r.data?.skipped || [] });
      setPicked(new Set()); setNote(''); refresh();
    } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  const runRules = async () => {
    setBusy(true); setMsg(null);
    try { const r = await designJobApi.assignWaiting(token); setMsg({ ok: true, text: r.message }); refresh(); } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };

  if (state.error && !d) return <LoadError message={state.error} onRetry={state.retry} />;
  if (!d) return <Skeleton rows={3} />;

  return (
    <div className={`space-y-5 pb-40 ${state.loading ? 'opacity-70' : ''}`}>
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <section aria-label="Designer workload">
        <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {d.designers.map((x) => <LoadCard key={x._id} d={x} maxMinutes={maxMinutes} active={show === String(x._id)} onPick={() => setShow(show === String(x._id) ? 'all' : String(x._id))} />)}
        </div>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-paper-500" aria-hidden="true">
          {SEGMENTS.map((s) => <span key={s.key} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${s.cls}`} />{s.label}</span>)}
        </p>
      </section>

      {d.unassigned > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-gold-200 bg-gold-50 p-4 sm:flex-row sm:items-center">
          <Inbox className="hidden h-5 w-5 shrink-0 text-gold-700 sm:block" aria-hidden="true" />
          <p className="flex-1 text-sm text-gold-900">
            <span className="font-semibold">{d.unassigned} {d.unassigned === 1 ? 'job is' : 'jobs are'} waiting for a designer.</span>{' '}
            {settings?.autoAssign ? 'Nobody was free when they came in.' : 'Auto-assign is off, so pick a designer below, or let the rules choose.'}
          </p>
          <button type="button" onClick={runRules} disabled={busy} className="flex h-10 items-center justify-center gap-2 rounded-xl bg-gold-600 px-4 text-sm font-semibold text-white hover:bg-gold-700 disabled:opacity-50">
            <Sparkles className="h-4 w-4" aria-hidden="true" />Let the rules assign them
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div role="tablist" aria-label="Show jobs" className="grid h-11 grid-cols-2 rounded-xl bg-paper-100 p-1 sm:w-80">
          {[['unassigned', `Waiting (${d.unassigned})`], ['all', `All open (${d.jobs.length})`]].map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={show === k} onClick={() => setShow(k)}
              className={`rounded-lg px-2 text-sm font-semibold ${show === k ? 'bg-white text-ink-900 shadow-sm ring-1 ring-paper-200' : 'text-paper-500 hover:text-ink-950'}`}>{label}</button>
          ))}
        </div>
        <label className="relative flex-1">
          <span className="sr-only">Search jobs</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-400" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search job, client, order or designer" className="h-11 w-full rounded-xl border border-paper-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500" />
        </label>
      </div>
      {!['unassigned', 'all'].includes(show) && (
        <p className="text-sm text-paper-600">Showing {d.designers.find((x) => String(x._id) === show)?.name}'s jobs. <button type="button" onClick={() => setShow('all')} className="font-semibold text-ink-700 underline">Show everyone</button></p>
      )}

      {groups.length === 0 ? (
        <div className="rounded-2xl border border-paper-200 bg-white">
          <Empty icon={Inbox} title={show === 'unassigned' ? 'Every design job has a designer' : 'No jobs match'} text={show === 'unassigned' ? 'New jobs show here until someone takes them.' : 'Try another search.'} />
        </div>
      ) : (
        <>
          <button type="button" onClick={() => toggle(shown, !allOn)} className="flex h-10 items-center gap-2 text-sm font-semibold text-paper-600 hover:text-ink-950">
            {allOn ? <CheckSquare className="h-5 w-5 text-ink-600" /> : <Square className="h-5 w-5 text-paper-400" />}
            {allOn ? 'Clear all' : `Select all ${shown.length} shown`}
          </button>
          <div className="space-y-3">
            {groups.map((g) => {
              const on = g.jobs.filter((j) => picked.has(keyOf(j))).length;
              const Box = on === 0 ? Square : on === g.jobs.length ? CheckSquare : MinusSquare;
              const split = g.designers.length > 1;
              return (
                <section key={g.key} className="overflow-hidden rounded-2xl border border-paper-200 bg-white">
                  <header className="flex items-center gap-3 border-b border-paper-100 bg-paper-50/70 px-4 py-2.5">
                    <button type="button" onClick={() => toggle(g.jobs, on !== g.jobs.length)} aria-label={`Select all jobs for ${g.client}`} className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center">
                      <Box className={`h-5 w-5 ${on ? 'text-ink-600' : 'text-paper-400'}`} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink-950">{g.client}</p>
                      <p className="truncate text-xs text-paper-500">{g.total} open {g.total === 1 ? 'design' : 'designs'}{g.person ? `, ${g.person}` : ''}</p>
                    </div>
                    {g.designers.length > 0 && (
                      <span className={`hidden shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold sm:inline-flex ${split ? 'bg-gold-50 text-gold-800 ring-1 ring-gold-200' : 'bg-go-50 text-go-800 ring-1 ring-go-200'}`}
                        title={split ? 'This client is split between designers. Give them all to one person to keep approvals simple.' : 'One designer handles this client'}>
                        {split ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> : <Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        {split ? `Split: ${g.designers.join(', ')}` : g.designers[0]}
                      </span>
                    )}
                  </header>
                  {split && <p className="flex items-center gap-1.5 border-b border-paper-100 bg-gold-50/60 px-4 py-2 text-xs text-gold-900 sm:hidden"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />Split between {g.designers.join(', ')}</p>}
                  <ul className="divide-y divide-paper-100">
                    {g.jobs.map((j) => {
                      const sel = picked.has(keyOf(j));
                      return (
                        <li key={keyOf(j)} className={`flex items-start gap-3 px-4 py-3 ${sel ? 'bg-ink-50/60' : ''}`}>
                          <button type="button" onClick={() => toggle([j], !sel)} aria-pressed={sel} aria-label={`Select ${j.description}`} className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center">
                            {sel ? <CheckSquare className="h-5 w-5 text-ink-600" /> : <Square className="h-5 w-5 text-paper-400" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <Link to={`/design/services/${j.orderId}/${j.itemIndex}`} className="flex min-w-0 items-center gap-2 font-semibold text-ink-950 hover:text-ink-700">
                                <span className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT[j.priority] || 'bg-paper-300'}`} title={`${j.priority} priority`} />
                                <span className="truncate">{j.description}</span>
                              </Link>
                              <span className="text-xs text-paper-400">{j.orderNumber}</span>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
                              <StatusChip status={j.status} />
                              <SizeMenu job={j} sizeMinutes={settings?.sizeMinutes} token={token} onSaved={refresh} />
                              <TimeBar job={j} />
                              <span className={j.late ? 'font-semibold text-stop-600' : 'text-paper-500'}>{j.due ? `Due ${shortDate(j.due)}` : 'No due date'}{j.late ? ' (late)' : ''}</span>
                              <span className={j.designerNames.length ? 'text-paper-600' : 'font-semibold text-gold-700'}>{j.designerNames.join(', ') || 'Waiting'}{j.how === 'Transfer' ? ' (handed over)' : ''}</span>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      )}

      {picked.size > 0 && (
        <div className="fixed inset-x-0 bottom-[var(--dock,0px)] z-30 border-t border-paper-200 bg-white/95 p-3 shadow-[0_-12px_32px_-16px_rgba(32,35,90,0.35)] backdrop-blur sm:p-4 lg:left-64">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center">
            <p className="text-sm font-semibold text-ink-950 sm:w-36">{picked.size} {picked.size === 1 ? 'job' : 'jobs'} picked</p>
            <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Designer to give them to" className="h-11 flex-1 rounded-xl border border-paper-200 bg-white px-3 text-sm outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500">
              <option value="">Give them to…</option>
              {d.designers.map((x) => <option key={x._id} value={x._id}>{x.name}: {mins(x.minutes)} of work{x.away ? ' (away today)' : ''}</option>)}
            </select>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note (optional)" aria-label="Note for the designer" className="h-11 flex-1 rounded-xl border border-paper-200 px-3 text-sm outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setPicked(new Set())} className="h-11 rounded-xl px-4 text-sm font-semibold text-paper-600 ring-1 ring-paper-200 hover:bg-paper-50">Clear</button>
              <button type="button" onClick={submit} disabled={!target || busy} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ink-700 px-5 text-sm font-semibold text-white hover:bg-ink-800 disabled:opacity-40 sm:flex-none">
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {targetD ? `Give to ${targetD.name.split(' ')[0]}` : 'Assign'}
              </button>
            </div>
          </div>
          {targetD?.away && <p className="mx-auto mt-2 flex max-w-7xl items-center gap-1.5 text-xs text-stop-700"><CalendarOff className="h-3.5 w-3.5" aria-hidden="true" />{targetD.name} is away today ({targetD.reason}). They'll see it when they're back.</p>}
        </div>
      )}
    </div>
  );
}

// ── Team ─────────────────────────────────────────────────────────────────────
function DayCell({ day, onPick, isToday, workDays }) {
  const leave = ['leave', 'notice'].includes(day.source);
  const off = !day.away && workDays && !workDays.includes(new Date(`${day.date}T12:00:00`).getDay());
  return (
    <button type="button" onClick={onPick} disabled={leave || off}
      title={off ? 'Not a work day' : day.away ? day.reason : 'In. Tap to mark away'}
      aria-label={`${weekdayShort(day.date)} ${dayNum(day.date)}: ${off ? 'day off' : day.away ? day.reason : 'in'}`}
      className={`flex h-14 min-w-0 flex-col items-center justify-center rounded-xl text-xs ring-1 transition-colors ${off ? 'bg-paper-50 text-paper-400 ring-paper-100' : day.away
        ? leave ? 'bg-paper-100 text-paper-500 ring-paper-200' : 'bg-stop-50 text-stop-700 ring-stop-200 hover:bg-stop-100'
        : 'bg-white text-ink-900 ring-paper-200 hover:bg-go-50 hover:ring-go-200'} ${isToday ? 'ring-2 ring-ink-500' : ''}`}>
      <span className="font-medium opacity-70">{weekdayShort(day.date)}</span>
      <span className="text-sm font-bold tabular-nums">{dayNum(day.date)}</span>
      <span className="text-[10px] font-semibold">{off ? 'Off' : day.away ? (leave ? 'Leave' : 'Away') : 'In'}</span>
    </button>
  );
}

function TeamTab({ token, team, reload, canChangeRules }) {
  const [open, setOpen] = useState(null); // { userId, date, name }
  const [reason, setReason] = useState(AWAY_REASONS[0]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const pickDay = (designer, day) => {
    if (day.away) {
      setBusy(true);
      designJobApi.clearAway(designer._id, day.date, token).then((r) => { setMsg({ ok: true, text: `${designer.name}: ${r.message}` }); reload(); }).catch((e) => setMsg({ ok: false, text: e.message })).finally(() => setBusy(false));
    } else { setOpen({ userId: designer._id, date: day.date, name: designer.name }); setReason(AWAY_REASONS[0]); }
  };
  const saveAway = async () => {
    setBusy(true);
    try { const r = await designJobApi.setAway({ userId: open.userId, dates: [open.date], reason }, token); setMsg({ ok: true, text: r.message }); setOpen(null); reload(); } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  const toggleLead = async (designer) => {
    const leads = team.designers.filter((x) => x.lead).map((x) => String(x._id));
    const next = designer.lead ? leads.filter((id) => id !== String(designer._id)) : [...leads, String(designer._id)];
    setBusy(true);
    try { await designJobApi.saveSettings({ leads: next }, token); setMsg({ ok: true, text: designer.lead ? `${designer.name} is no longer a design lead.` : `${designer.name} is now a design lead and can assign work.` }); reload(); } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <Notice msg={msg} onClose={() => setMsg(null)} />
      <p className="text-sm text-paper-500">Tap a day to mark a designer away. Nobody gets new designs on a day they're away. Approved leave shows up here by itself.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {team.designers.map((x) => {
          const pace = x.last30 ? x.last30.avgWorked / Math.max(1, x.last30.avgExpected) : null;
          return (
            <article key={x._id} className="rounded-2xl border border-paper-200 bg-white p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${x.today.away ? 'bg-paper-100 text-paper-500' : 'bg-ink-100 text-ink-800'}`}>{x.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate font-semibold text-ink-950">{x.name}{x.lead && <span className="inline-flex items-center gap-1 rounded-full bg-gold-50 px-2 py-0.5 text-[11px] font-semibold text-gold-800 ring-1 ring-gold-200"><Crown className="h-3 w-3" aria-hidden="true" />Lead</span>}</p>
                    <p className={`text-xs font-semibold ${x.today.away ? 'text-stop-600' : 'text-go-700'}`}>{x.today.away ? `Away today: ${x.today.reason}` : 'In today, getting new designs'}</p>
                  </div>
                </div>
                {canChangeRules && (
                  <button type="button" onClick={() => toggleLead(x)} disabled={busy} className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-paper-600 ring-1 ring-paper-200 hover:bg-paper-50">{x.lead ? 'Remove lead' : 'Make lead'}</button>
                )}
              </div>

              <div className="mt-4 grid grid-cols-7 gap-1.5">
                {x.week.map((day, i) => <DayCell key={day.date} day={day} isToday={i === 0} workDays={team.settings.workDays} onPick={() => !busy && pickDay(x, day)} />)}
              </div>
              {open && String(open.userId) === String(x._id) && (
                <div className="mt-3 rounded-xl bg-paper-50 p-3 ring-1 ring-paper-200">
                  <p className="text-sm font-semibold text-ink-950">Mark {x.name.split(' ')[0]} away on {weekdayShort(open.date)} {dayNum(open.date)}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {AWAY_REASONS.map((r) => (
                      <button key={r} type="button" onClick={() => setReason(r)} aria-pressed={reason === r} className={`h-9 rounded-full px-3 text-sm ${reason === r ? 'bg-ink-700 font-semibold text-white' : 'bg-white text-paper-600 ring-1 ring-paper-200'}`}>{r}</button>
                    ))}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={saveAway} disabled={busy} className="h-10 flex-1 rounded-xl bg-stop-600 text-sm font-semibold text-white hover:bg-stop-700 disabled:opacity-50">Mark away</button>
                    <button type="button" onClick={() => setOpen(null)} className="h-10 rounded-xl px-4 text-sm font-semibold text-paper-600 ring-1 ring-paper-200">Cancel</button>
                  </div>
                </div>
              )}

              <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-paper-100 pt-4 text-sm">
                <div><dt className="text-xs text-paper-500">Open jobs</dt><dd className="mt-0.5 font-bold tabular-nums text-ink-950">{x.open}</dd></div>
                <div><dt className="text-xs text-paper-500">Work left</dt><dd className="mt-0.5 font-bold tabular-nums text-ink-950">{mins(x.minutes)}</dd></div>
                <div>
                  <dt className="text-xs text-paper-500">Time per design</dt>
                  <dd className="mt-0.5 font-bold tabular-nums text-ink-950">
                    {x.last30 ? mins(x.last30.avgWorked) : '—'}
                    {pace != null && <span className={`ml-1 text-xs font-semibold ${pace > 1.2 ? 'text-stop-600' : pace < 0.9 ? 'text-go-700' : 'text-paper-500'}`}>{pace > 1.2 ? 'slower' : pace < 0.9 ? 'faster' : 'on time'}</span>}
                  </dd>
                </div>
              </dl>
              {x.last30 && <p className="mt-2 text-xs text-paper-500">{x.last30.finished} finished in 30 days; expected {mins(x.last30.avgExpected)} each.</p>}
            </article>
          );
        })}
      </div>
      {team.designers.length === 0 && <div className="rounded-2xl border border-paper-200 bg-white"><Empty icon={Users} title="No active designers" text="Add designers in HR first." /></div>}
    </div>
  );
}

// ── Rules ────────────────────────────────────────────────────────────────────
function Card({ children }) {
  return <section className="rounded-2xl border border-paper-200 bg-white p-4 sm:p-5">{children}</section>;
}

const toHM = (m) => ({ h: Math.floor((m || 0) / 60), m: (m || 0) % 60 });

function RulesTab({ token, team, reload }) {
  const can = team.canChangeRules;
  const [form, setForm] = useState(() => ({ ...team.settings, sizeMinutes: { ...team.settings.sizeMinutes } }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setSize = (k, part, v) => {
    const cur = toHM(form.sizeMinutes[k]);
    const next = part === 'h' ? Number(v) * 60 + cur.m : cur.h * 60 + Number(v);
    setForm((f) => ({ ...f, sizeMinutes: { ...f.sizeMinutes, [k]: next } }));
  };
  const save = async (patch) => {
    const body = patch || { autoAssign: form.autoAssign, mode: form.mode, keepClientTogether: form.keepClientTogether, sizeMinutes: form.sizeMinutes, workStart: form.workStart, workEnd: form.workEnd, workDays: form.workDays };
    if (patch) set(patch);
    setBusy(true); setMsg(null);
    try { await designJobApi.saveSettings(body, token); setMsg({ ok: true, text: 'Saved. New orders follow these rules from now on.' }); reload(); } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };

  return (
    <div className="max-w-3xl space-y-4">
      <Notice msg={msg} onClose={() => setMsg(null)} />
      {!can && <p className="rounded-xl bg-paper-100 px-4 py-3 text-sm text-paper-600">Only Admin, CEO, COO or a branch head can change these rules. You can still assign and move work.</p>}

      <Card>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-ink-950"><Zap className="h-4 w-4 text-gold-500" aria-hidden="true" />Assign new designs automatically</h3>
            <p className="mt-1 text-sm text-paper-500">{form.autoAssign ? 'On. When an order is verified, a designer gets it straight away.' : 'Off. New designs wait on the Jobs tab until someone picks a designer.'}</p>
          </div>
          <Toggle on={form.autoAssign} label="Assign new designs automatically" disabled={!can || busy} onChange={(v) => save({ autoAssign: v })} />
        </div>
      </Card>

      <Card>
        <h3 className="font-semibold text-ink-950">How to pick the designer</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {[['TURNS', Shuffle, 'Take turns', 'Designers get new orders one after another. Fair and simple.'], ['LEAST_BUSY', Scale, 'Least busy first', 'The designer with the fewest hours of work left gets it. Uses design sizes.']].map(([k, Icon, title, text]) => (
            <button key={k} type="button" disabled={!can || busy} onClick={() => save({ mode: k })} aria-pressed={form.mode === k}
              className={`rounded-xl p-4 text-left ring-1 transition-colors disabled:cursor-default ${form.mode === k ? 'bg-ink-50 ring-2 ring-ink-500' : 'bg-white ring-paper-200 hover:bg-paper-50'}`}>
              <Icon className={`h-5 w-5 ${form.mode === k ? 'text-ink-600' : 'text-paper-400'}`} aria-hidden="true" />
              <p className="mt-2 font-semibold text-ink-950">{title}</p>
              <p className="mt-1 text-sm text-paper-500">{text}</p>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-paper-500">Designers who are away or on approved leave that day are always skipped.</p>
      </Card>

      <Card>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-ink-950"><Link2 className="h-4 w-4 text-ink-500" aria-hidden="true" />Keep each client with one designer</h3>
            <p className="mt-1 text-sm text-paper-500">A client's new designs go to the designer already working with them, if that designer is in. One person to talk to makes approvals faster.</p>
          </div>
          <Toggle on={form.keepClientTogether} label="Keep each client with one designer" disabled={!can || busy} onChange={(v) => save({ keepClientTogether: v })} />
        </div>
      </Card>

      <Card>
        <h3 className="flex items-center gap-2 font-semibold text-ink-950"><Clock className="h-4 w-4 text-ink-500" aria-hidden="true" />Time each size should take</h3>
        <p className="mt-1 text-sm text-paper-500">Set a size on each job from the Jobs tab. Jobs without a size count as Medium.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {SIZES.map((k) => {
            const hm = toHM(form.sizeMinutes[k]);
            return (
              <div key={k} className={`rounded-xl p-3 ring-1 ${SIZE_LOOK[k].chip}`}>
                <p className="flex items-center gap-2 text-sm font-semibold"><span className={`h-2 w-2 rounded-full ${SIZE_LOOK[k].dot}`} aria-hidden="true" />{k}</p>
                <div className="mt-2 flex items-center gap-2">
                  <label className="flex items-center gap-1 text-sm"><input type="number" min="0" max="80" value={hm.h} disabled={!can} onChange={(e) => setSize(k, 'h', e.target.value)} className="h-10 w-16 rounded-lg border border-paper-200 bg-white px-2 text-ink-950 tabular-nums" aria-label={`${k} hours`} />h</label>
                  <label className="flex items-center gap-1 text-sm"><input type="number" min="0" max="59" step="5" value={hm.m} disabled={!can} onChange={(e) => setSize(k, 'm', e.target.value)} className="h-10 w-16 rounded-lg border border-paper-200 bg-white px-2 text-ink-950 tabular-nums" aria-label={`${k} minutes`} />m</label>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card>
        <h3 className="font-semibold text-ink-950">Working hours</h3>
        <p className="mt-1 text-sm text-paper-500">Time spent designing only counts inside these hours, so nights and days off don't add up.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm"><span className="mb-1 block text-xs text-paper-500">Starts</span><input type="time" value={form.workStart} disabled={!can} onChange={(e) => set({ workStart: e.target.value })} className="h-10 rounded-lg border border-paper-200 px-2" /></label>
          <label className="text-sm"><span className="mb-1 block text-xs text-paper-500">Ends</span><input type="time" value={form.workEnd} disabled={!can} onChange={(e) => set({ workEnd: e.target.value })} className="h-10 rounded-lg border border-paper-200 px-2" /></label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Working days">
          {WEEKDAYS.map((w, i) => {
            const on = form.workDays.includes(i);
            return <button key={w} type="button" disabled={!can} aria-pressed={on} onClick={() => set({ workDays: on ? form.workDays.filter((x) => x !== i) : [...form.workDays, i].sort() })} className={`h-9 w-12 rounded-full text-sm font-semibold ${on ? 'bg-ink-700 text-white' : 'bg-white text-paper-500 ring-1 ring-paper-200'}`}>{w}</button>;
          })}
        </div>
      </Card>

      {can && (
        <div className="flex justify-end">
          <button type="button" onClick={() => save()} disabled={busy} className="flex h-11 items-center gap-2 rounded-xl bg-ink-700 px-6 text-sm font-semibold text-white hover:bg-ink-800 disabled:opacity-50">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Save times and hours
          </button>
        </div>
      )}
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────
const TABS = [['jobs', 'Jobs', Inbox], ['team', 'Team', Users], ['rules', 'Rules', Settings2]];

export default function DesignTeam() {
  const { user } = useAuth();
  const role = useDesignRole();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'jobs';
  const [reload, setReload] = useState(0);
  const allowed = role.data?.canManage;
  const teamState = useReport(() => (allowed ? designJobApi.team(user.token) : Promise.resolve({ data: null })), `team-${allowed}-${reload}`);
  const team = teamState.data;

  if (role.data && !allowed) {
    return <div className="mx-auto max-w-3xl p-6"><Empty icon={Users} title="Only design managers can open this" text="To hand your own work to a colleague, use Transfer Work." /></div>;
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-[28px]">Design team</h1>
          <p className="mt-1 text-sm text-paper-500">Who's in, who has what, and how new designs reach designers.</p>
        </div>
        {team && (
          <button type="button" onClick={() => setParams({ tab: 'rules' })}
            className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ${team.settings.autoAssign ? 'bg-go-50 text-go-800 ring-go-200' : 'bg-paper-100 text-paper-700 ring-paper-200'}`}>
            <span className={`h-2 w-2 rounded-full ${team.settings.autoAssign ? 'bg-go-500' : 'bg-paper-400'}`} aria-hidden="true" />
            Auto-assign {team.settings.autoAssign ? `on, ${team.settings.mode === 'TURNS' ? 'taking turns' : 'least busy first'}` : 'off'}
          </button>
        )}
      </div>

      <div role="tablist" aria-label="Design team" className="flex gap-1 border-b border-paper-200">
        {TABS.map(([k, label, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setParams({ tab: k })}
            className={`-mb-px flex h-11 items-center gap-2 border-b-2 px-4 text-sm font-semibold ${tab === k ? 'border-ink-600 text-ink-900' : 'border-transparent text-paper-500 hover:text-ink-950'}`}>
            <Icon className="h-4 w-4" aria-hidden="true" />{label}
          </button>
        ))}
      </div>

      {(!role.data || (!team && teamState.loading)) && <Skeleton rows={3} />}
      {teamState.error && <LoadError message={teamState.error} onRetry={teamState.retry} />}
      {team && tab === 'jobs' && <JobsTab token={user.token} settings={team.settings} />}
      {team && tab === 'team' && <TeamTab token={user.token} team={team} reload={() => setReload((n) => n + 1)} canChangeRules={team.canChangeRules} />}
      {team && tab === 'rules' && <RulesTab key={team.settings.updatedAt || 'r'} token={user.token} team={team} reload={() => setReload((n) => n + 1)} />}
    </div>
  );
}
