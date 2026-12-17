import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  RefreshCw, ChevronLeft, ChevronRight, Users, CalendarCheck, Clock, UserX, Plane, UserPlus, UserMinus, Briefcase, IndianRupee,
  AlertTriangle, Info, BadgeCheck,
} from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import UserAvatar from '../../../components/common/UserAvatar';
import { LOGO_GRADIENT } from '../../../components/ui/brand';
import DateRangeFields from '../../../components/ui/DateRangeFields';
import { money, num, ROLE_LABEL, monthKey, shiftMonth } from '../../performance/pages/perfFormat';

// HR Report: one month of attendance, lateness and leave per person, plus headcount,
// probations, hiring and payroll status. What HR and the owner check every morning.

const pctText = (v) => (v == null ? '–' : `${v}%`);
const dateText = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '–');
const range = (a, b) => (dateText(a) === dateText(b) ? dateText(a) : `${dateText(a)} to ${dateText(b)}`);
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const LEAVE_NAME = { CASUAL: 'Casual', SICK: 'Sick', ANNUAL: 'Annual', UNPAID: 'Unpaid', MATERNITY: 'Maternity', PATERNITY: 'Paternity' };
const CANDIDATE_NAME = { APPLIED: 'Applied', SCREENING: 'Screening', INTERVIEW_SCHEDULED: 'Interview booked', INTERVIEW_COMPLETED: 'Interviewed', SELECTED: 'Selected', OFFER_SENT: 'Offer sent', JOINED: 'Joined' };

const DAY_STATE = {
  ON_TIME: { label: 'Present', cls: 'bg-go-500' },
  LATE: { label: 'Late', cls: 'bg-gold-500' },
  HALF_DAY: { label: 'Half day', cls: 'bg-gold-200' },
  WFH: { label: 'Work from home', cls: 'bg-ink-400' },
  LEAVE: { label: 'Leave', cls: 'bg-ink-200' },
  HOLIDAY: { label: 'Holiday', cls: 'bg-paper-300' },
  ABSENT: { label: 'Absent', cls: 'bg-stop-500' },
  UNMARKED: { label: 'Not marked', cls: 'bg-stop-200' },
  TODAY: { label: 'Today', cls: 'bg-white ring-1 ring-inset ring-ink-400' },
  FUTURE: { label: 'Coming', cls: 'bg-paper-100' },
};

function Tile({ icon: Icon, label, value, sub, tone = 'ink' }) {
  const tones = { ink: 'text-ink-950', go: 'text-go-700', gold: 'text-gold-700', stop: 'text-stop-700' };
  return (
    <div className="rounded-2xl bg-white ring-1 ring-paper-200 p-4 min-w-0">
      <div className="flex items-center gap-1.5 text-xs text-paper-600"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</div>
      <div className={`font-display text-xl sm:text-[28px] leading-tight font-bold tabular-nums mt-1 truncate ${tones[tone]}`}>{value}</div>
      {sub && <div className="text-xs text-paper-500 mt-0.5">{sub}</div>}
    </div>
  );
}

function Section({ title, sub, children, id, action }) {
  return (
    <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5 sm:p-6" aria-labelledby={id}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id={id} className="font-display text-lg font-bold text-ink-950">{title}</h2>
          {sub && <p className="text-sm text-paper-500 mt-0.5">{sub}</p>}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

const Empty = ({ children }) => <p className="text-sm text-paper-500">{children}</p>;

function PersonLine({ p, right, sub }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <UserAvatar name={p.name} photo={p.photo} size={34} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-ink-950 truncate">{p.name}</div>
        <div className="text-xs text-paper-500 truncate">{sub ?? ROLE_LABEL(p.role)}</div>
      </div>
      <div className="text-right text-sm shrink-0">{right}</div>
    </li>
  );
}

function AttBar({ value }) {
  if (value == null) return <span className="text-xs text-paper-400">Not tracked</span>;
  const c = value >= 95 ? '#23935F' : value >= 85 ? '#D99A1E' : '#C2544A';
  return (
    <div className="flex items-center gap-2 min-w-[110px]">
      <div className="h-2 flex-1 rounded-full bg-paper-100"><div className="h-2 rounded-full" style={{ width: `${Math.min(100, value)}%`, background: c }} /></div>
      <span className="w-12 text-right text-sm font-semibold tabular-nums text-ink-950">{pctText(value)}</span>
    </div>
  );
}

function MonthStrip({ calendar, days }) {
  return (
    <div className="flex gap-[3px]" aria-hidden>
      {calendar.map((s, i) => (
        <span key={days[i].key} title={`${days[i].day}: ${s ? DAY_STATE[s]?.label : 'Before joining'}`} className={`h-4 w-[9px] rounded-[3px] ${s ? DAY_STATE[s].cls : 'bg-transparent'}`} />
      ))}
    </div>
  );
}

export default function HRReports() {
  const { user } = useAuth();
  const token = user?.token;
  const [month, setMonth] = useState(monthKey());
  const [mode, setMode] = useState('month'); // 'month' | 'custom'
  const [dates, setDates] = useState({ from: '', to: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [onlyIssues, setOnlyIssues] = useState(false);

  useEffect(() => {
    let live = true;
    if (mode === 'custom' && !(dates.from && dates.to)) return undefined;
    const q = mode === 'custom' ? `from=${dates.from}&to=${dates.to}` : `month=${month}`;
    api.get(`/analytics/hr?${q}`, token)
      .then((r) => { if (live) { setData(r.data); setError(''); } })
      .catch((e) => { if (live) setError(e.message || 'Could not load the HR report.'); });
    return () => { live = false; };
  }, [token, month, mode, dates.from, dates.to, reload]);

  const go = (by) => { setData(null); setMonth((m) => shiftMonth(m, by)); };
  const d = data;
  const t = d?.totals;
  const thisMonth = month === monthKey();
  const custom = d?.month.kind === 'custom';
  const span = custom ? 'in these dates' : 'this month';
  const pickMode = (m) => {
    setData(null);
    setMode(m);
    if (m === 'custom' && !dates.from) setDates({ from: `${month}-01`, to: thisMonth ? new Date().toLocaleDateString('en-CA') : new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).toLocaleDateString('en-CA') });
  };
  const tab = (on) => `h-9 px-3 rounded-lg text-sm font-semibold ${on ? 'bg-white text-ink-950 shadow-sm' : 'text-paper-600 hover:text-ink-900'}`;
  const rows = d ? d.people.filter((p) => p.tracked).filter((p) => !onlyIssues || p.lateDays > 0 || p.absentDays > 0 || (p.attendancePct ?? 100) < 90) : [];
  const maxDaily = 100;

  return (
    <div className="mx-auto max-w-[1320px] space-y-6 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shadow-sm" style={{ background: LOGO_GRADIENT }}><Users className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink-950">HR report</h1>
            <p className="text-sm text-paper-500">Attendance, leave, people and hiring{d ? `, ${d.month.label}` : ''}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div role="tablist" aria-label="Period" className="flex gap-1 rounded-xl bg-paper-100 p-1">
            <button type="button" role="tab" aria-selected={mode === 'month'} onClick={() => pickMode('month')} className={tab(mode === 'month')}>Month</button>
            <button type="button" role="tab" aria-selected={mode === 'custom'} onClick={() => pickMode('custom')} className={tab(mode === 'custom')}>Custom dates</button>
          </div>
          {mode === 'custom' ? (
            <DateRangeFields from={dates.from} to={dates.to} onChange={(r) => { setData(null); setDates(r); }} className="w-full sm:w-[340px]" fieldClassName="!h-11 !rounded-xl" />
          ) : (
          <>
          <button type="button" onClick={() => go(-1)} className="h-11 w-11 rounded-xl ring-1 ring-paper-200 bg-white flex items-center justify-center text-ink-700 hover:bg-paper-50" aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></button>
          <div className="h-11 min-w-[150px] px-4 rounded-xl ring-1 ring-paper-200 bg-white flex items-center justify-center font-semibold text-ink-950">{d?.month.label || month}</div>
          <button type="button" onClick={() => go(1)} disabled={thisMonth} className="h-11 w-11 rounded-xl ring-1 ring-paper-200 bg-white flex items-center justify-center text-ink-700 hover:bg-paper-50 disabled:opacity-40" aria-label="Next month"><ChevronRight className="h-4 w-4" /></button>
          </>
          )}
          <button type="button" onClick={() => setReload((n) => n + 1)} className="h-11 w-11 rounded-xl ring-1 ring-paper-200 bg-white flex items-center justify-center text-ink-700 hover:bg-paper-50" aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-2xl bg-stop-50 text-stop-700 px-4 py-3 text-sm">{error}</div>}
      {!d && !error && <div className="space-y-4"><div className="h-28 rounded-3xl bg-paper-100 animate-pulse" /><div className="h-80 rounded-3xl bg-paper-100 animate-pulse" /></div>}

      {d && (
        <>
          {d.month.isCurrent && (
            <section className="rounded-3xl p-5 text-white grid grid-cols-3 gap-4" style={{ background: LOGO_GRADIENT }} aria-label="Today">
              {[['In today', d.today.in], ['On leave today', d.today.leave], ['Not in yet', d.today.notIn]].map(([k, v]) => (
                <div key={k}><div className="text-xs text-white/75">{k}</div><div className="font-display text-3xl font-bold tabular-nums">{num(v)}</div></div>
              ))}
            </section>
          )}

          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Month summary">
            <Tile icon={CalendarCheck} label="Attendance" tone={t.attendancePct == null ? 'ink' : t.attendancePct >= 95 ? 'go' : t.attendancePct >= 85 ? 'gold' : 'stop'} value={pctText(t.attendancePct)} sub={`${num(t.workingDays)} of ${num(t.workingDaysTotal)} working days so far`} />
            <Tile icon={Clock} label="Late arrivals" tone={t.lateDays ? 'gold' : 'ink'} value={num(t.lateDays)} sub={t.lateDays ? `${Math.round(t.lateMinutes / t.lateDays)} min late on average` : 'No one late'} />
            <Tile icon={UserX} label="Absent days" tone={t.absentDays ? 'stop' : 'ink'} value={num(t.absentDays)} sub={t.unmarkedDays ? `${num(t.unmarkedDays)} were never marked` : 'all marked'} />
            <Tile icon={Plane} label="Leave days" value={num(t.leaveDays)} sub={`${num(d.leave.pending.length)} requests waiting`} />
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section id="wait" title="Waiting on you" sub="Leave requests to approve or reject." action={<Link to="/hr/leave" className="text-sm font-semibold text-ink-700 hover:underline whitespace-nowrap">Open leave</Link>}>
              {d.leave.pending.length ? (
                <ul className="divide-y divide-paper-100">
                  {d.leave.pending.slice(0, 8).map((l) => <PersonLine key={l.id} p={l} sub={`${LEAVE_NAME[l.type] || l.type} leave, ${range(l.from, l.to)}`} right={<span className="text-paper-600">{l.days ? `${l.days} day${l.days === 1 ? '' : 's'}` : ''}</span>} />)}
                </ul>
              ) : <Empty>No leave requests waiting.</Empty>}
            </Section>

            <Section id="late" title="Late again and again" sub={`Late on 3 or more days ${span}.`}>
              {d.repeatLate.length ? (
                <ul className="divide-y divide-paper-100">
                  {d.repeatLate.map((p) => <PersonLine key={p.id} p={p} right={<><div className="font-semibold text-gold-700">{p.lateDays} days</div><div className="text-xs text-paper-500">{p.avgLateMinutes} min on average</div></>} />)}
                </ul>
              ) : <Empty>No one was late 3 or more times.</Empty>}
            </Section>
          </div>

          <Section id="daily" title="Attendance day by day" sub="Share of tracked staff present on each working day. Gold is the part who came late.">
            <div className="flex items-end gap-1 h-40 overflow-x-auto" role="list">
              {d.daily.map((x) => (
                <div key={x.key} role="listitem" className="flex-1 min-w-[16px] flex flex-col items-center gap-1 h-full" title={x.future ? `${x.day}: coming` : `${x.day}: ${pctText(x.pct)} present, ${x.late} late`}>
                  <div className="flex-1 w-full flex flex-col justify-end">
                    {!x.future && x.expected > 0 && (
                      <div className="w-full rounded-t bg-go-500 relative" style={{ height: `${((x.pct || 0) / maxDaily) * 100}%` }}>
                        {x.late > 0 && <div className="absolute top-0 w-full rounded-t bg-gold-500" style={{ height: `${(x.late / Math.max(1, x.present)) * 100}%` }} />}
                      </div>
                    )}
                    {x.future && <div className="w-full h-1 rounded bg-paper-200" />}
                  </div>
                  <span className="text-[10px] text-paper-500 tabular-nums">{x.day}</span>
                  <span className="text-[9px] text-paper-400">{WEEK[x.weekday]}</span>
                </div>
              ))}
            </div>
          </Section>

          <Section id="ppl" title={custom ? 'Everyone, day by day' : "Everyone's month"} sub="Each square is one working day."
            action={<label className="flex items-center gap-2 text-sm text-paper-600 whitespace-nowrap"><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} className="h-4 w-4 rounded" />Only people with issues</label>}>
            {rows.length ? (
              <div className="overflow-x-auto -mx-2">
                <table className="w-full min-w-[920px] text-sm">
                  <thead><tr className="text-left text-xs text-paper-500"><th className="px-2 py-2 font-semibold">Person</th><th className="px-2 py-2 font-semibold">Attendance</th><th className="px-2 py-2 font-semibold text-right">Late</th><th className="px-2 py-2 font-semibold text-right">Absent</th><th className="px-2 py-2 font-semibold text-right">Leave</th><th className="px-2 py-2 font-semibold text-right">Hours a day</th><th className="px-2 py-2 font-semibold">Days</th></tr></thead>
                  <tbody className="divide-y divide-paper-100">
                    {rows.map((p) => (
                      <tr key={p.id}>
                        <td className="px-2 py-2.5"><div className="flex items-center gap-2.5"><UserAvatar name={p.name} photo={p.photo} size={30} /><div className="min-w-0"><div className="font-semibold text-ink-950 truncate">{p.name}</div><div className="text-xs text-paper-500">{p.department}</div></div></div></td>
                        <td className="px-2 py-2.5"><AttBar value={p.attendancePct} /></td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{p.lateDays ? <span className="text-gold-700 font-semibold">{p.lateDays} <span className="font-normal text-paper-500">({p.avgLateMinutes}m)</span></span> : '–'}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{p.absentDays ? <span className="text-stop-700 font-semibold">{p.absentDays}</span> : '–'}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{p.leaveDays || '–'}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{p.avgHours ?? '–'}</td>
                        <td className="px-2 py-2.5"><MonthStrip calendar={p.calendar} days={d.days} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty>{onlyIssues ? 'No one has late, absent or low-attendance days.' : `No attendance was recorded ${span}.`}</Empty>}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-paper-600">
              {['ON_TIME', 'LATE', 'HALF_DAY', 'WFH', 'LEAVE', 'ABSENT', 'UNMARKED'].map((k) => <span key={k} className="inline-flex items-center gap-1.5"><span className={`h-3 w-2.5 rounded-[3px] ${DAY_STATE[k].cls}`} />{DAY_STATE[k].label}</span>)}
            </div>
            {d.notTracked.length > 0 && (
              <div className="mt-4 flex gap-2 rounded-2xl bg-gold-50 px-4 py-3 text-sm text-gold-900">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden />
                <span>{d.notTracked.length} people have no attendance at all {span}, so they are left out of the numbers above: {d.notTracked.slice(0, 8).map((p) => p.name).join(', ')}{d.notTracked.length > 8 ? ` and ${d.notTracked.length - 8} more` : ''}.</span>
              </div>
            )}
          </Section>

          <Section id="dept" title="By department">
            <div className="overflow-x-auto -mx-2">
              <table className="w-full min-w-[620px] text-sm">
                <thead><tr className="text-left text-xs text-paper-500"><th className="px-2 py-2 font-semibold">Department</th><th className="px-2 py-2 font-semibold text-right">Staff</th><th className="px-2 py-2 font-semibold">Attendance</th><th className="px-2 py-2 font-semibold text-right">Late days</th><th className="px-2 py-2 font-semibold text-right">Absent days</th><th className="px-2 py-2 font-semibold text-right">Leave days</th></tr></thead>
                <tbody className="divide-y divide-paper-100">
                  {d.departments.map((x) => (
                    <tr key={x.name}>
                      <td className="px-2 py-2.5 font-semibold text-ink-950">{x.name}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{x.staff}</td>
                      <td className="px-2 py-2.5"><AttBar value={x.attendancePct} /></td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{x.lateDays || '–'}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{x.absentDays || '–'}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{x.leaveDays || '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section id="out" title="Out this week" sub="Approved leave from today to the next 7 days.">
              {d.leave.outSoon.length ? (
                <ul className="divide-y divide-paper-100">
                  {d.leave.outSoon.map((l, i) => <PersonLine key={`${l.id}-${i}`} p={l} sub={`${LEAVE_NAME[l.type] || l.type} leave`} right={<span className={l.today ? 'font-semibold text-ink-900' : 'text-paper-600'}>{l.today ? 'Out now, back after ' + dateText(l.to) : range(l.from, l.to)}</span>} />)}
                </ul>
              ) : <Empty>No one is on leave this week.</Empty>}
              {d.leave.lowBalance.length > 0 && (
                <div className="mt-4 border-t border-paper-100 pt-4">
                  <div className="text-sm font-semibold text-ink-950 mb-2">Leave almost used up this year</div>
                  <ul className="space-y-1 text-sm">{d.leave.lowBalance.map((b) => <li key={`${b.id}-${b.type}`} className="flex justify-between gap-3"><span className="truncate">{b.name}, {LEAVE_NAME[b.type] || b.type}</span><span className="tabular-nums text-paper-600">{b.left} left</span></li>)}</ul>
                </div>
              )}
            </Section>

            <Section id="head" title="People" sub={`${num(d.headcount.start)} at the start${custom ? '' : ' of the month'}, ${num(d.headcount.end)} ${d.month.isCurrent ? 'now' : 'at the end'}.`}>
              <div className="grid grid-cols-3 gap-3">
                <Tile icon={UserPlus} label="Joined" value={num(d.headcount.joined.length)} />
                <Tile icon={UserMinus} label="Resigned" value={num(d.headcount.exits.length)} sub={d.headcount.attritionPct ? `${d.headcount.attritionPct}% of staff` : null} />
                <Tile icon={BadgeCheck} label="Probation ends soon" value={num(d.headcount.probationSoon.length)} sub="next 30 days" />
              </div>
              <ul className="mt-3 divide-y divide-paper-100 text-sm">
                {d.headcount.joined.map((p) => <li key={p.id} className="py-2 flex justify-between gap-3"><span className="font-semibold text-ink-950">{p.name}</span><span className="text-go-700">Joined</span></li>)}
                {d.headcount.exits.map((e) => <li key={e.name + e.resigned} className="py-2 flex justify-between gap-3"><span><span className="font-semibold text-ink-950">{e.name}</span>{e.reason && <span className="text-paper-500">, {e.reason}</span>}</span><span className="text-stop-700 whitespace-nowrap">Last day {dateText(e.lastDay)}</span></li>)}
                {d.headcount.probationSoon.map((p) => <li key={p.id} className="py-2 flex justify-between gap-3"><span className="font-semibold text-ink-950">{p.name}</span><span className="text-gold-700 whitespace-nowrap">Probation ends {dateText(p.ends)}</span></li>)}
              </ul>
              {d.headcount.joiningDatesMissing > 0 && <p className="mt-3 text-xs text-paper-500">{d.headcount.joiningDatesMissing} people have no joining date recorded, so joins and probations may be missing here. Add them under Employees.</p>}
            </Section>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section id="hire" title="Hiring" sub={`${num(d.hiring.vacancies)} places to fill across ${num(d.hiring.openings)} open roles.`} action={<Link to="/hr/recruitment" className="text-sm font-semibold text-ink-700 hover:underline whitespace-nowrap">Open recruitment</Link>}>
              {d.hiring.openings ? (
                <>
                  <ul className="divide-y divide-paper-100 text-sm mb-4">
                    {d.hiring.roles.map((r) => <li key={r.title + r.department} className="py-2 flex justify-between gap-3"><span><span className="font-semibold text-ink-950">{r.title}</span><span className="text-paper-500">, {r.department}</span></span><span className="text-paper-600 whitespace-nowrap">{r.vacancies} {r.vacancies === 1 ? 'place' : 'places'}{r.openDays > 0 ? `, open ${r.openDays} days` : ''}</span></li>)}
                  </ul>
                  <div className="text-sm font-semibold text-ink-950 mb-2">Candidates</div>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                    {d.hiring.pipeline.map((s) => <div key={s.status} className="rounded-xl bg-paper-50 p-2 text-center"><div className="font-display text-lg font-bold tabular-nums text-ink-950">{s.count}</div><div className="text-[10px] leading-tight text-paper-500">{CANDIDATE_NAME[s.status]}</div></div>)}
                  </div>
                </>
              ) : <Empty>No open roles.</Empty>}
            </Section>

            {d.payroll ? (
              <Section id="pay" title="Payroll" sub={`Payslips for ${d.month.label}.`} action={<Link to="/hr/payroll" className="text-sm font-semibold text-ink-700 hover:underline whitespace-nowrap">Open payroll</Link>}>
                {d.payroll.payslips ? (
                  <div className="grid grid-cols-3 gap-3">
                    <Tile icon={Briefcase} label="Payslips made" value={`${num(d.payroll.payslips)}/${num(d.payroll.staff)}`} />
                    <Tile icon={IndianRupee} label="Gross pay" value={money(d.payroll.gross)} />
                    <Tile icon={IndianRupee} label="Net pay" value={money(d.payroll.net)} sub={d.payroll.deductions ? `${money(d.payroll.deductions)} deducted` : null} />
                  </div>
                ) : <Empty>No payslips have been made for {d.month.label} yet.</Empty>}
              </Section>
            ) : <div className="hidden lg:block" />}
          </div>

          <p className="flex items-start gap-1.5 text-xs text-paper-500"><Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />Working days are Monday to Saturday. Late means arriving after the branch start time plus grace (9:30 with 15 minutes if no branch is set), the same rule as the Owner's Daily Report. Owners and directors are not included.</p>
        </>
      )}
    </div>
  );
}
