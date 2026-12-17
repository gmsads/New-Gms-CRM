import { useEffect, useRef, useState } from 'react';
import { numberToWords } from '../../utils/numberToWords';
import { SHEET_WIDTH, money } from './quoteDocUtils';
import PaymentQr from './PaymentQr';

const INK = '#111827';
const MUTED = '#4b5563';
const FAINT = '#6b7280';
const RULE = '#e5e7eb';

const tint = (hex, alpha) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

function Label({ children, color = FAINT }) {
  return (
    <p className="text-[9.5px] font-semibold uppercase tracking-[0.08em] mb-1" style={{ color }}>
      {children}
    </p>
  );
}

function Line({ k, v }) {
  if (!v) return null;
  return (
    <span className="whitespace-nowrap">
      <span style={{ color: FAINT }}>{k} </span>
      <span className="font-medium" style={{ color: INK }}>{v}</span>
    </span>
  );
}

function Header({ brand, quote }) {
  const band = brand.style === 'band';
  const minimal = brand.style === 'minimal';
  const fg = band ? '#ffffff' : INK;
  const sub = band ? 'rgba(255,255,255,0.82)' : MUTED;
  const titleColor = band ? '#ffffff' : minimal ? INK : brand.accent;
  const contact = [brand.phone, brand.email, brand.website].filter(Boolean);
  const ids = [
    brand.gstin && ['GSTIN', brand.gstin],
    brand.pan && ['PAN', brand.pan],
    brand.cin && ['CIN', brand.cin],
  ].filter(Boolean);

  return (
    <header
      className="avoid-break"
      style={band ? { background: brand.accent, margin: '-40px -44px 0', padding: '28px 44px 24px' } : undefined}
    >
      <div className="flex items-start justify-between gap-8">
        <div className="flex items-start gap-4 min-w-0">
          {brand.logo && (
            <div
              className="shrink-0 flex items-center justify-center"
              style={band ? { background: '#fff', borderRadius: 10, padding: 8 } : undefined}
            >
              <img src={brand.logo} alt="" className="block object-contain" style={{ maxHeight: 64, maxWidth: 190 }} />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-[20px] font-bold leading-tight" style={{ color: fg }}>{brand.name}</h1>
            {brand.tagline && <p className="text-[10.5px] mt-0.5" style={{ color: sub }}>{brand.tagline}</p>}
            {brand.address && <p className="text-[10.5px] leading-snug mt-1 max-w-[340px]" style={{ color: sub }}>{brand.address}</p>}
            {contact.length > 0 && (
              <p className="text-[10.5px] mt-1 flex flex-wrap gap-x-3" style={{ color: sub }}>
                {contact.map((c) => <span key={c} className="whitespace-nowrap">{c}</span>)}
              </p>
            )}
            {ids.length > 0 && (
              <p className="text-[10.5px] mt-0.5 font-medium flex flex-wrap gap-x-4" style={{ color: fg }}>
                {ids.map(([k, v]) => <span key={k} className="whitespace-nowrap">{k}: {v}</span>)}
              </p>
            )}
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="text-[24px] font-bold tracking-[0.14em] leading-none" style={{ color: titleColor }}>QUOTATION</p>
          <table className="mt-3 ml-auto text-[10.5px]" style={{ color: fg }}>
            <tbody>
              {[['Quote no.', quote.number], ['Date', quote.date], ['Valid until', quote.validUntil]].map(([k, v]) => (
                <tr key={k}>
                  <td className="pr-3 text-right" style={{ color: sub }}>{k}</td>
                  <td className="text-right font-semibold whitespace-nowrap">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {brand.style === 'classic' && <div className="mt-5" style={{ height: 3, background: brand.accent, borderRadius: 2 }} />}
      {minimal && <div className="mt-5" style={{ height: 1, background: INK }} />}
    </header>
  );
}

// With a letterhead the company details are already printed on the paper,
// so only the quotation title and numbers are shown.
function LetterheadTitle({ brand, quote }) {
  const color = brand.style === 'minimal' ? INK : brand.accent;
  return (
    <header className="avoid-break">
      <div className="flex items-end justify-between gap-6">
        <div>
          <p className="text-[22px] font-bold tracking-[0.14em] leading-none" style={{ color }}>QUOTATION</p>
          {brand.gstin && <p className="text-[10.5px] mt-2" style={{ color: MUTED }}>GSTIN <span className="font-semibold" style={{ color: INK }}>{brand.gstin}</span></p>}
        </div>
        <p className="text-[10.5px] flex gap-5" style={{ color: MUTED }}>
          {[['Quote no.', quote.number], ['Date', quote.date], ['Valid until', quote.validUntil]].map(([k, v]) => (
            <span key={k}>{k} <span className="font-semibold" style={{ color: INK }}>{v}</span></span>
          ))}
        </p>
      </div>
      <div className="mt-3" style={{ height: 2, background: color, borderRadius: 2 }} />
    </header>
  );
}

function Parties({ quote }) {
  const c = quote.client;
  return (
    <section className="grid gap-6 mt-6 avoid-break" style={{ gridTemplateColumns: c.shipTo ? '1fr 1fr 0.8fr' : '1.6fr 0.8fr' }}>
      <div>
        <Label>Bill to</Label>
        <p className="text-[13px] font-bold" style={{ color: INK }}>{c.company || 'Client name'}</p>
        {c.person && <p className="text-[11px]" style={{ color: MUTED }}>Attn: {c.person}</p>}
        {c.address && <p className="text-[11px] leading-snug mt-0.5" style={{ color: MUTED }}>{c.address}</p>}
        <p className="text-[11px] mt-1 flex flex-wrap gap-x-4">
          <Line k="Mobile" v={c.phone} />
          <Line k="Email" v={c.email} />
          <Line k="GSTIN" v={c.gstin} />
        </p>
      </div>
      {c.shipTo && (
        <div>
          <Label>Ship to</Label>
          <p className="text-[13px] font-bold" style={{ color: INK }}>{c.company}</p>
          <p className="text-[11px] leading-snug mt-0.5" style={{ color: MUTED }}>{c.shipTo}</p>
        </div>
      )}
      <div>
        <Label>Place of supply</Label>
        <p className="text-[11.5px] font-semibold" style={{ color: INK }}>{c.state || '—'}</p>
        {quote.taxOn && (
          <p className="text-[10.5px]" style={{ color: FAINT }}>{quote.interState ? 'Inter-state (IGST)' : 'Within state (CGST + SGST)'}</p>
        )}
      </div>
    </section>
  );
}

function Items({ brand, quote }) {
  const minimal = brand.style === 'minimal';
  const headBg = brand.style === 'band' ? tint(brand.accent, 0.1) : 'transparent';
  const headColor = minimal ? INK : brand.accent;
  const headRule = minimal ? INK : brand.accent;
  const th = 'py-2 px-2 text-[9.5px] font-semibold uppercase tracking-[0.06em]';
  return (
    <table className="w-full mt-6 border-collapse text-[11px]" style={{ color: INK }}>
      <thead>
        <tr style={{ background: headBg, color: headColor, borderBottom: `1.5px solid ${headRule}` }}>
          <th className={`${th} text-left w-8`}>#</th>
          <th className={`${th} text-left`}>Item and description</th>
          {quote.showHsn && <th className={`${th} text-left w-20`}>HSN/SAC</th>}
          <th className={`${th} text-right w-20`}>Qty</th>
          <th className={`${th} text-right w-24`}>Rate (₹)</th>
          <th className={`${th} text-right w-28`}>Amount (₹)</th>
        </tr>
      </thead>
      <tbody>
        {quote.items.length === 0 && (
          <tr><td colSpan={6} className="py-6 text-center" style={{ color: FAINT }}>No items added yet</td></tr>
        )}
        {quote.items.map((it, i) => (
          <tr key={i} className="align-top" style={{ borderBottom: `1px solid ${RULE}` }}>
            <td className="py-2.5 px-2" style={{ color: FAINT }}>{i + 1}</td>
            <td className="py-2.5 px-2">
              <p className="font-semibold">{it.name}</p>
              {it.desc && <p className="text-[10px] mt-0.5 leading-snug" style={{ color: MUTED }}>{it.desc}</p>}
            </td>
            {quote.showHsn && <td className="py-2.5 px-2" style={{ color: MUTED }}>{it.hsn || brand.sac}</td>}
            <td className="py-2.5 px-2 text-right whitespace-nowrap">{it.qty}{it.unit ? ` ${it.unit}` : ''}</td>
            <td className="py-2.5 px-2 text-right whitespace-nowrap tabular-nums">{money(it.rate)}</td>
            <td className="py-2.5 px-2 text-right whitespace-nowrap tabular-nums font-semibold">{money(it.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Totals({ brand, quote }) {
  const half = quote.taxRate / 2;
  const rows = [
    ['Subtotal', quote.subtotal],
    quote.discount > 0 && ['Discount', -quote.discount],
    ...quote.charges.map((c) => [c.name, c.amount]),
    (quote.discount > 0 || quote.charges.length > 0) && ['Taxable amount', quote.taxable],
    quote.taxOn && !quote.interState && [`CGST @ ${half}%`, quote.taxAmount / 2],
    quote.taxOn && !quote.interState && [`SGST @ ${half}%`, quote.taxAmount / 2],
    quote.taxOn && quote.interState && [`IGST @ ${quote.taxRate}%`, quote.taxAmount],
    Math.abs(quote.roundOff) >= 0.01 && ['Round off', quote.roundOff],
  ].filter(Boolean);
  const minimal = brand.style === 'minimal';
  return (
    <div className="avoid-break">
      <table className="w-full text-[11px]" style={{ color: INK }}>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="py-1" style={{ color: MUTED }}>{k}</td>
              <td className="py-1 text-right tabular-nums">{v < 0 ? `− ${money(-v)}` : money(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div
        className="mt-2 flex items-center justify-between px-3 py-2.5"
        style={minimal
          ? { borderTop: `1.5px solid ${INK}`, borderBottom: `1.5px solid ${INK}`, color: brand.accent }
          : { background: brand.accent, color: '#fff', borderRadius: 6 }}
      >
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em]">Total</span>
        <span className="text-[16px] font-bold tabular-nums">₹ {money(quote.total)}</span>
      </div>
      {!quote.taxOn && <p className="text-[10px] mt-1.5 text-right" style={{ color: FAINT }}>GST not included</p>}
    </div>
  );
}

function PaymentAndWords({ brand, quote }) {
  return (
    <div className="space-y-4">
      <div>
        <Label>Amount in words</Label>
        <p className="text-[11px] font-semibold leading-snug" style={{ color: INK }}>{numberToWords(Math.round(quote.total))}</p>
      </div>
      {quote.notes && (
        <div>
          <Label>Notes</Label>
          <p className="text-[11px] leading-snug whitespace-pre-line" style={{ color: MUTED }}>{quote.notes}</p>
        </div>
      )}
      {(brand.bank || brand.upiId || brand.qrImage) && (
        <div className="rounded-md p-3 text-[10.5px] leading-relaxed avoid-break" style={{ border: `1px solid ${RULE}`, color: INK }}>
          <Label>Payment details</Label>
          <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
          {brand.bank && (
            <div className="grid gap-x-3" style={{ gridTemplateColumns: 'auto 1fr' }}>
              {[['Account name', brand.bank.name], ['Bank', [brand.bank.bankName, brand.bank.branch].filter(Boolean).join(', ')], ['A/c no.', brand.bank.number], ['IFSC', brand.bank.ifsc]]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="contents">
                    <span style={{ color: FAINT }}>{k}</span>
                    <span className="font-medium">{v}</span>
                  </div>
                ))}
            </div>
          )}
          {brand.upiId && (
            <p className={brand.bank ? 'mt-1.5 pt-1.5' : ''} style={brand.bank ? { borderTop: `1px dashed ${RULE}` } : undefined}>
              <span style={{ color: FAINT }}>UPI </span><span className="font-semibold">{brand.upiId}</span>
            </p>
          )}
          </div>
          {(brand.qrImage || brand.upiId) && (
            <div className="shrink-0 text-center">
              <PaymentQr imageUrl={brand.qrImage} upiId={brand.upiId} payee={brand.name} amount={quote.total} size={84} />
              <p className="mt-0.5 text-[9px]" style={{ color: FAINT }}>Scan to pay</p>
            </div>
          )}
          </div>
        </div>
      )}
    </div>
  );
}

function TermsAndSign({ brand, quote }) {
  return (
    <section className="grid gap-8 mt-7 pt-5 avoid-break" style={{ gridTemplateColumns: '1fr 220px', borderTop: `1px solid ${RULE}` }}>
      <div>
        {quote.terms.length > 0 && (
          <>
            <Label>Terms and conditions</Label>
            <ol className="text-[10px] leading-relaxed list-decimal pl-4" style={{ color: MUTED }}>
              {quote.terms.map((t, i) => <li key={i}>{t}</li>)}
            </ol>
          </>
        )}
      </div>
      <div className="text-right flex flex-col items-end">
        <p className="text-[10.5px] font-semibold" style={{ color: INK }}>For {brand.name}</p>
        <div className="h-[64px] w-full flex items-end justify-end my-1">
          {brand.signature && (
            <img src={brand.signature} alt="Authorised signature" className="block object-contain" style={{ maxHeight: 60, maxWidth: 200 }} />
          )}
        </div>
        <div className="w-full pt-1" style={{ borderTop: `1px solid ${INK}` }}>
          <p className="text-[10px]" style={{ color: MUTED }}>Authorised signatory</p>
        </div>
      </div>
    </section>
  );
}

/** The printable A4 quotation. Same output in the admin preview, the quote preview and the PDF. */
export function QuotationDocument({ brand: rawBrand, quote, watermark }) {
  const lh = rawBrand.letterhead;
  const brand = lh && rawBrand.style === 'band' ? { ...rawBrand, style: 'classic' } : rawBrand;
  return (
    <article
      className="quote-sheet relative bg-white flex flex-col"
      style={{
        width: SHEET_WIDTH,
        minHeight: 1123,
        padding: lh ? `${lh.topMm}mm 44px ${lh.bottomMm}mm` : '40px 44px 28px',
        fontFamily: 'Inter, "Segoe UI", Arial, sans-serif',
        color: INK,
        overflow: 'hidden',
        isolation: 'isolate', // lets the letterhead sit behind the text
      }}
    >
      {lh && (
        <img src={lh.image} alt="" aria-hidden="true" className="absolute left-0 top-0 w-full pointer-events-none select-none" style={{ height: 1123, zIndex: -1 }} />
      )}
      {watermark && (
        <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center pointer-events-none select-none print-hidden">
          <span className="text-[110px] font-black tracking-[0.2em] -rotate-[24deg]" style={{ color: 'rgba(17,24,39,0.04)' }}>{watermark}</span>
        </div>
      )}
      {lh ? <LetterheadTitle brand={brand} quote={quote} /> : <Header brand={brand} quote={quote} />}
      <Parties quote={quote} />
      <Items brand={brand} quote={quote} />
      <section className="grid gap-10 mt-5" style={{ gridTemplateColumns: '1fr 270px' }}>
        <PaymentAndWords brand={brand} quote={quote} />
        <Totals brand={brand} quote={quote} />
      </section>
      <TermsAndSign brand={brand} quote={quote} />
      <footer className="relative mt-auto pt-6 text-center text-[9.5px]" style={{ color: FAINT }}>
        {brand.footer && <p className="text-[10.5px] font-medium mb-0.5" style={{ color: MUTED }}>{brand.footer}</p>}
        <p>This is a computer-generated quotation.</p>
      </footer>
    </article>
  );
}

/** Shows the A4 sheet at its real layout, scaled down to fit narrow screens. */
export function ScaledSheet({ children, className = '' }) {
  const ref = useRef(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      setScale(Math.min(1, entry.contentRect.width / SHEET_WIDTH));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={ref} className={`print-flow w-full ${className}`}>
      <div className="quote-sheet-zoom print-flow mx-auto shadow-[0_1px_3px_rgba(0,0,0,0.12),0_12px_32px_-12px_rgba(0,0,0,0.25)]" style={{ width: SHEET_WIDTH, zoom: scale }}>
        {children}
      </div>
    </div>
  );
}
