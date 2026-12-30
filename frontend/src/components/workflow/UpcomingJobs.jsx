// Confirmed jobs that are not this team's turn yet. Everything can be read, nothing can be done:
// production waits for design, service waits for printing.
import { useState } from 'react';
import { closerOf, stateText } from '../../utils/orderPeople';
import { dial } from '../../modules/calls/openCall';
import { Lock, Palette, Printer, Wrench, Check, ChevronDown, Phone, MapPin, UserRound, Search } from 'lucide-react';

const STEPS = [
  { key: 'design', label: 'Design', Icon: Palette },
  { key: 'printing', label: 'Printing', Icon: Printer },
  { key: 'service', label: 'Service', Icon: Wrench },
];
const DESIGN_WORDS = { Assigned: 'Not started', 'In Progress': 'Being designed', 'Demo Shared': 'With the client to approve', 'Revision Requested': 'Being changed for the client' };
const PRINT_WORDS = { 'Pending Production': 'In the print queue', Scheduled: 'In the print queue', 'QC Check': 'Being checked', 'QC Pending': 'Being checked', 'Pending QC': 'Being checked', 'Rework In Progress': 'Being redone' };
const PAGE = 20;

const clientOf = (j) => j.client?.company || j.client?.name || 'Client';
const nowText = ({ at, status, person }) => {
  const what = at === 'design' ? DESIGN_WORDS[status] || status : PRINT_WORDS[status] || 'Being printed';
  return `${what}${person ? `, ${person}` : at === 'design' ? ', no designer yet' : ''}`;
};
const opensText = (desk, at) => (desk === 'production' ? 'Opens when the design is finished' : at === 'design' ? 'Opens after design and printing' : 'Opens when printing is finished and checked');

function Steps({ at, desk }) {
  const here = STEPS.findIndex((s) => s.key === at);
  const shown = desk === 'production' ? STEPS.slice(0, 2) : STEPS;
  return (
    <ol className="flex items-center gap-1.5" aria-label="Where this job is">
      {shown.map((s, i) => (
        <li key={s.key} aria-current={i === here ? 'step' : undefined} className="flex items-center gap-1.5">
          {i > 0 && <span aria-hidden="true" className="h-px w-3 bg-paper-300" />}
          <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${i < here ? 'bg-go-50 text-go-800 ring-go-200' : i === here ? 'bg-ink-50 text-ink-800 ring-ink-200' : 'bg-paper-50 text-paper-500 ring-paper-200'}`}>
            {i < here ? <Check className="h-3 w-3" aria-hidden="true" /> : i === here ? <s.Icon className="h-3 w-3" aria-hidden="true" /> : <Lock className="h-3 w-3" aria-hidden="true" />}{s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Row({ job, desk }) {
  const [open, setOpen] = useState(false);
  const due = job.due ? new Date(job.due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No date';
  const facts = [
    ['Quantity', `${job.quantity || 1} ${job.unit || 'pcs'}`],
    job.size && ['Size', job.size],
    ['Due', due],
    closerOf(job) && ['Closed by', [closerOf(job).name, stateText(closerOf(job)).toLowerCase()].filter(Boolean).join(', ')],
    job.people?.needsPerson ? ['Handled by', 'Needs a new person'] : job.people?.handler && ['Handled by', job.people.handler.name],
  ].filter(Boolean);
  return (
    <li className="bg-paper-50/40">
      <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-3 text-left">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-paper-100 text-paper-500"><Lock className="h-4 w-4" aria-hidden="true" /></span>
          <span className="min-w-0 flex-1">
            <span className="block break-words font-semibold text-paper-700">{job.description}</span>
            <span className="block truncate text-xs text-paper-500">{clientOf(job)}, {job.orderNumber}</span>
            <span className={`mt-0.5 block text-xs ${job.late ? 'font-semibold text-stop-700' : 'text-paper-500'}`}>{job.late ? `Late, was due ${due}` : `Due ${due}`}</span>
          </span>
          <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-paper-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        <div className="space-y-1 sm:w-72">
          <Steps at={job.lock.at} desk={desk} />
          <p className="text-xs text-paper-600">{nowText(job.lock)}</p>
        </div>
        <button type="button" disabled title={opensText(desk, job.lock.at)} className="inline-flex h-10 shrink-0 cursor-not-allowed items-center justify-center gap-1.5 rounded-xl bg-paper-100 px-3.5 text-sm font-semibold text-paper-500">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />Transfer
        </button>
      </div>
      {open && (
        <div className="space-y-3 border-t border-paper-100 px-4 py-3 text-sm sm:pl-[3.75rem]">
          <p className="text-xs font-semibold text-paper-600">{opensText(desk, job.lock.at)}.</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-paper-500">{k}</dt><dd className="text-ink-900">{v}</dd></div>)}</dl>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {job.client?.name && <span className="inline-flex items-center gap-1.5 text-ink-900"><UserRound className="h-3.5 w-3.5 text-paper-400" aria-hidden="true" />{job.client.name}</span>}
            {job.client?.phone && <a href={`tel:${job.client.phone}`} onClick={dial} className="inline-flex items-center gap-1.5 text-ink-700 hover:underline"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{job.client.phone}</a>}
            {job.site && <span className="inline-flex items-start gap-1.5 text-ink-900"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-paper-400" aria-hidden="true" />{job.site}</span>}
          </div>
          {job.brief && <p className="whitespace-pre-line rounded-xl bg-white px-3 py-2 text-ink-900 ring-1 ring-paper-200">{job.brief}</p>}
        </div>
      )}
    </li>
  );
}

/** @param {'production'|'service'} desk  @param {number} [limit] show only the first few (for the overview) */
export default function UpcomingJobs({ jobs, desk, limit }) {
  const [q, setQ] = useState('');
  const [at, setAt] = useState('');
  const [more, setMore] = useState(PAGE);
  const text = q.trim().toLowerCase();
  const found = jobs.filter((j) => (!at || j.lock.at === at) && (!text || [j.description, j.client?.company, j.client?.name, j.orderNumber, j.lock.person].some((v) => String(v || '').toLowerCase().includes(text))));
  const shown = found.slice(0, limit || more);
  return (
    <div className="space-y-3">
      {!limit && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="flex h-11 w-full items-center rounded-xl border border-paper-200 bg-white pl-3 sm:max-w-xs">
            <Search className="h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" /><span className="sr-only">Search upcoming jobs</span>
            <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setMore(PAGE); }} placeholder="Job, client or order number" className="h-full w-full bg-transparent px-2 text-sm text-ink-950 outline-none placeholder:text-paper-400" />
          </label>
          {desk === 'service' && (
            <div className="flex gap-1.5" role="group" aria-label="Where the job is now">
              {[['', 'All'], ['printing', 'In printing'], ['design', 'In design']].map(([k, l]) => (
                <button key={k} type="button" aria-pressed={at === k} onClick={() => { setAt(k); setMore(PAGE); }} className={`h-10 whitespace-nowrap rounded-xl px-3 text-sm font-semibold ${at === k ? 'bg-ink-700 text-white' : 'bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50'}`}>{l} <span className="tabular-nums opacity-70">{k ? jobs.filter((j) => j.lock.at === k).length : jobs.length}</span></button>
              ))}
            </div>
          )}
        </div>
      )}
      {shown.length === 0
        ? <p className="rounded-2xl border border-paper-200 bg-white px-4 py-8 text-center text-sm text-paper-600">{jobs.length ? 'No jobs match your search.' : 'Nothing coming up. New confirmed orders show here at once.'}</p>
        : <ul className="divide-y divide-paper-100 overflow-hidden rounded-2xl border border-paper-200 bg-white">{shown.map((j) => <Row key={`${j.orderId}-${j.itemIndex}`} job={j} desk={desk} />)}</ul>}
      {!limit && found.length > shown.length && <button type="button" onClick={() => setMore(more + PAGE)} className="h-11 w-full rounded-xl bg-white text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50">Show more ({found.length - shown.length} left)</button>}
    </div>
  );
}
