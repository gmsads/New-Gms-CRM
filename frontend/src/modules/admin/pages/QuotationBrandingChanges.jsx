import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2, Landmark, ListChecks, Palette, ImageUp, Check, Eye, Plus, Trash2,
  RefreshCw, AlertCircle, CheckCircle2, ArrowUp, ArrowDown, FileUp, FileText,
} from 'lucide-react';
import { quotationApi } from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { useCompanyProfile } from '../../../context/CompanyProfileContext';
import { QuotationDocument, ScaledSheet } from '../../../components/quotationDoc/QuotationDocument';
import { ViewQuotationModal } from '../../../components/common/DocumentPreviews';
import {
  ACCENTS, DEFAULT_ACCENT, DOC_STYLES, GSTIN_RE, IFSC_RE, PAN_RE, SAMPLE_QUOTATION,
  brandFrom, isHexColor, quoteFrom, stateFromGstin,
} from '../../../components/quotationDoc/quoteDocUtils';
import { uploadOptions } from '../../../components/quotationDoc/docImages';
import { prepareImage } from './brandingImage';
import { importLetterhead, LETTERHEAD_ACCEPT } from './letterheadImport';

const inputCls = 'w-full h-11 rounded-xl border border-paper-200 bg-white px-3.5 text-sm text-ink-950 placeholder:text-paper-400 outline-none transition focus:border-ink-500 focus:ring-4 focus:ring-ink-100 aria-[invalid=true]:border-stop-400 aria-[invalid=true]:focus:ring-stop-100';

const EMPTY_BANK = { accountName: '', accountNumber: '', bankName: '', ifscCode: '', branch: '' };
const EMPTY_LETTERHEAD = { enabled: false, imageUrl: '', fileName: '', fileType: '', pages: 0, topMm: 40, bottomMm: 25 };
const FILE_LABEL = { pdf: 'PDF', docx: 'Word', image: 'Image' };

const pickForm = (src = {}) => ({
  companyName: src.companyName || '',
  tagline: src.tagline || '',
  address: src.address || '',
  contactPhone: src.contactPhone || src.mobile || '',
  contactEmail: src.contactEmail || src.email || '',
  website: src.website || '',
  gstin: (src.gstin || src.gstNumber || '').toUpperCase(),
  panNumber: (src.panNumber || '').toUpperCase(),
  regNumber: src.regNumber || src.cin || '',
  logoUrl: src.logoUrl || '',
  authorizedSignatureUrl: src.authorizedSignatureUrl || src.signatureUrl || '',
  bankDetails: { ...EMPTY_BANK, ...(src.bankDetails || {}) },
  qrCode: { enabled: src.qrCode?.enabled !== false, upiId: src.qrCode?.upiId || '', imageUrl: src.qrCode?.imageUrl || '' },
  termsAndConditions: src.termsAndConditions?.length ? [...src.termsAndConditions] : [''],
  footerNotes: src.footerNotes || src.footerText || '',
  defaultValidityDays: Number(src.defaultValidityDays) || 15,
  docStyle: DOC_STYLES.some((s) => s.id === src.docStyle) ? src.docStyle : 'classic',
  accentColor: isHexColor(src.accentColor) ? src.accentColor : DEFAULT_ACCENT,
  letterhead: { ...EMPTY_LETTERHEAD, ...(src.letterhead || {}) },
});

const validate = (f) => {
  const e = {};
  if (!f.companyName.trim()) e.companyName = 'Company name is required.';
  if (f.gstin && !GSTIN_RE.test(f.gstin)) e.gstin = 'GSTIN should be 15 characters, like 36ABCDE1234F1Z5.';
  if (f.panNumber && !PAN_RE.test(f.panNumber)) e.panNumber = 'PAN should look like ABCDE1234F.';
  if (f.gstin && f.panNumber && GSTIN_RE.test(f.gstin) && f.gstin.slice(2, 12) !== f.panNumber) e.panNumber = 'PAN does not match the PAN inside your GSTIN.';
  const ifsc = (f.bankDetails.ifscCode || '').toUpperCase();
  if (ifsc && !IFSC_RE.test(ifsc)) e.ifscCode = 'IFSC should be 11 characters, like HDFC0001234.';
  if (f.bankDetails.accountNumber && !/^\d{9,18}$/.test(f.bankDetails.accountNumber.replace(/\s/g, ''))) e.accountNumber = 'Account number should be 9 to 18 digits.';
  if (f.contactEmail && !/^\S+@\S+\.\S+$/.test(f.contactEmail)) e.contactEmail = 'Enter a valid email.';
  if (f.qrCode.enabled && f.qrCode.upiId && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(f.qrCode.upiId)) e.upiId = 'UPI ID should look like name@bank.';
  if (!(f.defaultValidityDays >= 1 && f.defaultValidityDays <= 365)) e.defaultValidityDays = 'Between 1 and 365 days.';
  return e;
};

function Section({ icon: Icon, title, hint, children }) {
  return (
    <section className="bg-white rounded-2xl border border-paper-200 p-5 sm:p-6">
      <div className="flex items-start gap-3 mb-5">
        <div className="h-9 w-9 rounded-xl bg-ink-50 text-ink-700 flex items-center justify-center shrink-0">
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-[15px] font-semibold text-ink-950">{title}</h2>
          {hint && <p className="text-[13px] text-paper-500 mt-0.5">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({ label, hint, error, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[13px] font-medium text-paper-700 mb-1.5">{label}</span>
      {children}
      {error ? (
        <span className="mt-1.5 flex items-center gap-1 text-xs text-stop-600"><AlertCircle className="h-3.5 w-3.5" />{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-xs text-paper-500">{hint}</span>
      ) : null}
    </label>
  );
}

function StyleThumb({ id, accent }) {
  const band = id === 'band';
  const minimal = id === 'minimal';
  return (
    <div className="h-[86px] w-full rounded-lg bg-white border border-paper-200 overflow-hidden p-2 flex flex-col gap-1.5">
      <div className={`flex items-center justify-between rounded ${band ? 'px-1.5 py-1.5 -mx-2 -mt-2' : ''}`} style={band ? { background: accent } : undefined}>
        <div className="flex items-center gap-1">
          <div className="h-3 w-3 rounded-sm" style={{ background: band ? '#fff' : '#cbd0dd' }} />
          <div className="h-1.5 w-8 rounded" style={{ background: band ? 'rgba(255,255,255,.8)' : '#373d52' }} />
        </div>
        <div className="h-1.5 w-7 rounded" style={{ background: band ? '#fff' : minimal ? '#171b2b' : accent }} />
      </div>
      {!band && <div className="h-[2px] rounded" style={{ background: minimal ? '#171b2b' : accent }} />}
      <div className="space-y-1 mt-0.5">
        {[1, 2, 3].map((i) => <div key={i} className="h-1 rounded bg-paper-200" style={{ width: `${90 - i * 12}%` }} />)}
      </div>
      <div className="mt-auto ml-auto h-2.5 w-12 rounded-sm" style={minimal ? { borderTop: '1px solid #171b2b', borderBottom: '1px solid #171b2b' } : { background: accent }} />
    </div>
  );
}

const CHECKER = {
  backgroundColor: '#fff',
  backgroundImage: 'linear-gradient(45deg,#f1f3f7 25%,transparent 25%),linear-gradient(-45deg,#f1f3f7 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#f1f3f7 75%),linear-gradient(-45deg,transparent 75%,#f1f3f7 75%)',
  backgroundSize: '14px 14px',
  backgroundPosition: '0 0,0 7px,7px -7px,-7px 0',
};

// Sizes itself to the column it sits in, so it never spills out of the card.
const AUTO_GRID = 'grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))]';

function ImageField({ label, hint, emptyText, value, onPick, onRemove, busy, error, children }) {
  const inputRef = useRef(null);
  const open = () => inputRef.current?.click();
  return (
    <div className="rounded-xl border border-paper-200 bg-white overflow-hidden flex flex-col min-w-0">
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-paper-100">
        <p className="text-[13px] font-semibold text-ink-950 truncate">{label}</p>
        {value && <span className="text-[11px] font-semibold text-go-700 bg-go-50 px-2 py-0.5 rounded-full shrink-0">Added</span>}
      </div>
      <button
        type="button"
        onClick={open}
        disabled={busy}
        aria-label={value ? `Replace ${label}` : `Upload ${label}`}
        className="group h-32 flex items-center justify-center px-4 transition hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink-500"
        style={CHECKER}
      >
        {busy ? (
          <RefreshCw className="h-6 w-6 text-paper-400 animate-spin" aria-hidden="true" />
        ) : value ? (
          <img src={value} alt="" className="max-h-20 max-w-[85%] object-contain" />
        ) : (
          <span className="flex flex-col items-center gap-1.5 text-paper-500 group-hover:text-ink-700">
            <ImageUp className="h-6 w-6" aria-hidden="true" />
            <span className="text-[12.5px] font-medium">{emptyText}</span>
          </span>
        )}
      </button>
      <div className="px-4 py-3 border-t border-paper-100 space-y-2.5">
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={open} className="flex-1 h-9 px-3 rounded-lg bg-ink-950 text-white text-[13px] font-semibold hover:bg-ink-800 disabled:opacity-60">
            {busy ? 'Preparing…' : value ? 'Replace' : 'Upload'}
          </button>
          {value && (
            <button type="button" onClick={onRemove} className="h-9 px-3 rounded-lg bg-white border border-paper-200 text-[13px] font-medium text-paper-700 hover:bg-paper-50">Remove</button>
          )}
        </div>
        {error ? (
          <p className="flex items-start gap-1 text-xs text-stop-600"><AlertCircle className="h-3.5 w-3.5 shrink-0 mt-px" />{error}</p>
        ) : (
          <p className="text-xs text-paper-500 leading-snug">{hint}</p>
        )}
        {children}
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f); }}
        />
      </div>
    </div>
  );
}
function Choice({ on, title, text, onClick }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`text-left rounded-xl border-2 p-3.5 transition ${on ? 'border-ink-600 bg-ink-50' : 'border-paper-200 hover:border-paper-300'}`}
    >
      <p className="text-[13px] font-semibold text-ink-950 flex items-center gap-1.5">{on && <Check className="h-3.5 w-3.5 text-ink-600" />}{title}</p>
      <p className="text-[12px] text-paper-500 mt-0.5 leading-snug">{text}</p>
    </button>
  );
}

function LetterheadSection({ value, accent, onChange }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const has = Boolean(value.imageUrl);

  const pick = async (file) => {
    setBusy(true);
    setError('');
    try {
      const lh = await importLetterhead(file);
      onChange({ ...value, ...lh });
    } catch (err) {
      setError(err.message || 'Could not read this file.');
    } finally {
      setBusy(false);
    }
  };

  const choose = (enabled) => {
    if (enabled && !has) inputRef.current?.click();
    else onChange({ ...value, enabled });
  };


  return (
    <Section icon={FileUp} title="Letterhead" hint="Already have a letterhead in Word or PDF? Upload it and every quotation prints on it.">
      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))]" role="radiogroup" aria-label="Page background">
        <Choice on={!value.enabled} title="Use the design above" text="Logo and company details from this page." onClick={() => choose(false)} />
        <Choice on={value.enabled} title="Use my letterhead" text="Your PDF, Word or image file as the page." onClick={() => choose(true)} />
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={LETTERHEAD_ACCEPT}
        className="sr-only"
        aria-label="Upload letterhead"
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) pick(file); }}
      />

      {error && (
        <p className="mt-3 rounded-lg bg-stop-50 text-stop-700 text-[13px] px-3 py-2 flex items-start gap-1.5" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />{error}
        </p>
      )}

      {busy && <p className="mt-4 text-[13px] text-paper-600 flex items-center gap-2"><RefreshCw className="h-4 w-4 animate-spin" /> Reading your letterhead…</p>}

      {!busy && !has && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="mt-4 w-full rounded-xl border border-dashed border-paper-300 bg-paper-50 hover:bg-paper-100 px-4 py-6 flex flex-col items-center gap-1.5 text-center"
        >
          <FileUp className="h-6 w-6 text-paper-500" aria-hidden="true" />
          <span className="text-[13px] font-semibold text-ink-950">Upload letterhead</span>
          <span className="text-xs text-paper-500">PDF, Word (.docx), PNG or JPG · up to 15 MB · first page is used</span>
        </button>
      )}

      {!busy && has && (
        <div className="mt-4 flex flex-wrap gap-5 items-start">
          <div className="relative shrink-0 w-[150px] aspect-[210/297] rounded-md overflow-hidden border border-paper-200 bg-white shadow-sm">
            <img src={value.imageUrl} alt="Letterhead first page" className="absolute inset-0 h-full w-full" />
            <div className="absolute inset-x-0 top-0" style={{ height: `${(value.topMm / 297) * 100}%`, background: `${accent}22`, borderBottom: `1.5px dashed ${accent}` }} />
            <div className="absolute inset-x-0 bottom-0" style={{ height: `${(value.bottomMm / 297) * 100}%`, background: `${accent}22`, borderTop: `1.5px dashed ${accent}` }} />
          </div>
          <div className="flex-1 min-w-[220px] space-y-4">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-paper-500 shrink-0" aria-hidden="true" />
              <p className="text-[13px] font-medium text-ink-950 truncate">{value.fileName || 'Letterhead'}</p>
              {value.fileType && <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-paper-100 text-paper-600 shrink-0">{FILE_LABEL[value.fileType] || value.fileType}</span>}
            </div>
            {value.pages > 1 && <p className="text-xs text-paper-500">Your file has {value.pages} pages. The first page is used.</p>}
            {[['topMm', 'Space for the header', 150], ['bottomMm', 'Space for the footer', 120]].map(([key, label, max]) => (
              <label key={key} className="block">
                <span className="flex justify-between text-[13px] font-medium text-paper-700 mb-1">
                  {label}<span className="tabular-nums text-ink-950">{value[key]} mm</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={max}
                  value={value[key]}
                  onChange={(e) => onChange({ ...value, [key]: Number(e.target.value) })}
                  className="w-full accent-ink-600"
                />
              </label>
            ))}
            <p className="text-xs text-paper-500">Measured from your file. The shaded parts stay clear; move the sliders if text touches the letterhead.</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => inputRef.current?.click()} className="h-9 px-3.5 rounded-lg bg-ink-950 text-white text-[13px] font-semibold hover:bg-ink-800">Replace file</button>
              <button type="button" onClick={() => onChange({ ...EMPTY_LETTERHEAD })} className="h-9 px-3 rounded-lg bg-white border border-paper-200 text-[13px] font-medium text-paper-700 hover:bg-paper-50">Remove</button>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}

const QuotationBrandingChanges = () => {
  const { user } = useAuth();
  const { profile, updateProfile } = useCompanyProfile();
  const profileRef = useRef(profile);
  const [form, setForm] = useState(() => pickForm(profile));
  const [savedJson, setSavedJson] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [toast, setToast] = useState('');
  const [imgBusy, setImgBusy] = useState('');
  const [imgError, setImgError] = useState({});
  const [cleanSignature, setCleanSignature] = useState(true);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    if (!user?.token) return undefined;
    let live = true;
    quotationApi.getTemplate(user.token)
      .then((res) => {
        if (!live) return;
        const p = profileRef.current || {};
        const d = res?.data || {};
        const next = pickForm({ ...p, ...d, bankDetails: { ...p.bankDetails, ...d.bankDetails }, qrCode: { ...p.qrCode, ...d.qrCode } });
        setForm(next);
        setSavedJson(JSON.stringify(next));
      })
      .catch((err) => { if (live) setLoadError(err.message || 'Could not load the saved design.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [user?.token]);

  const dirty = savedJson !== null && JSON.stringify(form) !== savedJson;

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  const setBank = (key, value) => {
    setForm((f) => ({ ...f, bankDetails: { ...f.bankDetails, [key]: value } }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  const setTerm = (i, value) => setForm((f) => ({ ...f, termsAndConditions: f.termsAndConditions.map((t, j) => (j === i ? value : t)) }));
  const moveTerm = (i, dir) => setForm((f) => {
    const list = [...f.termsAndConditions];
    const j = i + dir;
    if (j < 0 || j >= list.length) return f;
    [list[i], list[j]] = [list[j], list[i]];
    return { ...f, termsAndConditions: list };
  });

  const pickImage = async (field, file) => {
    setImgBusy(field);
    setImgError((e) => ({ ...e, [field]: '' }));
    try {
      const opts = field === 'logoUrl'
        ? uploadOptions(field)
        : field === 'qrImage'
          ? { maxWidth: 600, maxHeight: 600 }
          : uploadOptions(field, cleanSignature);
      const { url } = await prepareImage(file, opts);
      if (field === 'qrImage') setForm((f) => ({ ...f, qrCode: { ...f.qrCode, imageUrl: url } }));
      else set(field, url);
    } catch (err) {
      setImgError((e) => ({ ...e, [field]: err.message }));
    } finally {
      setImgBusy('');
    }
  };

  const save = async () => {
    const tidy = {
      ...form,
      gstin: form.gstin.trim().toUpperCase(),
      gstNumber: form.gstin.trim().toUpperCase(),
      panNumber: form.panNumber.trim().toUpperCase(),
      email: form.contactEmail.trim(),
      mobile: form.contactPhone.trim(),
      bankDetails: { ...form.bankDetails, ifscCode: form.bankDetails.ifscCode.trim().toUpperCase(), accountNumber: form.bankDetails.accountNumber.replace(/\s/g, '') },
      termsAndConditions: form.termsAndConditions.map((t) => t.trim()).filter(Boolean),
    };
    const found = validate(tidy);
    setErrors(found);
    if (Object.values(found).some(Boolean)) {
      setSaveError('Fix the highlighted fields, then save.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await updateProfile(tidy, user?.token);
      const next = pickForm(tidy);
      setForm(next);
      setSavedJson(JSON.stringify(next));
      setToast('Saved. New quotations will use this design.');
      setTimeout(() => setToast(''), 3500);
    } catch (err) {
      setSaveError(err.message || 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const brand = useMemo(
    () => brandFrom({ sealUrl: profile?.sealUrl, watermarkUrl: profile?.watermarkUrl, hiddenImages: profile?.hiddenImages }, form),
    [form, profile?.sealUrl, profile?.watermarkUrl, profile?.hiddenImages],
  );
  const sampleQuote = useMemo(() => quoteFrom(SAMPLE_QUOTATION, brand), [brand]);
  const gstState = GSTIN_RE.test(form.gstin) ? stateFromGstin(form.gstin) : '';

  if (loading) {
    return (
      <div className="flex justify-center items-center h-[60vh]">
        <RefreshCw className="h-7 w-7 text-ink-600 animate-spin" aria-label="Loading" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1500px] mx-auto pb-28 xl:pb-8">
      {toast && (
        <div role="status" className="fixed top-20 right-4 sm:right-8 z-[80] bg-ink-950 text-white px-4 py-3 rounded-xl text-sm font-medium shadow-xl flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-go-300" /> {toast}
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-ink-950 tracking-tight">Quotation design</h1>
          <p className="text-sm text-paper-500 mt-1">Logo, signature, company, bank and terms. Every quotation and PDF uses these.</p>
        </div>
        <div className="hidden xl:flex items-center gap-3">
          <span className={`text-[13px] ${dirty ? 'text-gold-700 font-medium' : 'text-paper-500'}`}>{dirty ? 'Unsaved changes' : 'All changes saved'}</span>
          <button type="button" onClick={save} disabled={saving || !dirty} className="h-11 px-5 rounded-xl bg-ink-950 text-white text-sm font-semibold hover:bg-ink-800 disabled:opacity-50">
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
        <button type="button" onClick={() => setShowPreview(true)} className="xl:hidden h-10 px-4 rounded-xl border border-paper-200 bg-white text-sm font-semibold text-ink-900 flex items-center gap-2">
          <Eye className="h-4 w-4" /> Preview
        </button>
      </div>

      {loadError && (
        <div className="mb-5 rounded-xl bg-stop-50 text-stop-700 text-sm px-4 py-3 flex items-center gap-2"><AlertCircle className="h-4 w-4" /> {loadError} Showing the last known design.</div>
      )}
      {saveError && (
        <div className="mb-5 rounded-xl bg-stop-50 text-stop-700 text-sm px-4 py-3 flex items-center gap-2" role="alert"><AlertCircle className="h-4 w-4" /> {saveError}</div>
      )}

      <div className="grid xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.82fr)] gap-6 items-start">
        <div className="space-y-5 min-w-0">
          <Section icon={Palette} title="Design" hint="Pick a layout and a colour that matches your logo.">
            <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Layout">
              {DOC_STYLES.map((s) => {
                const on = form.docStyle === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => set('docStyle', s.id)}
                    className={`text-left rounded-xl p-2 border-2 transition ${on ? 'border-ink-600 bg-ink-50' : 'border-paper-200 hover:border-paper-300'}`}
                  >
                    <StyleThumb id={s.id} accent={form.accentColor} />
                    <p className="mt-2 text-[13px] font-semibold text-ink-950 flex items-center gap-1">{on && <Check className="h-3.5 w-3.5 text-ink-600" />}{s.name}</p>
                    <p className="text-[11.5px] text-paper-500 leading-snug hidden sm:block">{s.hint}</p>
                  </button>
                );
              })}
            </div>
            <p className="text-[13px] font-medium text-paper-700 mt-5 mb-2">Colour</p>
            <div className="flex flex-wrap items-center gap-2.5" role="radiogroup" aria-label="Colour">
              {ACCENTS.map((a) => {
                const on = form.accentColor.toLowerCase() === a.hex;
                return (
                  <button
                    key={a.hex}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={a.name}
                    title={a.name}
                    onClick={() => set('accentColor', a.hex)}
                    className={`h-9 w-9 rounded-full flex items-center justify-center ring-offset-2 transition ${on ? 'ring-2 ring-ink-950' : 'hover:scale-105'}`}
                    style={{ background: a.hex }}
                  >
                    {on && <Check className="h-4 w-4 text-white" />}
                  </button>
                );
              })}
              <label className="flex items-center gap-2 h-9 pl-1 pr-3 rounded-full border border-paper-200 text-[13px] text-paper-700 cursor-pointer">
                <input type="color" value={form.accentColor} onChange={(e) => set('accentColor', e.target.value)} className="h-7 w-7 rounded-full border-0 bg-transparent cursor-pointer" aria-label="Custom colour" />
                Custom
              </label>
            </div>
          </Section>

          <LetterheadSection value={form.letterhead} accent={form.accentColor} onChange={(v) => set('letterhead', v)} />

          <Section icon={ImageUp} title="Logo and signature" hint="Both appear on every quotation. Add the stamp and watermark, or switch any of them off, in Organization settings.">
            <div className={AUTO_GRID}>
              <ImageField
                label="Company logo"
                emptyText="Add your logo"
                value={form.logoUrl}
                busy={imgBusy === 'logoUrl'}
                error={imgError.logoUrl}
                hint="PNG with a transparent background looks best. Empty edges are trimmed for you."
                onPick={(f) => pickImage('logoUrl', f)}
                onRemove={() => set('logoUrl', '')}
              />
              <ImageField
                label="Authorised signature"
                emptyText="Add a signature"
                value={form.authorizedSignatureUrl}
                busy={imgBusy === 'authorizedSignatureUrl'}
                error={imgError.authorizedSignatureUrl}
                hint="Sign on white paper, take a clear photo, upload it."
                onPick={(f) => pickImage('authorizedSignatureUrl', f)}
                onRemove={() => set('authorizedSignatureUrl', '')}
              >
                <label className="flex items-center gap-2 text-[12.5px] text-paper-700">
                  <input type="checkbox" checked={cleanSignature} onChange={(e) => setCleanSignature(e.target.checked)} className="h-4 w-4 rounded border-paper-300 text-ink-600" />
                  Remove the white paper background
                </label>
              </ImageField>
            </div>
          </Section>

          <Section icon={Building2} title="Company details" hint="Printed at the top of the quotation.">
            <div className={AUTO_GRID}>
              <Field label="Company name" error={errors.companyName}>
                <input className={inputCls} value={form.companyName} aria-invalid={!!errors.companyName} onChange={(e) => set('companyName', e.target.value)} />
              </Field>
              <Field label="Tagline" hint="Optional, e.g. Signage · Printing · Branding">
                <input className={inputCls} value={form.tagline} onChange={(e) => set('tagline', e.target.value)} />
              </Field>
              <Field label="Address" className="col-span-full">
                <textarea rows={2} className={`${inputCls} h-auto py-2.5 resize-none`} value={form.address} onChange={(e) => set('address', e.target.value)} />
              </Field>
              <Field label="Phone">
                <input className={inputCls} inputMode="tel" value={form.contactPhone} onChange={(e) => set('contactPhone', e.target.value)} />
              </Field>
              <Field label="Email" error={errors.contactEmail}>
                <input className={inputCls} type="email" value={form.contactEmail} aria-invalid={!!errors.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} />
              </Field>
              <Field label="Website">
                <input className={inputCls} value={form.website} onChange={(e) => set('website', e.target.value)} />
              </Field>
              <Field label="GSTIN" error={errors.gstin} hint={gstState ? `State: ${gstState}. Decides CGST + SGST or IGST.` : 'Decides CGST + SGST or IGST on each quote.'}>
                <input className={`${inputCls} uppercase tracking-wide`} maxLength={15} value={form.gstin} aria-invalid={!!errors.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} />
              </Field>
              <Field label="PAN" error={errors.panNumber}>
                <input className={`${inputCls} uppercase tracking-wide`} maxLength={10} value={form.panNumber} aria-invalid={!!errors.panNumber} onChange={(e) => set('panNumber', e.target.value.toUpperCase())} />
              </Field>
              <Field label="CIN / registration no." hint="Optional">
                <input className={inputCls} value={form.regNumber} onChange={(e) => set('regNumber', e.target.value)} />
              </Field>
            </div>
          </Section>

          <Section icon={Landmark} title="Bank and UPI" hint="Shown in the payment box so clients can pay directly.">
            <div className={AUTO_GRID}>
              <Field label="Account name" className="col-span-full">
                <input className={inputCls} value={form.bankDetails.accountName} onChange={(e) => setBank('accountName', e.target.value)} />
              </Field>
              <Field label="Account number" error={errors.accountNumber}>
                <input className={inputCls} inputMode="numeric" value={form.bankDetails.accountNumber} aria-invalid={!!errors.accountNumber} onChange={(e) => setBank('accountNumber', e.target.value)} />
              </Field>
              <Field label="IFSC" error={errors.ifscCode}>
                <input className={`${inputCls} uppercase tracking-wide`} maxLength={11} value={form.bankDetails.ifscCode} aria-invalid={!!errors.ifscCode} onChange={(e) => setBank('ifscCode', e.target.value.toUpperCase())} />
              </Field>
              <Field label="Bank name">
                <input className={inputCls} value={form.bankDetails.bankName} onChange={(e) => setBank('bankName', e.target.value)} />
              </Field>
              <Field label="Branch">
                <input className={inputCls} value={form.bankDetails.branch} onChange={(e) => setBank('branch', e.target.value)} />
              </Field>
              <Field label="UPI ID" error={errors.upiId} hint="Optional, e.g. company@okaxis">
                <input className={inputCls} value={form.qrCode.upiId} aria-invalid={!!errors.upiId} onChange={(e) => { set('qrCode', { ...form.qrCode, upiId: e.target.value.trim() }); setErrors((x) => ({ ...x, upiId: undefined })); }} />
              </Field>
              <label className="flex items-center gap-2 text-[13px] text-paper-700 self-end h-11">
                <input type="checkbox" checked={form.qrCode.enabled} onChange={(e) => set('qrCode', { ...form.qrCode, enabled: e.target.checked })} className="h-4 w-4 rounded border-paper-300 text-ink-600" />
                Show UPI ID and payment QR on quotations
              </label>
              <ImageField
                label="Payment QR picture"
                emptyText="Upload your QR"
                value={form.qrCode.imageUrl}
                busy={imgBusy === 'qrImage'}
                error={imgError.qrImage}
                hint="Optional. The QR from your bank or UPI app. Without it, a QR is made from the UPI ID."
                onPick={(f) => pickImage('qrImage', f)}
                onRemove={() => set('qrCode', { ...form.qrCode, imageUrl: '' })}
              />
            </div>
          </Section>

          <Section icon={ListChecks} title="Terms, validity and footer" hint="Terms print as a numbered list. Keep each one short.">
            <ol className="space-y-2.5">
              {form.termsAndConditions.map((term, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="h-11 w-6 flex items-center justify-end text-[13px] font-semibold text-paper-400 shrink-0">{i + 1}.</span>
                  <textarea
                    rows={1}
                    value={term}
                    onChange={(e) => setTerm(i, e.target.value)}
                    placeholder="e.g. 50% advance with order, balance before delivery"
                    aria-label={`Term ${i + 1}`}
                    className={`${inputCls} h-auto min-h-11 py-2.5 resize-y`}
                  />
                  <div className="flex shrink-0">
                    <button type="button" onClick={() => moveTerm(i, -1)} disabled={i === 0} aria-label={`Move term ${i + 1} up`} className="h-11 w-8 flex items-center justify-center text-paper-500 hover:text-ink-900 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" onClick={() => moveTerm(i, 1)} disabled={i === form.termsAndConditions.length - 1} aria-label={`Move term ${i + 1} down`} className="h-11 w-8 flex items-center justify-center text-paper-500 hover:text-ink-900 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" onClick={() => set('termsAndConditions', form.termsAndConditions.length > 1 ? form.termsAndConditions.filter((_, j) => j !== i) : [''])} aria-label={`Delete term ${i + 1}`} className="h-11 w-9 flex items-center justify-center text-paper-500 hover:text-stop-600"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => set('termsAndConditions', [...form.termsAndConditions, ''])} className="mt-3 ml-8 h-9 px-3 rounded-lg text-[13px] font-semibold text-ink-700 hover:bg-ink-50 flex items-center gap-1.5">
              <Plus className="h-4 w-4" /> Add a term
            </button>
            <div className="flex flex-wrap gap-4 mt-5 pt-5 border-t border-paper-100 [&>*:first-child]:w-40 [&>*:last-child]:flex-1 [&>*:last-child]:min-w-[200px]">
              <Field label="Valid for (days)" error={errors.defaultValidityDays}>
                <input type="number" min={1} max={365} className={inputCls} value={form.defaultValidityDays} aria-invalid={!!errors.defaultValidityDays} onChange={(e) => set('defaultValidityDays', Number(e.target.value))} />
              </Field>
              <Field label="Footer line" hint="Optional, e.g. Thank you for your business.">
                <input className={inputCls} value={form.footerNotes} onChange={(e) => set('footerNotes', e.target.value)} />
              </Field>
            </div>
          </Section>
        </div>

        <aside className="hidden xl:block sticky top-20" aria-label="Live preview">
          <div className="flex items-center justify-between mb-2.5">
            <p className="text-[13px] font-semibold text-paper-700">Live preview <span className="font-normal text-paper-500">· sample quote, your design</span></p>
            <button type="button" onClick={() => setShowPreview(true)} className="text-[13px] font-semibold text-ink-700 hover:underline">Full size</button>
          </div>
          <div className="rounded-2xl bg-[#e9ecf1] p-4 max-h-[calc(100vh-8rem)] overflow-y-auto">
            <ScaledSheet>
              <QuotationDocument brand={brand} quote={sampleQuote} watermark="SAMPLE" />
            </ScaledSheet>
          </div>
        </aside>
      </div>

      <div className="xl:hidden fixed bottom-[var(--dock,0px)] inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-paper-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-3">
        <span className={`text-[13px] flex-1 ${dirty ? 'text-gold-700 font-medium' : 'text-paper-500'}`}>{dirty ? 'Unsaved changes' : 'All changes saved'}</span>
        <button type="button" onClick={save} disabled={saving || !dirty} className="h-11 px-5 rounded-xl bg-ink-950 text-white text-sm font-semibold disabled:opacity-50">
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>

      {showPreview && (
        <ViewQuotationModal
          quotation={{ ...SAMPLE_QUOTATION, templateSnapshot: form }}
          watermark="SAMPLE"
          onClose={() => setShowPreview(false)}
          onSendWhatsApp={() => {}}
        />
      )}
    </div>
  );
};

export default QuotationBrandingChanges;
