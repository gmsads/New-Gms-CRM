import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { UserRound } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import { assetUrl } from '../../utils/assetUrl';
import { btnPrimary, btnQuiet } from '../finance/components/moneyUtils';
import { Chip, List, Loaded, Page, Tabs, Tile } from '../review/parts';
import { EditEmployeeModal } from '../hr/HREmployees';
import { Facts, Notice, Nothing, Panel, Person } from './peopleParts';
import { AssetForm, TakeBackForm } from './assetForms';
import { LetterList, LetterMaker } from './letterParts';
import LeaveForm, { BackForm } from './LeaveForm';
import WorkOf from './WorkOf';
import DeletePerson from './DeletePerson';
import PromotePerson from './PromotePerson';
import { titleOf } from '../../utils/positions';
import { ASSET_ACTION, CHARGE, EXIT, isAdmin, isWorking, niceDay, plural, rs } from './peopleUtils';

const PRIVILEGED = ['ADMIN', 'MD_CEO', 'CEO', 'MD'];
const STATUS = { ACTIVE: ['Working', 'go'], PROBATION: ['On probation', 'go'], SUSPENDED: ['Away', 'gold'], INACTIVE: ['Left', 'stop'] };
const LEAVE = { PENDING: ['Waiting', 'gold'], HR_APPROVED: ['Approved', 'go'], ADMIN_APPROVED: ['Approved', 'go'], HR_REJECTED: ['Not approved', 'stop'], ADMIN_REJECTED: ['Not approved', 'stop'], CANCELLED: ['Cancelled', 'plain'] };
const PAY = { APPROVED: ['Approved', 'go'], PENDING: ['Waiting for Admin', 'gold'], REJECTED: ['Not approved', 'stop'] };
const words = (s) => (s ? `${s}`.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : '');
const chipOf = (map, k) => <Chip tone={map[k]?.[1]}>{map[k]?.[0] || words(k)}</Chip>;
const Rows = ({ rows, empty }) => (rows.length ? <ul className="divide-y divide-paper-100">{rows.map(([a, b, c], i) => <li key={i} className="flex items-start justify-between gap-3 py-2.5 text-sm"><span className="min-w-0"><span className="block break-words font-medium text-ink-950">{a}</span>{b && <span className="block break-words text-paper-600">{b}</span>}</span>{c && <span className="shrink-0 text-right tabular-nums">{c}</span>}</li>)}</ul> : <Nothing>{empty}</Nothing>);

function Overview({ d, e }) {
  const now = d.attendance[d.attendance.length - 1];
  const has = d.assets.filter((a) => a.has).length;
  const owes = (d.pay?.advances || []).reduce((s, a) => s + (a.balance || 0), 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Open work" value={d.work ? d.work.open : '—'} sub={d.work?.overdue ? `${d.work.overdue} overdue` : ''} />
        <Tile label={`Present, ${now.label}`} value={now.present + now.half / 2} sub={now.late ? plural(now.late, 'late day') : ''} />
        <Tile label="Company items" value={has} />
        <Tile label="Advance left" value={d.pay ? rs(owes) : '—'} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Job"><Facts rows={[['Employee ID', e.username], ['Role', titleOf(e)], ['Department', e.department], ['Branch', e.homeBranch?.name], ['Reports to', e.reportingManager?.name], ['Team', d.teams.join(', ')], ['People reporting to them', String(d.reports)], ['Joined on', niceDay(e.dateOfJoining)], ['Work type', words(e.employmentType)], ['Experience before', e.experience ? `${e.experience} years` : '']]} /></Panel>
        <Panel title="Contact and ID"><Facts rows={[['Phone', e.phone], ['Other phone', e.alternatePhone], ['Email', e.email], ['Parent or guardian', e.parentGuardianName], ['Their phone', e.parentGuardianContact], ['Aadhaar', e.savedIds.aadhaar ? `Ends in ${e.savedIds.aadhaar}` : ''], ['PAN', e.savedIds.pan ? `Ends in ${e.savedIds.pan}` : '']]} /></Panel>
      </div>
    </>
  );
}

const Time = ({ d }) => (
  <>
    <List rows={d.attendance} rowKey={(m) => m.month} empty="" cols={[
      ['Month', (m) => m.label, { head: true }], ['Present', (m) => m.present, { right: true }], ['Half days', (m) => m.half, { right: true }], ['Leave', (m) => m.leave, { right: true }], ['Absent', (m) => m.absent, { right: true }], ['Late', (m) => m.late, { right: true }],
    ]} />
    <Panel title="Leave" action={<span className="text-sm text-paper-600">{plural(d.leaves.usedThisYear, 'day')} approved this year</span>}>
      <Rows empty="No leave asked for." rows={d.leaves.list.map((l) => [`${words(l.leaveType)}, ${plural(l.totalDays || 0, 'day')}`, `${niceDay(l.fromDate)} to ${niceDay(l.toDate)}${l.reason ? `. ${l.reason}` : ''}`, chipOf(LEAVE, l.status)])} />
    </Panel>
  </>
);

const Pay = ({ pay }) => (!pay ? <Panel title="Pay"><Nothing>Only Admin can see this person&apos;s pay.</Nothing></Panel> : (
  <div className="grid items-start gap-4 lg:grid-cols-2">
    <Panel title="Salary" action={<Link to="/payroll?tab=salaries" className="text-sm font-semibold text-ink-700 underline">Change in Payroll</Link>}>
      <p className="mb-3 font-display text-2xl font-bold tabular-nums text-ink-950">{pay.salary ? `${rs(pay.salary)} a month` : 'Not set'}</p>
      <Rows empty="" rows={pay.history.map((s) => [`From ${s.fromMonth}`, s.reason, <>{rs(s.amount)} {chipOf(PAY, s.status)}</>])} />
    </Panel>
    <div className="grid min-w-0 gap-4">
      <Panel title="Advances"><Rows empty="No advances." rows={pay.advances.map((a) => [rs(a.amount), a.givenAt ? `Given ${niceDay(a.givenAt)}` : 'Not given', a.balance === null ? words(a.status) : a.balance ? `${rs(a.balance)} left` : 'Paid back'])} /></Panel>
      <Panel title="Payslips"><Rows empty="No payslips yet." rows={pay.payslips.map((p) => [p.label, p.paid ? 'Paid' : 'Not paid yet', rs(p.net)])} /></Panel>
    </div>
  </div>
));

function Items({ d, onGive, onTake }) {
  const now = d.assets.filter((a) => a.has); const past = d.assets.filter((a) => !a.has);
  const charges = d.assets.flatMap((a) => a.charges.map((c) => ({ ...c, item: a.name })));
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="With them now" action={onGive && <button type="button" className={`${btnQuiet} h-10`} onClick={onGive}>Give item</button>}>
        <Rows empty="No company items." rows={now.map((a) => [a.name, [a.type, a.serial, `since ${niceDay(a.givenOn)}`].filter(Boolean).join(', '), <button key="b" type="button" className={`${btnQuiet} h-10`} onClick={() => onTake(a)}>Take back</button>])} />
      </Panel>
      <div className="grid min-w-0 gap-4">
        <Panel title="Before"><Rows empty="Nothing before." rows={past.map((a) => [a.name, a.last ? `${ASSET_ACTION[a.last.action] || words(a.last.action)} ${niceDay(a.last.at)}${a.last.condition ? `, ${a.last.condition.toLowerCase()}` : ''}` : a.type])} /></Panel>
        {charges.length > 0 && <Panel title="Charges"><Rows rows={charges.map((c) => [c.item, c.reason, <>{rs(c.amount)} {chipOf(CHARGE, c.status)}</>])} /></Panel>}
      </div>
    </div>
  );
}

export default function EmployeePage({ employees = [], onRefresh }) {
  const { id } = useParams();
  const { user } = useAuth();
  const token = user?.token;
  const [params, setParams] = useSearchParams();
  const res = useApi(`/employees/${id}/master-profile`);
  const lists = useApi('/settings').data;
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(''); // edit | leave | back | letter | give
  const [taking, setTaking] = useState(null);
  const d = res.data?.data;
  const e = d?.employee;
  const again = (m) => { setOpen(''); setTaking(null); if (m) setMsg(m); res.refetch(); onRefresh?.(); };
  const mayChange = e && (isAdmin(user) || !PRIVILEGED.includes(e.role)) && e.role !== 'VENDOR';
  const tabs = [['overview', 'Overview'], ...(d?.work ? [['work', 'Work']] : []), ['time', 'Attendance and leave'], ['pay', 'Pay'], ['items', 'Items'], ['papers', 'Documents'], ['log', 'History']];
  const tab = tabs.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'overview';
  const gone = e?.isDeleted || !!e?.removedAt;
  const working = isWorking(e) && !gone;
  const status = gone ? ['Deleted', 'stop'] : d?.exit?.status === 'NOTICE' && working ? [`On notice until ${niceDay(d.exit.lastDay)}`, 'gold'] : STATUS[e?.status] || [words(e?.status), 'plain'];
  const mayPromote = mayChange && working && !d.promotion && String(id) !== String(user?._id);
  const inExit = d?.exit && ['NOTICE', 'LEFT', 'CLOSED'].includes(d.exit.status) && (d.exit.status === 'NOTICE' || !working);

  return (
    <Page icon={UserRound} title="Employee" text="Everything about one person." onRefresh={() => again()} action={<Link to="/hr/employees" className={`${btnQuiet} h-11 flex-1`}>All employees</Link>}>
      <Notice>{msg}</Notice>
      <Loaded api={res}>
        {e && (
          <>
            <Panel title={<Person p={{ ...e, photo: e.profileImage }} sub={[titleOf(e), e.department].filter(Boolean).join(', ')} />} action={<Chip tone={status[1]}>{status[0]}</Chip>}>
              {mayChange && (
                <div className="flex flex-wrap gap-2">
                  {!gone && <button type="button" className={`${btnPrimary} h-11`} onClick={() => setOpen('edit')}>Edit details</button>}
                  {mayPromote && <button type="button" className={`${btnQuiet} h-11`} onClick={() => setOpen('promote')}>Promote or change role</button>}
                  <button type="button" className={`${btnQuiet} h-11`} onClick={() => setOpen('letter')}>Make letter</button>
                  {inExit && <Link to={`/hr/exit/${id}`} className={`${btnQuiet} h-11`}>{EXIT[d.exit.status][0]}: open exit</Link>}
                  {!inExit && working && String(id) !== String(user?._id) && <button type="button" className={`${btnQuiet} h-11`} onClick={() => setOpen('leave')}>Leaving or away</button>}
                  {!gone && !working && <button type="button" className={`${btnQuiet} h-11`} onClick={() => setOpen('back')}>Make active again</button>}
                  {!gone && !d.removal && String(id) !== String(user?._id) && (isAdmin(user) || !isAdmin(e)) && <button type="button" className={`${btnQuiet} h-11 text-stop-700`} onClick={() => setOpen('delete')}>{isAdmin(user) ? 'Delete employee' : 'Ask to delete'}</button>}
                </div>
              )}
              {!gone && d.promotion && <p className="mt-3 rounded-2xl bg-gold-50 px-4 py-3 text-sm text-gold-900">{d.promotion.by || 'HR'} asked to make them {d.promotion.to} on {niceDay(d.promotion.at)}. <Link to="/promotions" className="font-semibold underline">Open the request</Link></p>}
              {!gone && d.removal && <p className="mt-3 rounded-2xl bg-gold-50 px-4 py-3 text-sm text-gold-900">{d.removal.by || 'HR'} asked to delete this employee on {niceDay(d.removal.at)}. <Link to="/employee-deletes" className="font-semibold underline">Open the request</Link></p>}
              {e.removedAt && <p className="mt-3 rounded-2xl bg-stop-50 px-4 py-3 text-sm text-stop-800">Deleted on {niceDay(e.removedAt)}{e.removeReason ? `. Reason: ${e.removeReason}` : ''}. {isAdmin(user) ? <Link to="/hr/inactive?status=DELETED" className="font-semibold underline">Bring them back</Link> : 'Only an Admin can bring them back.'}</p>}
            </Panel>
            <Tabs label="Show" value={tab} options={tabs} onChange={(t) => setParams(t === 'overview' ? {} : { tab: t }, { replace: true })} />
            {tab === 'overview' && <Overview d={d} e={e} />}
            {tab === 'work' && <Panel title="Work in their name"><WorkOf id={id} token={token} /></Panel>}
            {tab === 'time' && <Time d={d} />}
            {tab === 'pay' && <Pay pay={d.pay} />}
            {tab === 'items' && <Items d={d} onGive={working && !e.noticeUntil && e.role !== 'VENDOR' ? () => setOpen('give') : null} onTake={setTaking} />}
            {tab === 'papers' && (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <Panel title="Letters" action={mayChange && <button type="button" className={`${btnQuiet} h-10`} onClick={() => setOpen('letter')}>Make letter</button>}><LetterList letters={d.letters} token={token} onChanged={() => again()} /></Panel>
                <Panel title="Uploaded papers" action={mayChange && !gone && <button type="button" className={`${btnQuiet} h-10`} onClick={() => setOpen('edit')}>Add papers</button>}>
                  <Rows empty="Nothing uploaded. Add ID proofs and certificates here." rows={d.uploads.map((u) => [u.name, '', <a key="a" href={assetUrl(u.url)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center font-semibold text-ink-700 underline">Open</a>])} />
                </Panel>
              </div>
            )}
            {tab === 'log' && (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <Panel title="Changes"><Rows empty="No changes recorded." rows={d.log.map((l) => [words(l.action), [niceDay(l.at), l.by && `by ${l.by}`, l.fields.length > 0 && l.fields.map((x) => words(x.replace(/([A-Z])/g, ' $1'))).join(', ')].filter(Boolean).join(', ')])} /></Panel>
                <div className="grid min-w-0 gap-4">
                  <Panel title="Promotions"><Rows empty="No promotions yet." rows={d.promotions.map((p) => [`${p.from} to ${p.to}`, [niceDay(p.at), p.reason].filter(Boolean).join('. ')])} /></Panel>
                  <Panel title="Training"><Rows empty="No training yet." rows={d.trainings.map((t) => [t.title, [niceDay(t.start), niceDay(t.end)].filter(Boolean).join(' to '), words(t.status)])} /></Panel>
                </div>
              </div>
            )}
          </>
        )}
      </Loaded>
      {open === 'edit' && <EditEmployeeModal emp={{ ...e, documents: d.uploads.map((u) => u.url) }} employees={employees} uniqueDepts={lists?.departments} onRole={mayPromote ? () => setOpen('promote') : null} onClose={() => setOpen('')} onRefresh={() => again('Details saved.')} />}
      {open === 'leave' && <LeaveForm token={token} person={e} onClose={() => setOpen('')} onDone={(m) => again(m)} />}
      {open === 'promote' && <PromotePerson user={user} person={e} onClose={() => setOpen('')} onDone={again} />}
      {open === 'delete' && <DeletePerson user={user} person={e} onClose={() => setOpen('')} onDone={again} />}
      {open === 'letter' && <LetterMaker token={token} person={e} onClose={() => setOpen('')} onDone={(l) => again(`${l.title} made. It is under Documents.`)} />}
      {open === 'give' && <AssetForm token={token} person={{ id, name: e.name }} onClose={() => setOpen('')} onDone={() => again('Company item given.')} />}
      {open === 'back' && <BackForm token={token} person={e} onClose={() => setOpen('')} onDone={again} />}
      {taking && <TakeBackForm token={token} asset={taking} who={e.name} onClose={() => setTaking(null)} onDone={() => again('Company item saved.')} />}
    </Page>
  );
}
