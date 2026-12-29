import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { FormDialog, Notice, Nothing } from './peopleParts';
import { isWorking, niceDay, plural, roleName } from './peopleUtils';

/** What one person still has, and the record of every move. HR and Admin see anyone, managers their own team. */
export default function WorkOf({ id, token, refreshKey, onMoved }) {
  const [d, setD] = useState(null);
  const [log, setLog] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState(null);
  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([api.get(`/handover/people/${id}`, token), api.get(`/handover/people/${id}/record`, token)]);
      setD(a.data); setLog(b.data); setErr('');
    } catch (e) { setErr(e.message); }
  }, [id, token]);
  useEffect(() => { load(); }, [load, refreshKey]);
  const after = (m) => { setForm(null); setMsg(m); load(); onMoved?.(); };
  const start = async () => {
    const r = await api.post(`/handover/people/${id}/start`, form, token);
    after(`${plural(r.data.moved, 'record')} moved to ${r.data.manager.name}, ready to share out.`);
  };
  const back = async () => {
    if (!window.confirm(`Give ${d.person.name} back what is still open?`)) return;
    try { const r = await api.post(`/handover/people/${id}/give-back`, {}, token); after(`${plural(r.data.back, 'record')} went back.`); } catch (e) { setErr(e.message); }
  };
  if (!d) return err ? <FormError>{err}</FormError> : <Nothing>Loading…</Nothing>;
  const here = isWorking(d.person) && !d.person.noticeUntil;
  return (
    <div className="space-y-4">
      <Notice>{msg}</Notice>
      <FormError>{err}</FormError>
      {d.total === 0 ? <Nothing>{d.person.name} has no work in their name.</Nothing> : (
        <>
          <p className="text-sm text-paper-700">{plural(d.open, 'open item')}{d.overdue ? `, ${d.overdue} overdue` : ''}{d.clients ? `, ${plural(d.clients, 'active client')}` : ''}.</p>
          <ul className="grid gap-x-6 sm:grid-cols-2">{d.kinds.map((k) => <li key={k.kind} className="flex justify-between gap-3 border-b border-paper-100 py-2 text-sm"><span>{k.title}</span><span className="font-semibold tabular-nums text-ink-950">{k.count}</span></li>)}</ul>
        </>
      )}
      {d.waiting > 0 && <p className="text-sm text-gold-900">{plural(d.waiting, 'record')} waiting to be shared out. <Link to="/handover" className="font-semibold underline">Share out</Link></p>}
      <div className="flex flex-wrap gap-2">
        {d.total > 0 && <button type="button" className={`${btnPrimary} h-11`} onClick={() => setForm({ reason: here ? 'LENT' : 'EXIT', to: d.manager?.id || '' })}>Hand over work</button>}
        {d.lent > 0 && here && <button type="button" className={`${btnQuiet} h-11`} onClick={back}>Give their work back</button>}
      </div>
      {log?.moves.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold text-ink-950">What moved</p>
          <ol className="max-h-72 space-y-3 overflow-y-auto border-l-2 border-paper-200 pl-4">
            {log.moves.map((m, i) => <li key={i} className="text-sm"><p className="font-medium text-ink-950">{plural(m.items, 'record')} to {m.to || 'nobody'}</p><p className="text-paper-600">{niceDay(m.at)}{m.by ? `, by ${m.by}` : ''}. {Object.entries(m.kinds).map(([t, n]) => `${t} ${n}`).join(', ')}</p></li>)}
          </ol>
        </div>
      )}
      {form && (
        <FormDialog title={`Hand over ${d.person.name}'s work`} action="Hand over" ready={!!form.to} save={start} onClose={() => setForm(null)}>
          <fieldset className="space-y-1">
            <legend className="mb-1 text-sm font-medium text-paper-700">Why?</legend>
            {[['EXIT', 'They are leaving'], ['LENT', 'They are away and will come back']].map(([v, t]) => <label key={v} className="flex min-h-11 items-center gap-3 text-sm"><input type="radio" name="why" className="h-5 w-5 accent-ink-600" checked={form.reason === v} onChange={() => setForm({ ...form, reason: v })} />{t}</label>)}
          </fieldset>
          <Field label="Goes to this manager first" hint="They share it out to the team. Sales credit for past orders stays with the first person.">
            <select required className={inputCls} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })}>
              {!d.managers.length && <option value="">No manager found</option>}
              {d.managers.map((m) => <option key={m.id} value={m.id}>{m.name} ({roleName(m.role)})</option>)}
            </select>
          </Field>
        </FormDialog>
      )}
    </div>
  );
}
