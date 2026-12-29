import { RefreshCw, Search } from 'lucide-react';
import DateRangeFields from '../../components/ui/DateRangeFields';
import Pager from '../../components/ui/Pager';
import { btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { PAGE } from './reviewUtils';

export function Page({ icon, title, text, onRefresh, action, children }) {
  const Icon = icon;
  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-ink-700 text-white"><Icon className="h-6 w-6" /></span>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-ink-950">{title}</h1>
            <p className="text-sm text-paper-600">{text}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => onRefresh()} className={`${btnQuiet} h-11`} aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
          {action}
        </div>
      </header>
      {children}
    </div>
  );
}

export function Filters({ f, set, placeholder, dates = true, children }) {
  const on = f.search || f.from || f.to;
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-paper-200 lg:flex-row lg:items-end">
      {placeholder && (
        <label className="relative block min-w-0 flex-1">
          <span className="mb-1 block text-[11px] font-semibold text-paper-600">Search</span>
          <Search className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 text-paper-400" />
          <input type="search" maxLength={100} value={f.search} placeholder={placeholder} onChange={(e) => set({ search: e.target.value })} className={`${inputCls} h-10 pl-9`} />
        </label>
      )}
      {children}
      {dates && <DateRangeFields from={f.from} to={f.to} onChange={set} className="lg:w-72" />}
      {on && <button type="button" className={`${btnQuiet} h-10`} onClick={() => set({ search: '', from: '', to: '' })}>Clear</button>}
    </div>
  );
}

export function Tabs({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 overflow-x-auto rounded-xl bg-paper-100 p-1">
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
          className={`min-h-10 min-w-max flex-[1_0_auto] whitespace-nowrap rounded-lg px-3 text-sm font-medium ${value === key ? 'bg-white text-ink-700 shadow-sm' : 'text-paper-600 hover:text-paper-900'}`}>{text}</button>
      ))}
    </div>
  );
}

const TONES = { go: 'bg-go-50 text-go-800', stop: 'bg-stop-50 text-stop-800', gold: 'bg-gold-50 text-gold-800', plain: 'bg-paper-100 text-paper-700' };
export const Chip = ({ tone = 'plain', children }) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;

export const Tile = ({ label, value, sub, tone = 'text-ink-950' }) => (
  <div className="min-w-0 rounded-2xl bg-white p-4 ring-1 ring-paper-200">
    <div className="text-xs font-medium text-paper-600">{label}</div>
    <div className={`mt-0.5 break-words font-display text-xl font-bold tabular-nums sm:text-2xl ${tone}`}>{value}</div>
    {sub && <div className="mt-0.5 text-xs text-paper-600">{sub}</div>}
  </div>
);

/** Loading, error and first-load states around a list. */
export function Loaded({ api, children }) {
  if (api.error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-stop-50 px-4 py-3 text-sm text-stop-700">
        {api.error}<button type="button" className={btnQuiet} onClick={() => api.refetch()}>Try again</button>
      </div>
    );
  }
  if (!api.data) return <div role="status" aria-label="Loading" className="h-64 animate-pulse rounded-3xl bg-paper-100" />;
  return <div aria-busy={api.loading} className={`space-y-4 transition-opacity ${api.loading ? 'opacity-60' : ''}`}>{children}</div>;
}

/**
 * A list: a table on wide screens, cards on phones.
 * cols: [heading, render, { right, head }]. `head` is the card's title on phones.
 */
export function List({ cols, rows, rowKey, empty, page, total, onPage }) {
  if (!rows.length) return <p className="rounded-3xl bg-white px-5 py-12 text-center text-sm text-paper-600 ring-1 ring-paper-200">{empty}</p>;
  const heads = cols.filter(([, , o]) => o?.head);
  const rest = cols.filter(([, , o]) => !o?.head);
  return (
    <>
      <div className="hidden overflow-x-auto rounded-3xl bg-white ring-1 ring-paper-200 md:block">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-paper-100 text-left text-xs text-paper-600">
            {cols.map(([h, , o]) => <th key={h} scope="col" className={`px-4 py-3 font-medium ${o?.right ? 'text-right' : ''}`}>{h}</th>)}
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} className="border-b border-paper-100 align-top last:border-0">
                {cols.map(([h, render, o]) => <td key={h} className={`max-w-xs break-words px-4 py-3 text-paper-800 ${o?.right ? 'text-right tabular-nums' : ''}`}>{render(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {rows.map((r) => (
          <li key={rowKey(r)} className="rounded-2xl bg-white p-4 text-sm ring-1 ring-paper-200">
            <div className="flex items-start justify-between gap-3">{heads.map(([h, render, o]) => <div key={h} className={`min-w-0 break-words ${o.right ? 'shrink-0 text-right tabular-nums' : ''}`}>{render(r)}</div>)}</div>
            <dl className="mt-3 space-y-1.5">
              {rest.map(([h, render]) => {
                const v = render(r);
                return v === null || v === '' || v === '—' ? null : (
                  <div key={h} className="flex justify-between gap-4"><dt className="shrink-0 text-paper-600">{h}</dt><dd className="min-w-0 break-words text-right text-paper-900">{v}</dd></div>
                );
              })}
            </dl>
          </li>
        ))}
      </ul>
      {onPage && <Pager page={page} size={PAGE} total={total} onPage={onPage} />}
    </>
  );
}
