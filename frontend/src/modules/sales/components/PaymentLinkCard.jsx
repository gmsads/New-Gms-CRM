import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, IndianRupee, Loader2, MessageCircle } from 'lucide-react';
import { paymentLinkApi } from '../../../services/api';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const STATUS = {
  created: ['Waiting for payment', 'bg-gold-50 text-gold-800'], partially_paid: ['Part paid', 'bg-gold-50 text-gold-800'], paid: ['Paid', 'bg-go-50 text-go-700'],
  expired: ['Ended', 'bg-paper-100 text-paper-600'], cancelled: ['Cancelled', 'bg-paper-100 text-paper-600'], failed: ['Not made', 'bg-stop-50 text-stop-700'], creating: ['Being made', 'bg-paper-100 text-paper-600'],
};
const btn = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold ring-1 ring-inset ring-ink-200 text-ink-700 hover:bg-ink-50 disabled:opacity-50';

/** In order details: ask the client to pay online. Shown only when Razorpay is connected, or was used on this order. */
export default function PaymentLinkCard({ orderId, orderNumber, client, token, onPaid }) {
  const [info, setInfo] = useState(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [ending, setEnding] = useState('');

  const take = useCallback((d) => { setInfo(d); setAmount(d.suggested > 0 ? String(d.suggested) : ''); }, []);
  useEffect(() => {
    let live = true;
    paymentLinkApi.list(orderId, token).then((r) => { if (live) take(r.data); }).catch(() => {}); // people who may not ask for payments get no card
    return () => { live = false; };
  }, [orderId, token, take]);
  if (!info || (!info.ready && !info.links.length)) return null;

  const paidOf = (d) => d.links.reduce((n, l) => n + l.amountPaid, 0);
  const run = async (what, job) => {
    setBusy(what); setError(''); setEnding('');
    try { const { data } = await job(); const more = paidOf(data) > paidOf(info); take(data); if (more) onPaid?.(); }
    catch (e) { setError(e.message); paymentLinkApi.list(orderId, token).then((r) => { const more = paidOf(r.data) > paidOf(info); take(r.data); if (more) onPaid?.(); }, () => {}); }
    setBusy('');
  };
  const copy = async (l) => { try { await navigator.clipboard.writeText(l.url); setCopied(l.id); setTimeout(() => setCopied(''), 2000); } catch { setError('Could not copy. Open the link and copy its address.'); } };
  const digits = String(client?.phone || '').replace(/\D/g, '');
  const say = (l) => `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(`Hello ${client?.name || ''}, please pay ${inr(l.amount - l.amountPaid)} for order ${orderNumber} here: ${l.url}`)}`;
  const open = info.links.some((l) => l.open);

  return (
    <section className="rounded-2xl border border-paper-200 bg-white p-4" aria-label="Razorpay payment link">
      <h3 className="text-sm font-bold text-paper-900">Razorpay payment link</h3>
      {info.test && <p className="mt-2 rounded-xl bg-gold-50 px-3 py-2 text-sm text-gold-800">Test mode. Payments are not real and are not added to the order.</p>}
      {info.ready && !open && info.due > 0 && (
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run('new', () => paymentLinkApi.create(orderId, Number(amount), token)); }}>
          <label className="min-w-0 flex-1 basis-40 text-xs font-medium text-paper-600">Amount to ask for
            <span className="relative mt-1 block"><IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-500" aria-hidden="true" />
              <input type="number" inputMode="decimal" min="1" max={info.due} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11 w-full rounded-xl border border-paper-300 pl-9 pr-3 text-base tabular-nums text-paper-900 focus:border-ink-500 focus:outline-none focus:ring-2 focus:ring-ink-200" /></span>
          </label>
          <button type="submit" disabled={Boolean(busy)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-ink-700 px-5 text-sm font-semibold text-white hover:bg-ink-800 disabled:opacity-50">{busy === 'new' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Create link</button>
        </form>
      )}
      {info.ready && !open && info.due <= 0 && <p className="mt-2 text-sm text-paper-600">Nothing is left to pay.</p>}
      {info.links.length > 0 && (
        <ul className="mt-3 divide-y divide-paper-100">
          {info.links.map((l) => {
            const [label, tone] = STATUS[l.status] || [l.status, 'bg-paper-100 text-paper-600'];
            return (
              <li key={l.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-sm font-bold tabular-nums text-paper-900">{inr(l.amount)}</span><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
                  <span className="text-xs text-paper-500">{l.amountPaid > 0 && l.amountPaid < l.amount ? `${inr(l.amountPaid)} received. ` : ''}{l.open ? `Works until ${new Date(l.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : new Date(l.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}{l.by ? `, by ${l.by}` : ''}</span>
                </div>
                {l.open && l.url && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {digits.length >= 10 && <a href={say(l)} target="_blank" rel="noreferrer" className={btn}><MessageCircle className="h-4 w-4" aria-hidden="true" />Send on WhatsApp</a>}
                    <button type="button" onClick={() => copy(l)} className={btn}>{copied === l.id ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{copied === l.id ? 'Copied' : 'Copy link'}</button>
                    <button type="button" disabled={Boolean(busy)} onClick={() => run('check', () => paymentLinkApi.act(orderId, l.id, 'check', token))} className={btn}>{busy === 'check' ? 'Checking…' : 'Check payment'}</button>
                    {ending === l.id
                      ? <><button type="button" disabled={Boolean(busy)} onClick={() => run('cancel', () => paymentLinkApi.act(orderId, l.id, 'cancel', token))} className="inline-flex min-h-11 items-center rounded-xl bg-stop-600 px-4 text-sm font-semibold text-white hover:bg-stop-700">Yes, cancel it</button><button type="button" onClick={() => setEnding('')} className={btn}>Keep it</button></>
                      : <button type="button" disabled={Boolean(busy)} onClick={() => setEnding(l.id)} className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-stop-700 hover:bg-stop-50">Cancel link</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">{error}</p>}
    </section>
  );
}
