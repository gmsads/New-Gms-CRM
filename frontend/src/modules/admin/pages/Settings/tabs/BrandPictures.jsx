import { useRef, useState } from 'react';
import { AlertCircle, ImageUp, RefreshCw, Trash2, Undo2, Upload } from 'lucide-react';
import { DOC_IMAGES, uploadOptions } from '../../../../../components/quotationDoc/docImages';
import { IMAGE_ACCEPT, prepareImage } from '../../brandingImage';

const CARDS = [
  { field: 'logoUrl', name: 'Logo', where: 'Top of quotations and invoices.', tip: 'A PNG without a background looks best.', gone: 'No logo of your own. The built-in GMS logo is used.', always: 'The CRM menu, client ledger and letters always show the logo.' },
  { field: 'authorizedSignatureUrl', name: 'Signature', where: 'Above "Authorised signatory". A little smaller when there is a stamp.', tip: 'Sign on plain white paper with a dark pen and take a clear photo.', gone: 'No signature yet.' },
  { field: 'sealUrl', name: 'Stamp', where: 'Beside the signature.', tip: 'Stamp on plain white paper and take a clear photo from straight above.', gone: 'No stamp yet.' },
  { field: 'watermarkUrl', name: 'Watermark', where: 'Very light, in the middle of the page, behind the text.', tip: 'Your logo works well here.', gone: 'No watermark yet.' },
];

const CHECKER = { backgroundColor: '#fff', backgroundImage: 'repeating-conic-gradient(#f1f3f8 0% 25%, #fff 0% 50%)', backgroundSize: '16px 16px' };
const cm = (px) => (px * 2.54 / 96).toFixed(1).replace('.0', '');
const btn = 'h-11 px-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500 focus-visible:ring-offset-1 disabled:opacity-60';

function PictureCard({ card, value, off, changed, onChange, onUse, onUndo }) {
  const { field, name, where, tip, gone, always } = card;
  const { place, save, paper } = DOC_IMAGES[field];
  const input = useRef(null);
  const [file, setFile] = useState(null); // kept so the paper choice can be changed without choosing the photo again
  const [clear, setClear] = useState(Boolean(paper));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const shown = field === 'watermarkUrl' ? 0.38 : 1; // the watermark's place is too big to show at full size

  const work = async (f, clean) => {
    setBusy(true);
    setNote(null);
    try {
      const done = await prepareImage(f, uploadOptions(field, clean));
      setFile(f);
      setClear(clean);
      onChange(done.url);
      if (done.small) setNote({ text: `Your picture is small (${done.width} × ${done.height}), so it may print blurred. Use ${save[0]} × ${save[1]} or bigger if you have it.` });
      else if (clean && done.paperLeft) setNote({ text: 'The paper is too dark to clear. Take the photo in better light.' });
    } catch (err) {
      setNote({ bad: true, text: err.message });
    } finally {
      setBusy(false);
    }
  };
  const drop = () => { setFile(null); setNote(null); setClear(Boolean(paper)); };

  return (
    <section aria-label={name} className="rounded-2xl border border-paper-200 bg-white overflow-hidden flex flex-col min-w-0">
      <div className="px-4 pt-4 pb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-base font-semibold text-ink-950">{name}</h4>
          <p className="text-[13px] text-paper-600 leading-snug">{where}</p>
        </div>
        {changed && <span className="shrink-0 text-xs font-semibold text-gold-800 bg-gold-50 px-2 py-1 rounded-lg">Not saved yet</span>}
      </div>

      <div className="h-48 flex items-center justify-center border-y border-paper-100 px-3" style={CHECKER}>
        <div className="flex items-center justify-center outline-dashed outline-1 outline-paper-400 max-w-full" style={{ width: place[0] * shown, height: place[1] * shown }}>
          {busy ? <RefreshCw className="h-6 w-6 text-paper-500 animate-spin" aria-label="Preparing the picture" />
            : value ? <img src={value} alt={`${name} as it prints`} className={`max-w-full max-h-full object-contain ${off ? 'opacity-30' : ''}`} />
              : <ImageUp className="h-6 w-6 text-paper-400" aria-hidden="true" />}
        </div>
      </div>

      <div className="p-4 space-y-3 flex-1 flex flex-col">
        <dl className="grid grid-cols-2 gap-3 text-[13px]">
          <div><dt className="text-paper-600">Best size to upload</dt><dd className="font-semibold text-ink-950">{save[0]} × {save[1]} pixels</dd></div>
          <div><dt className="text-paper-600">Space on the page</dt><dd className="font-semibold text-ink-950">{cm(place[0])} × {cm(place[1])} cm</dd></div>
        </dl>
        <p className="text-[13px] text-paper-600 leading-snug">{value ? tip : `${gone} ${tip}`}</p>
        {note && (
          <p role={note.bad ? 'alert' : 'status'} className={`flex items-start gap-1.5 rounded-lg px-3 py-2 text-[13px] leading-snug ${note.bad ? 'bg-stop-50 text-stop-700' : 'bg-gold-50 text-gold-800'}`}>
            <AlertCircle className="h-4 w-4 shrink-0 mt-px" aria-hidden="true" />{note.text}
          </p>
        )}
        {paper && file && value && (
          <label className="flex items-center gap-2 text-[13px] text-ink-900 min-h-[28px]">
            <input type="checkbox" checked={clear} disabled={busy} onChange={(e) => work(file, e.target.checked)} className="h-4 w-4 rounded border-paper-300 text-ink-600" />
            Clear the paper behind it
          </label>
        )}

        <div className="mt-auto space-y-3">
          {value && (
            <button type="button" role="switch" aria-checked={!off} onClick={() => onUse(off)} className="w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl bg-paper-50 px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500">
              <span className="text-sm font-semibold text-ink-950">Use on quotations and invoices</span>
              <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${off ? 'bg-paper-300' : 'bg-go-600'}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-[left] ${off ? 'left-0.5' : 'left-[22px]'}`} />
              </span>
            </button>
          )}
          {value && always && <p className="text-xs text-paper-600">{always}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => input.current?.click()} aria-label={`${value ? 'Replace' : 'Upload'} ${name.toLowerCase()}`} className={`${btn} flex-1 bg-ink-950 text-white hover:bg-ink-800`}>
              <Upload className="h-4 w-4" aria-hidden="true" />{busy ? 'Preparing…' : value ? 'Replace' : 'Upload'}
            </button>
            {value && (
              <button type="button" disabled={busy} onClick={() => { drop(); onChange(''); }} aria-label={`Delete ${name.toLowerCase()}`} className={`${btn} border border-stop-200 text-stop-700 hover:bg-stop-50`}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />Delete
              </button>
            )}
            {changed && (
              <button type="button" disabled={busy} onClick={() => { drop(); onUndo(); }} aria-label={`Undo ${name.toLowerCase()} change`} className={`${btn} border border-paper-200 text-ink-900 hover:bg-paper-50`}>
                <Undo2 className="h-4 w-4" aria-hidden="true" />Undo
              </button>
            )}
          </div>
        </div>
        <input ref={input} type="file" accept={IMAGE_ACCEPT} className="hidden" aria-label={`${name} file`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) work(f, clear); }} />
      </div>
    </section>
  );
}

/** Logo, signature, stamp and watermark. `saved` is what the server holds now. */
export default function BrandPictures({ formData, setFormData, saved = {}, onSave, saving }) {
  const isOff = (src, field) => (src.hiddenImages || []).includes(field);
  const setOff = (form, field, off) => [...(form.hiddenImages || []).filter((f) => f !== field), ...(off ? [field] : [])];
  const isChanged = (field) => (formData[field] || '') !== (saved[field] || '') || isOff(formData, field) !== isOff(saved, field);
  const waiting = CARDS.filter((c) => isChanged(c.field)).length;
  return (
    <div>
      <h3 className="text-lg font-semibold text-ink-950">Logo, signature, stamp and watermark</h3>
      <p className="mt-1 mb-4 text-sm text-paper-600 max-w-prose">Upload any size. Empty edges are cut and the picture is fitted to its place without stretching. The dashed box is the space it gets on the page. Press Save settings when you finish.</p>
      <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,290px),1fr))]">
        {CARDS.map((card) => {
          const { field } = card;
          return (
            <PictureCard
              key={field}
              card={card}
              value={formData[field] || ''}
              off={isOff(formData, field)}
              changed={isChanged(field)}
              onChange={(url) => setFormData((f) => ({ ...f, [field]: url, hiddenImages: setOff(f, field, false) }))}
              onUse={(on) => setFormData((f) => ({ ...f, hiddenImages: setOff(f, field, !on) }))}
              onUndo={() => setFormData((f) => ({ ...f, [field]: saved[field] || '', hiddenImages: setOff(f, field, isOff(saved, field)) }))}
            />
          );
        })}
      </div>
      {waiting > 0 && (
        <div className="sticky bottom-24 lg:bottom-0 z-10 mt-4 flex items-center justify-between gap-3 rounded-2xl bg-ink-950 pl-4 pr-2 py-2 text-white shadow-lg">
          <p className="text-sm font-medium">{waiting === 1 ? '1 picture is' : `${waiting} pictures are`} not saved yet</p>
          <button type="button" onClick={onSave} disabled={saving} className={`${btn} shrink-0 bg-white text-ink-950 hover:bg-ink-50`}>{saving ? 'Saving…' : 'Save settings'}</button>
        </div>
      )}
    </div>
  );
}
