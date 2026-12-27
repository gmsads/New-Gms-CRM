import { Clock, LogIn, Pencil, ShieldCheck } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { Chip, Filters, List, Loaded, Page } from './parts';
import { actionName, actionTone, day, deviceName, fieldNames, roleName, time, useFilters } from './reviewUtils';

const VIEWS = {
  activity: { icon: Clock, title: 'Activity logs', text: 'What people did in the CRM, newest first', search: 'Person, order or action', empty: 'Nothing found.' },
  changes: { icon: Pencil, title: 'Change history', text: 'Who changed what, and when. The private values themselves are never shown.', search: 'Person, order or action', empty: 'No changes found.' },
  logins: { icon: LogIn, title: 'Login history', text: 'Every successful sign-in. Wrong passwords are not recorded.', search: 'Person', empty: 'No sign-ins found.' },
  approvals: { icon: ShieldCheck, title: 'Approval history', text: 'Payments, orders, advances, refunds, leave, payroll, vendors and vehicles', search: 'Person, order or action', empty: 'No approvals found.' },
};
const what = ['What', (r) => <Chip tone={actionTone(r.action)}>{actionName(r.action)}</Chip>, { head: true }];
const who = ['Who', (r) => <><span className="font-semibold text-ink-950">{r.performedBy?.name || 'System'}</span><div className="text-xs text-paper-600">{roleName(r.performedByRole || r.performedBy?.role)}</div></>];
const when = ['When', (r) => <>{day(r.createdAt)}<div className="text-xs text-paper-600">{time(r.createdAt)}</div></>];
const about = ['About', (r) => r.about || '—'];
const COLS = {
  activity: [what, who, about, when],
  changes: [what, who, about, ['Changed', (r) => fieldNames(r.changedFields) || '—'], when],
  logins: [[who[0], who[1], { head: true }], ['Device', (r) => deviceName(r.userAgent) || '—'], ['Internet address', (r) => r.ipAddress || '—'], when],
  approvals: [what, who, about, when],
};

export default function AuditScreen({ view }) {
  const v = VIEWS[view];
  const { f, set, query } = useFilters();
  const api = useApi(`/audit-logs/screen/${view}?${query}`);
  return (
    <Page icon={v.icon} title={v.title} text={v.text} onRefresh={api.refetch}>
      <Filters f={f} set={set} placeholder={v.search} />
      <Loaded api={api}>
        <List rows={api.data?.logs || []} rowKey={(r) => r._id} cols={COLS[view]} empty={v.empty} page={f.page} total={api.data?.total || 0} onPage={(page) => set({ page })} />
      </Loaded>
    </Page>
  );
}
