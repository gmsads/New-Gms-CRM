import { useEffect, useState } from 'react';
import DateInput from '../../components/ui/DateInput';
import Modal from '../../components/ui/Modal';
import api from '../../services/api';
import { useCompanyProfile } from '../../context/CompanyProfileContext';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { Chip } from '../review/parts';
import { FormDialog, Nothing, StaffSelect } from './peopleParts';
import { downloadLetter, withCompany } from './letterPdf';
import { LETTERS, istToday, niceDay, useStaff } from './peopleUtils';

const useCompany = () => useCompanyProfile()?.profile;

/** The letter as it reads on paper. */
function Sheet({ letter }) {
  const company = useCompany();
  const c = letter.content;
  const lines = c.paragraphs.map((p) => withCompany(p, company));
  const cut = c.facts?.length ? (/^Dear /.test(lines[0]) ? 2 : 1) : lines.length;
  const para = (t, i) => <p key={i} className="whitespace-pre-wrap break-words">{t}</p>;
  return (
    <article className="space-y-4 rounded-2xl bg-white p-5 text-[15px] leading-relaxed text-ink-950 ring-1 ring-paper-200 sm:p-8">
      <header className="border-b-2 border-ink-600 pb-3"><p className="font-display text-lg font-bold">{company?.companyName}</p><p className="text-sm text-paper-600">{company?.address}</p></header>
      <p className="flex flex-wrap justify-between gap-2 text-sm text-paper-700"><span>Ref: {letter.refNo}</span><span>Date: {niceDay(`${c.date}T12:00:00+05:30`)}</span></p>
      <h3 className="font-bold">{c.subject}</h3>
      {lines.slice(0, cut).map(para)}
      {c.facts?.length > 0 && <dl className="divide-y divide-paper-200 rounded-xl ring-1 ring-paper-200">{c.facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 px-4 py-2 text-sm"><dt className="text-paper-600">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}</dl>}
      {lines.slice(cut).map((t, i) => para(t, i + 100))}
      <footer className="pt-4"><p>For {company?.companyName}</p><p className="mt-10 font-bold">{c.signer?.name}</p><p className="text-sm text-paper-600">{c.signer?.job}</p></footer>
    </article>
  );
}

export function LetterView({ letter, token, onClose, onChanged }) {
  const company = useCompany();
  const [err, setErr] = useState('');
  const [note, setNote] = useState(null);
  const down = async () => { setErr(''); try { await downloadLetter(letter, company); } catch (e) { setErr(e.message || 'Could not make the PDF.'); } };
  const cancel = async (e) => { e.preventDefault(); setErr(''); try { await api.post(`/hr-documents/${letter.id}/cancel`, { note }, token); onChanged(); onClose(); } catch (x) { setErr(x.message); } };
  return (
    <Modal open onClose={onClose} title={`${letter.title}, ${letter.person}`} size="md">
      <div className="space-y-4">
        {letter.cancelled && <p className="rounded-2xl bg-stop-50 px-4 py-3 text-sm text-stop-800">Cancelled: {letter.cancelNote}</p>}
        <FormError>{err}</FormError>
        {letter.content ? <Sheet letter={letter} /> : <Nothing>This older record has no letter text saved.</Nothing>}
        {note === null ? (
          <div className="flex flex-wrap justify-end gap-2">
            {!letter.cancelled && <button type="button" className={`${btnQuiet} h-11`} onClick={() => setNote('')}>Cancel this letter</button>}
            {letter.content && <button type="button" className={`${btnPrimary} h-11`} onClick={down}>Download PDF</button>}
          </div>
        ) : (
          <form onSubmit={cancel} className="flex flex-wrap items-end gap-2"><Field label="What is wrong with it?" className="min-w-0 flex-1 basis-56"><input required maxLength={300} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field><button type="submit" className={`${btnPrimary} h-11`}>Cancel letter</button><button type="button" className={`${btnQuiet} h-11`} onClick={() => setNote(null)}>Keep it</button></form>
        )}
      </div>
    </Modal>
  );
}

export function LetterList({ letters, token, onChanged, empty = 'No letters yet.', who }) {
  const [open, setOpen] = useState(null);
  if (!letters.length) return <Nothing>{empty}</Nothing>;
  return (
    <>
      <ul className="divide-y divide-paper-100">
        {letters.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 text-sm"><span className="flex flex-wrap items-center gap-2 font-semibold text-ink-950">{who ? `${l.person}: ${l.title}` : l.title}{l.cancelled && <Chip tone="stop">Cancelled</Chip>}</span><span className="text-paper-600">{[l.refNo, niceDay(l.madeAt), l.by && `by ${l.by}`].filter(Boolean).join(', ')}</span></span>
            <button type="button" className={`${btnQuiet} h-10 shrink-0`} onClick={() => setOpen(l)}>Open</button>
          </li>
        ))}
      </ul>
      {open && <LetterView letter={open} token={token} onClose={() => setOpen(null)} onChanged={onChanged} />}
    </>
  );
}

/** Pick a letter and a person; names, dates and amounts come from the records, the wording can be changed. */
export function LetterMaker({ token, type: first = '', person, onClose, onDone }) {
  const company = useCompany();
  const people = useStaff(token, { all: true, open: !person });
  const [type, setType] = useState(first);
  const [who, setWho] = useState(person?._id || person?.id || '');
  const [offer, setOffer] = useState({ name: '', job: '', salary: '', joining: '' });
  const [raise, setRaise] = useState('');
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ date: istToday(), subject: '', text: '', signerName: '', signerJob: '' });
  const isOffer = type === 'OFFER_LETTER';
  const query = !type ? '' : isOffer ? new URLSearchParams({ type, ...offer }).toString() : who ? new URLSearchParams({ type, employee: who, ...(raise && { salaryRecord: raise }) }).toString() : '';
  useEffect(() => {
    let live = true;
    if (!query) return undefined;
    const t = setTimeout(() => api.get(`/hr-documents/draft?${query}`, token).then(({ data }) => {
      if (!live) return;
      setErr(''); setD(data); setF((x) => ({ ...x, subject: data.subject, text: data.paragraphs.map((p) => withCompany(p, company)).join('\n\n') }));
    }).catch((e) => { if (live) { setD(null); setErr(e.message); } }), isOffer ? 500 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [query, token, company, isOffer]);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    const { data } = await api.post('/hr-documents', { type, ...(isOffer ? offer : { employee: who }), ...(raise && { salaryRecord: raise }), date: f.date, subject: f.subject, paragraphs: f.text.split(/\n\s*\n/), signerName: f.signerName, signerJob: f.signerJob }, token);
    onDone(data);
  };
  const shown = query ? d : null;
  return (
    <FormDialog title={first ? LETTERS.find(([k]) => k === first)[1] : 'New letter'} size="md" action="Make letter" ready={!!shown && !shown.missing.length} save={save} onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        {!first && <Field label="Letter"><select required className={inputCls} value={type} onChange={(e) => { setType(e.target.value); setRaise(''); setD(null); }}><option value="">Pick a letter</option>{LETTERS.filter(([k]) => !person || k !== 'OFFER_LETTER').map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>}
        {!person && !isOffer && <Field label="For"><StaffSelect people={people} value={who} onChange={(v) => { setWho(v); setRaise(''); }} /></Field>}
        {isOffer && <>
          <Field label="Name"><input required maxLength={120} className={inputCls} value={offer.name} onChange={(e) => setOffer({ ...offer, name: e.target.value })} /></Field>
          <Field label="Job title"><input required maxLength={120} className={inputCls} value={offer.job} onChange={(e) => setOffer({ ...offer, job: e.target.value })} /></Field>
          <Field label="Monthly salary (₹)"><input type="number" inputMode="numeric" min="0" className={inputCls} value={offer.salary} onChange={(e) => setOffer({ ...offer, salary: e.target.value })} /></Field>
          <Field label="Joining date"><DateInput aria-label="Joining date" className={inputCls} value={offer.joining} onChange={(e) => setOffer({ ...offer, joining: e.target.value })} /></Field>
        </>}
        {shown?.raises?.length > 1 && <Field label="Which raise?"><select className={inputCls} value={raise || shown.raises[0].id} onChange={(e) => setRaise(e.target.value)}>{shown.raises.map((r) => <option key={r.id} value={r.id}>From {r.month}, {r.to.toLocaleString('en-IN')}</option>)}</select></Field>}
        <Field label="Date on the letter"><DateInput aria-label="Date on the letter" required className={inputCls} value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
      </div>
      <FormError>{err}</FormError>
      {shown?.missing.length > 0 && <ul className="space-y-1 rounded-2xl bg-gold-50 px-4 py-3 text-sm text-gold-900">{shown.missing.map((m) => <li key={m}>{m}</li>)}</ul>}
      {shown && (
        <>
          {shown.facts.length > 0 && <dl className="divide-y divide-paper-200 rounded-2xl bg-paper-50 px-4 ring-1 ring-paper-200">{shown.facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2 text-sm"><dt className="text-paper-600">{k}</dt><dd className="text-right font-semibold text-ink-950">{v}</dd></div>)}</dl>}
          <Field label="Heading"><input required maxLength={200} className={inputCls} value={f.subject} onChange={(e) => set({ subject: e.target.value })} /></Field>
          <Field label="Letter" hint="You can change the words. Leave an empty line between paragraphs."><textarea required rows={10} className={inputCls} value={f.text} onChange={(e) => set({ text: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Signed by" hint="Empty: your own name"><input maxLength={80} className={inputCls} value={f.signerName} onChange={(e) => set({ signerName: e.target.value })} /></Field>
            <Field label="Their job title"><input maxLength={80} className={inputCls} value={f.signerJob} onChange={(e) => set({ signerJob: e.target.value })} /></Field>
          </div>
        </>
      )}
    </FormDialog>
  );
}
