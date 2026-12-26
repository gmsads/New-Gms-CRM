import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';
import { dayVisitsPath } from '../../field/visitFormat';
import { ROLE_LABEL } from '../../performance/pages/perfFormat';

// Every department, one tab each: a table per group of people (Sales executives, Field
// executives…), one row per person. Columns come from the report, so every tab draws the same way.
// Columns marked `live` are open-now counts, not counts for the chosen day.

const cell = (c, v, inr) => (c.money ? (v ? inr(v) : '–') : (v || 0).toLocaleString('en-IN'));

// A count of field visits opens those visits, with photos and places.
function Cell({ c, v, inr, date, person }) {
  const text = cell(c, v, inr);
  if (c.key !== 'visits' || !v) return text;
  return <Link to={dayVisitsPath({ from: date, person })} className="inline-flex min-h-8 items-center font-semibold text-ink-700 underline underline-offset-2" aria-label={`${text} visits, see them`}>{text}</Link>;
}

function MoneyLine({ label, value, sub, tone = 'text-ink-950' }) {
  return (
    <div className="rounded-2xl bg-paper-50 p-4">
      <div className="text-xs font-medium text-paper-500">{label}</div>
      <div className={`font-display text-2xl font-bold tabular-nums ${tone}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-paper-500">{sub}</div>}
    </div>
  );
}

function GroupTable({ g, date, inr, AttChip, renderPace, showPace }) {
  const cols = g.columns;
  const active = g.rows.filter((r) => r.active).length;
  if (!g.rows.length) return null;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 px-5 pt-4 pb-2">
        <h3 className="font-semibold text-ink-950">{g.name}</h3>
        <span className="text-xs text-paper-500">{active} of {g.rows.length} had work done</span>
      </div>
      {/* Wide screens: a table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-paper-500 border-y border-paper-100">
              <th className="px-5 py-2 font-medium">Person</th>
              <th className="px-3 py-2 font-medium">Today</th>
              {cols.map((c) => (
                <th key={c.key} className="px-3 py-2 font-medium text-right" title={c.live ? 'Open right now' : 'On the chosen day'}>
                  {c.label}{c.live && <span className="block text-[10px] font-normal text-paper-400">right now</span>}
                </th>
              ))}
              {showPace && <th className="px-5 py-2 font-medium w-44">Month pace</th>}
            </tr>
          </thead>
          <tbody>
            {g.rows.map((r) => (
              <tr key={r.id} className={`border-b border-paper-100 ${r.active ? '' : 'text-paper-400'}`}>
                <td className="px-5 py-3">
                  <div className={`font-semibold ${r.active ? 'text-ink-950' : 'text-paper-500'}`}>{r.name}</div>
                  <div className="text-xs text-paper-500">{ROLE_LABEL(r.role)}</div>
                </td>
                <td className="px-3 py-3"><AttChip s={r.attendance} /></td>
                {cols.map((c) => (
                  <td key={c.key} className={`px-3 py-3 text-right tabular-nums ${c.money && r[c.key] ? 'font-semibold text-ink-950' : ''}`}>
                    <Cell c={c} v={r[c.key]} inr={inr} date={date} person={r.id} />
                    {c.key === 'calls' && r.calls ? <span className="text-xs text-paper-400"> /{r.connected || 0}</span> : null}
                  </td>
                ))}
                {showPace && <td className="px-5 py-3">{r.pace ? renderPace(r.pace) : <span className="text-xs text-paper-400">No target</span>}</td>}
              </tr>
            ))}
            {g.rows.length > 1 && (
              <tr className="bg-paper-50 font-semibold text-ink-950">
                <td className="px-5 py-2.5" colSpan={2}>Total</td>
                {cols.map((c) => <td key={c.key} className="px-3 py-2.5 text-right tabular-nums"><Cell c={c} v={g.totals[c.key]} inr={inr} date={date} /></td>)}
                {showPace && <td />}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {/* Phones: a card per person */}
      <ul className="md:hidden divide-y divide-paper-100 border-t border-paper-100">
        {g.rows.map((r) => (
          <li key={r.id} className="px-5 py-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className={`font-semibold truncate ${r.active ? 'text-ink-950' : 'text-paper-500'}`}>{r.name}</div>
                <div className="text-xs text-paper-500">{ROLE_LABEL(r.role)}</div>
              </div>
              <AttChip s={r.attendance} />
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-[11px] leading-tight text-paper-500">
              {cols.map((c) => (
                <div key={c.key} className="rounded-xl bg-paper-50 px-1 py-1.5">
                  <div className="font-semibold text-sm text-ink-900 tabular-nums"><Cell c={c} v={r[c.key]} inr={inr} date={date} person={r.id} /></div>
                  {c.label}{c.live ? ' (now)' : ''}
                </div>
              ))}
            </div>
            {showPace && r.pace && renderPace(r.pace)}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function DepartmentBoard({ date, departments = [], owed, inr, AttChip, renderPace, isToday }) {
  const [tab, setTab] = useState(departments[0]?.key);
  const d = departments.find((x) => x.key === tab) || departments[0];
  if (!d) return null;
  const people = (x) => x.groups.reduce((s, g) => s + g.rows.length, 0);
  const m = d.money;
  const b = d.book;

  return (
    <section className="rounded-3xl bg-white ring-1 ring-paper-200" aria-labelledby="dept-h">
      <div className="p-5 pb-3">
        <h2 id="dept-h" className="font-display text-lg font-bold text-ink-950">Departments</h2>
        <p className="text-xs text-paper-500">What each person did {isToday ? 'today' : 'on this day'}. Columns marked "right now" show open work as of now.</p>
      </div>
      <div role="tablist" aria-label="Department" className="flex gap-1 overflow-x-auto px-5 pb-1">
        {departments.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={x.key === d.key} onClick={() => setTab(x.key)}
            className={`h-10 shrink-0 whitespace-nowrap rounded-xl px-3.5 text-sm font-semibold ${x.key === d.key ? 'bg-ink-700 text-white' : 'bg-paper-50 text-ink-800 hover:bg-paper-100'}`}>
            {x.name.replace(/ department$/, '')}<span className={`ml-1.5 text-xs ${x.key === d.key ? 'text-white/70' : 'text-paper-400'}`}>{people(x)}</span>
          </button>
        ))}
      </div>

      <div role="tabpanel" className="pb-4">
        {m && (
          <div className="px-5 pt-4 space-y-3">
            {b && b.accounts.length > 0 ? (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <MoneyLine label="Opening balance" value={inr(b.totals.opening)} sub={`Cash in hand ${inr(b.cashInHand.opening)}`} />
                  <MoneyLine label="Money in" value={inr(b.totals.in)} tone="text-go-700" sub={`${inr(m.received)} from clients, ${inr(m.receivedCash)} in cash`} />
                  <MoneyLine label="Money out" value={inr(b.totals.out)} tone="text-stop-700" sub={`${inr(m.vendorPaid)} vendors, ${inr(b.expenses.total)} expenses`} />
                  <MoneyLine label="Closing balance" value={inr(b.totals.closing)} sub={`Cash in hand ${inr(b.cashInHand.closing)}`} />
                </div>
                <div className="overflow-x-auto rounded-2xl ring-1 ring-paper-100">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-paper-500 bg-paper-50">
                      <th className="px-4 py-2 font-medium">Account</th><th className="px-3 py-2 font-medium text-right">Opening</th>
                      <th className="px-3 py-2 font-medium text-right">In</th><th className="px-3 py-2 font-medium text-right">Out</th><th className="px-4 py-2 font-medium text-right">Closing</th>
                    </tr></thead>
                    <tbody>
                      {b.accounts.map((a) => (
                        <tr key={a.id} className="border-t border-paper-100">
                          <td className="px-4 py-2"><span className="font-semibold text-ink-950">{a.name}</span> <span className="text-xs text-paper-400">{a.type}</span></td>
                          {a.notStarted ? <td colSpan={4} className="px-4 py-2 text-right text-xs text-paper-400">Opens later</td> : (
                            <>
                              <td className="px-3 py-2 text-right tabular-nums">{inr(a.opening)}</td>
                              <td className="px-3 py-2 text-right tabular-nums text-go-700">{a.in ? inr(a.in) : '–'}</td>
                              <td className="px-3 py-2 text-right tabular-nums text-stop-700">{a.out ? inr(a.out) : '–'}</td>
                              <td className="px-4 py-2 text-right tabular-nums font-semibold text-ink-950">{inr(a.closing)}</td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="rounded-2xl bg-gold-50 px-4 py-3 text-xs text-gold-900">
                Add your cash box and bank accounts, with their opening balance, under <Link to="/finance/banks" className="font-semibold underline">Bank accounts</Link> to see opening and closing balances here.
              </p>
            )}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <MoneyLine label="Expenses" value={inr(b?.expenses.total)} tone={b?.expenses.total ? 'text-stop-700' : 'text-ink-950'}
                sub={b?.expenses.byCategory.length ? b.expenses.byCategory.slice(0, 2).map((c) => `${c.category} ${inr(c.amount)}`).join(', ') : `This month ${inr(b?.expenses.monthTotal)}`} />
              <MoneyLine label="Vendor payments" value={inr(m.vendorPaid)} sub={`${m.vendorPaidCount} payments, ${inr(m.vendorDue)} still owed`} />
              <MoneyLine label="Credit given to others" value={inr(b?.credit.givenToday)} sub={`${inr(b?.credit.outstanding)} not yet returned`} />
              <MoneyLine label="Clients owe us" value={inr(owed?.amount)} sub={`${owed?.orders || 0} orders${owed?.over60 ? `, ${inr(owed.over60)} over 60 days` : ''}`} />
            </div>
            <p className="flex gap-2 text-xs text-paper-500">
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Expenses, credit and transfers come from the <Link to="/finance/cash-book" className="font-semibold text-ink-700 underline">Cash book</Link>.
                {b?.receiptRule?.cash ? ` Client payments are counted into: cash to ${b.receiptRule.cash}, other methods to ${b.receiptRule.other}.` : ''}
              </span>
            </p>
          </div>
        )}

        {people(d) === 0 ? (
          <p className="px-5 pt-4 text-sm text-paper-500">
            No one is in this department yet. Set a person's role or department under HR to see them here
            {['it', 'digital'].includes(d.key) ? '. Their daily work shows from the tasks assigned to them.' : '.'}
          </p>
        ) : d.groups.map((g) => (
          <GroupTable key={g.key} g={g} date={date} inr={inr} AttChip={AttChip} renderPace={renderPace} showPace={d.key === 'sales'} />
        ))}
      </div>
    </section>
  );
}
