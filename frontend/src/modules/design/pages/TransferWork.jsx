// Designer: hand jobs to a colleague (whole clients at once), and say which days you're away.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, CheckSquare, Square, MinusSquare, Loader2, CalendarOff, X, CheckCircle2, AlertTriangle, Inbox, Crown, Users } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { designJobApi } from '../../../services/api';
import { shortDate, mins, dayPlus, weekdayShort, dayNum } from '../reports/designFormat';
import { StatusChip, Empty, Skeleton, LoadError } from '../reports/ReportKit';
import useReport from '../reports/useReport';

const keyOf = (j) => `${j.orderId}:${j.itemIndex}`;
const REASONS = ['Going on leave', 'Too much work', 'Needs other skills', 'Client asked for someone else'];
const AWAY_REASONS = ['On leave', 'Sick', 'Training', 'Client visit'];

export default function TransferWork() {
  const { user } = useAuth();
  const [reload, setReload] = useState(0);
  const state = useReport(() => designJobApi.me(user.token), `me-${reload}`);
  const me = state.data;
  const [picked, setPicked] = useState(() => new Set());
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [awayDays, setAwayDays] = useState(() => new Set());
  const [awayReason, setAwayReason] = useState(AWAY_REASONS[0]);
  const refresh = () => setReload((n) => n + 1);

  const groups = useMemo(() => {
    const map = new Map();
    for (const j of me?.myJobs || []) {
      if (!map.has(j.clientKey)) map.set(j.clientKey, { key: j.clientKey, client: j.client, jobs: [] });
      map.get(j.clientKey).jobs.push(j);
    }
    return [...map.values()];
  }, [me]);
  const toggle = (jobs, on) => setPicked((s) => { const n = new Set(s); jobs.forEach((j) => (on ? n.add(keyOf(j)) : n.delete(keyOf(j)))); return n; });
  const pickedJobs = (me?.myJobs || []).filter((j) => picked.has(keyOf(j)));
  const pickedMinutes = pickedJobs.reduce((a, j) => a + Math.max(0, j.estimateMinutes - j.workedMinutes), 0);
  const whyText = reason === 'Other' ? other.trim() : reason;
  const colleague = me?.colleagues?.find((c) => String(c._id) === to);
  // A whole client should move together; warn when only part of a client is picked.
  const partClients = groups.filter((g) => { const n = g.jobs.filter((j) => picked.has(keyOf(j))).length; return n > 0 && n < g.jobs.length; });

  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await designJobApi.transfer({ designerId: to, reason: whyText, jobs: pickedJobs.map((j) => ({ orderId: j.orderId, itemIndex: j.itemIndex })) }, user.token);
      setMsg({ ok: true, text: r.message }); setPicked(new Set()); setTo(''); setReason(''); setOther(''); refresh();
    } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  const markAway = async () => {
    setBusy(true); setMsg(null);
    try {
      await designJobApi.setAway({ dates: [...awayDays], reason: awayReason }, user.token);
      setMsg({ ok: true, text: `You won't get new designs on ${awayDays.size === 1 ? 'that day' : `those ${awayDays.size} days`}. Hand over anything urgent below.` });
      setAwayDays(new Set()); refresh();
    } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  const unmark = async (date) => {
    setBusy(true);
    try { await designJobApi.clearAway(user._id, date, user.token); refresh(); } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };

  if (state.error && !me) return <div className="mx-auto max-w-5xl p-4 sm:p-6"><LoadError message={state.error} onRetry={state.retry} /></div>;
  if (!me) return <div className="mx-auto max-w-5xl p-4 sm:p-6"><Skeleton rows={3} /></div>;
  if (user.role !== 'DESIGNER') return <div className="mx-auto max-w-3xl p-6"><Empty icon={Users} title="Transfers are for designers" text="Managers move work from the Design team page." /></div>;

  const awaySet = new Set((me.myAwayDays || []).map((d) => d.date));
  const leaveSet = new Set((me.myLeaveDays || []).map((d) => d.date));
  const workDays = me.workDays || [1, 2, 3, 4, 5, 6];
  const isWorkDay = (key) => workDays.includes(new Date(`${key}T12:00:00`).getDay());
  const next7 = Array.from({ length: 7 }, (_, i) => dayPlus(i));
  const ready = pickedJobs.length > 0 && to && whyText.length >= 3;

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 pb-44 sm:space-y-6 sm:p-6 sm:pb-40">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-[28px]">Transfer work</h1>
        <p className="mt-1 text-sm text-paper-500">Hand jobs to a colleague when you're away or too busy. They get the files, history and client details.</p>
      </div>

      {msg && (
        <div role="status" className={`flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm ${msg.ok ? 'bg-go-50 text-go-800' : 'bg-stop-50 text-stop-800'}`}>
          <p className="flex items-start gap-2">{msg.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}{msg.text}</p>
          <button type="button" onClick={() => setMsg(null)} aria-label="Dismiss" className="shrink-0 rounded-lg p-1 hover:bg-white/60"><X className="h-4 w-4" /></button>
        </div>
      )}

      {me.isLead && (
        <Link to="/design/assign" className="flex items-center gap-3 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3 text-sm text-gold-900 hover:bg-gold-100">
          <Crown className="h-5 w-5 shrink-0" aria-hidden="true" /><span className="flex-1">You're a design lead. Assign and move anyone's work from the Design team page.</span>
        </Link>
      )}

      {/* Away days */}
      <section className="rounded-2xl border border-paper-200 bg-white p-4 sm:p-5">
        <h2 className="flex items-center gap-2 font-semibold text-ink-950"><CalendarOff className="h-4 w-4 text-paper-400" aria-hidden="true" />Days you're away</h2>
        <p className="mt-1 text-sm text-paper-500">Tap a day to stop new designs coming to you. Approved leave shows here by itself. <Link to="/leaves" className="font-semibold text-ink-700 underline">Apply for leave</Link></p>
        <div className="mt-4 grid grid-cols-7 gap-1.5 sm:max-w-xl">
          {next7.map((d, i) => {
            const off = !isWorkDay(d);
            const leave = leaveSet.has(d);
            const marked = awaySet.has(d);
            const sel = awayDays.has(d);
            const locked = off || leave;
            const label = off ? 'Off' : leave ? 'Leave' : marked ? 'Away' : sel ? 'Pick' : '';
            const look = off ? 'bg-paper-50 text-paper-400 ring-paper-100'
              : leave ? 'bg-gold-50 text-gold-800 ring-gold-200'
              : marked ? 'bg-stop-50 text-stop-700 ring-stop-200'
              : sel ? 'bg-ink-700 text-white ring-ink-700'
              : 'bg-white text-ink-900 ring-paper-200 hover:bg-paper-50';
            return (
              <button key={d} type="button" disabled={busy || locked}
                onClick={() => (marked ? unmark(d) : setAwayDays((s) => { const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n; }))}
                aria-pressed={marked || sel} aria-label={`${weekdayShort(d)} ${dayNum(d)}: ${off ? 'not a work day' : leave ? 'approved leave' : marked ? 'away, tap to undo' : sel ? 'selected' : 'working, tap to mark away'}`}
                className={`flex h-16 flex-col items-center justify-center rounded-xl text-xs ring-1 transition-colors disabled:cursor-default ${look} ${i === 0 ? 'font-semibold' : ''}`}>
                <span className="opacity-70">{i === 0 ? 'Today' : weekdayShort(d)}</span>
                <span className="text-base font-bold tabular-nums">{dayNum(d)}</span>
                <span className="h-3.5 text-[10px] font-semibold leading-[14px]">{label}</span>
              </button>
            );
          })}
        </div>
        {awayDays.size > 0 && (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-2">
              {AWAY_REASONS.map((r) => <button key={r} type="button" onClick={() => setAwayReason(r)} aria-pressed={awayReason === r} className={`h-9 rounded-full px-3 text-sm ${awayReason === r ? 'bg-ink-700 font-semibold text-white' : 'bg-white text-paper-600 ring-1 ring-paper-200'}`}>{r}</button>)}
            </div>
            <button type="button" onClick={markAway} disabled={busy} className="h-10 rounded-xl bg-stop-600 px-4 text-sm font-semibold text-white hover:bg-stop-700 disabled:opacity-50 sm:ml-auto">Mark {awayDays.size} {awayDays.size === 1 ? 'day' : 'days'} away</button>
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        {/* Step 1: jobs */}
        <section>
          <h2 className="mb-2 text-sm font-semibold text-ink-950">1. Pick the jobs to hand over</h2>
          {groups.length === 0 ? (
            <div className="rounded-2xl border border-paper-200 bg-white"><Empty icon={Inbox} title="No open jobs" text="Nothing to hand over right now." /></div>
          ) : (
            <div className="space-y-3">
              {groups.map((g) => {
                const n = g.jobs.filter((j) => picked.has(keyOf(j))).length;
                const Box = n === 0 ? Square : n === g.jobs.length ? CheckSquare : MinusSquare;
                return (
                  <div key={g.key} className="overflow-hidden rounded-2xl border border-paper-200 bg-white">
                    <button type="button" onClick={() => toggle(g.jobs, n !== g.jobs.length)} className="flex min-h-[52px] w-full items-center gap-3 border-b border-paper-100 bg-paper-50/70 px-4 text-left">
                      <Box className={`h-5 w-5 shrink-0 ${n ? 'text-ink-600' : 'text-paper-400'}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate font-semibold text-ink-950">{g.client}</span>
                      <span className="shrink-0 text-xs text-paper-500">{g.jobs.length === 1 ? '1 design' : `All ${g.jobs.length} designs`}</span>
                    </button>
                    <ul className="divide-y divide-paper-100">
                      {g.jobs.map((j) => {
                        const sel = picked.has(keyOf(j));
                        return (
                          <li key={keyOf(j)}>
                            <button type="button" onClick={() => toggle([j], !sel)} aria-pressed={sel} className={`flex w-full items-start gap-3 px-4 py-3 text-left ${sel ? 'bg-ink-50/60' : 'hover:bg-paper-50'}`}>
                              {sel ? <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-ink-600" aria-hidden="true" /> : <Square className="mt-0.5 h-5 w-5 shrink-0 text-paper-400" aria-hidden="true" />}
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-2 font-medium text-ink-950">
                                  <span className="truncate">{j.description}</span>
                                  {(j.priority === 'Urgent' || j.priority === 'High') && <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${j.priority === 'Urgent' ? 'bg-stop-50 text-stop-700' : 'bg-gold-50 text-gold-800'}`}>{j.priority}</span>}
                                </span>
                                <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-paper-500">
                                  <StatusChip status={j.status} />
                                  {j.workedMinutes >= j.estimateMinutes
                                    ? <span className="font-medium text-stop-600">{j.workedMinutes > j.estimateMinutes ? `${mins(j.workedMinutes - j.estimateMinutes)} over time` : 'Time used up'}</span>
                                    : <span>{mins(j.estimateMinutes - j.workedMinutes)} left</span>}
                                  {j.due && <span className={j.late ? 'font-semibold text-stop-600' : ''}>Due {shortDate(j.due)}</span>}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Step 2 & 3: who and why */}
        <div className="space-y-5">
          <section>
            <h2 className="mb-2 text-sm font-semibold text-ink-950">2. Pick a colleague</h2>
            <div className="space-y-2" role="radiogroup" aria-label="Colleague">
              {me.colleagues.map((c) => {
                const on = to === String(c._id);
                return (
                  <button key={c._id} type="button" role="radio" aria-checked={on} disabled={c.away} onClick={() => setTo(String(c._id))}
                    className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 transition-colors ${on ? 'bg-ink-50 ring-2 ring-ink-500' : c.away ? 'cursor-not-allowed bg-paper-50 ring-paper-200' : 'bg-white ring-paper-200 hover:bg-paper-50'}`}>
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${c.away ? 'bg-paper-200 text-paper-500' : 'bg-ink-100 text-ink-800'}`}>{c.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate font-semibold ${c.away ? 'text-paper-500' : 'text-ink-950'}`}>{c.name}</span>
                      <span className={`block text-xs ${c.away ? 'text-stop-600' : 'text-paper-500'}`}>{c.away ? `Away today: ${c.reason}` : c.open === 0 ? 'No open jobs, free now' : `${c.open} open ${c.open === 1 ? 'job' : 'jobs'}, ${c.minutes > 0 ? `about ${mins(c.minutes)} left` : 'almost done'}`}</span>
                    </span>
                    {!c.away && me.colleagues.filter((x) => !x.away).length > 1 && c === me.colleagues.find((x) => !x.away) &&<span className="shrink-0 rounded-full bg-go-50 px-2 py-0.5 text-[11px] font-semibold text-go-700 ring-1 ring-go-200">Most free</span>}
                  </button>
                );
              })}
              {me.colleagues.length === 0 && <p className="rounded-2xl border border-paper-200 bg-white p-4 text-sm text-paper-500">No other designers yet.</p>}
            </div>
          </section>
          <section>
            <h2 className="mb-2 text-sm font-semibold text-ink-950">3. Why</h2>
            <div className="flex flex-wrap gap-2">
              {[...REASONS, 'Other'].map((r) => <button key={r} type="button" onClick={() => setReason(r)} aria-pressed={reason === r} className={`h-9 rounded-full px-3 text-sm ${reason === r ? 'bg-ink-700 font-semibold text-white' : 'bg-white text-paper-600 ring-1 ring-paper-200'}`}>{r}</button>)}
            </div>
            {reason === 'Other' && <input value={other} onChange={(e) => setOther(e.target.value)} maxLength={300} autoFocus placeholder="Tell your colleague why" aria-label="Reason" className="mt-2 h-11 w-full rounded-xl border border-paper-200 px-3 text-sm outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500" />}
          </section>
        </div>
      </div>

      {pickedJobs.length > 0 && (
        <div className="fixed inset-x-0 bottom-[var(--dock,0px)] z-30 border-t border-paper-200 bg-white/95 p-3 shadow-[0_-12px_32px_-16px_rgba(32,35,90,0.35)] backdrop-blur sm:p-4 lg:left-64">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center">
            <p className="flex-1 text-sm text-ink-950">
              <span className="font-semibold">{pickedJobs.length} {pickedJobs.length === 1 ? 'job' : 'jobs'}{pickedMinutes > 0 ? `, about ${mins(pickedMinutes)} of work left` : ''}</span>
              {colleague ? ` to ${colleague.name}` : ', pick a colleague'}{colleague && !whyText ? ', and say why' : ''}
              {partClients.length > 0 && <span className="mt-1 flex items-center gap-1.5 text-xs text-gold-800"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />Part of {partClients.map((g) => g.client).join(', ')} stays with you. One designer per client keeps approvals simple.</span>}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPicked(new Set())} className="h-11 rounded-xl px-4 text-sm font-semibold text-paper-600 ring-1 ring-paper-200 hover:bg-paper-50">Clear</button>
              <button type="button" onClick={send} disabled={!ready || busy} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ink-700 px-5 text-sm font-semibold text-white hover:bg-ink-800 disabled:opacity-40 sm:flex-none">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />}
                Hand over
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
