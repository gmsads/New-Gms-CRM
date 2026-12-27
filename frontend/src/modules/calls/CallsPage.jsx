import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Search, Star } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import DateRangeFields from '../../components/ui/DateRangeFields';
import Pager from '../../components/ui/Pager';
import { openClientLedger } from '../../components/clientLedger/openClientLedger';
import { QaReviewModal } from '../leads/components/EnterpriseTelePanels';
import { CALL_DONE_EVENT, openCall, openDialpad } from './openCall';
import { PERIODS, datesOf, nameOf, resultOf, showPhone, talkText, when } from './callFormat';
import CallReports from './CallReports';
import Recording from './Recording';

const TABS = [['all', 'Calls'], ['missed', 'To call back'], ['reports', 'Reports']];
const RESULTS = [['', 'All results'], ['connected', 'Talked'], ['notpicked', 'Not picked up'], ['incoming', 'Client called us'], ['missed', 'Missed by us'], ['notplaced', 'Did not start']];
const field = 'h-11 min-w-0 rounded-xl border border-paper-200 bg-white px-3 text-base text-ink-950 focus:outline-none focus:ring-2 focus:ring-ink-500 sm:text-sm';
const quiet = 'inline-flex h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50';

function Row({ c, manages, missed, onDone, onScore }) {
  const inbound = c.direction === 'Inbound';
  const Icon = inbound ? (c.connected ? PhoneIncoming : PhoneMissed) : PhoneOutgoing;
  const tone = c.connected ? 'bg-go-50 text-go-700' : inbound ? 'bg-stop-50 text-stop-600' : 'bg-paper-100 text-paper-600';
  const known = !c.hidden && (c.company || c.name);
  return (
    <li className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${tone}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          {known
            ? <button type="button" onClick={() => openClientLedger({ phone: c.phone, name: c.name, company: c.company })} className="block max-w-full truncate text-left text-base font-semibold text-ink-900 hover:underline">{nameOf(c)}</button>
            : <p className="truncate text-base font-semibold text-ink-900">{nameOf(c)}</p>}
          <p className="text-sm tabular-nums text-paper-600">{showPhone(c.phone)}</p>
          {c.note && <p className="mt-1 break-words text-sm text-paper-800">{c.note}</p>}
          {c.problem && <p className="mt-1 text-sm text-paper-600">{c.problem}</p>}
        </div>
      </div>
      <div className="pl-14 text-sm lg:w-56 lg:pl-0">
        <p className="font-medium text-ink-950">{resultOf(c)}{c.connected && c.seconds !== null ? `, ${talkText(c.seconds)}` : ''}</p>
        <p className="text-paper-600">{when(c.at)}</p>
        <p className="text-paper-600">{c.by ? c.by.name : c.rang?.length ? `Rang ${c.rang.join(', ')}` : ''}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-14 lg:w-80 lg:justify-end lg:pl-0">
        <Recording call={c} download={manages} />
        {manages && !c.mine && c.connected && c.by && <button type="button" onClick={() => onScore(c)} className={quiet}><Star className="h-4 w-4" aria-hidden="true" />Score</button>}
        {missed && <button type="button" onClick={() => onDone(c)} className={quiet}><Check className="h-4 w-4" aria-hidden="true" />Done</button>}
        {/^\d{10}$/.test(c.phone || '') && <button type="button" onClick={() => openCall({ phone: c.phone, name: known ? nameOf(c) : '' })} aria-label={`Call ${nameOf(c)}`} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-go-600 px-4 text-sm font-semibold text-white hover:bg-go-700"><Phone className="h-4 w-4" aria-hidden="true" />Call</button>}
      </div>
    </li>
  );
}

export default function CallsPage() {
  const { user } = useAuth();
  const token = user?.token;
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'all';
  const [period, setPeriod] = useState('today');
  const [dates, setDates] = useState(() => datesOf('today'));
  const [person, setPerson] = useState('');
  const [result, setResult] = useState('');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [again, setAgain] = useState(0);
  const [got, setGot] = useState(null); // { key, data } or { key, error }
  const [people, setPeople] = useState([]);
  const [info, setInfo] = useState(null);
  const [score, setScore] = useState(null);
  const [problem, setProblem] = useState('');

  useEffect(() => { const t = setTimeout(() => { setSearch(typed.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [typed]);
  useEffect(() => {
    const again1 = () => setAgain((n) => n + 1);
    window.addEventListener(CALL_DONE_EVENT, again1);
    return () => window.removeEventListener(CALL_DONE_EVENT, again1);
  }, []);
  useEffect(() => { api.get('/telecrm/calls/ready', token).then((r) => setInfo(r.data), () => {}); }, [token, again]);

  const q = new URLSearchParams({ from: dates.from, to: dates.to, ...(person && { person }) });
  if (tab !== 'reports') { q.set('page', page); if (search) q.set('search', search); if (tab === 'missed') q.set('tab', 'missed'); else if (result) q.set('result', result); }
  const path = `/telecrm/calls/${tab === 'reports' ? 'report' : 'history'}?${q}`;
  useEffect(() => {
    let live = true;
    api.get(path, token).then((r) => {
      if (!live) return;
      setGot({ key: path, data: r.data });
      if (r.data.choose) setPeople(r.data.choose);
    }, (e) => { if (live) setGot({ key: path, error: e.message }); });
    return () => { live = false; };
  }, [path, token, again]);
  // The list of people comes with the report; the call list needs it too.
  useEffect(() => { if (info?.manages) api.get('/telecrm/calls/report', token).then((r) => setPeople(r.data.choose), () => {}); }, [info?.manages, token]);

  const pick = (id) => { setParams(id === 'all' ? {} : { tab: id }, { replace: true }); setPage(1); setProblem(''); };
  const choose = (p) => { setPeriod(p); setPage(1); if (p !== 'custom') setDates(datesOf(p)); };
  const finish = async (c) => { setProblem(''); try { await api.post(`/telecrm/calls/${c.id}/done`, {}, token); setAgain((n) => n + 1); } catch (e) { setProblem(e.message); } };
  const fresh = got?.key === path ? got : null;
  const data = fresh?.data;

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-ink-950">Calls</h1>
          <p className="text-sm text-paper-600">{info?.manages ? 'Your team’s calls, recordings and talk time.' : 'Your calls, recordings and talk time.'}</p>
        </div>
        <button type="button" onClick={openDialpad} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-ink-700 px-4 text-sm font-semibold text-white hover:bg-ink-800"><Phone className="h-4 w-4" aria-hidden="true" />Dialpad</button>
      </header>

      <div role="tablist" aria-label="Calls" className="flex gap-1 overflow-x-auto border-b border-paper-200">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => pick(id)} className={`h-11 shrink-0 border-b-2 px-4 text-sm font-semibold ${tab === id ? 'border-ink-700 text-ink-800' : 'border-transparent text-paper-600 hover:text-ink-800'}`}>
            {label}{id === 'missed' && info?.waiting ? <span className="ml-1.5 rounded-full bg-stop-600 px-1.5 py-0.5 text-xs text-white">{info.waiting}</span> : null}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {tab !== 'missed' && (
          <select aria-label="Period" value={period} onChange={(e) => choose(e.target.value)} className={`${field} flex-1 sm:flex-none`}>{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        )}
        {people.length > 1 && (
          <select aria-label="Person" value={person} onChange={(e) => { setPerson(e.target.value); setPage(1); }} className={`${field} flex-1 sm:w-52 sm:flex-none`}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        )}
        {tab === 'all' && <select aria-label="Result" value={result} onChange={(e) => { setResult(e.target.value); setPage(1); }} className={`${field} flex-1 sm:flex-none`}>{RESULTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
        {tab !== 'reports' && (
          <label className="relative w-full sm:w-64"><Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-paper-400" aria-hidden="true" />
            <input type="search" aria-label="Search calls" placeholder="Name, company or number" value={typed} onChange={(e) => setTyped(e.target.value)} className={`${field} w-full !pl-9`} /></label>
        )}
        {tab !== 'missed' && period === 'custom' && <DateRangeFields from={dates.from} to={dates.to} onChange={(r) => { if (r.from && r.to) { setDates(r); setPage(1); } }} className="w-full sm:w-[340px]" fieldClassName="!h-11 !rounded-xl" />}
      </div>

      {(problem || fresh?.error) && <p role="alert" className="rounded-xl bg-stop-50 p-3 text-sm text-stop-700">{problem || fresh.error}</p>}
      {!fresh && <div aria-busy="true" className="space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-20 rounded-2xl bg-paper-100 motion-safe:animate-pulse" />)}</div>}

      {data && tab === 'reports' && <CallReports data={data} />}
      {data && tab !== 'reports' && (data.calls.length ? (
        <>
          <ul aria-label="Calls" className="divide-y divide-paper-100 rounded-2xl bg-white ring-1 ring-paper-200">
            {data.calls.map((c) => <Row key={`${c.id}${c.recording}`} c={c} manages={Boolean(info?.manages)} missed={tab === 'missed'} onDone={finish} onScore={setScore} />)}
          </ul>
          <Pager page={page} size={25} total={data.total} onPage={setPage} label="Call pages" />
        </>
      ) : (
        <div className="rounded-2xl bg-white p-10 text-center ring-1 ring-paper-200">
          <p className="font-semibold text-ink-950">{tab === 'missed' ? 'No missed calls are waiting' : 'No calls found'}</p>
          <p className="mt-1 text-sm text-paper-600">{tab === 'missed' ? 'When a client calls and nobody picks up, the call shows here until someone calls back.' : 'Choose other dates, or make a call from the dialpad.'}</p>
        </div>
      ))}
      <QaReviewModal isOpen={Boolean(score)} onClose={() => setScore(null)} call={score && { _id: score.id, callerName: score.by?.name, calleePhone: score.phone }} token={token} />
    </div>
  );
}
