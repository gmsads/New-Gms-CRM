import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, ChevronDown } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { Chip, Loaded, Page, Tabs } from '../review/parts';
import { Notice, Nothing, Panel, Person } from './peopleParts';
import { niceDay, plural, roleName } from './peopleUtils';
import { isTeamLead } from '../../utils/positions';
import WorkOf from './WorkOf';
import LeaveCover from './LeaveCover';

const SHARERS = ['ADMIN', 'MD_CEO', 'CEO', 'MD', 'COO', 'HR', 'BRANCH_HEAD', 'SR_SALES_MANAGER', 'SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];
const SHOW = 8;
const what = (c) => {
  const n = {};
  c.items.forEach((i) => { n[i.title] = (n[i.title] || 0) + 1; });
  return Object.entries(n).map(([t, k]) => (k > 1 ? `${t} (${k})` : t)).join(', ');
};
const Due = ({ c }) => (c.late ? <Chip tone="stop">Overdue since {niceDay(c.due)}</Chip> : c.due ? <Chip tone="gold">Due {niceDay(c.due)}</Chip> : c.past ? <Chip>Past client</Chip> : null);
const flip = (set, id) => { const n = new Set(set); if (!n.delete(id)) n.add(id); return n; };

function Client({ c, pick, on }) {
  const [open, setOpen] = useState(false);
  const phone = c.client.startsWith('p:') ? c.client.slice(2) : '';
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        {pick && <input type="checkbox" aria-label={`Pick ${c.name}`} checked={on} onChange={pick} className="mt-1 h-5 w-5 shrink-0 accent-ink-600" />}
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2"><span className="break-words font-semibold text-ink-950">{c.name}</span><Due c={c} /></p>
          <p className="break-words text-sm text-paper-600">{what(c)}{c.from ? `. From ${c.from}` : ''}</p>
        </div>
        <button type="button" aria-expanded={open} aria-label={`Details of ${c.name}`} onClick={() => setOpen(!open)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-paper-600 hover:bg-paper-100"><ChevronDown className={`h-5 w-5 ${open ? 'rotate-180' : ''}`} /></button>
      </div>
      {open && (
        <div className="mt-2 space-y-2 rounded-2xl bg-paper-50 p-3 text-sm">
          {c.items.map((i) => <p key={i.id} className="break-words"><span className="font-medium text-ink-950">{i.title}: {i.label}</span><span className="text-paper-600">{i.detail ? `, ${i.detail}` : ''}{i.dueAt ? `, ${niceDay(i.dueAt)}` : ''}</span></p>)}
          {phone && c.lane === 'SALES' && <Link to={`/clients/mobile/${phone}`} className="inline-block py-1 font-semibold text-ink-700 underline">Open client and full history</Link>}
        </div>
      )}
    </li>
  );
}

function Group({ g, token, onDone }) {
  const [out, setOut] = useState(() => new Set()); // clients taken off the list
  const [to, setTo] = useState(() => new Set());
  const [people, setPeople] = useState(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    api.get(`/handover/receivers?lane=${g.lane}&owner=${g.owner.id}`, token).then((r) => live && setPeople(r.data)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [g.lane, g.owner.id, token]);
  const picked = g.clients.filter((c) => !out.has(c.client));
  const all = !out.size;
  const n = all ? g.total : picked.length;
  const thing = ['SALES', 'DESIGN', 'PRODUCTION', 'SERVICE', 'OPERATIONS'].includes(g.lane) ? 'client' : 'item';
  const give = async () => {
    setBusy(true); setErr('');
    try {
      const { data } = await api.post('/handover/share', { owner: g.owner.id, lane: g.lane, to: [...to], ...(all ? { all: true } : { clients: picked.map((c) => c.client) }) }, token);
      onDone(`Done. ${data.people.filter((p) => p.items).map((p) => `${p.name} got ${plural(p.clients, thing)}`).join(', ')}.${data.skipped ? ` ${plural(data.skipped, 'record')} had already moved.` : ''}`);
    } catch (e) { setErr(e.message || 'Could not save.'); setBusy(false); }
  };
  const shown = more ? g.clients : g.clients.slice(0, SHOW);
  return (
    <Panel title={`${g.laneTitle}: ${g.owner.name}'s work`} action={<Chip tone={g.reason === 'EXIT' ? 'stop' : 'gold'}>{g.reason === 'EXIT' ? 'Leaving' : 'Away for now'}</Chip>}>
      <p className="text-sm text-paper-700">{plural(g.total, thing)}{g.late ? `, ${g.late} overdue` : ''}{g.past ? `, ${g.past} from the past` : ''}. With {g.manager?.name || 'nobody'} since {niceDay(g.since)}.</p>
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-3 border-b border-paper-200 pb-2">
            <label className="flex min-h-10 items-center gap-3 text-sm font-semibold text-ink-950"><input type="checkbox" className="h-5 w-5 accent-ink-600" checked={all} onChange={() => setOut(all ? new Set(g.clients.map((c) => c.client)) : new Set())} />All of them</label>
            <span className="text-sm tabular-nums text-paper-600">{n} picked</span>
          </div>
          <ul className="divide-y divide-paper-100">{shown.map((c) => <Client key={c.client} c={c} on={!out.has(c.client)} pick={() => setOut(flip(out, c.client))} />)}</ul>
          {g.clients.length > SHOW && <button type="button" className={`${btnQuiet} mt-2 h-10`} onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${g.clients.length}`}</button>}
          {g.total > g.clients.length && <p className="mt-2 text-sm text-paper-600">The first {g.clients.length} are listed. &ldquo;All of them&rdquo; gives out all {g.total}.</p>}
        </div>
        <div className="min-w-0">
          <p className="mb-2 text-sm font-semibold text-ink-950">Give to</p>
          {people === null && !err && <Nothing>Loading people…</Nothing>}
          {people?.length === 0 && <Nothing>Nobody in this team can take this work. Add people to the team, or ask Admin.</Nothing>}
          <div className="grid max-h-80 gap-2 overflow-y-auto p-0.5">
            {(people || []).map((p) => (
              <label key={p.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 ring-1 ${to.has(p.id) ? 'bg-ink-50 ring-ink-500' : 'bg-white ring-paper-200'}`}>
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-ink-600" checked={to.has(p.id)} onChange={() => setTo(flip(to, p.id))} />
                <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold text-ink-950">{p.name}</span><span className={`block text-xs ${p.leaveUntil ? 'text-stop-700' : 'text-paper-600'}`}>{p.leaveUntil ? `On leave until ${niceDay(p.leaveUntil)}` : roleName(p.role)}</span></span>
                <span className="shrink-0 text-xs tabular-nums text-paper-600">{p.load} open</span>
              </label>
            ))}
          </div>
          <div className="mt-3 space-y-2">
            <FormError>{err}</FormError>
            <button type="button" className={`${btnPrimary} min-h-11 w-full`} disabled={busy || !to.size || !n} onClick={give}>{busy ? 'Giving…' : !to.size ? 'Pick who gets the work' : `Give ${plural(n, thing)} to ${plural(to.size, 'person', 'people')}`}</button>
            {to.size > 1 && <p className="text-xs text-paper-600">Shared fairly: whoever has less gets more. Everything of one client stays with one person.</p>}
          </div>
        </div>
      </div>
    </Panel>
  );
}

function Share({ token }) {
  const res = useApi('/handover/inbox');
  const [msg, setMsg] = useState('');
  const groups = res.data?.data || [];
  return (
    <Loaded api={res}>
      <Notice>{msg}</Notice>
      {groups.length === 0
        ? <Panel title="Nothing to share out"><Nothing>When someone in your team leaves or is away, their clients, orders and meetings appear here for you to give out.</Nothing></Panel>
        : groups.map((g) => <Group key={`${g.owner.id}${g.manager?.id}${g.lane}${g.total}`} g={g} token={token} onDone={(m) => { setMsg(m); res.refetch(); }} />)}
    </Loaded>
  );
}

function Mine() {
  const res = useApi('/handover/mine');
  const d = res.data?.data;
  return (
    <Loaded api={res}>
      <Panel title={d?.total ? `${plural(d.total, 'client')} handed to you` : 'Nothing handed to you'}>
        {d?.total ? <><p className="mb-1 text-sm text-paper-600">The most urgent come first. Call them soon and tell them you are their new contact.</p><ul className="divide-y divide-paper-100">{d.clients.map((c) => <Client key={`${c.lane}${c.client}`} c={c} />)}</ul></> : <Nothing>Work given to you from a colleague who left or is away shows here.</Nothing>}
      </Panel>
    </Loaded>
  );
}

function Someone({ token, first }) {
  const team = useApi('/handover/team');
  const people = team.data?.data || [];
  const [id, setId] = useState(first || '');
  const p = people.find((x) => x.id === id);
  return (
    <Panel title="One person's work">
      <FormError>{team.error}</FormError>
      <Field label="Person" className="max-w-md"><select className={inputCls} value={id} onChange={(e) => setId(e.target.value)}><option value="">Pick a person</option>{people.map((x) => <option key={x.id} value={x.id}>{x.name} ({roleName(x.role)})</option>)}</select></Field>
      {id && <div className="mt-5 space-y-4">{p && <Person p={p} />}<WorkOf key={id} id={id} token={token} /></div>}
    </Panel>
  );
}

export default function HandoverPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [n, setN] = useState(0);
  const boss = SHARERS.includes(user?.role) || isTeamLead(user);
  const tabs = boss ? [['share', 'To share out'], ['leave', 'On leave'], ['mine', 'Handed to me'], ['person', "One person's work"]] : [['mine', 'Handed to me']];
  const tab = tabs.some(([k]) => k === params.get('tab')) ? params.get('tab') : tabs[0][0];
  return (
    <Page icon={ArrowRightLeft} title="Work handover" text={boss ? 'Give the work of someone who left or is away to the rest of the team.' : 'Clients and jobs passed on to you.'} onRefresh={() => setN(n + 1)}>
      {boss && <Tabs label="Show" options={tabs} value={tab} onChange={(t) => setParams(t === tabs[0][0] ? {} : { tab: t })} />}
      {tab === 'share' && <Share key={n} token={user.token} />}
      {tab === 'leave' && <LeaveCover key={n} token={user.token} onShare={() => setParams({})} />}
      {tab === 'mine' && <Mine key={n} />}
      {tab === 'person' && <Someone key={n} token={user.token} first={params.get('id')} />}
    </Page>
  );
}
