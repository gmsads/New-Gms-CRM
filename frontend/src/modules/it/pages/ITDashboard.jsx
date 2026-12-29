// IT page: live check of the CRM server, and the IT problems staff have raised.
import { Link } from 'react-router-dom';
import { CheckCircle2, AlertTriangle, RefreshCw, Inbox } from 'lucide-react';
import api, { serverHealth } from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import useReport from '../../design/reports/useReport';
import { Card, Empty, LoadError, PageHeader, Skeleton } from '../../design/reports/ReportKit';

const ago = (seconds) => {
  const m = Math.floor(seconds / 60);
  if (m < 1) return 'less than a minute ago';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`;
};
const since = (d) => ago((Date.now() - new Date(d)) / 1000);
const TONE = { Open: 'bg-gold-50 text-gold-800 ring-gold-200', 'In progress': 'bg-ink-50 text-ink-800 ring-ink-200', Resolved: 'bg-go-50 text-go-800 ring-go-200', Closed: 'bg-paper-50 text-paper-600 ring-paper-200' };

function Check({ name, ok, text }) {
  const Icon = ok ? CheckCircle2 : AlertTriangle;
  return (
    <li className="flex items-start gap-3 rounded-2xl border border-paper-200 bg-white p-4">
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${ok ? 'text-go-600' : 'text-stop-600'}`} aria-hidden="true" />
      <div className="min-w-0"><p className="text-sm font-semibold text-ink-950">{name}</p><p className="text-sm text-paper-600">{text}</p></div>
    </li>
  );
}

export default function ITDashboard() {
  const { user } = useAuth();
  const health = useReport(serverHealth, 'health');
  const issues = useReport(() => api.get('/issues/inbox?category=it', user.token).then((r) => ({ data: { list: r.data || [], counts: r.counts || {} } })), 'it-issues');
  const h = health.error ? null : health.data;
  const { list, counts } = issues.data || {};

  return (
    <div className="space-y-6">
      <PageHeader title="IT & Systems" subtitle="A live check of the CRM server, and IT problems raised by staff.">
        <button type="button" onClick={() => { health.retry(); issues.retry(); }} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50">
          <RefreshCw className="h-4 w-4" aria-hidden="true" />Check again
        </button>
      </PageHeader>

      {!health.data && !health.error ? <Skeleton rows={1} /> : (
        <ul className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-4 ${health.loading ? 'opacity-60' : ''}`}>
          <Check name="CRM server" ok={!!h} text={h ? `Answered in ${h.ms} ms` : 'Not answering'} />
          <Check name="Last restart" ok={!!h} text={h ? `Started ${ago(h.uptime)}` : 'Not known'} />
          <Check name="Database" ok={h?.services?.mongodb?.status === 'connected'} text={!h ? 'Not known' : h.services?.mongodb?.status === 'connected' ? 'Connected' : 'Not connected'} />
          <Check name="Fast memory (cache)" ok={h?.services?.cache?.status === 'connected'} text={!h ? 'Not known' : h.services?.cache?.status === 'connected' ? 'Working' : 'Not working'} />
        </ul>
      )}

      {issues.error ? <LoadError message={issues.error} onRetry={issues.retry} /> : !issues.data ? <Skeleton rows={2} /> : (
        <Card title="IT problems raised by staff" aside={`${counts.Open || 0} open, ${counts['In progress'] || 0} in progress, ${(counts.Resolved || 0) + (counts.Closed || 0)} finished`}>
          <div className="mb-4 flex flex-wrap gap-2">
            <Link to="/issues/inbox" className="inline-flex h-10 items-center rounded-xl bg-ink-700 px-4 text-sm font-semibold text-white hover:bg-ink-800">Answer problems</Link>
            <Link to="/issues" className="inline-flex h-10 items-center rounded-xl bg-white px-4 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50">Raise a problem</Link>
          </div>
          {list.length === 0 ? <Empty icon={Inbox} title="No IT problems raised" text="When someone raises a login, system or IT problem, it shows here." /> : (
            <ul className="-mx-5 divide-y divide-paper-100">
              {list.slice(0, 20).map((i) => (
                <li key={i._id} className="flex items-start gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink-950">{i.subject}</p>
                    <p className="text-xs text-paper-500">{[i.number, i.raisedBy?.name, since(i.createdAt)].filter(Boolean).join(', ')}{i.priority === 'Urgent' && <span className="font-semibold text-stop-700">, urgent</span>}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${TONE[i.status] || TONE.Closed}`}>{i.status}</span>
                </li>
              ))}
            </ul>
          )}
          {list.length > 20 && <p className="mt-3 text-xs text-paper-500">Showing the latest 20. Open "Answer problems" for the rest.</p>}
        </Card>
      )}
    </div>
  );
}
