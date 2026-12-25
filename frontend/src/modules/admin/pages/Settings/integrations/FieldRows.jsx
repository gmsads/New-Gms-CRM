// The list of fields to send: a name, and a value that can mix typed text with details from the CRM.
import { Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { input, quiet } from './look';

export default function FieldRows({ rows, onChange, options = [], secrets = false, always = false, noun = 'field' }) {
  const set = (i, change) => onChange(rows.map((r, n) => (n === i ? { ...r, ...change } : r)));
  return (
    <div className="space-y-2">
      {rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((r, i) => {
            const secret = always || r.secret;
            const n = i + 1;
            return (
              // The position is the identity here: rows have no id and are only added at the end.
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] sm:items-center">
                <input aria-label={`Name of ${noun} ${n}`} placeholder="Name" value={r.key} spellCheck={false} autoComplete="off" maxLength={120} onChange={(e) => set(i, { key: e.target.value })} className={input} />
                <div className="order-last col-span-2 flex min-w-0 gap-2 sm:order-none sm:col-span-1">
                  <input aria-label={`Value of ${noun} ${n}`} type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'} placeholder={r.saved ? 'Saved. Leave empty to keep it' : 'Value'} value={r.value} maxLength={2000}
                    onChange={(e) => set(i, { value: e.target.value })} className={input} />
                  {!secret && options.length > 0 && (
                    <select aria-label={`Insert a CRM detail in ${noun} ${n}`} value="" onChange={(e) => set(i, { value: `${r.value}{{${e.target.value}}}` })} title="Insert a detail from the CRM" className="h-11 w-24 shrink-0 rounded-xl border border-slate-300 bg-white px-2 text-sm font-medium text-blue-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200">
                      <option value="" disabled>Insert</option>
                      {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                    </select>
                  )}
                </div>
                <div className="flex">
                  {secrets && !always && (
                    <button type="button" aria-pressed={Boolean(r.secret)} aria-label={`Keep ${noun} ${n} secret`} title={r.secret ? 'Secret: hidden after saving' : 'Make this value secret'} onClick={() => set(i, { secret: !r.secret, value: '', saved: false })}
                      className={`grid h-11 w-11 place-items-center rounded-xl hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${r.secret ? 'text-blue-700' : 'text-slate-400'}`}>{r.secret ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}</button>
                  )}
                  <button type="button" aria-label={`Remove ${noun} ${n}`} onClick={() => onChange(rows.filter((_, x) => x !== i))} className="grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-white hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><Trash2 className="h-4 w-4" /></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" onClick={() => onChange([...rows, { key: '', value: '', secret: false }])} className={quiet}><Plus className="h-4 w-4" />Add {noun}</button>
    </div>
  );
}
