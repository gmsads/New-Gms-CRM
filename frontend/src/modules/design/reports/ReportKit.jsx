// Building blocks shared by the designer report pages.
import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { designReportApi } from '../../../services/api';
import { statusLook } from './designFormat';

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-paper-500">{subtitle}</p>}
      </div>
      {children && <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:w-auto lg:justify-end">{children}</div>}
    </div>
  );
}

// Managers pick whose work to see; designers never see this.
export function DesignerPicker({ token, value, onChange }) {
  const [list, setList] = useState([]);
  useEffect(() => {
    let live = true;
    designReportApi.designers(token).then((r) => { if (live) setList(r.data || []); }).catch(() => {});
    return () => { live = false; };
  }, [token]);
  if (!list.length) return null;
  return (
    <label className="relative flex h-11 items-center rounded-xl border border-paper-200 bg-white pl-3 sm:w-56">
      <Users className="h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" />
      <span className="sr-only">Designer</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="h-full w-full appearance-none bg-transparent pl-2 pr-3 text-sm font-semibold text-ink-950 outline-none">
        <option value="">All designers</option>
        {list.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
      </select>
    </label>
  );
}

export function Card({ title, aside, children, className = '' }) {
  return (
    <section className={`rounded-2xl border border-paper-200 bg-white ${className}`}>
      {(title || aside) && (
        <header className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5">
          {title && <h2 className="text-base font-bold text-ink-950">{title}</h2>}
          {aside && <div className="text-xs text-paper-500">{aside}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function StatusChip({ status }) {
  const look = statusLook(status);
  return <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${look.cls}`}>{look.label}</span>;
}

export function Empty({ icon: Icon, title, text }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      {Icon && <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-paper-100 text-paper-400"><Icon className="h-6 w-6" /></div>}
      <p className="font-semibold text-ink-950">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-paper-500">{text}</p>}
    </div>
  );
}

export function LoadError({ message, onRetry }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-stop-200 bg-stop-50 p-5 text-sm text-stop-800 sm:flex-row sm:items-center sm:justify-between">
      <span>Couldn't load this report. {message}</span>
      <button type="button" onClick={onRetry} className="h-10 rounded-xl bg-white px-4 font-semibold text-stop-800 ring-1 ring-stop-200 hover:bg-stop-100">Try again</button>
    </div>
  );
}

export function Skeleton({ rows = 3 }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-paper-100" />)}
    </div>
  );
}
