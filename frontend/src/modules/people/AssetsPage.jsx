import { useEffect, useState } from 'react';
import { Laptop } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { FormError } from '../finance/components/money';
import { Chip, Filters, List, Loaded, Page, Tabs, Tile } from '../review/parts';
import { AssetForm, GiveForm, TakeBackForm } from './assetForms';
import { ASSET, ASSET_ACTION, ASSET_TYPES, CHARGE, isWorking, niceDay, rs } from './peopleUtils';

function Details({ id, token, onClose, onChanged }) {
  const [a, setA] = useState(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    api.get(`/company-assets/${id}`, token).then((r) => live && setA(r.data)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [id, token, n]);
  const mark = async (status) => {
    if (!window.confirm(status === 'RETIRED' ? 'Stop using this item?' : 'Put this item back in stock?')) return;
    try { await api.post(`/company-assets/${id}/mark`, { status }, token); setN(n + 1); onChanged(); } catch (e) { setErr(e.message); }
  };
  if (edit) return <AssetForm token={token} asset={a} onClose={() => setEdit(false)} onDone={() => { setEdit(false); setN(n + 1); onChanged(); }} />;
  return (
    <Modal open onClose={onClose} title={a?.name || 'Company item'} size="sm">
      <FormError>{err}</FormError>
      {a && (
        <div className="space-y-5">
          <p className="flex flex-wrap items-center gap-2 text-sm text-paper-700"><Chip tone={ASSET[a.status][1]}>{ASSET[a.status][0]}</Chip>{[a.type, a.serial, a.value ? rs(a.value) : '', a.condition].filter(Boolean).join(', ')}</p>
          {a.note && <p className="text-sm text-paper-700">{a.note}</p>}
          {a.charges.length > 0 && <ul className="space-y-2">{a.charges.map((c) => <li key={c.id} className="flex items-start justify-between gap-3 text-sm"><span className="min-w-0 break-words">{c.person?.name}: {c.reason}</span><span className="shrink-0 text-right tabular-nums">{rs(c.amount)} <Chip tone={CHARGE[c.status][1]}>{CHARGE[c.status][0]}</Chip></span></li>)}</ul>}
          <ol className="space-y-3 border-l-2 border-paper-200 pl-4">
            {a.history.map((h, i) => <li key={i} className="text-sm"><p className="font-semibold text-ink-950">{ASSET_ACTION[h.action] || h.action}{h.person ? `: ${h.person}` : ''}</p><p className="text-paper-600">{[niceDay(h.at), h.condition, h.by && `by ${h.by}`].filter(Boolean).join(', ')}</p>{h.note && <p className="text-paper-700">{h.note}</p>}</li>)}
          </ol>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${btnQuiet} h-11`} onClick={() => setEdit(true)}>Change details</button>
            {['IN_STOCK', 'LOST'].includes(a.status) && <button type="button" className={`${btnQuiet} h-11`} onClick={() => mark('RETIRED')}>Stop using</button>}
            {['LOST', 'RETIRED'].includes(a.status) && <button type="button" className={`${btnQuiet} h-11`} onClick={() => mark('IN_STOCK')}>Back in stock</button>}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function AssetsPage() {
  const { user } = useAuth();
  const token = user?.token;
  const res = useApi('/company-assets');
  const [tab, setTab] = useState('GIVEN');
  const [f, setF] = useState({ search: '', type: '' });
  const [adding, setAdding] = useState(false);
  const [giving, setGiving] = useState(null);
  const [taking, setTaking] = useState(null);
  const [open, setOpen] = useState(null);
  const all = res.data?.data || [];
  const count = (s) => all.filter((a) => a.status === s).length;
  const words = f.search.trim().toLowerCase();
  const rows = all.filter((a) => (tab === 'ALL' || a.status === tab) && (!f.type || a.type === f.type) && (!words || [a.name, a.serial, a.type, a.holder?.name].some((v) => (v || '').toLowerCase().includes(words))));
  const done = () => { setAdding(false); setGiving(null); setTaking(null); res.refetch(); };
  const act = (a) => (
    <span className="flex flex-wrap justify-end gap-2">
      {a.status === 'IN_STOCK' && <button type="button" className={`${btnPrimary} h-10`} onClick={() => setGiving(a)}>Give</button>}
      {a.status === 'GIVEN' && <button type="button" className={`${btnQuiet} h-10`} onClick={() => setTaking(a)}>Take back</button>}
      <button type="button" className={`${btnQuiet} h-10`} onClick={() => setOpen(a.id)}>History</button>
    </span>
  );
  return (
    <Page icon={Laptop} title="Company items" text="Laptops, phones, SIMs and cards: who has what." onRefresh={res.refetch} action={<button type="button" className={`${btnPrimary} h-11 flex-1`} onClick={() => setAdding(true)}>Add item</button>}>
      <Loaded api={res}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="With staff" value={count('GIVEN')} sub={rs(all.filter((a) => a.status === 'GIVEN').reduce((s, a) => s + a.value, 0))} />
          <Tile label="In stock" value={count('IN_STOCK')} />
          <Tile label="With people who left" value={all.filter((a) => a.status === 'GIVEN' && a.holder && !isWorking(a.holder)).length} tone="text-stop-700" />
          <Tile label="Charges to collect" value={rs(all.reduce((s, a) => s + a.owed, 0))} />
        </div>
        <Tabs label="Show" value={tab} onChange={setTab} options={[['GIVEN', 'With staff'], ['IN_STOCK', 'In stock'], ['LOST', 'Lost'], ['RETIRED', 'Not used'], ['ALL', 'All']]} />
        <Filters f={f} set={(p) => setF((x) => ({ ...x, ...p }))} placeholder="Item, serial number or person" dates={false}>
          <label className="block lg:w-52"><span className="mb-1 block text-[11px] font-semibold text-paper-600">Kind</span><select className={`${inputCls} h-10`} value={f.type} onChange={(e) => setF((x) => ({ ...x, type: e.target.value }))}><option value="">All kinds</option>{ASSET_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        </Filters>
        <List rows={rows} rowKey={(a) => a.id} empty={all.length ? 'Nothing matches.' : 'No company items yet. Add the first laptop, phone or ID card.'} cols={[
          ['Item', (a) => <><span className="block font-semibold text-ink-950">{a.name}</span><span className="text-paper-600">{[a.type, a.serial].filter(Boolean).join(', ')}</span></>, { head: true }],
          ['Who has it', (a) => (a.holder ? <>{a.holder.name}{!isWorking(a.holder) && <> <Chip tone="stop">Not working</Chip></>}</> : '—')],
          ['Since', (a) => niceDay(a.givenOn) || '—'], ['Condition', (a) => a.condition], ['Value', (a) => (a.value ? rs(a.value) : '—'), { right: true }],
          ['Status', (a) => <Chip tone={ASSET[a.status][1]}>{ASSET[a.status][0]}</Chip>], ['Action', act, { right: true }],
        ]} />
      </Loaded>
      {adding && <AssetForm token={token} onClose={() => setAdding(false)} onDone={done} />}
      {giving && <GiveForm token={token} asset={giving} onClose={() => setGiving(null)} onDone={done} />}
      {taking && <TakeBackForm token={token} asset={taking} who={taking.holder?.name || 'them'} onClose={() => setTaking(null)} onDone={done} />}
      {open && <Details id={open} token={token} onClose={() => setOpen(null)} onChanged={res.refetch} />}
    </Page>
  );
}
