import { useState } from 'react';
import { Search, FileText, Download, FileWarning } from 'lucide-react';
import { stageInfo, clientName, dueText, jobKey } from './prodFormat';
import { fileSize } from '../../design/reports/designFormat';
import { Empty } from '../../design/reports/ReportKit';

/** Final design files for every job still being made, so printers can download them. */
export default function PrintFiles({ jobs, onOpen }) {
  const [q, setQ] = useState('');
  const [missingOnly, setMissingOnly] = useState(false);
  const active = jobs.filter((j) => ['queue', 'printing', 'qc'].includes(j.stage));
  const missing = active.filter((j) => !j.printFiles.length).length;
  const text = q.trim().toLowerCase();
  const shown = active.filter((j) => (!missingOnly || !j.printFiles.length)
    && (!text || [j.description, clientName(j), j.orderNumber, ...j.printFiles.map((f) => f.name)].some((v) => String(v || '').toLowerCase().includes(text))));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex h-11 w-full items-center sm:flex-1 rounded-xl border border-paper-200 bg-white pl-3 sm:max-w-xs">
          <Search className="h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" />
          <span className="sr-only">Search files</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Job, client or file name" className="h-full w-full bg-transparent px-2 text-sm text-ink-950 outline-none placeholder:text-paper-400" />
        </label>
        {missing > 0 && (
          <button type="button" aria-pressed={missingOnly} onClick={() => setMissingOnly(!missingOnly)}
            className={`h-11 rounded-xl px-4 text-sm font-semibold ${missingOnly ? 'bg-gold-500 text-white' : 'bg-white text-gold-800 ring-1 ring-gold-200 hover:bg-gold-50'}`}>{missing} without a file</button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-paper-200 bg-white">
          <Empty icon={FileText} title={text || missingOnly ? 'No jobs match' : 'No jobs being made'} text={text || missingOnly ? 'Try another search.' : 'Final design files show here once a job reaches production.'} />
        </div>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {shown.map((j) => {
            const s = stageInfo(j.stage);
            const due = dueText(j);
            return (
              <li key={jobKey(j)} className="flex flex-col rounded-2xl border border-paper-200 bg-white p-4">
                <button type="button" onClick={() => onOpen(j)} className="text-left">
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink-950 hover:underline">{j.description}</span>
                      <span className="block truncate text-sm text-paper-600">{clientName(j)}</span>
                    </span>
                    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${s.tone}`}>{s.short}</span>
                  </span>
                  <span className="mt-1 block text-xs text-paper-500">{j.quantity || 1} {j.unit || 'pcs'}{j.size ? `, ${j.size}` : ''}, <span className={due.tone}>{due.text}</span></span>
                </button>
                {j.printFiles.length ? (
                  <ul className="mt-3 space-y-1.5">
                    {j.printFiles.map((f, i) => (
                      <li key={f.url + i}>
                        <a href={f.url} target="_blank" rel="noreferrer" download className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 ring-1 ring-paper-200 hover:bg-paper-50">
                          <FileText className="h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" />
                          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink-900">{f.name || 'Design file'}</span><span className="block text-[11px] text-paper-500">{f.type === 'FINAL' ? 'Final design' : 'From client'}{f.size ? `, ${fileSize(f.size)}` : ''}</span></span>
                          <Download className="h-4 w-4 shrink-0 text-ink-600" aria-hidden="true" /><span className="sr-only">Download</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 flex items-center gap-2 rounded-xl bg-gold-50 px-3 py-2 text-sm text-gold-900"><FileWarning className="h-4 w-4 shrink-0" aria-hidden="true" />No final file yet. Ask the designer to upload it.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
