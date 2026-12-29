import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { DoorOpen } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import DateInput from '../../components/ui/DateInput';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { Chip, Loaded, Page } from '../review/parts';
import { Facts, FormDialog, Notice, Nothing, Panel, Person, Step } from './peopleParts';
import { TakeBackForm } from './assetForms';
import { LetterList, LetterMaker } from './letterParts';
import WorkOf from './WorkOf';
import { CHARGE, EXIT, EXIT_TYPES, isAdmin, istToday, niceDay, plural, rs, saidOf } from './peopleUtils';

const FINAL = { WAITING: 'Not worked out yet', READY: 'Ready to pay', PAID: 'Paid' };
const dayKey = (d) => (d ? new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '');

/** What they owe and what they are owed. HR reads it; Accounts settles it in Payroll. */
function Money({ d }) {
  const rows = [
    ...d.advances.filter((a) => a.balance > 0).map((a) => [`Advance of ${niceDay(a.givenAt)}`, `${rs(a.balance)} left of ${rs(a.amount)}`, false]),
    ...d.charges.map((c) => [`${c.item}: ${c.reason}`, `${rs(c.amount)}, ${CHARGE[c.status][0].toLowerCase()}`, c.status !== 'DUE']),
    ...d.unpaid.map((s) => [`Salary for ${s.label}`, 'Not paid yet', false]),
    ...(FINAL[d.final.state] && !d.unpaid.some((s) => s.month === d.final.month) ? [[`Final salary, ${d.final.label}`, FINAL[d.final.state], d.final.state === 'PAID']] : []),
    ...(d.notGiven ? [['Advance asked for, not given', 'Reject it in Payroll', false]] : []),
  ];
  if (!rows.length) return <Nothing>Nothing to settle.</Nothing>;
  return <ul className="divide-y divide-paper-100">{rows.map(([a, b, ok], i) => <li key={i} className="flex items-start justify-between gap-3 py-2 text-sm"><span className="min-w-0 break-words">{a}</span><span className={`shrink-0 text-right font-medium tabular-nums ${ok ? 'text-go-700' : 'text-ink-950'}`}>{b}</span></li>)}</ul>;
}

function ExitTalk({ text, open, save }) {
  const [notes, setNotes] = useState(null);
  const [err, setErr] = useState('');
  const go = async () => { setErr(''); try { await save(notes); setNotes(null); } catch (x) { setErr(x.message); } };
  if (notes === null) return <><p className="whitespace-pre-wrap break-words text-sm text-paper-700">{text || 'No notes yet. Ask why they are leaving and what could be better.'}</p>{open && <button type="button" className={`${btnQuiet} mt-3 h-11`} onClick={() => setNotes(text)}>Write notes</button>}</>;
  return (
    <div className="space-y-3">
      <textarea aria-label="Exit talk notes" rows={5} maxLength={4000} className={inputCls} value={notes} onChange={(x) => setNotes(x.target.value)} /><FormError>{err}</FormError>
      <div className="flex gap-2"><button type="button" className={`${btnPrimary} h-11`} onClick={go}>Save notes</button><button type="button" className={`${btnQuiet} h-11`} onClick={() => setNotes(null)}>Cancel</button></div>
    </div>
  );
}

export default function ExitPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const token = user?.token;
  const admin = isAdmin(user);
  const res = useApi(`/hr-exit/${id}`);
  const file = useApi(`/employees/${id}/master-profile`);
  const [msg, setMsg] = useState(useLocation().state?.said || '');
  const [ask, setAsk] = useState(null); // finish | day | stay | close
  const [f, setF] = useState({ lastDay: '', bring: true, note: '' });
  const [taking, setTaking] = useState(null);
  const [making, setMaking] = useState(null);
  const [n, setN] = useState(0);
  const again = (m) => { setAsk(null); setTaking(null); setMaking(null); if (m) setMsg(m); res.refetch(); file.refetch(); setN((x) => x + 1); };
  const post = (what, body) => api.post(`/hr-exit/${id}/${what}`, body || {}, token);
  const put = (body) => api.put(`/hr-exit/${id}`, body, token);
  const e = res.data?.data;
  const c = e?.check;
  const open = ['NOTICE', 'LEFT'].includes(e?.status);
  const items = (file.data?.data?.assets || []).filter((a) => a.has);
  const letters = (file.data?.data?.letters || []).filter((l) => ['EXPERIENCE_LETTER', 'RELIEVING_LETTER'].includes(l.type));
  const close = () => setAsk(null);

  return (
    <Page icon={DoorOpen} title="Leaving the company" text="Everything to settle for one person." onRefresh={() => again()} action={<Link to="/hr/exit" className={`${btnQuiet} h-11 flex-1`}>All people leaving</Link>}>
      <Notice>{msg}</Notice>
      <Loaded api={res}>
        {e && (
          <>
            <Panel title={<Person p={e.person} to={`/hr/employees/${id}`} />} action={<Chip tone={e.overdue ? 'stop' : EXIT[e.status][1]}>{e.overdue ? 'Last day passed' : e.lastDayToday ? 'Last day today' : EXIT[e.status][0]}</Chip>}>
              <Facts rows={[['Why', EXIT_TYPES.find(([k]) => k === e.exitType)?.[1] || 'Resigned'], ['Reason', e.reason], ['Told on', niceDay(e.resignationDate)], ['Last working day', niceDay(e.lastDay)], ['Finished on', e.closedAt ? niceDay(e.closedAt) : null], ['Closing note', e.closeNote || null]]} />
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Step done={c.work.done} title="Work" text={c.work.done ? 'All given to others' : [c.work.open && `${plural(c.work.open, 'record')} with them`, c.work.waiting && `${c.work.waiting} waiting to be shared`].filter(Boolean).join(', ')} />
                <Step done={c.assets.done} title="Company items" text={c.assets.done ? 'Nothing with them' : `${plural(c.assets.open, 'item')} to collect`} />
                <Step done={c.money.done} title="Money" text={c.money.done ? 'Settled' : c.money.owes ? `${rs(c.money.owes)} to collect` : 'Salary or advance still open'} />
                <Step done={c.letters.done} title="Letters" text={c.letters.done ? 'Both made' : `${2 - c.letters.made.length} of 2 to make`} />
              </div>
              {open && (
                <div className="mt-5 flex flex-wrap gap-2 border-t border-paper-100 pt-4">
                  {e.status === 'NOTICE' && <button type="button" className={`${btnPrimary} h-11`} onClick={() => setAsk('finish')}>Finish last day</button>}
                  {e.status === 'LEFT' && <button type="button" className={`${btnPrimary} h-11`} onClick={() => setAsk('close')}>Close this exit</button>}
                  <button type="button" className={`${btnQuiet} h-11`} onClick={() => { setF({ ...f, lastDay: dayKey(e.lastDay) }); setAsk('day'); }}>Change last day</button>
                  {e.status === 'NOTICE' && <button type="button" className={`${btnQuiet} h-11`} onClick={() => setAsk('stay')}>They are staying</button>}
                </div>
              )}
            </Panel>
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Panel title="Work"><WorkOf id={id} token={token} refreshKey={n} onMoved={res.refetch} /></Panel>
              <div className="grid min-w-0 gap-4">
                <Panel title="Company items">
                  {!items.length ? <Nothing>No company items with them.</Nothing> : <ul className="divide-y divide-paper-100">{items.map((a) => <li key={a.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 text-sm"><span className="block break-words font-semibold text-ink-950">{a.name}</span><span className="text-paper-600">{[a.type, a.serial, `since ${niceDay(a.givenOn)}`].filter(Boolean).join(', ')}</span></span><button type="button" className={`${btnQuiet} h-10 shrink-0`} onClick={() => setTaking(a)}>Take back</button></li>)}</ul>}
                </Panel>
                <Panel title="Money" action={admin && <Link to="/payroll?tab=leaving" className="text-sm font-semibold text-ink-700 underline">Settle in Payroll</Link>}>
                  <Money d={e.dues} />
                  {!c.money.done && !admin && <p className="mt-2 text-sm text-paper-600">Accounts settles this under Payroll, People leaving.</p>}
                </Panel>
                <Panel title="Letters">
                  <LetterList letters={letters} token={token} onChanged={() => again()} empty="No letters yet. They can be made after the last working day." />
                  {['LEFT', 'CLOSED'].includes(e.status) && <div className="mt-3 flex flex-wrap gap-2">{[['EXPERIENCE_LETTER', 'Make experience letter'], ['RELIEVING_LETTER', 'Make relieving letter']].map(([t, w]) => <button key={t} type="button" className={`${btnQuiet} h-11`} onClick={() => setMaking(t)}>{w}</button>)}</div>}
                </Panel>
                <Panel title="Exit talk"><ExitTalk text={e.exitInterviewNotes} open={open} save={async (exitInterviewNotes) => { await put({ exitInterviewNotes }); again('Notes saved.'); }} /></Panel>
              </div>
            </div>
          </>
        )}
      </Loaded>
      {ask === 'finish' && (
        <FormDialog title={`Last day of ${e.person.name}`} action="Switch off login" danger onClose={close} save={async () => { const r = await post('finish'); again(saidOf(e.person.name, r.data)); }}>
          <p className="text-sm text-paper-800">Their login stops now. {c.work.open ? `${plural(c.work.open, 'record')} still with them ${c.work.open === 1 ? 'goes' : 'go'} to the manager to share out.` : 'Their work is already handed over.'}</p>
          {c.assets.open > 0 && <p className="text-sm text-gold-900">{plural(c.assets.open, 'company item is', 'company items are')} still with them. You can take them back later too.</p>}
        </FormDialog>
      )}
      {ask === 'day' && (
        <FormDialog title="Change last working day" action="Save day" onClose={close} save={async () => { await put({ lastDay: f.lastDay }); again('Last working day changed.'); }}>
          <Field label="Last working day" hint={e.status === 'LEFT' ? 'The final salary is worked out up to this day.' : ''}><DateInput aria-label="Last working day" required className={inputCls} {...(e.status === 'NOTICE' ? { min: istToday() } : { max: istToday() })} value={f.lastDay} onChange={(x) => setF({ ...f, lastDay: x.target.value })} /></Field>
        </FormDialog>
      )}
      {ask === 'stay' && (
        <FormDialog title={`${e.person.name} is staying`} action="Cancel the notice" onClose={close} save={async () => { const r = await post('withdraw', { bringWorkBack: f.bring }); again(`Notice cancelled.${r.data.back ? ` ${plural(r.data.back, 'record')} came back to them.` : ''}`); }}>
          <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-ink-600" checked={f.bring} onChange={(x) => setF({ ...f, bring: x.target.checked })} />Give back the work that was already handed over</label>
        </FormDialog>
      )}
      {ask === 'close' && (
        <FormDialog title="Close this exit" action="Close exit" onClose={close} save={async () => { await post('close', { note: f.note }); again('This exit is finished.'); }}>
          <p className="text-sm text-paper-800">{c.work.done && c.assets.done && c.money.done ? 'Work, items and money are settled.' : 'Something is still open:'}</p>
          {!c.work.done && <p className="text-sm text-stop-700">Work is not given to anyone yet.</p>}
          {!c.assets.done && <p className="text-sm text-stop-700">{plural(c.assets.open, 'company item')} not returned.</p>}
          {!c.money.done && <p className="text-sm text-stop-700">Money is not settled.{admin ? ' You can still close it with a reason.' : ' Accounts has to settle it first.'}</p>}
          {!c.letters.done && <p className="text-sm text-gold-900">Not all letters are made. You can make them later too.</p>}
          {admin && !c.money.done && <Field label="Why close it anyway?"><input required maxLength={500} className={inputCls} value={f.note} onChange={(x) => setF({ ...f, note: x.target.value })} /></Field>}
        </FormDialog>
      )}
      {taking && <TakeBackForm token={token} asset={taking} who={e.person.name} onClose={() => setTaking(null)} onDone={() => again('Company item saved.')} />}
      {making && <LetterMaker token={token} type={making} person={e.person} onClose={() => setMaking(null)} onDone={() => again('Letter made.')} />}
    </Page>
  );
}
