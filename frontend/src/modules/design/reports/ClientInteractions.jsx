// Clients the designer is working for: who is waiting on whom, and one tap to call or message them.
import { useMemo, useState } from 'react';
import { dial } from '../../../modules/calls/openCall';
import { Link } from 'react-router-dom';
import { Phone, MessageCircle, Mail, Search, ChevronDown, Users, Hourglass, RotateCcw, AlertTriangle } from 'lucide-react';
import { PeopleLines } from '../../../components/common/OrderPeople';
import { useAuth } from '../../../context/AuthContext';
import { designReportApi } from '../../../services/api';
import { DONE, shortDate, ago, waNumber } from './designFormat';
import { PageHeader, DesignerPicker, StatusChip, Empty, LoadError, Skeleton } from './ReportKit';
import useReport from './useReport';

const VIEWS = [
  { key: 'follow', label: 'Follow up' },
  { key: 'open', label: 'All open' },
  { key: 'all', label: 'Everyone' },
];
const needsFollowUp = (c) => c.waitingClient > 0 || c.revisions > 0 || c.late > 0;

// A ready-to-send WhatsApp note about the job most worth chasing.
const waText = (c, me) => {
  const job = c.jobs.find((j) => j.status === 'Demo Shared') || c.jobs.find((j) => !DONE.includes(j.status)) || c.jobs[0];
  const hello = c.client.name ? `Hello ${c.client.name}` : 'Hello';
  const what = job?.status === 'Demo Shared'
    ? `the design for "${job.description}" is ready for your approval. Please take a look and reply with OK or any changes.`
    : `I'm working on your "${job?.description}" design. Could you share any details or changes you'd like?`;
  return `${hello}, this is ${me} from the design team. ${what}`;
};

function ClientCard({ c, me, now }) {
  const [open, setOpen] = useState(needsFollowUp(c));
  const openJobs = c.jobs.filter((j) => !DONE.includes(j.status));
  const title = c.client.company || c.client.name || 'Client';
  const contact = c.client.company && c.client.name ? c.client.name : '';
  const reason = c.longestWaitDays > 0
    ? { icon: Hourglass, cls: 'text-gold-800 bg-gold-50', text: `Waiting on the client for ${c.longestWaitDays} ${c.longestWaitDays === 1 ? 'day' : 'days'}` }
    : c.waitingClient > 0 ? { icon: Hourglass, cls: 'text-gold-800 bg-gold-50', text: 'Design sent today, waiting for a reply' }
      : c.revisions > 0 ? { icon: RotateCcw, cls: 'text-stop-700 bg-stop-50', text: `Asked for changes on ${c.revisions} ${c.revisions === 1 ? 'design' : 'designs'}` }
        : c.late > 0 ? { icon: AlertTriangle, cls: 'text-stop-700 bg-stop-50', text: `${c.late} past the due date` }
          : null;

  return (
    <li className="rounded-2xl border border-paper-200 bg-white">
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ink-50 text-sm font-bold text-ink-700" aria-hidden="true">
            {title.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink-950">{title}</p>
            <p className="truncate text-sm text-paper-500">
              {[contact, c.client.phone].filter(Boolean).join(', ')}
            </p>
            <PeopleLines order={c} className="mt-1 text-xs text-paper-600" />
            {reason && (
              <p className={`mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold ${reason.cls}`}>
                <reason.icon className="h-3.5 w-3.5" aria-hidden="true" />{reason.text}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 sm:shrink-0">
          {c.client.phone && (
            <a href={`tel:${c.client.phone}`} onClick={dial} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-ink-50 sm:flex-none" aria-label={`Call ${title}`}>
              <Phone className="h-4 w-4" aria-hidden="true" /> Call
            </a>
          )}
          {c.client.phone && (
            <a href={`https://wa.me/${waNumber(c.client.phone)}?text=${encodeURIComponent(waText(c, me))}`} target="_blank" rel="noreferrer" className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-go-600 px-4 text-sm font-semibold text-white hover:bg-go-700 sm:flex-none" aria-label={`WhatsApp ${title}`}>
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
            </a>
          )}
          {!c.client.phone && !c.client.email && <p className="text-xs text-paper-400">No phone or email saved for this client</p>}
          {c.client.email && (
            <a href={`mailto:${c.client.email}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-700 ring-1 ring-paper-200 hover:bg-ink-50" aria-label={`Email ${title}`}>
              <Mail className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center justify-between gap-3 border-t border-paper-100 px-4 py-2 text-left text-sm text-paper-600 hover:bg-paper-50 sm:px-5"
      >
        <span>
          {openJobs.length ? `${openJobs.length} open ${openJobs.length === 1 ? 'design' : 'designs'}` : 'No open designs'}
          {c.jobs.length > openJobs.length ? `, ${c.jobs.length - openJobs.length} done` : ''}
          {c.lastActivity ? `. Last update ${ago(c.lastActivity, now)}` : ''}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <ul className="divide-y divide-paper-100 border-t border-paper-100">
          {c.jobs.map((j) => (
            <li key={`${j.orderId}-${j.itemIndex}`}>
              <Link to={`/design/services/${j.orderId}/${j.itemIndex}`} className="flex flex-col gap-1.5 px-4 py-3 hover:bg-paper-50 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink-950">{j.description}</p>
                  <p className="text-xs text-paper-500">
                    {j.orderNumber}
                    {j.due ? `, due ${shortDate(j.due)}` : ''}
                    {j.late ? ' (late)' : ''}
                    {j.revisionCount ? `, ${j.revisionCount} ${j.revisionCount === 1 ? 'change' : 'changes'} so far` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {j.waitingDays != null && <span className="text-xs tabular-nums text-gold-800">{j.waitingDays ? `${j.waitingDays}d waiting` : 'sent today'}</span>}
                  <StatusChip status={j.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function ClientInteractions() {
  const { user } = useAuth();
  const isDesigner = user?.role === 'DESIGNER';
  const [designer, setDesigner] = useState('');
  const [view, setView] = useState('follow');
  const [q, setQ] = useState('');
  const params = designer ? { designer } : {};
  const state = useReport(() => designReportApi.clients(params, user.token), JSON.stringify(params));
  const d = state.data;
  const [now] = useState(() => Date.now());

  const shown = useMemo(() => {
    if (!d) return [];
    const term = q.trim().toLowerCase();
    return d.clients
      .filter((c) => (view === 'all' ? true : view === 'open' ? c.open > 0 : needsFollowUp(c)))
      .filter((c) => !term || [c.client.name, c.client.company, c.client.phone, ...c.jobs.map((j) => `${j.description} ${j.orderNumber}`)].join(' ').toLowerCase().includes(term));
  }, [d, view, q]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Client interactions"
        subtitle="Clients you are designing for, with the ones waiting longest at the top."
      >
        {!isDesigner && <DesignerPicker token={user.token} value={designer} onChange={setDesigner} />}
      </PageHeader>

      {state.error && <LoadError message={state.error} onRetry={state.retry} />}
      {!d && state.loading && <Skeleton rows={4} />}

      {d && (
        <div className={`space-y-5 transition-opacity ${state.loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Clients with open work', d.totals.clients, 'text-ink-950'],
              ['Designs with the client', d.totals.waitingClient, 'text-gold-700'],
              ['Changes asked', d.totals.revisions, 'text-stop-600'],
              ['Past due date', d.totals.late, 'text-stop-600'],
            ].map(([label, value, cls]) => (
              <div key={label} className="rounded-2xl border border-paper-200 bg-white p-4">
                <p className={`text-2xl font-bold tabular-nums ${value ? cls : 'text-ink-950'}`}>{value}</p>
                <p className="mt-0.5 text-xs text-paper-500">{label}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div role="tablist" aria-label="Show" className="grid h-11 grid-cols-3 rounded-xl bg-paper-100 p-1 sm:w-[390px]">
              {VIEWS.map((v) => (
                <button key={v.key} type="button" role="tab" aria-selected={view === v.key} onClick={() => setView(v.key)}
                  className={`rounded-lg px-2 text-sm font-semibold transition-all ${view === v.key ? 'bg-white text-ink-900 shadow-sm ring-1 ring-paper-200' : 'text-paper-500 hover:text-ink-950'}`}>
                  {v.label}
                </button>
              ))}
            </div>
            <label className="relative flex-1">
              <span className="sr-only">Search clients</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-400" aria-hidden="true" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search client, phone or job" className="h-11 w-full rounded-xl border border-paper-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500" />
            </label>
          </div>

          {shown.length === 0 ? (
            <div className="rounded-2xl border border-paper-200 bg-white">
              <Empty
                icon={Users}
                title={q ? 'No client matches that search' : view === 'follow' ? 'No one needs a follow-up' : 'No clients yet'}
                text={q ? 'Try a name, phone number or order number.' : view === 'follow' ? 'Nothing is waiting on a client, no changes are pending and nothing is late.' : 'Clients appear here once design work is assigned to you.'}
              />
            </div>
          ) : (
            <ul className="space-y-3">
              {shown.map((c) => <ClientCard key={c.key} c={c} me={user?.name || 'your designer'} now={now} />)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
