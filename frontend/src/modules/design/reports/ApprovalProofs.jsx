// Every design proof shared with clients, and where each one stands.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileImage, ExternalLink, MessageCircle, Hourglass, RotateCcw, CheckCircle2, Upload } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { designReportApi } from '../../../services/api';
import { dateTime, fileSize, isImage, waNumber } from './designFormat';
import { PageHeader, DesignerPicker, Empty, LoadError, Skeleton } from './ReportKit';
import useReport from './useReport';

const OUTCOME = {
  waiting: { label: 'Waiting for the client', cls: 'bg-gold-50 text-gold-800 ring-gold-200', icon: Hourglass },
  changes: { label: 'Changes asked', cls: 'bg-stop-50 text-stop-700 ring-stop-100', icon: RotateCcw },
  approved: { label: 'Approved', cls: 'bg-go-50 text-go-700 ring-go-100', icon: CheckCircle2 },
  replaced: { label: 'Older version', cls: 'bg-paper-100 text-paper-500 ring-paper-200', icon: null },
};

const FILTERS = [
  { key: 'waiting', label: 'Waiting' },
  { key: 'changes', label: 'Changes' },
  { key: 'approved', label: 'Approved' },
  { key: 'all', label: 'All' },
];

const ext = (p) => ((p.name || p.url || '').split('?')[0].split('.').pop() || 'file').slice(0, 4).toUpperCase();

function ProofCard({ p }) {
  const o = OUTCOME[p.outcome];
  const title = p.client.company || p.client.name || 'Client';
  const share = `Hello${p.client.name ? ` ${p.client.name}` : ''}, here is the design for "${p.description}" (version ${p.version}): ${p.url}\nPlease reply with OK to approve, or tell us what to change.`;
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-paper-200 bg-white">
      <a href={p.url} target="_blank" rel="noreferrer" className="group relative block aspect-[4/3] bg-paper-50" aria-label={`Open proof for ${p.description}`}>
        {isImage(p.url) ? (
          <img src={p.url} alt={`Proof: ${p.description}`} loading="lazy" className="h-full w-full object-contain p-4 pt-12" />
        ) : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-2 text-paper-400">
            <FileImage className="h-10 w-10" aria-hidden="true" />
            <span className="rounded-md bg-white px-2 py-0.5 text-xs font-bold text-ink-700 ring-1 ring-paper-200">{ext(p)}</span>
          </span>
        )}
        <span className={`absolute left-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${o.cls}`}>
          {o.icon && <o.icon className="h-3.5 w-3.5" aria-hidden="true" />}{o.label}
        </span>
        <span className="absolute right-3 top-3 rounded-full bg-ink-950/70 px-2 py-0.5 text-xs font-semibold text-white">v{p.version}</span>
      </a>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <p className="truncate font-semibold text-ink-950" title={p.description}>{p.description}</p>
        <p className="truncate text-sm text-paper-500">{title}, {p.orderNumber}</p>
        <p className="text-xs text-paper-400">Shared {dateTime(p.at)}{p.size ? `, ${fileSize(p.size)}` : ''}</p>
        <div className="mt-auto flex gap-2 pt-3">
          <a href={p.url} target="_blank" rel="noreferrer" className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-ink-50">
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open
          </a>
          {p.client.phone && p.latest && p.outcome !== 'approved' && (
            <a href={`https://wa.me/${waNumber(p.client.phone)}?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer" className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-go-600 text-sm font-semibold text-white hover:bg-go-700">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> {p.outcome === 'waiting' ? 'Remind' : 'Send'}
            </a>
          )}
        </div>
      </div>
    </li>
  );
}

export default function ApprovalProofs() {
  const { user } = useAuth();
  const isDesigner = user?.role === 'DESIGNER';
  const [designer, setDesigner] = useState('');
  const [filter, setFilter] = useState('waiting');
  const [showOld, setShowOld] = useState(false);
  const params = designer ? { designer } : {};
  const state = useReport(() => designReportApi.proofs(params, user.token), JSON.stringify(params));
  const d = state.data;

  const shown = useMemo(() => {
    if (!d) return [];
    return d.proofs.filter((p) => (filter === 'all' ? (showOld || p.latest) : p.latest && p.outcome === filter));
  }, [d, filter, showOld]);
  const counts = d ? { ...d.totals, all: d.totals.shared } : {};

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <PageHeader title="Approval proofs" subtitle="Designs you have shown clients, and whether they said yes.">
        {!isDesigner && <DesignerPicker token={user.token} value={designer} onChange={setDesigner} />}
      </PageHeader>

      {state.error && <LoadError message={state.error} onRetry={state.retry} />}
      {!d && state.loading && <Skeleton rows={2} />}

      {d && (
        <div className={`space-y-6 transition-opacity ${state.loading ? 'opacity-60' : ''}`}>
          {d.needProof.length > 0 && (
            <section className="rounded-2xl border border-gold-200 bg-gold-50 p-4 sm:p-5">
              <h2 className="flex items-center gap-2 font-semibold text-gold-900"><Upload className="h-4 w-4" aria-hidden="true" />{d.needProof.length} {d.needProof.length === 1 ? 'design has' : 'designs have'} no proof yet</h2>
              <p className="mt-1 text-sm text-gold-800">Share a proof so the client can approve before printing.</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {d.needProof.slice(0, 8).map((j) => (
                  <li key={`${j.orderId}-${j.itemIndex}`}>
                    <Link to={`/design/services/${j.orderId}/${j.itemIndex}`} className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white px-3 text-sm text-ink-950 ring-1 ring-gold-200 hover:ring-gold-300">
                      <span className="max-w-[14rem] truncate">{j.description}</span>
                      <span className="text-xs text-paper-500">{j.client.company || j.client.name}</span>
                    </Link>
                  </li>
                ))}
                {d.needProof.length > 8 && <li className="self-center text-sm text-gold-800">and {d.needProof.length - 8} more</li>}
              </ul>
            </section>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div role="tablist" aria-label="Show proofs" className="grid grid-cols-2 gap-1 rounded-xl bg-paper-100 p-1 sm:h-11 sm:w-[440px] sm:grid-cols-4 sm:gap-0">
              {FILTERS.map((f) => (
                <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold sm:h-auto transition-all ${filter === f.key ? 'bg-white text-ink-900 shadow-sm ring-1 ring-paper-200' : 'text-paper-500 hover:text-ink-950'}`}>
                  {f.label}<span className="tabular-nums text-xs opacity-70">{counts[f.key] || 0}</span>
                </button>
              ))}
            </div>
            {filter === 'all' && (
              <label className="flex min-h-[44px] items-center gap-2 text-sm text-paper-600">
                <input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} className="h-4 w-4 rounded border-paper-300" />
                Show older versions too
              </label>
            )}
          </div>

          {shown.length === 0 ? (
            <div className="rounded-2xl border border-paper-200 bg-white">
              <Empty
                icon={FileImage}
                title={filter === 'waiting' ? 'No proofs waiting on a client' : filter === 'changes' ? 'No changes asked' : filter === 'approved' ? 'No approved proofs yet' : 'No proofs shared yet'}
                text="Upload a proof from My Work with Upload Pic. It shows here until the client approves it."
              />
            </div>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {shown.map((p, i) => <ProofCard key={`${p.url}-${i}`} p={p} />)}
            </ul>
          )}

          {d.proofs.length > 0 && filter !== 'all' && (
            <p className="text-xs text-paper-400">Only the newest version of each design is shown here. Older versions are under All.</p>
          )}
        </div>
      )}
    </div>
  );
}
