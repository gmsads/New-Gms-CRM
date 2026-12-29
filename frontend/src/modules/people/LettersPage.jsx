import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import { btnPrimary, inputCls } from '../finance/components/moneyUtils';
import { Filters, Loaded, Page } from '../review/parts';
import { Notice, Panel } from './peopleParts';
import { LetterList, LetterMaker, LetterView } from './letterParts';
import { LETTERS, plural } from './peopleUtils';

export default function LettersPage() {
  const { user } = useAuth();
  const res = useApi('/hr-documents');
  const [f, setF] = useState({ search: '', type: '' });
  const [making, setMaking] = useState(null); // '' any letter, or one kind
  const [made, setMade] = useState(null);
  const [more, setMore] = useState(50);
  const all = res.data?.data || [];
  const words = f.search.trim().toLowerCase();
  const rows = all.filter((l) => (!f.type || l.type === f.type) && (!words || `${l.person} ${l.refNo}`.toLowerCase().includes(words)));
  return (
    <Page icon={FileText} title="Letters" text="Experience, salary hike, offer and other letters on company paper." onRefresh={res.refetch}
      action={<button type="button" className={`${btnPrimary} h-11 flex-1`} onClick={() => setMaking('')}>New letter</button>}>
      <Notice>{made && `${made.title} for ${made.person} is ready.`}</Notice>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {LETTERS.slice(0, 4).map(([k, t]) => <button key={k} type="button" onClick={() => setMaking(k)} className="min-h-14 rounded-2xl bg-white px-4 py-3 text-left text-sm font-semibold text-ink-900 ring-1 ring-paper-200 hover:bg-ink-50">{t}</button>)}
      </div>
      <p className="text-sm text-paper-600">Payslips are in <Link to="/payroll" className="font-semibold underline">Payroll</Link>.</p>
      <Loaded api={res}>
        <Filters f={f} set={(p) => setF((x) => ({ ...x, ...p }))} placeholder="Name or reference number" dates={false}>
          <label className="block lg:w-56"><span className="mb-1 block text-[11px] font-semibold text-paper-600">Letter</span><select className={`${inputCls} h-10`} value={f.type} onChange={(e) => setF((x) => ({ ...x, type: e.target.value }))}><option value="">All letters</option>{LETTERS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        </Filters>
        <Panel title={plural(rows.length, 'letter')}>
          <LetterList who letters={rows.slice(0, more)} token={user.token} onChanged={res.refetch} empty={all.length ? 'Nothing matches.' : 'No letters yet. Make the first one above.'} />
          {rows.length > more && <button type="button" className="mt-3 min-h-10 text-sm font-semibold text-ink-700 underline" onClick={() => setMore(more + 50)}>Show more</button>}
        </Panel>
      </Loaded>
      {making !== null && <LetterMaker token={user.token} type={making} onClose={() => setMaking(null)} onDone={(l) => { setMaking(null); setMade(l); res.refetch(); }} />}
      {made && <LetterView letter={made} token={user.token} onClose={() => setMade(null)} onChanged={res.refetch} />}
    </Page>
  );
}
