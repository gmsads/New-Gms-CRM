import { useState } from 'react';
import { MessageSquareText, StickyNote } from 'lucide-react';
import leadApi from '../../../services/lead.api';
import { LeadSheet, Section, SaveBar } from './LeadSheet';
import { fieldCls } from './leadSheetUtils';

/** RemarkModal: add a note to a lead without logging a call. */
const QUICK = [
  'Sent price list on WhatsApp',
  'Will discuss with partner',
  'Asked for design samples',
  'Visited their office',
  'Shared our work portfolio',
];

export default function RemarkModal({ lead, token, onClose, onSaved }) {
  if (!lead) return null;
  return <RemarkForm key={lead._id} lead={lead} token={token} onClose={onClose} onSaved={onSaved} />;
}

function RemarkForm({ lead, token, onClose, onSaved }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const add = (q) => setText((t) => (t.trim() ? `${t.trim()}. ${q}` : q));
  const submit = async () => {
    if (!text.trim()) { setError('Write the remark first.'); return; }
    setSaving(true); setError('');
    try {
      await leadApi.addRemark(lead._id, text.trim(), token);
      onSaved?.('Remark saved.');
    } catch (e) {
      setError(e.message || 'Could not save. Try again.');
      setSaving(false);
    }
  };

  return (
    <LeadSheet title="Add remark" icon={MessageSquareText} lead={lead} onClose={onClose} onSubmit={submit}
      footer={<SaveBar error={error} onCancel={onClose} saving={saving} disabled={!text.trim()} label="Save remark" hint={`${text.length}/1000`} />}>
      {lead.lastRemark && (
        <figure className="rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3">
          <figcaption className="flex items-center gap-1.5 text-xs font-medium text-gold-800"><StickyNote className="h-3.5 w-3.5" aria-hidden="true" /> Last remark</figcaption>
          <blockquote className="mt-1 text-sm text-paper-900">{lead.lastRemark}</blockquote>
        </figure>
      )}
      <Section label="Remark" required>
        <textarea autoFocus rows={4} maxLength={1000} value={text} onChange={(e) => { setText(e.target.value); setError(''); }}
          placeholder="What happened, or what should the next person know?" className={`${fieldCls} resize-none`} />
      </Section>
      <Section label="Quick add">
        <div className="flex flex-wrap gap-2">
          {QUICK.map((q) => (
            <button key={q} type="button" onClick={() => add(q)}
              className="rounded-full border border-paper-200 bg-white px-3.5 py-1.5 text-sm text-paper-700 hover:bg-paper-50">+ {q}</button>
          ))}
        </div>
      </Section>
    </LeadSheet>
  );
}
