import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, FileSpreadsheet, Printer, Share2, X } from 'lucide-react';
import { btnPrimary, btnQuiet } from '../../finance/components/moneyUtils';
import { iconBtn, useTopWindow } from './sheet';
import { clientName, makeStatement } from './statementMath';
import { SAMPLES, drawPages, fileName, makePdf, prepare, printPdf } from './statementPdf';

const KEY = 'gms_ledger_sample';
const saved = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return SAMPLES.some((s) => s.id === v?.sample) ? v : {}; } catch { return {}; } };
const free = (pages) => pages.forEach((p) => URL.revokeObjectURL(p.url));
const MOST = 40; // pages drawn on screen; the file and the print always have all

const Tick = ({ on, set, children }) => <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-paper-800"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="h-5 w-5 rounded border-paper-300 accent-ink-600" />{children}</label>;

/** Pick a sample, see the real pages, then print, save or share exactly those pages. */
export default function StatementPreview({ data, business = '', from = '', to = '', orderId = '', onClose }) {
  const first = useTopWindow(onClose);
  const single = !!orderId;
  const [sample, setSample] = useState(() => (single ? 'details' : saved().sample || 'orders'));
  const [landscape, setLandscape] = useState(() => !single && !!saved().landscape);
  const [showBank, setShowBank] = useState(true);
  const [kit, setKit] = useState(null);
  const [thumbs, setThumbs] = useState({});
  const [view, setView] = useState({ pages: [], count: 0, for: '' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const box = useRef(null);

  const s = useMemo(() => makeStatement(data, { business, from, to, orderId }), [data, business, from, to, orderId]);
  const who = clientName(data, single ? s.orders[0]?.businessKey : business);
  const file = fileName(who, sample, data.today, single && s.orders[0]?.number);
  const due = Math.max(0, s.total.balance);

  useEffect(() => {
    let live = true;
    // Money still being checked may already cover part of the balance, so the QR then asks for no fixed amount.
    prepare(data.company, s.waiting > 0 ? 0 : due).then((k) => live && setKit(k)).catch(() => live && setError('The ledger could not be prepared. Check the internet and open it again.'));
    return () => { live = false; };
  }, [data.company, due, s.waiting]);

  const doc = useMemo(() => {
    if (!kit) return null;
    try { const d = makePdf(kit, s, { sample, landscape, showBank, client: who, single }); return { bytes: d.output('arraybuffer'), id: `${sample}-${landscape}-${showBank}` }; } catch (e) { return { failed: e.message || 'unknown' }; }
  }, [kit, s, sample, landscape, showBank, who, single]);

  useEffect(() => {
    if (!doc?.bytes) return undefined;
    let live = true; let mine = [];
    drawPages(doc.bytes, { scale: Math.min(2.4, 1.3 * (window.devicePixelRatio || 1)), only: MOST })
      .then((r) => { mine = r.pages; if (live) { setView({ ...r, for: doc.id }); box.current?.scrollTo({ top: 0 }); } else free(mine); })
      .catch(() => live && setError('The preview could not be drawn. You can still save the PDF.'));
    return () => { live = false; free(mine); };
  }, [doc]);

  // The four samples as small pictures of this client's own first page.
  useEffect(() => {
    if (!kit || single) return undefined;
    let live = true; const made = [];
    (async () => {
      for (const x of SAMPLES) {
        if (!live) return;
        const { pages } = await drawPages(makePdf(kit, s, { sample: x.id, showBank: true, client: who }).output('arraybuffer'), { scale: 0.5, only: 1 });
        made.push(...pages);
        if (live) setThumbs((t) => ({ ...t, [x.id]: pages[0].url }));
      }
    })().catch(() => {}).finally(() => { if (!live) free(made); });
    return () => { live = false; free(made); };
  }, [kit, s, who, single]);

  const remember = (v) => { try { localStorage.setItem(KEY, JSON.stringify({ sample, landscape, ...v })); } catch { /* private window */ } };
  const act = async (name, job, fail) => { setBusy(name); setError(''); try { await job(); } catch (e) { if (e?.name !== 'AbortError') setError(fail); } setBusy(''); };
  const asFile = () => new File([doc.bytes], `${file}.pdf`, { type: 'application/pdf' });
  const canShare = useMemo(() => { try { return !!navigator.canShare?.({ files: [new File([''], 'a.pdf', { type: 'application/pdf' })] }); } catch { return false; } }, []);
  const download = () => act('pdf', async () => { const url = URL.createObjectURL(asFile()); const a = document.createElement('a'); a.href = url; a.download = `${file}.pdf`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60e3); }, 'The PDF was not saved. Try again.');
  const print = () => act('print', () => printPdf(doc.bytes, landscape), 'The printer window did not open. Save the PDF and print that.');
  const share = () => act('share', () => navigator.share({ files: [asFile()], title: file }), 'Sharing did not work. Save the PDF and send that.');
  const excel = () => act('excel', async () => { const { saveExcel } = await import('./statementExcel'); await saveExcel(s, { who, file: fileName(who, '', data.today, single && s.orders[0]?.number) }); }, 'The Excel file was not made. Try again.');

  const ready = !!doc?.bytes && !busy;
  const drawing = !view.pages.length || view.for !== doc?.id;
  const problem = error || (doc?.failed && 'The ledger PDF could not be made. Close this and try again.');
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="ledger-paper">
      <div className="absolute inset-0 modal-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="relative flex h-[96dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:h-full sm:rounded-3xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-paper-200 py-2.5 pl-5 pr-3">
          <div className="min-w-0"><h2 id="ledger-paper" className="truncate text-lg font-semibold tracking-tight text-ink-950">{single ? `Order ${s.orders[0]?.number || ''}` : 'Choose a ledger sample'}</h2><p className="truncate text-sm text-paper-600">{who}</p></div>
          <button ref={first} type="button" onClick={onClose} aria-label="Close preview" className={iconBtn}><X className="h-5 w-5" /></button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <aside className="shrink-0 border-b border-paper-200 lg:w-80 lg:overflow-y-auto lg:border-b-0 lg:border-r">
            {!single && (
              <div role="radiogroup" aria-label="Ledger sample" className="flex gap-2.5 overflow-x-auto px-4 py-3 lg:grid lg:grid-cols-2 lg:gap-3 lg:p-4">
                {SAMPLES.map((x) => (
                  <button key={x.id} type="button" role="radio" aria-checked={sample === x.id} onClick={() => { setSample(x.id); remember({ sample: x.id }); }}
                    className={`relative w-28 shrink-0 rounded-xl p-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500 lg:w-auto ${sample === x.id ? 'bg-ink-50 ring-2 ring-ink-600' : 'ring-1 ring-paper-200 hover:bg-paper-50'}`}>
                    <span className="block h-20 overflow-hidden rounded-lg bg-paper-100 ring-1 ring-paper-200 lg:aspect-[1/1.25] lg:h-auto">{thumbs[x.id] && <img src={thumbs[x.id]} alt="" className="w-full" />}</span>
                    <span className="mt-1.5 block px-0.5 text-sm font-semibold leading-tight text-paper-900">{x.name}</span>
                    <span className="mt-0.5 hidden px-0.5 text-xs leading-snug text-paper-600 lg:block">{x.text}</span>
                    {sample === x.id && <span className="absolute right-2.5 top-2.5 grid h-6 w-6 place-items-center rounded-full bg-ink-600 text-white"><Check className="h-4 w-4" aria-hidden="true" /></span>}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-x-5 px-4 pb-1 lg:block lg:pb-4 lg:pt-1">
              {!single && <Tick on={landscape} set={(v) => { setLandscape(v); remember({ landscape: v }); }}>Wide page</Tick>}
              {due > 0 && <Tick on={showBank} set={setShowBank}>Show how to pay</Tick>}
            </div>
          </aside>

          <div ref={box} className="min-h-0 flex-1 overflow-y-auto bg-paper-200 p-3 sm:p-6" aria-busy={drawing}>
            {problem && <p role="alert" className="mx-auto mb-3 max-w-3xl rounded-xl bg-stop-50 px-4 py-3 text-sm text-stop-800">{problem}</p>}
            {!view.pages.length && !problem && <p role="status" className="py-16 text-center text-sm text-paper-700">Preparing the pages…</p>}
            <div className={`mx-auto space-y-4 transition-opacity ${landscape ? 'max-w-4xl' : 'max-w-3xl'} ${drawing ? 'opacity-60' : ''}`}>
              {view.pages.map((p, i) => <img key={p.url} src={p.url} alt={`Page ${i + 1} of ${view.count}`} style={{ aspectRatio: p.ratio }} className="block w-full bg-white shadow-lg" />)}
              {view.count > view.pages.length && <p className="text-center text-sm text-paper-700">Showing {view.pages.length} of {view.count} pages. The PDF and the print have all of them.</p>}
            </div>
          </div>
        </div>

        <footer className="grid shrink-0 grid-cols-2 gap-2 border-t border-paper-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex sm:justify-end sm:px-5">
          <button type="button" onClick={excel} disabled={!!busy} className={`${btnQuiet} h-11`}><FileSpreadsheet className="h-4 w-4" aria-hidden="true" /> {busy === 'excel' ? 'Making…' : 'Excel'}</button>
          {canShare && <button type="button" onClick={share} disabled={!ready} className={`${btnQuiet} h-11`}><Share2 className="h-4 w-4" aria-hidden="true" /> Share</button>}
          <button type="button" onClick={print} disabled={!ready} className={`${btnQuiet} h-11`}><Printer className="h-4 w-4" aria-hidden="true" /> {busy === 'print' ? 'Opening…' : 'Print'}</button>
          <button type="button" onClick={download} disabled={!ready} className={`${btnPrimary} h-11 ${canShare ? '' : 'col-span-2'}`}><Download className="h-4 w-4" aria-hidden="true" /> Download PDF</button>
        </footer>
      </div>
    </div>, document.body);
}
