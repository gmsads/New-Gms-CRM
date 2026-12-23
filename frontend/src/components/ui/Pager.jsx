import { ChevronLeft, ChevronRight } from 'lucide-react';

// First, last, and the pages around the current one; null marks a gap.
const pagesToShow = (page, pages) => {
  const near = [1, page - 1, page, page + 1, pages].filter((n) => n >= 1 && n <= pages);
  const list = [...new Set(near)].sort((a, b) => a - b);
  return list.flatMap((n, i) => (i && n - list[i - 1] > 1 ? [null, n] : [n]));
};
const btn = 'inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-xl px-3 text-sm font-semibold disabled:cursor-default';
const plain = `${btn} bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-40 disabled:hover:bg-white`;

/** Page buttons for a list. `total` rows, `size` per page. */
export default function Pager({ page, size, total, onPage, busy = false, label = 'Pages' }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (!total) return null;
  return (
    <nav aria-label={label} className="flex flex-col items-center justify-between gap-3 sm:flex-row">
      <p className="text-sm tabular-nums text-paper-600">Showing {(page - 1) * size + 1} to {Math.min(page * size, total)} of {total}</p>
      {pages > 1 && (
        <div className="flex items-center gap-1.5">
          <button type="button" className={plain} disabled={busy || page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Previous</span></button>
          <span className="px-2 text-sm font-semibold tabular-nums text-ink-900 sm:hidden">Page {page} of {pages}</span>
          {pagesToShow(page, pages).map((n, i) => (n === null
            ? <span key={`gap-${i}`} className="hidden px-1 text-paper-400 sm:inline" aria-hidden="true">…</span>
            : <button key={n} type="button" disabled={busy} aria-current={n === page ? 'page' : undefined} aria-label={`Page ${n}`} onClick={() => n !== page && onPage(n)} className={`${n === page ? `${btn} bg-ink-700 text-white` : plain} max-sm:hidden`}>{n}</button>))}
          <button type="button" className={plain} disabled={busy || page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><span className="hidden sm:inline">Next</span><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      )}
    </nav>
  );
}
