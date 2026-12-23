import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import Modal from '../../../../components/ui/Modal';
import { productApi } from '../../../../services/api';
import { downloadProductSample, readProductFile } from '../../../../utils/productExcel';
import { btnPrimary, btnQuiet } from '../../../finance/components/moneyUtils';

const ACTIONS = {
  create: ['New', 'bg-go-50 text-go-700'],
  update: ['Update', 'bg-ink-50 text-ink-700'],
  same: ['No change', 'bg-paper-100 text-paper-600'],
  skip: ['Skip', 'bg-paper-100 text-paper-600'],
  error: ['Fix', 'bg-stop-50 text-stop-700'],
};
const FILTERS = [['all', 'All'], ['create', 'New'], ['update', 'Update'], ['error', 'Need fixing']];
const CHUNK = 50;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Import products: choose file, check every row, then save. onDone runs after anything was saved. */
export default function ImportProductsModal({ onClose, onDone, categories, token }) {
  const input = useRef(null);
  const [file, setFile] = useState(null); // { name, rows, unknown }
  const [options, setOptions] = useState({ mode: 'update', createCategories: true });
  const [check, setCheck] = useState(null);
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(null);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);

  const preview = async (rows, opts) => {
    setBusy('check'); setError('');
    try {
      const res = await productApi.importRows({ rows, ...opts, dryRun: true }, token);
      setCheck(res.data);
      setFilter(res.data.summary.error ? 'error' : 'all');
    } catch (e) { setCheck(null); setError(e.message || 'The sheet could not be checked.'); } finally { setBusy(''); }
  };
  const take = async (picked) => {
    if (!picked || busy) return;
    setError(''); setBusy('check'); setCheck(null); setFile(null);
    try {
      const read = await readProductFile(picked);
      setFile({ name: picked.name, ...read });
      await preview(read.rows, options);
    } catch (e) { setError(e.message); setBusy(''); }
  };
  const change = (patch) => { const next = { ...options, ...patch }; setOptions(next); preview(file.rows, next); };

  const save = async () => {
    // Only rows that passed the check are sent, in small groups so a long sheet can't time out.
    const good = file.rows.filter((_, i) => ['create', 'update'].includes(check.results[i].action));
    const total = { create: 0, update: 0, failed: [], unsent: 0 };
    setBusy('save'); setProgress(0); setError('');
    for (let i = 0; i < good.length; i += CHUNK) {
      try {
        const { data } = await productApi.importRows({ rows: good.slice(i, i + CHUNK), ...options }, token);
        total.create += data.summary.create;
        total.update += data.summary.update;
        total.failed.push(...data.results.filter((r) => r.action === 'error'));
      } catch (e) {
        total.unsent = good.length - i;
        total.reason = e.message;
        break;
      }
      setProgress(Math.min(100, Math.round(((i + CHUNK) / good.length) * 100)));
    }
    setBusy(''); setDone(total);
    onDone();
  };

  const s = check?.summary;
  const ready = s ? s.create + s.update : 0;
  const shown = check ? check.results.filter((r) => filter === 'all' || r.action === filter) : [];
  const close = () => { if (busy !== 'save') onClose(); };

  return (
    <Modal open onClose={close} title="Import products" size="lg">
      {done ? (
        <div className="space-y-4">
          <div className={`flex items-start gap-3 rounded-2xl p-4 ${done.unsent || done.failed.length ? 'bg-gold-50 text-gold-900' : 'bg-go-50 text-go-800'}`}>
            {done.unsent || done.failed.length ? <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />}
            <div className="text-sm">
              <p className="font-semibold">{plural(done.create, 'product')} added, {done.update} updated.</p>
              {done.unsent > 0 && <p className="mt-1">The import stopped: {done.reason} The last {plural(done.unsent, 'product')} may not be saved. Import the same file again; products already saved will show as “No change”.</p>}
            </div>
          </div>
          {done.failed.length > 0 && <ul className="space-y-1 text-sm text-stop-700">{done.failed.map((r) => <li key={r.row}>Row {r.row}, {r.name}: {r.errors.join('. ')}</li>)}</ul>}
          <div className="flex justify-end"><button type="button" onClick={onClose} className={btnPrimary}>Done</button></div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink-50 px-4 py-3">
            <p className="text-sm text-ink-900">Start from the sample sheet. It has the right headings, examples and your categories.</p>
            <button type="button" onClick={() => downloadProductSample(categories).catch(() => setError('The sample sheet could not be made. Try again.'))} className={btnQuiet}><Download className="h-4 w-4" />Sample sheet</button>
          </div>

          <button type="button" disabled={Boolean(busy)} onClick={() => input.current.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
            className={`flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-dashed text-left transition-colors hover:border-ink-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500 ${file ? 'p-4' : 'p-10'} ${over ? 'border-ink-500 bg-ink-50' : 'border-paper-200'}`}>
            <FileSpreadsheet className="h-7 w-7 shrink-0 text-ink-600" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-ink-950">{file ? file.name : 'Drop your Excel file here, or click to choose'}</span>
              <span className="block text-xs text-paper-500">{file ? `${plural(file.rows.length, 'row')}. Click to choose another file` : '.xlsx, .xls or .csv, up to 2,000 products'}</span>
            </span>
          </button>
          <input ref={input} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { take(e.target.files[0]); e.target.value = ''; }} />

          {error && <p role="alert" className="rounded-2xl bg-stop-50 px-4 py-3 text-sm text-stop-700">{error}</p>}
          {busy === 'check' && <p role="status" className="text-sm text-paper-500">Checking the sheet…</p>}

          {check && (
            <>
              <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
                <label className="flex items-center gap-2 text-paper-700">If a product already exists
                  <select value={options.mode} disabled={Boolean(busy)} onChange={(e) => change({ mode: e.target.value })} className="rounded-lg border border-paper-200 bg-white px-2 py-1.5 text-sm">
                    <option value="update">Update it</option><option value="skip">Skip it</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 text-paper-700">
                  <input type="checkbox" checked={options.createCategories} disabled={Boolean(busy)} onChange={(e) => change({ createCategories: e.target.checked })} className="h-4 w-4 accent-ink-600" />
                  Add missing categories
                </label>
              </div>
              {check.newCategories.length > 0 && <p className="rounded-xl bg-gold-50 px-4 py-2.5 text-sm text-gold-900">New categories to be added: <strong>{check.newCategories.join(', ')}</strong>. Check the spelling.</p>}
              {file.unknown.length > 0 && <p className="rounded-xl bg-gold-50 px-4 py-2.5 text-sm text-gold-900">These columns are not used: {file.unknown.join(', ')}.</p>}

              <div className="overflow-hidden rounded-2xl ring-1 ring-paper-200">
                <div className="flex flex-wrap gap-1 border-b border-paper-100 p-2" role="group" aria-label="Show rows">
                  {FILTERS.map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${filter === key ? 'bg-ink-600 text-white' : 'text-paper-600 hover:bg-paper-50'}`}>
                      {label} {key === 'all' ? s.total : s[key]}
                    </button>
                  ))}
                </div>
                <div className="max-h-72 overflow-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="sticky top-0 bg-paper-50"><tr className="text-left text-xs text-paper-500">
                      <th className="px-4 py-2 font-medium">Row</th><th className="px-3 py-2 font-medium">Product</th><th className="px-3 py-2 font-medium">Pricing</th><th className="px-3 py-2 font-medium">Result</th>
                    </tr></thead>
                    <tbody className="divide-y divide-paper-100">
                      {shown.slice(0, 300).map((r) => (
                        <tr key={r.row} className="align-top">
                          <td className="px-4 py-2.5 tabular-nums text-paper-500">{r.row}</td>
                          <td className="px-3 py-2.5"><div className="font-semibold text-ink-950">{r.name || 'No name'}</div><div className="text-xs text-paper-500">{r.category}</div></td>
                          <td className="px-3 py-2.5 text-paper-600">{r.price}</td>
                          <td className="px-3 py-2.5">
                            <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${ACTIONS[r.action][1]}`}>{ACTIONS[r.action][0]}</span>
                            {r.errors.map((e) => <p key={e} className="mt-1 text-xs text-stop-700">{e}</p>)}
                            {r.action === 'update' && <p className="mt-1 text-xs text-paper-500">Changes {r.changes.join(', ')}</p>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {shown.length === 0 && <p className="p-5 text-sm text-paper-500">No rows here.</p>}
                  {shown.length > 300 && <p className="p-3 text-xs text-paper-500">Showing the first 300 of {shown.length} rows.</p>}
                </div>
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3">
            {s?.error > 0 && <p className="mr-auto text-sm text-stop-700">{plural(s.error, 'row')} with mistakes will be left out.</p>}
            <button type="button" onClick={close} disabled={busy === 'save'} className={btnQuiet}>Cancel</button>
            <button type="button" onClick={save} disabled={!ready || Boolean(busy)} className={btnPrimary}>
              <Upload className="h-4 w-4" />{busy === 'save' ? `Importing ${progress}%` : ready ? `Import ${plural(ready, 'product')}` : 'Import'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
