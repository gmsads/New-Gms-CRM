import { useEffect, useState } from 'react';
import { Copy, Check, ExternalLink } from 'lucide-react';
import { clientUpdatesApi } from '../../services/api';

/** In order details: the client's tracking link and whether they agreed to WhatsApp messages. */
export default function ClientLinkCard({ orderId, token }) {
  const [info, setInfo] = useState(null);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    // People who may not see client messages get no card
    clientUpdatesApi.order(orderId, token).then((r) => { if (live) setInfo(r.data); }).catch(() => {});
    return () => { live = false; };
  }, [orderId, token]);
  if (!info) return null;

  const copy = async () => {
    try { await navigator.clipboard.writeText(info.link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError('Could not copy. Open the page and copy its address.'); }
  };
  const setAgreed = async (whatsappOptIn) => {
    setSaving(true); setError('');
    try { await clientUpdatesApi.setPermission(orderId, whatsappOptIn, token); setInfo((i) => ({ ...i, whatsappOptIn })); } catch (e) { setError(e.message); }
    setSaving(false);
  };
  const btn = 'inline-flex h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold ring-1 ring-inset ring-ink-200 text-ink-700 hover:bg-ink-50';

  return (
    <section className="rounded-2xl border border-paper-200 bg-white p-4" aria-label="Client updates">
      <h3 className="text-sm font-bold text-paper-900">Client updates</h3>
      {info.link ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 basis-52 text-xs text-paper-600">Your client can follow this order on a page without login. It shows no prices.</p>
          <button type="button" onClick={copy} className={btn}>{copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{copied ? 'Copied' : 'Copy link'}</button>
          <a href={info.link} target="_blank" rel="noreferrer" className={btn}><ExternalLink className="h-4 w-4" aria-hidden="true" />Open</a>
        </div>
      ) : <p className="mt-2 text-xs text-paper-600">The tracking link is ready once the order is confirmed.</p>}
      <label className="mt-2 flex min-h-[44px] items-center gap-3 text-sm text-paper-900">
        <input type="checkbox" checked={info.whatsappOptIn} disabled={saving} onChange={(e) => setAgreed(e.target.checked)} className="h-5 w-5 shrink-0 accent-ink-700" />
        Client agreed to get WhatsApp updates
      </label>
      {error && <p role="alert" className="mt-2 rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">{error}</p>}
    </section>
  );
}
