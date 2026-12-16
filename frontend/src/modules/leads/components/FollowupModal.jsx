import { useState } from 'react';
import { CalendarClock, Phone, MessageCircle, Handshake, MapPin } from 'lucide-react';
import leadApi from '../../../services/lead.api';
import { LeadSheet, Section, WhenPicker, SaveBar } from './LeadSheet';
import { fieldCls, isPast, whenLabel } from './leadSheetUtils';

/** FollowupModal: book the next touch on a lead. Replaces any follow-up already pending. */
const TYPES = [
  { id: 'Call', label: 'Call', icon: Phone },
  { id: 'WhatsApp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'Meeting', label: 'Meeting', icon: Handshake },
  { id: 'Site visit', label: 'Site visit', icon: MapPin },
];

export default function FollowupModal({ lead, token, onClose, onSaved }) {
  if (!lead) return null;
  return <FollowupForm key={lead._id} lead={lead} token={token} onClose={onClose} onSaved={onSaved} />;
}

function FollowupForm({ lead, token, onClose, onSaved }) {
  const [type, setType] = useState('Call');
  const [when, setWhen] = useState({ date: '', time: '' });
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const missing = !when.date ? 'Pick a date.' : isPast(when.date, when.time) ? 'That time has already passed.' : '';
  const submit = async () => {
    if (missing) { setError(missing); return; }
    setSaving(true); setError('');
    try {
      const res = await leadApi.addFollowup(lead._id, { date: when.date, time: when.time || '11:00', type, note: note.trim() }, token);
      onSaved?.(res.message || 'Follow-up set.');
    } catch (e) {
      setError(e.message || 'Could not save. Try again.');
      setSaving(false);
    }
  };

  return (
    <LeadSheet title="Schedule follow-up" icon={CalendarClock} lead={lead} onClose={onClose} onSubmit={submit}
      footer={<SaveBar error={error} onCancel={onClose} saving={saving} disabled={!when.date} label="Set follow-up"
        hint={when.date && !missing ? `${type} on ${whenLabel(when.date, when.time)}` : 'Replaces any follow-up already set.'} />}>
      <Section label="How">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="How">
          {TYPES.map((t) => {
            const active = type === t.id;
            return (
              <button key={t.id} type="button" role="radio" aria-checked={active} onClick={() => setType(t.id)}
                className={`flex items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-sm font-medium transition-colors ${active ? 'border-ink-600 bg-ink-50 text-ink-800 ring-1 ring-ink-600' : 'border-paper-200 bg-white text-paper-700 hover:bg-paper-50'}`}>
                <t.icon className="h-4 w-4" aria-hidden="true" /> {t.label}
              </button>
            );
          })}
        </div>
      </Section>
      <Section label="When" required>
        <WhenPicker date={when.date} time={when.time} onChange={(date, time) => { setWhen({ date, time }); setError(''); }} />
      </Section>
      <Section label="Note" hint="Optional">
        <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder={type === 'Site visit' ? 'Site address, what to measure…' : 'What to talk about next time…'} className={`${fieldCls} resize-none`} />
      </Section>
    </LeadSheet>
  );
}
