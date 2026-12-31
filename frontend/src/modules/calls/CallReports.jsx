import { ChartCard, RankedBars } from '../../components/ui/viz';
import { ColumnsCard } from '../../components/ui/dashCharts';
import { SERIES } from '../../components/ui/vizTokens';
import { openClientLedger } from '../../components/clientLedger/openClientLedger';
import { openCall } from './openCall';
import { nameOf, showPhone, talkLine, talkText, when } from './callFormat';

const hourText = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
const dayText = (d) => new Date(`${d}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const time = (r) => talkLine({ ...r, picked: r.reached + (r.answered || 0) });
const share = (a, b) => (b ? Math.round((a / b) * 100) : 0);

const Tile = ({ label, value, hint }) => (
  <div className="min-w-0 rounded-2xl bg-white p-4 ring-1 ring-paper-200">
    <dt className="text-sm text-paper-600">{label}</dt>
    <dd className="mt-1 text-2xl font-bold tabular-nums text-ink-950">{value}</dd>
    {hint && <dd className="text-xs text-paper-600">{hint}</dd>}
  </div>
);

/** One card per person on phones, a table from tablets up. */
function Totals({ title, subtitle, rows, rank }) {
  const cols = [['Calls made', (r) => r.made], ['Picked up', (r) => `${r.reached} (${share(r.reached, r.made)}%)`], ['Calls answered', (r) => r.answered], ['Talk time', time], ['Average', (r) => (r.average ? talkText(r.average) : '–')], ['Longest', (r) => (r.longest ? talkText(r.longest) : '–')]];
  return (
    <ChartCard title={title} subtitle={subtitle}>
      {!rows.length ? <p className="py-6 text-center text-sm text-paper-600">No calls in this period.</p> : (
        <>
          <ol className="divide-y divide-paper-100 md:hidden">
            {rows.map((r, i) => (
              <li key={r.id} className="py-3">
                <p className="font-semibold text-ink-950">{rank ? `${i + 1}. ` : ''}{r.name}</p>
                <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">{cols.map(([l, f]) => <div key={l} className="flex justify-between gap-2"><dt className="text-paper-600">{l}</dt><dd className="font-medium tabular-nums text-ink-950">{f(r)}</dd></div>)}</dl>
              </li>
            ))}
          </ol>
          <div className="hidden overflow-x-auto md:block">
            <table data-keep-table className="w-full text-sm">
              <thead><tr className="text-left text-paper-600">{rank && <th className="py-2 pr-3 font-medium">Place</th>}<th className="py-2 pr-3 font-medium">Name</th>{cols.map(([l]) => <th key={l} className="px-3 py-2 text-right font-medium">{l}</th>)}</tr></thead>
              <tbody>{rows.map((r, i) => (
                <tr key={r.id} className="border-t border-paper-100">{rank && <td className="py-2.5 pr-3 tabular-nums text-paper-600">{i + 1}</td>}<td className="py-2.5 pr-3 font-semibold text-ink-950">{r.name}</td>{cols.map(([l, f]) => <td key={l} className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-ink-950">{f(r)}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </ChartCard>
  );
}

function Clients({ title, subtitle, rows, empty, line, className }) {
  return (
    <ChartCard title={title} subtitle={subtitle} className={className}>
      {!rows.length ? <p className="py-6 text-center text-sm text-paper-600">{empty}</p> : (
        <ul className="max-h-96 divide-y divide-paper-100 overflow-y-auto">
          {rows.map((c, i) => (
            <li key={`${c.phone}${i}`} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                {c.hidden || !(c.name || c.company) ? <p className="truncate text-sm font-semibold text-ink-950">{nameOf(c)}</p> : <button type="button" onClick={() => openClientLedger({ phone: c.phone, name: c.name, company: c.company })} className="block max-w-full truncate text-left text-sm font-semibold text-ink-900 hover:underline">{nameOf(c)}</button>}
                <p className="truncate text-sm tabular-nums text-paper-600">{showPhone(c.phone)}</p>
                <p className="text-sm text-paper-600">{line(c)}</p>
              </div>
              {/^\d{10}$/.test(c.phone || '') && <button type="button" onClick={() => openCall({ phone: c.phone, name: c.hidden ? '' : c.name || c.company })} aria-label={`Call ${nameOf(c)}`} className="h-11 shrink-0 rounded-xl px-4 text-sm font-semibold border border-go-200 text-go-800 hover:bg-go-50">Call</button>}
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}

export default function CallReports({ data }) {
  const t = data.totals;
  const best = data.hours.filter((h) => h.made >= 5).sort((a, b) => b.reached / b.made - a.reached / a.made)[0];
  return (
    <div className="space-y-4">
      <dl aria-label="Totals" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label="Calls made" value={t.made} hint={t.notPlaced ? `${t.notPlaced} more did not start` : ''} />
        <Tile label="Picked up" value={t.reached} hint={`${share(t.reached, t.made)}% of calls made`} />
        <Tile label="Talk time" value={time(t)} hint={`From ${t.timed} timed ${t.timed === 1 ? 'call' : 'calls'}`} />
        <Tile label="Average talk" value={t.average ? talkText(t.average) : '–'} hint={t.longest ? `Longest ${talkText(t.longest)}` : ''} />
        <Tile label="Clients called us" value={t.incoming} hint={t.missed ? `${t.missed} missed` : ''} />
      </dl>
      {t.reached + t.answered > t.timed && <p className="rounded-xl bg-paper-100 p-3 text-sm text-paper-800">“About” is a guess for calls from a person’s own phone: the time between opening the phone’s call screen and coming back to the CRM. “Not measured” means even that is not known. Average and longest use exact times only.</p>}
      {data.people.length > 1 || data.teams.length ? <Totals rank title="People" subtitle="Most talk time first" rows={data.people} /> : null}
      {data.teams.length > 0 && <Totals title="Teams" subtitle="A person in two teams counts in both" rows={data.teams} />}
      <div className="grid gap-4 lg:grid-cols-2">
        <ColumnsCard title="Calls each day" subtitle="Calls made by us" rows={data.days.map((d) => ({ key: d.day, label: dayText(d.day), value: d.made, color: SERIES[0] }))} valueName="Calls" empty="No calls in this period." />
        <ChartCard title="Best hours to call" subtitle={best ? `Clients pick up most around ${hourText(best.hour)}` : 'Shows the best hour once there are enough calls'}>
          <RankedBars rows={data.hours.map((h) => ({ key: h.hour, label: hourText(h.hour), value: share(h.reached, h.made), display: `${share(h.reached, h.made)}%`, sub: `${h.reached} of ${h.made}` }))} empty="Nobody has picked up in this period." />
        </ChartCard>
        <Clients title="Missed, not called back" subtitle={data.waiting.total > data.waiting.calls.length ? `Latest ${data.waiting.calls.length} of ${data.waiting.total}` : 'All dates'} rows={data.waiting.calls} empty="Every missed call was called back." line={(c) => `Called us ${when(c.at)}`} />
        <Clients title="Never picked up" subtitle="Called in this period, not once answered" rows={data.neverPicked} empty="Nobody. Every client called has picked up at least once." line={(c) => `${c.calls} ${c.calls === 1 ? 'call' : 'calls'}, last ${when(c.last)}`} />
        <Clients className="lg:col-span-2" title="Talk time by client" subtitle="Up to 50 clients, most talk time first" rows={data.clients} empty="No calls in this period." line={(c) => `${time({ ...c, answered: 0 })} in ${c.calls} ${c.calls === 1 ? 'call' : 'calls'}, last by ${c.lastBy || 'nobody'}`} />
      </div>
    </div>
  );
}
