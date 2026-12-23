// The page a client opens from the link in the order message. No login: the signed address
// shows this one order. The server sends no prices, staff names or phone numbers.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Check, Loader2, PackageSearch, Phone } from 'lucide-react';
import { API_BASE } from '../utils/apiBase';
import { assetUrl } from '../utils/assetUrl';

const day = (d, opts) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', ...opts });
const LONG = { weekday: 'long', day: 'numeric', month: 'long' };

function Steps({ steps, note }) {
  return (
    <ol className="mt-5">
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        const now = s.state === 'current';
        return (
          <li key={s.key} aria-current={now ? 'step' : undefined} className={`relative flex gap-4 ${last ? '' : 'pb-6'}`}>
            {!last && <span aria-hidden="true" className={`absolute left-[13px] top-7 h-[calc(100%-1.75rem)] w-0.5 ${s.state === 'done' ? 'bg-go-500' : 'bg-paper-200'}`} />}
            <span className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${s.state === 'done' ? 'bg-go-600 text-white' : now ? 'bg-ink-700 ring-4 ring-ink-100' : 'bg-white ring-2 ring-inset ring-paper-300'}`}>
              {s.state === 'done' ? <Check className="h-4 w-4" aria-hidden="true" /> : now ? <span className="h-2.5 w-2.5 rounded-full bg-white" /> : null}
            </span>
            <span className="min-w-0 pt-0.5">
              <span className={`block leading-6 ${now ? 'text-lg font-semibold text-ink-950' : s.state === 'done' ? 'text-ink-900' : 'text-paper-600'}`}>
                {s.label}<span className="sr-only">{s.state === 'done' ? ', done' : now ? ', happening now' : ', not started'}</span>
              </span>
              {now && <span className="mt-0.5 block text-paper-700">{note}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Message({ icon: Icon, title, children }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-paper-50 px-6 text-center">
      <Icon className="h-10 w-10 text-paper-500" aria-hidden="true" />
      <h1 className="text-xl font-semibold text-ink-950">{title}</h1>
      <p className="max-w-sm text-paper-700">{children}</p>
    </main>
  );
}

export default function TrackOrder() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const load = () => fetch(`${API_BASE}/public/track/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!live) return;
        if (r.ok && body.success) { setData(body.data); setError(''); } else setError(body.message || 'This page could not be opened. Please try again.');
      })
      .catch(() => live && setError('Could not load. Check your internet and open the link again.'));
    // Clients leave this tab open and come back to it: show the newest stage then.
    const onShow = () => { if (document.visibilityState === 'visible') load(); };
    load();
    document.addEventListener('visibilitychange', onShow);
    return () => { live = false; document.removeEventListener('visibilitychange', onShow); };
  }, [token]);

  useEffect(() => {
    const robots = document.createElement('meta');
    robots.name = 'robots'; robots.content = 'noindex';
    document.head.appendChild(robots);
    return () => robots.remove();
  }, []);
  useEffect(() => { if (data) document.title = `Order ${data.orderNumber}${data.company.name ? `, ${data.company.name}` : ''}`; }, [data]);

  if (!data) {
    if (error) return <Message icon={PackageSearch} title="We could not show this order">{error}</Message>;
    return <div role="status" className="flex min-h-dvh items-center justify-center bg-paper-50 text-paper-700"><Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />Loading your order…</div>;
  }

  const { company, items } = data;
  const headline = {
    completed: 'Your order is complete',
    cancelled: 'This order was cancelled',
    waiting: 'We are checking your order',
  }[data.state] || (data.expected ? `Expected by ${day(data.expected, LONG)}` : 'Your order is in progress');
  const under = {
    completed: 'Thank you for working with us.',
    cancelled: 'Please call us if this is a surprise to you.',
    waiting: 'You will see each step here once it is confirmed.',
  }[data.state] || (data.dateMoved ? 'This is a new date. We are sorry for the wait.' : data.expected ? '' : 'We will confirm the date with you soon.');

  return (
    <div className="min-h-dvh bg-paper-50">
      <header className="bg-ink-800 px-5 pb-16 pt-6 text-white sm:pt-10">
        <div className="mx-auto max-w-xl">
          <div className="flex items-center gap-3">
            {company.logoUrl && <img src={assetUrl(company.logoUrl)} alt="" className="h-11 max-w-[9rem] rounded-lg bg-white object-contain p-1" />}
            <p className="min-w-0 break-words font-semibold">{company.name}</p>
          </div>
          <h1 className="mt-8 text-balance text-3xl font-bold leading-tight sm:text-4xl">{headline}</h1>
          {under && <p className="mt-2 text-ink-100">{under}</p>}
        </div>
      </header>

      <main className="mx-auto -mt-10 max-w-xl space-y-4 px-4 pb-10">
        <dl className="grid grid-cols-2 gap-4 rounded-2xl bg-white p-5 ring-1 ring-paper-200">
          <div className="min-w-0"><dt className="text-sm text-paper-600">Order</dt><dd className="break-words font-semibold text-ink-950">{data.orderNumber}</dd></div>
          <div className="min-w-0"><dt className="text-sm text-paper-600">For</dt><dd className="break-words font-semibold text-ink-950">{data.client || 'You'}</dd></div>
        </dl>
        {items.map((it, i) => (
          <section key={i} className="rounded-2xl bg-white p-5 ring-1 ring-paper-200">
            <h2 className="break-words text-lg font-semibold text-ink-950">{it.name}</h2>
            {it.quantity > 0 && <p className="text-sm text-paper-600">Quantity {it.quantity.toLocaleString('en-IN')} {it.unit}</p>}
            <Steps steps={it.steps} note={it.note} />
          </section>
        ))}
        {company.phone && (
          <a href={`tel:${company.phone.replace(/[^\d+]/g, '')}`} className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-white px-4 font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-ink-50">
            <Phone className="h-5 w-5" aria-hidden="true" />Call us about this order
          </a>
        )}
        <p className="text-center text-sm text-paper-600">Ordered on {day(data.placedAt, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      </main>
    </div>
  );
}
