import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  MapPin, CheckCircle2, Clock, Calendar, Target as TargetIcon, ChevronRight, RefreshCw,
  Handshake, Footprints, Users, IndianRupee, Percent,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { visitApi } from '../../services/api';
import { outcomeOf } from '../../modules/field/visitFormat';
import { formatINRConcise } from '../../utils/numberFormatters';

const DAY = 86400000;

// How each kind of target reads to a field executive.
const KIND = {
  'Client Visits Target': { name: 'Visits', unit: 'visits', money: false },
  'Appointments Target': { name: 'Meetings', unit: 'meetings', money: false },
  'Revenue Target': { name: 'Sales credit', unit: '', money: true },
  'Collection Target': { name: 'Collection', unit: '', money: true },
};
const kindOf = (t) => KIND[t.targetType] || { name: t.title || t.targetType, unit: '', money: false };
const show = (k, v) => (k.money ? formatINRConcise(v || 0) : `${Math.round(v || 0)}${k.unit ? ` ${k.unit}` : ''}`);

// Meeting statuses in plain words, with a tone for the chip.
const MEETING = {
  PENDING: ['Not assigned yet', 'bg-paper-100 text-paper-700'],
  SCHEDULED: ['To attend', 'bg-gold-50 text-gold-800'],
  RESCHEDULED: ['Moved', 'bg-gold-50 text-gold-800'],
  IN_PROGRESS: ['In meeting', 'bg-ink-50 text-ink-800'],
  FOLLOWUP_REQUIRED: ['Follow-up', 'bg-ink-50 text-ink-800'],
  SALE_CONFIRMED: ['Sale closed', 'bg-go-50 text-go-800'],
  LOST: ['Lost', 'bg-stop-50 text-stop-700'],
  CLIENT_NOT_AVAILABLE: ['Client away', 'bg-paper-100 text-paper-700'],
  CANCELLED: ['Cancelled', 'bg-paper-100 text-paper-600'],
};

// Outcome bar segments, in reading order.
const OUTCOMES = [
  { key: 'closedByMe', label: 'Sale won', color: 'bg-go-500' },
  { key: 'followUp', label: 'Follow-up', color: 'bg-ink-500' },
  { key: 'lost', label: 'Lost', color: 'bg-stop-400' },
  { key: 'notAvailable', label: 'Client away', color: 'bg-paper-400' },
  { key: 'upcoming', label: 'Still to attend', color: 'bg-gold-400' },
  { key: 'closedByOthers', label: 'Order before you met', color: 'bg-paper-300' },
];

/**
 * A field executive's day and their field results for the dashboard's chosen period.
 * from / to are ISO strings; label reads like "this year (2026)". Pass employeeId to
 * show someone on your team (managers).
 */
export default function FieldTodayPanel({ employeeId, from, to, label = 'this month' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState({ loading: true, data: null, error: '', now: 0 });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user?.token) return undefined;
    let live = true;
    const params = {};
    if (employeeId) params.employee = employeeId;
    if (from) params.from = from;
    if (to) params.to = to;
    visitApi.fieldSummary(params, user.token)
      .then((res) => { if (live) setState({ loading: false, data: res.data, error: '', now: Date.now() }); })
      .catch((err) => { if (live) setState((s) => ({ ...s, loading: false, error: err.message || 'Could not load your field work.', now: Date.now() })); });
    return () => { live = false; };
  }, [user?.token, employeeId, from, to, reload]);

  if (state.loading && !state.data) {
    return <div className="h-64 rounded-3xl bg-paper-100 animate-pulse" aria-label="Loading your field work" />;
  }
  if (state.error && !state.data) {
    return (
      <div role="alert" className="rounded-2xl border border-stop-200 bg-stop-50 p-4 text-sm text-stop-800 flex items-center justify-between gap-3">
        <span>{state.error}</span>
        <button type="button" onClick={() => setReload((n) => n + 1)} className="min-h-10 px-3 rounded-lg font-semibold hover:bg-stop-100 inline-flex items-center gap-1.5">
          <RefreshCw className="h-4 w-4" /> Try again
        </button>
      </div>
    );
  }

  const { today, month, period, targets = [], appointmentsUpcoming = 0 } = state.data;
  const pctToday = today.total ? Math.round((today.completed / today.total) * 100) : 0;
  const next = today.visits.find((v) => !v.made);
  const m = period.meetings;
  const closeRate = m.attended ? Math.round((m.closedByMe / m.attended) * 100) : 0;
  const outcomeTotal = OUTCOMES.reduce((a, o) => a + (m[o.key] || 0), 0);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Today + targets */}
      <section aria-label="Today" className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <div className="rounded-3xl bg-ink-900 text-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">Today in the field</h2>
            <span className="text-xs text-ink-200 tabular-nums">{month.completed} visits this month</span>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            <Figure label="Visits done" value={today.completed} tone="text-go-300" />
            <Figure label="Still to visit" value={today.remaining} tone="text-gold-300" />
            <Figure label="Meetings today" value={today.appointments.length} />
          </div>

          <div className="mt-4 h-2 rounded-full bg-white/15 overflow-hidden" role="progressbar" aria-valuenow={pctToday} aria-valuemin={0} aria-valuemax={100} aria-label="Today's visits done">
            <div className="h-full rounded-full bg-go-400" style={{ width: `${pctToday}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-ink-200">
            {today.total === 0 ? 'No visits today yet.' : `${today.completed} of ${today.total} visits done`}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => navigate(next ? `/visits/${next._id}` : '/field')} className="min-h-12 rounded-xl bg-white text-ink-900 font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-ink-50">
              <MapPin className="h-4 w-4" /> {next ? 'Start next visit' : 'Add a visit'}
            </button>
            <button type="button" onClick={() => navigate('/assigned-appointments')} className="min-h-12 rounded-xl bg-white/10 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-white/15">
              <Calendar className="h-4 w-4" /> Meetings{appointmentsUpcoming ? ` (${appointmentsUpcoming})` : ''}
            </button>
          </div>

          {/* Today's assigned meetings: the first thing to plan the day around */}
          <h3 className="mt-6 text-xs font-semibold text-ink-200">Meetings assigned for today</h3>
          {today.appointments.length === 0 ? (
            <p className="mt-2 text-sm text-ink-100">No meetings assigned for today.</p>
          ) : (
            <ul className="mt-2 divide-y divide-white/10 border-y border-white/10">
              {today.appointments.map((a) => {
                const [word, tone] = MEETING[a.status] || [a.status, 'bg-paper-100 text-paper-700'];
                return (
                  <li key={a._id}>
                    <button type="button" onClick={() => navigate('/assigned-appointments')} className="w-full py-3 flex items-center gap-3 text-left text-sm hover:bg-white/5 rounded-lg">
                      <span className="w-[4.5rem] shrink-0 whitespace-nowrap tabular-nums font-semibold text-white">{a.time || '--'}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{a.businessName || a.contactPerson || 'Client meeting'}</span>
                        <span className="block truncate text-xs text-ink-200">
                          {[a.venue, a.createdBy?.name && `booked by ${a.createdBy.name}`].filter(Boolean).join(', ')}
                        </span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{word}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {today.visits.length > 0 && (
            <>
              <h3 className="mt-5 text-xs font-semibold text-ink-200">Today's visits</h3>
              <ul className="mt-2 divide-y divide-white/10 border-y border-white/10">
                {today.visits.map((v) => (
                  <li key={v._id}>
                    <Link to={`/visits/${v._id}`} className="flex min-h-12 items-center justify-between gap-3 rounded-lg py-2.5 text-sm hover:bg-white/5">
                    <span className="min-w-0">
                      <span className="block truncate font-medium underline decoration-white/40 underline-offset-2">{v.businessName || v.clientName || v.title || 'Visit'}</span>
                      <span className="block truncate text-xs text-ink-200">{[v.scheduledTimeSlot, v.location].filter(Boolean).join(', ') || v.purpose || ''}</span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${outcomeOf(v.status, v.made).chip}`}>{outcomeOf(v.status, v.made).label}</span>
                  </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="rounded-3xl border border-paper-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-semibold text-paper-900 flex items-center gap-2"><TargetIcon className="h-4 w-4 text-ink-600" /> Your targets</h2>
          {targets.length === 0 ? (
            <p className="mt-4 text-sm text-paper-600">No target set yet. Your sales manager or branch head sets it, and it will show here.</p>
          ) : (
            <ul className="mt-4 space-y-5">
              {targets.map((t) => {
                const k = kindOf(t);
                const done = t.achievedValue || 0;
                const goal = t.targetValue || 0;
                const pct = goal ? Math.min(100, Math.round((done / goal) * 100)) : 0;
                const left = Math.max(0, goal - done);
                const daysLeft = Math.max(1, Math.ceil((new Date(t.endDate) - state.now) / DAY));
                return (
                  <li key={t._id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold text-paper-900">{k.name}</span>
                      <span className="text-sm tabular-nums text-paper-700"><b className="text-paper-900">{k.money ? show(k, done) : Math.round(done)}</b> of {show(k, goal)}</span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-paper-100 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${k.name} target`}>
                      <div className={`h-full rounded-full ${pct >= 100 ? 'bg-go-500' : pct >= 50 ? 'bg-ink-600' : 'bg-gold-500'}`} style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1.5 text-xs text-paper-600">
                      {left === 0
                        ? <span className="inline-flex items-center gap-1 text-go-700 font-semibold"><CheckCircle2 className="h-3.5 w-3.5" /> Target reached</span>
                        : <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {show(k, left)} to go, {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left{k.money ? '' : ` (about ${Math.ceil(left / daysLeft)} a day)`}</span>}
                    </p>
                    {k.money && <p className="mt-0.5 text-xs text-paper-500">Counts half the value of every order from clients you met.</p>}
                    <p className="mt-0.5 text-xs text-paper-500">Set by {t.assignedBy?.name || 'your manager'}{t.assignedBy?.role ? `, ${t.assignedBy.role.replace(/_/g, ' ').toLowerCase()}` : ''}</p>
                  </li>
                );
              })}
            </ul>
          )}
          <button type="button" onClick={() => navigate('/field')} className="mt-5 min-h-10 text-sm font-semibold text-ink-700 inline-flex items-center gap-1 hover:underline">
            All my visits <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* The chosen period */}
      <section aria-label={`Field work ${label}`} className={`rounded-3xl border border-paper-200 bg-white p-5 sm:p-6 transition-opacity ${state.loading ? 'opacity-60' : ''}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-paper-900">Your field work {label}</h2>
          <p className="text-xs text-paper-500">Follows the year, month or dates picked above</p>
        </div>

        <dl className="mt-5 grid grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-5">
          <Stat icon={Footprints} label="Visits done" value={period.visitsDone} sub={`of ${period.visitsPlanned} planned`} />
          <Stat icon={Users} label="Meetings attended" value={m.attended} sub={`of ${m.assigned} assigned to you`} />
          <Stat icon={Handshake} label="Sales won" value={m.closedByMe} sub={`${m.followUp} on follow-up`} tone="text-go-700" />
          <Stat icon={Percent} label="Close rate" value={`${closeRate}%`} sub="of meetings attended" />
          <Stat icon={IndianRupee} label="Your sales credit" value={formatINRConcise(period.sales.myCredit)} sub={`half of ${formatINRConcise(period.sales.orderValue)}`} tone="text-ink-800" wide />
        </dl>

        {/* Meeting outcomes */}
        <div className="mt-6">
          <p className="text-sm font-medium text-paper-800">How your meetings went</p>
          {outcomeTotal === 0 ? (
            <p className="mt-1 text-sm text-paper-500">No meetings assigned to you in this period.</p>
          ) : (
            <>
              <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-paper-100 gap-[2px]" role="img"
                aria-label={OUTCOMES.map((o) => `${o.label} ${m[o.key] || 0}`).join(', ')}>
                {OUTCOMES.filter((o) => m[o.key]).map((o) => (
                  <div key={o.key} className={`${o.color} h-full first:rounded-l-full last:rounded-r-full`} style={{ width: `${(m[o.key] / outcomeTotal) * 100}%` }} title={`${o.label}: ${m[o.key]}`} />
                ))}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-paper-700">
                {OUTCOMES.map((o) => (
                  <li key={o.key} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-full ${o.color}`} aria-hidden="true" />
                    {o.label} <b className="tabular-nums text-paper-900">{m[o.key] || 0}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      {/* Orders that came from meetings they closed */}
      <section aria-label="Sales from your meetings" className={`rounded-3xl border border-paper-200 bg-white overflow-hidden transition-opacity ${state.loading ? 'opacity-60' : ''}`}>
        <div className="p-5 sm:p-6 pb-3 sm:pb-3">
          <h2 className="text-base font-semibold text-paper-900">Sales from your meetings</h2>
          <p className="mt-1 text-sm text-paper-600">
            When a client you met places an order, it stays with the sales executive who booked the meeting. You each get half the value towards your sales target.
          </p>
        </div>
        {period.sales.list.length === 0 ? (
          <p className="px-5 sm:px-6 pb-6 text-sm text-paper-500">No orders from your meetings {label} yet. Update each meeting after you meet the client, and mark it “Sale confirmed” when they agree.</p>
        ) : (
          <>
            <ul className="divide-y divide-paper-100 border-t border-paper-100">
              {period.sales.list.map((o) => (
                <li key={o._id} className="px-5 sm:px-6 py-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 items-center">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-paper-900">{o.client}</span>
                    <span className="block truncate text-xs text-paper-500">
                      {[o.orderNumber, new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), o.salesExec && `with ${o.salesExec}`].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-semibold tabular-nums text-go-700">{formatINRConcise(o.myCredit)}</span>
                    <span className="block text-xs tabular-nums text-paper-500">of {formatINRConcise(o.grandTotal)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="px-5 sm:px-6 py-3 bg-paper-50 border-t border-paper-100 flex items-center justify-between text-sm">
              <span className="text-paper-700">{period.sales.orders} {period.sales.orders === 1 ? 'order' : 'orders'}</span>
              <span className="font-semibold tabular-nums text-paper-900">Your credit {formatINRConcise(period.sales.myCredit)}</span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function Figure({ label, value, tone = 'text-white' }) {
  return (
    <div>
      <p className={`text-3xl sm:text-4xl font-semibold tabular-nums leading-none ${tone}`}>{value}</p>
      <p className="mt-1 text-xs text-ink-200">{label}</p>
    </div>
  );
}

function Stat({ icon: Icon, label, value, sub, tone = 'text-paper-900', wide }) {
  return (
    <div className={wide ? 'col-span-2 lg:col-span-1' : ''}>
      <dt className="flex items-center gap-1.5 text-xs text-paper-600"><Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}</dt>
      <dd className={`mt-1 text-2xl sm:text-[28px] font-semibold tabular-nums leading-tight ${tone}`}>{value}</dd>
      {sub && <dd className="text-xs text-paper-500">{sub}</dd>}
    </div>
  );
}
