import { X } from 'lucide-react';

export const main = 'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold';

/** The small card at the bottom of the screen that follows a call. */
export function Box({ tone = 'ink', icon: Icon, title, text, onClose, children }) {
  return (
    <section aria-label="Call" className="fixed inset-x-3 bottom-[calc(var(--dock,0px)+0.75rem)] z-[72] max-h-[80dvh] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-paper-200 sm:left-auto sm:right-6 sm:bottom-[calc(var(--dock,0px)+1.5rem)] sm:w-96">
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${tone === 'go' ? 'bg-go-100 text-go-700' : tone === 'stop' ? 'bg-stop-50 text-stop-600' : 'bg-ink-50 text-ink-700'}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1" role="status">
          <p className="break-words text-base font-semibold text-ink-950">{title}</p>
          {text && <p className="mt-0.5 text-sm text-paper-600">{text}</p>}
        </div>
        {onClose && <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-paper-500 hover:bg-paper-100"><X className="h-5 w-5" /></button>}
      </div>
      {children}
    </section>
  );
}
