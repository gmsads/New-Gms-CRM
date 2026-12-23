import { ArrowRightLeft, Camera, Clock3, RotateCcw, UserRound, ChevronRight } from 'lucide-react';
import { dueText, clientName, nextStep, jobKey, stageInfo, canTransfer } from './prodFormat';

function Flags({ job }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {job.delayed && <span title={job.delayed.reason} className="inline-flex max-w-[12rem] items-center gap-1 rounded-full bg-gold-50 px-2 py-0.5 text-[11px] font-semibold text-gold-800 ring-1 ring-gold-200"><Clock3 className="h-3 w-3 shrink-0" aria-hidden="true" /><span className="truncate">{job.delayed.reason}</span></span>}
      {job.rework && <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-stop-50 px-2 py-0.5 text-[11px] font-semibold text-stop-700 ring-1 ring-stop-200"><RotateCcw className="h-3 w-3" aria-hidden="true" />Redo</span>}
      {job.photos.length > 0 && <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-paper-100 px-2 py-0.5 text-[11px] font-medium text-paper-600"><Camera className="h-3 w-3" aria-hidden="true" />{job.photos.length}</span>}
    </span>
  );
}

function Printer({ job }) {
  if (job.exec) return <span className="text-ink-900">{job.exec.name}</span>;
  if (job.stage === 'ready' || job.stage === 'handed') return <span className="text-paper-400">–</span>;
  return <span className="inline-flex items-center gap-1 text-gold-800"><UserRound className="h-3.5 w-3.5" aria-hidden="true" />Not assigned</span>;
}

function ActionButton({ job, onOpen, role, full = false }) {
  const step = nextStep(job, role);
  if (!step) return null;
  const strong = step.key === 'check' || step.key === 'handover' || step.key === 'transfer' || (role === 'exec' && step.key !== 'photo');
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(job, step.key); }}
      className={`inline-flex h-10 items-center justify-center whitespace-nowrap rounded-xl px-3.5 text-sm font-semibold ${full ? 'w-full' : ''} ${strong ? 'bg-ink-700 text-white hover:bg-ink-800' : 'bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50'}`}>
      {step.key === 'transfer' && <ArrowRightLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />}{step.label}
    </button>
  );
}

// Jobs that already have a printer: a second, quieter button to move them to someone else.
function TransferButton({ job, onOpen, role, full = false }) {
  if (role === 'exec' || !job.exec || !canTransfer(job)) return null;
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(job, 'transfer'); }} className={`inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-white px-3 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50 ${full ? 'w-full' : ''}`}>
      <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />Transfer
    </button>
  );
}

/** Print jobs: a table on wide screens, cards on phones. Tapping a job opens its panel. */
export default function JobList({ jobs, onOpen, showStage = false, role = 'manager' }) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-2xl border border-paper-200 bg-white md:block">
        <table data-keep-table className="w-full text-left text-sm">
          <thead className="border-b border-paper-100 bg-paper-50/70 text-xs text-paper-500">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">Job</th>
              <th scope="col" className="px-4 py-3 font-semibold">Client</th>
              {role !== 'exec' && <th scope="col" className="px-4 py-3 font-semibold">Printer</th>}
              <th scope="col" className="px-4 py-3 font-semibold">Due</th>
              <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Notes</span></th>
              <th scope="col" className="px-4 py-3 text-right font-semibold"><span className="sr-only">Next step</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-paper-100">
            {jobs.map((j) => {
              const due = dueText(j);
              return (
                <tr key={jobKey(j)} onClick={() => onOpen(j)} className="cursor-pointer hover:bg-paper-50/70">
                  <td className="max-w-[16rem] px-4 py-3">
                    <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(j); }} className="block max-w-full text-left">
                      <span className="block truncate font-semibold text-ink-950 hover:underline">{j.description}</span>
                      <span className="block truncate text-xs text-paper-500">{showStage ? `${stageInfo(j.stage).label}, ` : ''}{j.quantity || 1} {j.unit || 'pcs'}{j.size ? `, ${j.size}` : ''}</span>
                    </button>
                  </td>
                  <td className="max-w-[12rem] px-4 py-3"><span className="block truncate text-ink-900">{clientName(j)}</span><span className="block truncate text-xs text-paper-400">{j.orderNumber}</span></td>
                  {role !== 'exec' && <td className="whitespace-nowrap px-4 py-3"><Printer job={j} /></td>}
                  <td className="whitespace-nowrap px-4 py-3"><span className={`block ${due.tone}`}>{due.text}</span>{due.date && due.text !== due.date && <span className="block text-xs text-paper-400">{due.date}</span>}</td>
                  <td className="px-4 py-3"><Flags job={j} /></td>
                  <td className="px-4 py-3"><span className="flex justify-end gap-2"><TransferButton job={j} onOpen={onOpen} role={role} /><ActionButton job={j} onOpen={onOpen} role={role} /></span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 md:hidden">
        {jobs.map((j) => {
          const due = dueText(j);
          return (
            <li key={jobKey(j)} className="rounded-2xl border border-paper-200 bg-white">
              <button type="button" onClick={() => onOpen(j)} className="flex w-full items-start gap-3 px-4 pb-2 pt-4 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink-950">{j.description}</span>
                  <span className="block truncate text-sm text-paper-600">{clientName(j)}</span>
                  <span className="mt-1 block text-xs text-paper-400">{showStage ? `${stageInfo(j.stage).label}, ` : ''}{j.quantity || 1} {j.unit || 'pcs'}{j.size ? `, ${j.size}` : ''}</span>
                </span>
                <ChevronRight className="mt-0.5 h-5 w-5 shrink-0 text-paper-300" aria-hidden="true" />
              </button>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 pb-3 text-sm">
                <span className={due.tone}>{due.text}</span>
                {role !== 'exec' && <><span className="text-paper-300" aria-hidden="true">|</span><Printer job={j} /></>}
                <Flags job={j} />
              </div>
              {nextStep(j, role) && <div className="border-t border-paper-100 flex gap-2 px-4 py-3"><TransferButton job={j} onOpen={onOpen} role={role} full /><ActionButton job={j} onOpen={onOpen} role={role} full /></div>}
            </li>
          );
        })}
      </ul>
    </>
  );
}
