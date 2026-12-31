import { useState } from 'react';
import { targetApi } from '../../../services/api';
import { formatINRConcise } from '../../../utils/numberFormatters';
import { Field } from '../../finance/components/money';
import { inputCls } from '../../finance/components/moneyUtils';
import { FormDialog } from '../../people/peopleParts';

const MONEY = ['Revenue Target', 'Collection Target'];
const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Raise or lower a target that is already set. The person, type, dates and work done so far are not touched. */
export default function EditTarget({ target, token, onClose, onSaved }) {
  const [value, setValue] = useState(String(target.targetValue ?? ''));
  const [title, setTitle] = useState(target.title || '');
  const [notes, setNotes] = useState(target.notes || '');
  const money = MONEY.includes(target.targetType);
  const show = (n) => (money ? formatINRConcise(n) : Number(n || 0).toLocaleString('en-IN'));
  const next = Number(value) || 0;
  const save = async () => {
    // Only what was changed goes: progress on this screen is worked out live and must not be saved over.
    const change = {
      ...(next !== Number(target.targetValue) && { targetValue: next }),
      ...(title.trim() !== (target.title || '') && { title: title.trim() }),
      ...(notes.trim() !== (target.notes || '') && { notes: notes.trim() }),
    };
    if (Object.keys(change).length) await targetApi.update(target._id, change, token);
    onSaved();
  };
  return (
    <FormDialog title="Edit target" action="Save target" save={save} onClose={onClose} ready={next > 0 && Boolean(title.trim())}>
      <p className="text-sm text-paper-700"><b className="text-ink-950">{target.employee?.name || 'This person'}</b>, {target.targetType}, {day(target.startDate)} to {day(target.endDate)}. Done so far: {show(target.achievedValue)}.</p>
      <Field label={money ? 'Target amount (₹)' : 'Target number'} hint={next > 0 ? (next === Number(target.targetValue) ? `Now ${show(next)}` : `Changes from ${show(target.targetValue)} to ${show(next)}`) : 'Type a number above 0.'}>
        <input autoFocus required type="number" inputMode="decimal" min="1" step="any" className={`${inputCls} text-lg`} value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      <Field label="Title"><input required className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Notes"><textarea rows={2} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </FormDialog>
  );
}
