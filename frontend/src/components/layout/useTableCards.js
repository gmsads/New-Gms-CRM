import { useEffect } from 'react';

/*
 * Phones get tables as a list of cards. This labels every body cell with its column
 * header (data-label) and marks the table; index.css does the layout under 640px.
 * Desktop rendering is untouched. A table opts out with data-keep-table on itself or
 * an ancestor; printable document previews are skipped.
 */
const SKIP = '[data-keep-table], [class*="preview" i], [class*="print" i], [class*="210mm"], [role="dialog"], .fixed';

const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();

function headerLabels(table) {
  const row = table.tHead?.rows[table.tHead.rows.length - 1];
  if (!row) return null;
  const labels = [];
  for (const th of row.cells) {
    const span = th.colSpan || 1;
    for (let i = 0; i < span; i++) labels.push(text(th));
  }
  return labels;
}

function enhance(table) {
  if (table.closest(SKIP)) return;
  const labels = headerLabels(table);
  if (!labels || labels.length < 3) return; // two-column tables already fit a phone
  table.classList.add('table-cards');
  for (const body of table.tBodies) {
    for (const tr of body.rows) {
      if (tr.dataset.cardsDone === String(tr.cells.length)) continue;
      let col = 0; let titled = false;
      for (const td of tr.cells) {
        const label = labels[col] || '';
        col += td.colSpan || 1;
        td.classList.remove('cell-title', 'cell-actions', 'cell-select', 'cell-wide', 'cell-skip');
        if (td.colSpan > 1 && tr.cells.length === 1) { td.classList.add('cell-wide'); continue; }
        const onlyCheckbox = td.querySelector('input[type=checkbox]') && !text(td);
        if (onlyCheckbox) { td.classList.add('cell-select'); td.removeAttribute('data-label'); continue; }
        if (!titled && text(td) && !/^[-–—]+$/.test(text(td))) { td.classList.add('cell-title'); td.removeAttribute('data-label'); titled = true; continue; }
        if (!text(td) || /^[-–—]+$/.test(text(td))) { if (!titled && !td.querySelector('button, a, input, select')) { td.classList.add('cell-skip'); td.removeAttribute('data-label'); continue; } }
        const hasControls = td.querySelector('button, a[href]') && text(td).length < 40;
        if (!label || /^actions?$/i.test(label)) { td.classList.add('cell-actions'); td.removeAttribute('data-label'); continue; }
        if (hasControls && /action/i.test(label)) td.classList.add('cell-actions');
        td.setAttribute('data-label', label);
      }
      tr.dataset.cardsDone = String(tr.cells.length);
    }
  }
}

export default function useTableCards(rootRef) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => root.querySelectorAll('table').forEach(enhance));
    };
    run();
    const obs = new MutationObserver(run);
    obs.observe(root, { childList: true, subtree: true });
    return () => { obs.disconnect(); cancelAnimationFrame(frame); };
  }, [rootRef]);
}
