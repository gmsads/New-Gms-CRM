import { useEffect, useRef, useState } from 'react';
import { MapPin,
  RefreshCw, ClipboardList, Phone, CalendarCheck, Repeat, FileText, ShoppingCart, Wallet, UserPlus,
  LogIn, LogOut, AlertCircle, ChevronRight,
} from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import DatePicker from '../../../components/ui/DatePicker';
import UserAvatar from '../../../components/common/UserAvatar';
import { LOGO_GRADIENT } from '../../../components/ui/brand';
import { todayKey } from '../../attendance/attendanceFormat';
import { money, num, ROLE_LABEL } from '../../performance/pages/perfFormat';

// Daily Sales Report: what each salesperson did on one day, and the day itself as a timeline.
// Managers see their team, management everyone, an executive only their own day.

const time = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '–');
const dayName = (key) => new Date(`${key}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

const ATT = {
  PRESENT: ['In', 'bg-go-50 text-go-700 ring-go-200'],
  LATE: ['Late', 'bg-gold-50 text-gold-700 ring-gold-200'],
  LEAVE: ['On leave', 'bg-ink-50 text-ink-700 ring-ink-200'],
  ABSENT: ['Absent', 'bg-stop-50 text-stop-700 ring-stop-200'],
  NOT_IN: ['Not in', 'bg-paper-100 text-paper-600 ring-paper-200'],
};
const Chip = ({ s }) => { const [t, c] = ATT[s] || ATT.NOT_IN; return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${c}`}>{t}</span>; };
const FLAG = { good: 'bg-go-50 text-go-700', warn: 'bg-gold-50 text-gold-800', bad: 'bg-stop-50 text-stop-700' };

const KIND = {
  checkin: { icon: LogIn, color: '#23935F' },
  checkout: { icon: LogOut, color: '#858CA3' },
  calls: { icon: Phone, color: '#1479C2' },
  meeting: { icon: CalendarCheck, color: '#393185' },
  visit: { icon: MapPin, color: '#1A9E8F' },
  followup: { icon: Repeat, color: '#1A9E8F' },
  missed: { icon: AlertCircle, color: '#C2544A' },
  prospect: { icon: UserPlus, color: '#7A6FD0' },
  quotation: { icon: FileText, color: '#D99A1E' },
  order: { icon: ShoppingCart, color: '#23935F' },
  payment: { icon: Wallet, color: '#23935F' },
};
const MEETING_STATUS = { SALE_CONFIRMED: 'Sale confirmed', LOST: 'Lost', FOLLOWUP_REQUIRED: 'Follow-up needed', CANCELLED: 'Cancelled', CLIENT_NOT_AVAILABLE: 'Client not available', PENDING: 'Pending', SCHEDULED: 'Scheduled', RESCHEDULED: 'Rescheduled', IN_PROGRESS: 'In progress' };

function Stat({ icon: Icon, label, value, sub }) {
  return (
    <div className="rounded-2xl bg-white ring-1 ring-paper-200 p-3.5 min-w-0">
      <div className="flex items-center gap-1.5 text-xs text-paper-600"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</div>
      <div className="font-display text-2xl font-bold tabular-nums text-ink-950 mt-0.5 truncate">{value}</div>
      {sub && <div className="text-[11px] text-paper-500 truncate">{sub}</div>}
    </div>
  );
}

function PersonCard({ r, active, onPick }) {
  return (
    <button type="button" onClick={() => onPick(r.id)} aria-pressed={active}
      className={`w-full text-left rounded-2xl p-3.5 ring-1 transition ${active ? 'ring-2 ring-ink-500 bg-ink-50/60' : 'ring-paper-200 bg-white hover:bg-paper-50'}`}>
      <div className="flex items-center gap-3">
        <UserAvatar name={r.name} photo={r.photo} size={38} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><span className="font-semibold text-ink-950 truncate">{r.name}</span><Chip s={r.attendance} /></div>
          <div className="text-xs text-paper-500 truncate">{ROLE_LABEL(r.role)}{r.checkIn ? `, in at ${time(r.checkIn)}` : ''}</div>
        </div>
        <ChevronRight className={`h-4 w-4 shrink-0 ${active ? 'text-ink-700' : 'text-paper-300'}`} />
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1 text-center">
        {[['Calls', num(r.calls)], ['Met', num(r.met)], ['Orders', num(r.orders)], ['Cash', r.cash ? money(r.cash) : '0']].map(([k, v]) => (
          <div key={k}><div className="text-sm font-semibold tabular-nums text-ink-950">{v}</div><div className="text-[10px] text-paper-500">{k}</div></div>
        ))}
      </div>
      {r.flags.length > 0 && <div className="mt-2.5 flex flex-wrap gap-1">{r.flags.map((f) => <span key={f.text} className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${FLAG[f.tone]}`}>{f.text}</span>)}</div>}
    </button>
  );
}

function Timeline({ events, isToday }) {
  if (!events.length) return <p className="text-sm text-paper-500 py-6 text-center">{isToday ? 'Nothing logged yet today.' : 'Nothing was logged on this day.'}</p>;
  return (
    <ol className="relative">
      {events.map((e, i) => {
        const k = KIND[e.kind] || KIND.calls;
        const Icon = k.icon;
        return (
          <li key={`${e.kind}-${e.at}-${i}`} className="relative grid grid-cols-[56px_28px_1fr_auto] gap-x-3 pb-4 last:pb-0">
            <span className="pt-1 text-right text-xs tabular-nums text-paper-500">{time(e.at)}</span>
            <span className="relative flex justify-center">
              {i < events.length - 1 && <span className="absolute top-7 bottom-[-16px] w-px bg-paper-200" aria-hidden />}
              <span className="relative z-[1] h-7 w-7 rounded-full flex items-center justify-center text-white" style={{ background: k.color }}><Icon className="h-3.5 w-3.5" /></span>
            </span>
            <span className="min-w-0 pt-0.5">
              <span className={`block text-sm font-semibold ${e.tone === 'bad' ? 'text-stop-700' : 'text-ink-950'}`}>{e.title}</span>
              {(e.detail || e.status) && <span className="block text-xs text-paper-500">{[e.status && (MEETING_STATUS[e.status] || e.status), e.detail].filter(Boolean).join('. ')}</span>}
            </span>
            <span className="pt-0.5 text-sm font-semibold tabular-nums text-ink-950">{e.amount ? money(e.amount) : ''}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default function SalesDailyReport() {
  const { user } = useAuth();
  const token = user?.token;
  const [date, setDate] = useState(todayKey);
  const [who, setWho] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const panel = useRef(null);

  useEffect(() => {
    let live = true;
    const qs = new URLSearchParams({ date, ...(who ? { employee: who } : {}) });
    api.get(`/analytics/sales-daily?${qs}`, token)
      .then((r) => {
        if (!live) return;
        setData(r.data); setError('');
        // Open the first person's day straight away (an executive's own day).
        // A chosen person who is not in this list (no longer visible) falls back the same way.
        if (r.data.people.length && (!who || !r.data.person)) setWho(r.data.people[0].id);
      })
      .catch((e) => { if (live) setError(e.message || 'Could not load the report.'); });
    return () => { live = false; };
  }, [token, date, who, reload]);

  const pick = (id) => { setWho(id); if (window.innerWidth < 1024) setTimeout(() => panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  const t = data?.totals;
  const p = data?.person;
  const solo = data?.people.length === 1;

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shadow-sm" style={{ background: LOGO_GRADIENT }}><ClipboardList className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink-950">{solo ? 'My day' : 'Daily sales report'}</h1>
            <p className="text-sm text-paper-500">{data ? `${dayName(data.date)}${data.isToday ? ', so far' : ''}` : 'What each salesperson did, hour by hour'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DatePicker value={date} onChange={(v) => v && setDate(v)} max={todayKey()} className="w-44" />
          <button type="button" onClick={() => setReload((n) => n + 1)} className="h-11 w-11 rounded-xl ring-1 ring-paper-200 bg-white flex items-center justify-center text-ink-700 hover:bg-paper-50" aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-2xl bg-stop-50 text-stop-700 px-4 py-3 text-sm">{error}</div>}
      {!data && !error && <div className="space-y-4"><div className="h-24 rounded-3xl bg-paper-100 animate-pulse" /><div className="h-96 rounded-3xl bg-paper-100 animate-pulse" /></div>}
      {data && !data.people.length && <div className="rounded-3xl bg-white ring-1 ring-paper-200 p-8 text-center text-sm text-paper-500">This report covers sales staff. There is nobody in sales for you to see here.</div>}

      {data && data.people.length > 0 && (
        <>
          {!solo && (
            <section className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5" aria-label="Team totals">
              <Stat icon={LogIn} label="In today" value={`${t.present}/${t.people}`} sub={`${t.active} did sales work`} />
              <Stat icon={Phone} label="Calls" value={num(t.calls)} sub={`${num(t.connected)} connected${t.talkMinutes ? `, ${num(t.talkMinutes)} min` : ''}`} />
              <Stat icon={CalendarCheck} label="Meetings" value={num(t.meetings)} sub={`${num(t.met)} met, ${num(t.won)} won`} />
              <Stat icon={MapPin} label="Field visits" value={num(t.visits)} sub="to clients" />
              <Stat icon={Repeat} label="Follow-ups" value={num(t.followupsDone)} sub={t.followupsMissed ? `${num(t.followupsMissed)} missed` : 'None missed'} />
              <Stat icon={FileText} label="Quotations" value={num(t.quotations)} sub={money(t.quoteValue)} />
              <Stat icon={ShoppingCart} label="Orders" value={num(t.orders)} sub={money(t.orderValue)} />
              <Stat icon={Wallet} label="Cash collected" value={money(t.cash)} sub={`${num(t.prospects)} new prospects`} />
            </section>
          )}

          <div className={`grid gap-5 ${solo ? '' : 'lg:grid-cols-[360px_minmax(0,1fr)]'}`}>
            {!solo && (
              <section aria-label="Salespeople" className="space-y-2.5 lg:max-h-[calc(100vh-180px)] lg:overflow-y-auto lg:pr-1">
                {data.people.map((r) => <PersonCard key={r.id} r={r} active={who === r.id} onPick={pick} />)}
              </section>
            )}

            <section ref={panel} className="rounded-3xl bg-white ring-1 ring-paper-200 p-5 sm:p-6 scroll-mt-4" aria-label="Day of the selected person">
              {!p ? <div className="h-64 rounded-2xl bg-paper-50 animate-pulse" /> : (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <UserAvatar name={p.name} photo={p.photo} size={48} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2"><h2 className="font-display text-xl font-bold text-ink-950 truncate">{p.name}</h2><Chip s={p.attendance} /></div>
                      <div className="text-sm text-paper-500">{ROLE_LABEL(p.role)}. In {time(p.checkIn)}, out {p.checkOut ? time(p.checkOut) : data.isToday ? 'not yet' : '–'}{p.mode === 'FIELD' ? ', in the field' : ''}</div>
                    </div>
                  </div>
                  {p.flags.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{p.flags.map((f) => <span key={f.text} className={`rounded-lg px-2 py-1 text-xs font-medium ${FLAG[f.tone]}`}>{f.text}</span>)}</div>}

                  <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <Stat icon={Phone} label="Calls" value={num(p.calls)} sub={`${num(p.connected)} connected${p.talkMinutes ? `, ${num(p.talkMinutes)} min` : ''}`} />
                    <Stat icon={CalendarCheck} label="Meetings" value={`${num(p.met)}/${num(p.meetings)}`} sub={`${num(p.won)} won${p.cancelled ? `, ${p.cancelled} cancelled` : ''}`} />
                    <Stat icon={MapPin} label="Field visits" value={num(p.visits)} sub="to clients" />
                    <Stat icon={Repeat} label="Follow-ups done" value={num(p.followupsDone)} sub={p.followupsMissed ? `${p.followupsMissed} missed` : 'None missed'} />
                    <Stat icon={UserPlus} label="New prospects" value={num(p.prospects)} sub={`${num(p.hot)} hot`} />
                    <Stat icon={FileText} label="Quotations" value={num(p.quotations)} sub={money(p.quoteValue)} />
                    <Stat icon={ShoppingCart} label="Orders" value={num(p.orders)} sub={money(p.orderValue)} />
                    <Stat icon={Wallet} label="Cash collected" value={money(p.cash)} sub={`${num(p.payments)} payments`} />
                    <Stat icon={Phone} label="First / last call" value={p.firstCall ? time(p.firstCall) : '–'} sub={p.lastCall ? `Last at ${time(p.lastCall)}` : 'No calls'} />
                  </div>

                  <h3 className="mt-6 mb-4 font-display text-lg font-bold text-ink-950">The day, in order</h3>
                  <Timeline events={p.timeline} isToday={data.isToday} />
                </>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
