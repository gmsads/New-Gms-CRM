import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { promotionApi } from '../../services/api';
import { Field, FormError } from '../finance/components/money';
import { inputCls } from '../finance/components/moneyUtils';
import Modal from '../../components/ui/Modal';
import { FormDialog } from './peopleParts';
import { plural } from './peopleUtils';

const keyOf = (o) => `${o.role}|${o.position || ''}`;

function Team({ staff, picked, setPicked, name }) {
  const [find, setFind] = useState('');
  const shown = staff.filter((s) => `${s.name} ${s.code}`.toLowerCase().includes(find.trim().toLowerCase()));
  const flip = (id) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium text-ink-950">Who will report to {name}? <span className="font-normal text-paper-600">{picked.length ? `${picked.length} chosen` : 'You can add them later too'}</span></legend>
      <input type="search" aria-label="Find a person" placeholder="Find a person" className={inputCls} value={find} onChange={(e) => setFind(e.target.value)} />
      <div className="mt-2 max-h-52 overflow-y-auto rounded-xl ring-1 ring-paper-200">
        {shown.length === 0 && <p className="px-3 py-4 text-sm text-paper-600">Nobody matches.</p>}
        {shown.map((s) => (
          <label key={s.id} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1.5 text-sm hover:bg-paper-50">
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-ink-600" checked={picked.includes(s.id)} onChange={() => flip(s.id)} />
            <span className="min-w-0"><span className="block break-words font-medium text-ink-950">{s.name}</span><span className="block text-xs text-paper-600">{s.title}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PromoteForm({ d, user, person, onClose, onDone }) {
  const all = useMemo(() => new Map([...d.steps, ...d.others].map((o) => [keyOf(o), o])), [d]);
  const [pick, setPick] = useState(d.steps[0] ? keyOf(d.steps[0]) : '');
  const [department, setDepartment] = useState('');
  const [boss, setBoss] = useState(d.managers.some((m) => m.id === d.person.reportsTo) ? d.person.reportsTo : '');
  const [branch, setBranch] = useState(d.person.branch);
  const [reports, setReports] = useState([]);
  const [reason, setReason] = useState('');
  const to = all.get(pick);
  const step = d.steps.some((s) => keyOf(s) === pick);
  // The department follows the new role until someone picks another.
  const dept = department || (to && to.role !== d.person.role && d.departments.includes(to.department) ? to.department : d.person.department);
  const inTeam = new Set(d.team.map((t) => t.id));
  const staff = d.staff.filter((s) => s.id !== boss && !inTeam.has(s.id));
  const handsTeamOver = to && !to.leads && d.team.length > 0;

  const save = async () => {
    const { data: r } = await promotionApi.ask({ employee: person._id, role: to.role, position: to.position, department: dept, reportsTo: boss || null, reports: to.team ? reports.filter((x) => x !== boss) : [], branch: to.role === 'BRANCH_HEAD' ? branch : null, reason }, user.token);
    window.dispatchEvent(new Event('refreshSidebarStats'));
    onDone(r.done
      ? `${r.name} is now ${r.to}.${r.kind === 'PROMOTION' ? ' You can make the promotion letter with Make letter.' : ''}`
      : `Your request to make ${r.name} ${r.to} was sent. Nothing changes until it is approved.`);
  };

  return (
    <FormDialog title="Promote or change role" size="md" action={d.direct ? (step ? 'Promote' : 'Change role') : 'Send for approval'} ready={!!to && reason.trim().length > 2 && (!handsTeamOver || !!boss)} save={save} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-paper-50 px-4 py-3 text-sm">
        <span className="basis-full break-words font-semibold text-ink-950">{person.name}</span>
        <span className="text-paper-700">{d.person.title}</span><ArrowRight className="h-4 w-4 text-paper-500" aria-label="to" /><span className="font-semibold text-ink-950">{to?.title || 'Choose the new role'}</span>
      </div>
      <Field label="New role">
        <select required className={inputCls} value={pick} onChange={(e) => { setPick(e.target.value); setDepartment(''); }}>
          <option value="">Choose the new role</option>
          {d.steps.length > 0 && <optgroup label="Next step up">{d.steps.map((o) => <option key={keyOf(o)} value={keyOf(o)}>{o.title}</option>)}</optgroup>}
          <optgroup label="Other roles, for a move or a correction">{d.others.map((o) => <option key={keyOf(o)} value={keyOf(o)}>{o.title}</option>)}</optgroup>
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Department">
          <select className={inputCls} value={dept} onChange={(e) => setDepartment(e.target.value)}>
            {!d.departments.includes(dept) && <option value={dept}>{dept || 'No department'}</option>}
            {d.departments.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </Field>
        <Field label="Reports to">
          <select required={handsTeamOver} className={inputCls} value={boss} onChange={(e) => setBoss(e.target.value)}>
            <option value="">No one</option>
            {d.managers.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.title})</option>)}
          </select>
        </Field>
      </div>
      {to?.role === 'BRANCH_HEAD' && (
        <Field label="Branch they will head">
          <select required className={inputCls} value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">Choose the branch</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        </Field>
      )}
      {to?.team && d.team.length > 0 && <p className="text-sm text-paper-700">Already reporting to them: {d.team.map((t) => t.name).join(', ')}.</p>}
      {to?.team && <Team staff={staff} picked={reports.filter((x) => x !== boss)} setPicked={setReports} name={person.name} />}
      {handsTeamOver && <p className="rounded-2xl bg-gold-50 px-4 py-3 text-sm text-gold-900">{to.title} has no team. {plural(d.team.length, 'person', 'people')} will report to {d.managers.find((m) => m.id === boss)?.name || 'the manager you choose above'}.</p>}
      <Field label="Reason"><textarea required minLength={3} maxLength={300} rows={2} className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <ul className="list-disc space-y-1 pl-5 text-sm text-paper-700">
        {!d.direct && <li>An Admin, CEO, MD or their branch head has to approve this first.</li>}
        <li>Employee ID, password, clients, orders and open work stay with them.</li>
        <li>Salary does not change. Change it in Payroll.</li>
      </ul>
    </FormDialog>
  );
}

/** Admin changes the role at once; for HR the same form sends a request. */
export default function PromotePerson({ user, person, onClose, onDone }) {
  const res = useApi(`/promotions/options/${person._id}`);
  const d = res.data?.data;
  if (d && !d.waiting) return <PromoteForm d={d} user={user} person={person} onClose={onClose} onDone={onDone} />;
  return (
    <Modal open onClose={onClose} title="Promote or change role" size="md">
      {res.error ? <FormError>{typeof res.error === 'string' ? res.error : res.error.message || 'Could not open this. Please try again.'}</FormError>
        : <p className="py-6 text-sm text-paper-700">{d?.waiting ? `${d.waiting.by || 'HR'} already asked to make ${person.name} ${d.waiting.to}. Decide or cancel that request first, under Promotions.` : 'Loading…'}</p>}
    </Modal>
  );
}
