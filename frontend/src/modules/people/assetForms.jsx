import { useState } from 'react';
import DateInput from '../../components/ui/DateInput';
import api from '../../services/api';
import { Field } from '../finance/components/money';
import { inputCls } from '../finance/components/moneyUtils';
import { FormDialog, StaffSelect } from './peopleParts';
import { ASSET_TYPES, CONDITIONS, istToday, useStaff } from './peopleUtils';

const Cond = ({ value, onChange }) => <Field label="Condition"><select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>{CONDITIONS.map((c) => <option key={c}>{c}</option>)}</select></Field>;
const free = (people) => people.filter((p) => !p.noticeUntil);

/** Add an item, or change one. `person` fixes who gets it. */
export function AssetForm({ token, asset, person, onClose, onDone }) {
  const people = free(useStaff(token, { open: !asset && !person }));
  const [f, setF] = useState({ type: asset?.type || 'Laptop', name: asset?.name || '', serial: asset?.serial || '', value: asset?.value || '', note: asset?.note || '', condition: 'Good', holder: person?.id || '', date: istToday() });
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const save = async () => { await (asset ? api.put(`/company-assets/${asset.id}`, f, token) : api.post('/company-assets', f, token)); onDone(); };
  return (
    <FormDialog title={asset ? 'Change item' : person ? `Give an item to ${person.name}` : 'Add a company item'} action={asset ? 'Save changes' : f.holder ? 'Add and give' : 'Add item'} save={save} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kind"><select className={inputCls} value={f.type} onChange={(e) => set({ type: e.target.value })}>{ASSET_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
        {!asset && <Cond value={f.condition} onChange={(condition) => set({ condition })} />}
      </div>
      <Field label="What is it?"><input required maxLength={120} placeholder="Dell Latitude 3420" className={inputCls} value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Serial, IMEI or number"><input maxLength={80} className={inputCls} value={f.serial} onChange={(e) => set({ serial: e.target.value })} /></Field>
        <Field label="Value (₹)"><input type="number" inputMode="numeric" min="0" className={inputCls} value={f.value} onChange={(e) => set({ value: e.target.value })} /></Field>
      </div>
      {!asset && !person && <Field label="Give it to (optional)"><select className={inputCls} value={f.holder} onChange={(e) => set({ holder: e.target.value })}><option value="">Nobody yet, keep in stock</option>{people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</select></Field>}
      {!asset && f.holder && <Field label="Given on"><DateInput aria-label="Given on" required max={istToday()} className={inputCls} value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>}
      <Field label="Note (optional)"><input maxLength={300} className={inputCls} value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
    </FormDialog>
  );
}

export function GiveForm({ token, asset, onClose, onDone }) {
  const people = free(useStaff(token));
  const [f, setF] = useState({ holder: '', date: istToday(), condition: asset.condition || 'Good', handNote: '' });
  const set = (p) => setF((x) => ({ ...x, ...p }));
  return (
    <FormDialog title={`Give ${asset.name}`} action="Give item" onClose={onClose} save={async () => { await api.post(`/company-assets/${asset.id}/give`, f, token); onDone(); }}>
      <Field label="Give it to"><StaffSelect people={people} value={f.holder} onChange={(holder) => set({ holder })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><DateInput aria-label="Date" required max={istToday()} className={inputCls} value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <Cond value={f.condition} onChange={(condition) => set({ condition })} />
      </div>
      <Field label="Note (optional)" hint="For example: with charger and bag"><input maxLength={300} className={inputCls} value={f.handNote} onChange={(e) => set({ handNote: e.target.value })} /></Field>
    </FormDialog>
  );
}

export function TakeBackForm({ token, asset, who, onClose, onDone }) {
  const [f, setF] = useState({ lost: false, date: istToday(), condition: 'Good', charge: '', handNote: '' });
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const mustSay = f.lost || Number(f.charge) > 0;
  return (
    <FormDialog title={`${asset.name} from ${who}`} action={f.lost ? 'Mark as lost' : 'Take back'} onClose={onClose} save={async () => { await api.post(`/company-assets/${asset.id}/take-back`, f, token); onDone(); }}>
      <label className="flex min-h-11 items-center gap-3 text-sm text-paper-800"><input type="checkbox" className="h-5 w-5 accent-ink-600" checked={f.lost} onChange={(e) => set({ lost: e.target.checked })} />It was lost, it is not coming back</label>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><DateInput aria-label="Date" required max={istToday()} className={inputCls} value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        {!f.lost && <Cond value={f.condition} onChange={(condition) => set({ condition })} />}
      </div>
      <Field label="Charge them (₹, optional)" hint="Accounts collects it, or takes it from the salary."><input type="number" inputMode="numeric" min="0" className={inputCls} value={f.charge} onChange={(e) => set({ charge: e.target.value })} /></Field>
      <Field label={mustSay ? 'What happened?' : 'Note (optional)'}><input required={mustSay} maxLength={300} className={inputCls} value={f.handNote} onChange={(e) => set({ handNote: e.target.value })} /></Field>
    </FormDialog>
  );
}
