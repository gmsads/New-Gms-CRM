import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import api from '../../services/api';
import DateInput from '../../components/ui/DateInput';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { Empty } from './parts';

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const Box = ({ title, sub, children }) => <section aria-label={title} className="space-y-4 rounded-3xl bg-white p-5 ring-1 ring-paper-200"><div><h2 className="font-semibold text-ink-950">{title}</h2>{sub && <p className="mt-0.5 max-w-prose text-sm text-paper-600">{sub}</p>}</div>{children}</section>;
const Num = ({ label, hint, value, onChange, disabled, step = '1' }) => <Field label={label} hint={hint}><input type="number" inputMode="decimal" min="0" step={step} disabled={disabled} className={inputCls} value={value || ''} placeholder="0" onChange={(e) => onChange(e.target.value)} /></Field>;
const Switch = ({ label, on, onChange, disabled }) => <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink-950"><input type="checkbox" className="h-5 w-5 accent-ink-600" checked={!!on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />{label}</label>;

function Skip({ k, s, put, people, ro }) {
  const ids = s.skip?.[k] || [];
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-medium text-ink-700">Leave some people out ({ids.length})</summary>
      <div className="mt-2 grid max-h-48 gap-x-4 overflow-y-auto sm:grid-cols-2">
        {people.map((p) => <Switch key={p.id} label={p.name} disabled={ro} on={ids.includes(p.id)} onChange={(on) => put('skip', { [k]: on ? [...ids, p.id] : ids.filter((x) => x !== p.id) })} />)}
      </div>
    </details>
  );
}

export default function SettingsTab({ token, admin }) {
  const [s, setS] = useState(null);
  const [people, setPeople] = useState([]);
  const [day, setDay] = useState({ date: '', name: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get('/payroll/settings', token).then((r) => setS(r.data)).catch((e) => setErr(e.message || 'Could not load.'));
    api.get('/payroll/salaries', token).then((r) => setPeople(r.data)).catch(() => {});
  }, [token]);
  if (!s) return err ? <FormError>{err}</FormError> : <Empty>Loading…</Empty>;
  const set = (k, v) => { setMsg(''); setS((x) => ({ ...x, [k]: v })); };
  const put = (k, p) => set(k, { ...s[k], ...p });
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr(''); setMsg('');
    try { const r = admin ? await api.put('/payroll/settings', s, token) : await api.put('/payroll/settings/holidays', { holidays: s.holidays }, token); setS(r.data); setMsg('Saved. Months already sent or approved do not change.'); } catch (x) { setErr(x.message || 'Could not save.'); }
    setBusy(false);
  };
  const addDay = () => { if (!day.date || !day.name.trim()) return; set('holidays', [...s.holidays.filter((h) => h.date !== day.date), { date: day.date, name: day.name.trim() }].sort((a, b) => a.date.localeCompare(b.date))); setDay({ date: '', name: '' }); };
  const ro = !admin;
  return (
    <form onSubmit={save} className="space-y-5">
      {ro && <p className="text-sm text-paper-700">You can keep the holiday list. Only Admin changes the rest.</p>}
      <Box title="Holidays" sub="These days are paid even if nobody checks in. The HR report uses the same list.">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Date" className="sm:w-48"><DateInput aria-label="Holiday date" value={day.date} onChange={(e) => setDay({ ...day, date: e.target.value })} className={inputCls} /></Field>
          <Field label="Holiday" className="flex-1"><input className={inputCls} maxLength={80} placeholder="For example Sankranti" value={day.name} onChange={(e) => setDay({ ...day, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDay(); } }} /></Field>
          <button type="button" className={btnQuiet} disabled={!day.date || !day.name.trim()} onClick={addDay}><Plus className="h-4 w-4" aria-hidden="true" />Add</button>
        </div>
        {s.holidays.length === 0 ? <p className="text-sm text-paper-600">No holidays yet. Without them, a festival shows as days not marked.</p> : (
          <ul className="grid gap-x-6 sm:grid-cols-2">{s.holidays.map((h) => <li key={h.date} className="flex items-center gap-3 border-b border-paper-100 py-1 text-sm"><span className="w-24 shrink-0 tabular-nums text-paper-600">{new Date(`${h.date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</span><span className="min-w-0 flex-1 break-words text-ink-950">{h.name}</span><button type="button" aria-label={`Remove ${h.name}`} className="grid h-11 w-11 place-items-center rounded-lg text-paper-500 hover:bg-stop-50 hover:text-stop-700" onClick={() => set('holidays', s.holidays.filter((x) => x.date !== h.date))}><Trash2 className="h-4 w-4" /></button></li>)}</ul>
        )}
      </Box>
      <Box title="Working days">
        <fieldset disabled={ro}><legend className="mb-1.5 text-sm font-medium text-paper-700">Weekly off</legend><div className="flex flex-wrap gap-x-5">{WEEK.map((w, i) => <Switch key={w} label={w} disabled={ro} on={s.weeklyOffs.includes(i)} onChange={(on) => set('weeklyOffs', on ? [...s.weeklyOffs, i] : s.weeklyOffs.filter((x) => x !== i))} />)}</div></fieldset>
        <Field label="One day's pay is"><select className={inputCls} disabled={ro} value={s.dayBasis} onChange={(e) => set('dayBasis', e.target.value)}><option value="CALENDAR">Salary ÷ all days in the month (28 to 31)</option><option value="WORKING">Salary ÷ working days in the month (without weekly offs)</option></select></Field>
      </Box>
      <Box title="Late coming" sub="Late days are always shown. Nothing is cut until you enter an amount.">
        <div className="grid gap-3 sm:grid-cols-2"><Num label="Cut for each late day (₹)" hint="0 means only show, no cut" value={s.lateFine} disabled={ro} onChange={(v) => set('lateFine', v)} /><Num label="Late days allowed in a month" hint="The cut starts after these" value={s.lateFree} disabled={ro} onChange={(v) => set('lateFree', v)} /></div>
      </Box>
      <Box title="Overtime" sub="HR enters the overtime hours of each person in the monthly sheet.">
        <Field label="Overtime pay"><select className={inputCls} disabled={ro} value={s.overtime.mode} onChange={(e) => put('overtime', { mode: e.target.value })}><option value="OFF">Off</option><option value="FIXED">A fixed amount for each hour</option><option value="TIMES">A number of times the normal hourly pay</option></select></Field>
        {s.overtime.mode !== 'OFF' && <div className="grid gap-3 sm:grid-cols-2"><Num label={s.overtime.mode === 'FIXED' ? 'Amount an hour (₹)' : 'Times the hourly pay'} step="0.01" value={s.overtime.rate} disabled={ro} onChange={(v) => put('overtime', { rate: v })} />{s.overtime.mode === 'TIMES' && <Num label="Working hours in a day" value={s.overtime.hoursPerDay} disabled={ro} onChange={(v) => put('overtime', { hoursPerDay: v })} />}</div>}
      </Box>
      <Box title="PF, ESI and professional tax" sub="Off unless you turn them on. Ask your accountant whether your company needs these and for the exact rates and limits, then enter them here. The CRM does not fill any rate in for you.">
        <div className="space-y-3 border-b border-paper-100 pb-4">
          <Switch label="Cut provident fund (PF)" on={s.pf.on} disabled={ro} onChange={(on) => put('pf', { on })} />
          {s.pf.on && <><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Num label="From staff (%)" step="0.01" value={s.pf.employeePct} disabled={ro} onChange={(v) => put('pf', { employeePct: v })} /><Num label="From company (%)" step="0.01" value={s.pf.employerPct} disabled={ro} onChange={(v) => put('pf', { employerPct: v })} /><Num label="Part of salary it counts on (%)" value={s.pf.wagePct} disabled={ro} onChange={(v) => put('pf', { wagePct: v })} /><Num label="Highest salary it counts on (₹)" hint="0 means no limit" value={s.pf.wageLimit} disabled={ro} onChange={(v) => put('pf', { wageLimit: v })} /></div><Skip k="pf" s={s} put={put} people={people} ro={ro} /></>}
        </div>
        <div className="space-y-3 border-b border-paper-100 pb-4">
          <Switch label="Cut ESI" on={s.esi.on} disabled={ro} onChange={(on) => put('esi', { on })} />
          {s.esi.on && <><div className="grid gap-3 sm:grid-cols-3"><Num label="From staff (%)" step="0.01" value={s.esi.employeePct} disabled={ro} onChange={(v) => put('esi', { employeePct: v })} /><Num label="From company (%)" step="0.01" value={s.esi.employerPct} disabled={ro} onChange={(v) => put('esi', { employerPct: v })} /><Num label="Only for salaries up to (₹)" hint="0 means everyone" value={s.esi.salaryLimit} disabled={ro} onChange={(v) => put('esi', { salaryLimit: v })} /></div><Skip k="esi" s={s} put={put} people={people} ro={ro} /></>}
        </div>
        <Switch label="Cut professional tax" on={s.pt.on} disabled={ro} onChange={(on) => put('pt', { on, slabs: on && !s.pt.slabs.length ? [{ above: '', amount: '' }] : s.pt.slabs })} />
        {s.pt.on && (
          <div className="space-y-3">
            {s.pt.slabs.map((x, i) => <div key={i} className="flex items-end gap-3"><div className="grid flex-1 grid-cols-2 gap-3"><Num label="Pay above (₹)" value={x.above} disabled={ro} onChange={(v) => put('pt', { slabs: s.pt.slabs.map((y, j) => (j === i ? { ...y, above: v } : y)) })} /><Num label="Tax a month (₹)" value={x.amount} disabled={ro} onChange={(v) => put('pt', { slabs: s.pt.slabs.map((y, j) => (j === i ? { ...y, amount: v } : y)) })} /></div>{!ro && <button type="button" aria-label="Remove this step" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-paper-500 hover:bg-stop-50 hover:text-stop-700" onClick={() => put('pt', { slabs: s.pt.slabs.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button>}</div>)}
            {!ro && <button type="button" className={btnQuiet} onClick={() => put('pt', { slabs: [...s.pt.slabs, { above: '', amount: '' }] })}><Plus className="h-4 w-4" aria-hidden="true" />Add a step</button>}
            <Skip k="pt" s={s} put={put} people={people} ro={ro} />
          </div>
        )}
      </Box>
      <FormError>{err}</FormError>
      <div className="flex flex-wrap items-center gap-3"><button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : admin ? 'Save settings' : 'Save holidays'}</button><p role="status" className="text-sm font-medium text-go-700">{msg}</p></div>
    </form>
  );
}
