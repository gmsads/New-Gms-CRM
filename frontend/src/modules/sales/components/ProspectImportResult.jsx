import React from 'react';
import { AlertTriangle, CheckCircle } from 'lucide-react';

/** What happened to every row of an imported sheet, so nothing goes missing without a word. */
export const ProspectImportResult = ({ result, onClose }) => {
  const { error, rows, successCount = 0, merged = 0, alreadyThere = 0, reassigned = 0, errors = [], unknownExecutives = [] } = result;
  const lines = [
    ['Rows in the sheet', rows],
    ['New prospects added', successCount],
    merged > 0 && ['Repeated phone numbers joined into one prospect', merged],
    reassigned > 0 && ['Moved to the right executive', reassigned],
    alreadyThere > 0 && ['Already in the CRM, not changed', alreadyThere],
    errors.length > 0 && ['Not added', errors.length],
  ].filter(Boolean);
  const good = !error && (successCount > 0 || reassigned > 0);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center modal-backdrop sm:items-center sm:px-4 sm:py-6">
      <div role="dialog" aria-modal="true" aria-label="Import result" className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center gap-3 border-b border-paper-200 px-5 py-4">
          {good ? <CheckCircle className="h-6 w-6 shrink-0 text-go-600" /> : <AlertTriangle className="h-6 w-6 shrink-0 text-amber-600" />}
          <h2 className="text-lg font-bold text-paper-900">{error ? 'The sheet was not imported' : good ? 'Import finished' : 'No new prospects were added'}</h2>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm text-paper-700">
          {error ? <p role="alert">{error}</p> : (
            <dl className="divide-y divide-paper-100">
              {lines.map(([label, n]) => (
                <div key={label} className="flex justify-between gap-4 py-2"><dt>{label}</dt><dd className="font-bold tabular-nums text-paper-900">{n}</dd></div>
              ))}
            </dl>
          )}
          {unknownExecutives.length > 0 && (
            <p className="rounded-xl bg-amber-50 p-3 text-amber-900">No matching employee for {unknownExecutives.join(', ')}, so their prospects are under your name. Add them in Employees and import the same sheet again to move them.</p>
          )}
          {errors.length > 0 && (
            <div>
              <h3 className="font-bold text-paper-900">Correct these rows and import again</h3>
              <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-xl border border-paper-200 p-3">
                {errors.slice(0, 200).map((e, i) => <li key={i} className="break-words"><b>Row {e.row}</b> {e.name}{e.phone ? ` (${e.phone})` : ''}: {e.error}</li>)}
                {errors.length > 200 && <li>and {errors.length - 200} more</li>}
              </ul>
            </div>
          )}
        </div>
        <div className="border-t border-paper-200 p-4">
          <button type="button" onClick={onClose} className="h-11 w-full rounded-xl bg-ink-700 text-sm font-semibold text-white hover:bg-ink-800">{good ? 'Show prospects' : 'Close'}</button>
        </div>
      </div>
    </div>
  );
};
