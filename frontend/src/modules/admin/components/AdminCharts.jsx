// Owner dashboard charts on a light board with frosted-glass cards and gradient marks.
// Every value is written beside its mark in slate text, so colour only
// carries identity; every mark opens the matching filtered list.
import { useId, useState, useSyncExternalStore } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  AreaChart, Area, LabelList,
} from 'recharts';
import {
  BarChart3, Trophy, Wallet, Wrench, CalendarCheck, Users, Target, TrendingUp, TrendingDown,
  Package, ChevronRight, Medal, ArrowUpRight, AlertTriangle,
} from 'lucide-react';
import { formatINRConcise } from '../../../utils/numberFormatters';
import { assetUrl, initialsOf } from '../../../utils/assetUrl';
import { AGE_NAMES } from '../../../utils/dashLink';

// Palette validated on the glass surface (#F7F7FC) for lightness and colour-blind separation; values are always labelled.
const NEON = { pink: '#E6338F', orange: '#D97706', cyan: '#0891B2', violet: '#7C6CF0', green: '#16A34A' };
const ORDER = [NEON.pink, NEON.orange, NEON.cyan, NEON.violet, NEON.green];
// Gradient partners: [light end, base end]. Decoration only; the base colour is the identity.
const GRAD = {
  [NEON.pink]: ['#FF7AD0', '#B44CFF'],
  [NEON.orange]: ['#FFC53D', '#E07C0A'],
  [NEON.cyan]: ['#4BE3FF', '#0E8FC6'],
  [NEON.violet]: ['#C2A8FF', '#5B5BFF'],
  [NEON.green]: ['#7CEFAE', '#13955F'],
};
const grad = (c) => GRAD[c] || [c, c];
// Money owed by age: one warm hue getting darker as the money gets older.
const AGE = ['#FFC53D', '#F59E0B', '#E07C0A', '#B4410B'];

const SURFACE = '#FFFFFF';
const SOFT = '#64748B';
const tick = { fill: SOFT, fontSize: 11 };
const grid = { stroke: 'rgba(15,23,42,0.07)', vertical: false };
const num = (v) => Math.round(v || 0).toLocaleString('en-IN');
const inr = (v) => formatINRConcise(v || 0).replace(/\s+/g, '');
const axisInr = (v) => (v ? inr(v).replace('₹', '') : '0');
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const useSvgId = () => useId().replace(/[^a-zA-Z0-9_-]/g, '');

/** Vertical or horizontal gradient for one palette colour. */
const Grad = ({ id, color, horizontal = false }) => {
  const [a, b] = grad(color);
  return (
    <linearGradient id={id} x1="0" y1="0" x2={horizontal ? '1' : '0'} y2={horizontal ? '0' : '1'}>
      <stop offset="0%" stopColor={a} />
      <stop offset="100%" stopColor={b} />
    </linearGradient>
  );
};
const cssGrad = (c, deg = 90) => `linear-gradient(${deg}deg, ${grad(c)[0]}, ${grad(c)[1]})`;

/* ── Frame ──────────────────────────────────────────────────────────────── */
export const Card = ({ icon: Icon, tint, title, subtitle, action, children, footer, className = '' }) => (
  <section className={`relative rounded-3xl border border-white/80 bg-white/55 backdrop-blur-xl shadow-[0_10px_40px_-16px_rgba(49,46,129,0.28)] p-4 sm:p-5 flex flex-col min-w-0 overflow-hidden ${className}`}>
    <span aria-hidden className="pointer-events-none absolute -top-24 -right-16 h-48 w-48 rounded-full opacity-[0.18] blur-3xl" style={{ background: tint }} />
    <header className="relative flex items-start justify-between gap-3 mb-4">
      <div className="flex items-start gap-3 min-w-0">
        <span className="h-9 w-9 rounded-xl grid place-items-center shrink-0 text-white shadow-lg" style={{ background: cssGrad(tint, 135), boxShadow: `0 6px 18px -6px ${tint}` }}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-slate-900 leading-snug">{title}</h3>
          {subtitle && <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {action}
    </header>
    <div className="relative flex-1 min-w-0 flex flex-col">{children}</div>
    {footer && <div className="relative mt-4 pt-4 border-t border-slate-200/80">{footer}</div>}
  </section>
);

export const Empty = ({ children }) => <p className="flex-1 grid place-items-center text-sm text-slate-600 py-10 text-center">{children}</p>;

const Swatch = ({ color, round = false }) => (
  <span className={`h-2.5 w-2.5 shrink-0 ${round ? 'rounded-full' : 'rounded-[3px]'}`} style={{ background: cssGrad(color, 135), boxShadow: `0 0 8px ${color}99` }} />
);

const Pill = ({ children }) => (
  <span className="shrink-0 rounded-full bg-white/70 text-slate-900 px-2.5 py-1 text-xs font-semibold tabular-nums">{children}</span>
);

const Tip = ({ active, payload, label, rows, hint = 'Click to open the orders' }) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-xl border border-white bg-white/90 px-3 py-2 shadow-xl text-xs min-w-[150px] backdrop-blur">
      <div className="font-semibold text-slate-900 mb-1">{d.full || label}</div>
      {rows(d).map(([k, v, color]) => (
        <div key={k} className="flex items-center justify-between gap-4 tabular-nums">
          <span className="flex items-center gap-1.5 text-slate-600">{color && <Swatch color={color} />}{k}</span>
          <span className="font-semibold text-slate-900">{v}</span>
        </div>
      ))}
      {hint && <div className="mt-1 text-[11px] text-indigo-700">{hint}</div>}
    </div>
  );
};

/** Legend rows that open the matching list. */
const Legend = ({ parts, format = num, total }) => {
  const sum = total ?? (parts.reduce((s, p) => s + p.value, 0) || 1);
  return (
    <ul className="space-y-0.5 min-w-0">
      {parts.map((p) => {
        const Row = p.onClick ? 'button' : 'div';
        return (
          <li key={p.key}>
            <Row type={p.onClick ? 'button' : undefined} onClick={p.onClick}
              className={`w-full flex items-center gap-2 text-sm rounded-lg px-2 min-h-[2.25rem] -mx-2 text-left ${p.onClick ? 'hover:bg-white/70 group' : ''}`}>
              <Swatch color={p.color} />
              <span className="truncate text-slate-700 flex-1">{p.label}</span>
              <span className="tabular-nums font-semibold text-slate-900">{format(p.value)}</span>
              <span className="tabular-nums text-xs text-slate-600 w-9 text-right">{pct(p.value, sum)}%</span>
              {p.onClick && <ChevronRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-600" />}
            </Row>
          </li>
        );
      })}
    </ul>
  );
};

/** Neon progress ring: gradient arc on a faint track, content in the middle. */
export const Ring = ({ value, color, size = 64, stroke = 7, children, label }) => {
  const id = useSvgId();
  const r = (size - stroke) / 2 - 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label || `${Math.round(v)}%`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <defs><Grad id={id} color={color} horizontal /></defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(15,23,42,0.07)" strokeWidth={stroke} />
        {v > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${(v / 100) * c} ${c}`} style={{ filter: `drop-shadow(0 0 5px ${color}AA)`, transition: 'stroke-dasharray .6s ease' }} />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
};

/* ── KPI strip ──────────────────────────────────────────────────────────── */
/** Change vs the comparison period: arrow and words, never colour alone. */
const Change = ({ change, vs }) => {
  if (!change) return null;
  if (change.pct == null) return <div className="mt-1.5 text-[11px] text-slate-600 leading-snug">No earlier data to compare</div>;
  const up = change.pct >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] flex-wrap">
      <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-semibold tabular-nums ${up ? 'bg-emerald-100 text-emerald-800' : 'bg-pink-100 text-pink-800'}`}>
        <Icon className="h-3 w-3" aria-hidden />{up ? '+' : '−'}{Math.abs(change.pct)}%
      </span>
      <span className="text-slate-600">{vs}</span>
    </div>
  );
};

export const KpiStrip = ({ items, vs }) => (
  <section aria-label="Key figures" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
    {items.map((k) => {
      const Tag = k.onClick ? 'button' : 'div';
      return (
        <Tag key={k.key} type={k.onClick ? 'button' : undefined} onClick={k.onClick}
          className="group relative overflow-hidden flex flex-col justify-start text-left rounded-2xl border border-white/80 bg-white/55 backdrop-blur-xl shadow-[0_8px_30px_-14px_rgba(49,46,129,0.28)] p-4 min-w-0 hover:bg-white/75 transition-colors">
          <span aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: cssGrad(k.tint) }} />
          <div className="flex items-start justify-between gap-2">
            {k.ring != null ? (
              <Ring value={k.ring} color={k.tint} size={46} stroke={5} label={`${k.ringLabel || k.label} ${k.ring}%`}>
                <span className="text-[11px] font-bold text-slate-900 tabular-nums">{k.ring}%</span>
              </Ring>
            ) : (
              <span className="h-[46px] w-[46px] rounded-full grid place-items-center text-white" style={{ background: cssGrad(k.tint, 135), boxShadow: `0 0 18px -4px ${k.tint}` }}><k.icon className="h-5 w-5" /></span>
            )}
            {k.onClick && <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-slate-600" />}
          </div>
          <div className="mt-3 text-[22px] sm:text-2xl font-bold text-slate-900 tabular-nums leading-none truncate">{k.value}</div>
          <div className="mt-1.5 text-sm font-medium text-slate-700 leading-tight">{k.label}</div>
          {k.note && <div className="mt-0.5 text-[11px] text-slate-600 leading-snug">{k.note}</div>}
          <Change change={k.change} vs={vs} />
        </Tag>
      );
    })}
  </section>
);

/* ── Needs attention (as of today) ──────────────────────────────────────── */
/** One gradient bar per age bucket, glowing like the other charts. */
const GlowBar = ({ value, max, colors }) => (
  <span className="mt-1.5 block h-3 rounded-full bg-slate-200/70 overflow-hidden">
    <span className="block h-full rounded-full" style={{ width: `${value > 0 ? Math.max(3, (value / (max || 1)) * 100) : 0}%`, background: `linear-gradient(90deg, ${colors[0]}, ${colors[1]})`, boxShadow: `0 0 10px ${colors[1]}88` }} />
  </span>
);

export const AttentionCard = ({ owed, debtors, todo, onAge, onDebtor, className = '' }) => {
  const total = owed.reduce((s, b) => s + b.amount, 0);
  const max = Math.max(...owed.map((b) => b.amount), 1);
  const oldest = owed[owed.length - 1];
  const oldPct = pct(oldest?.amount || 0, total);
  const debtMax = Math.max(...debtors.map((d) => d.amount), 1);
  return (
    <Card className={className} icon={AlertTriangle} tint={NEON.orange} title="Needs your attention"
      subtitle="Today's position, for all orders"
      action={<Pill>{inr(total)} unpaid</Pill>}>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-900">Unpaid money, by how old the order is</h4>
          <p className="text-xs text-slate-600 mt-0.5 mb-3">Click a line to see those orders.</p>
          <div className="flex items-center gap-4">
            <Ring value={oldPct} color={NEON.pink} size={96} stroke={10} label={`${oldPct}% of unpaid money is from orders over 3 months old`}>
              <span>
                <span className="block text-xl font-bold text-slate-900 tabular-nums">{oldPct}%</span>
                <span className="block text-[10px] leading-tight text-slate-600">over<br />3 months</span>
              </span>
            </Ring>
            <ul className="flex-1 min-w-0 space-y-1">
              {owed.map((b, i) => (
                <li key={b.key}>
                  <button type="button" onClick={() => onAge(b)} className="w-full text-left rounded-xl px-2 -mx-2 py-1 hover:bg-white/70">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm text-slate-700">{AGE_NAMES[b.key] || b.label}</span>
                      <span className="tabular-nums text-sm font-semibold text-slate-900">{inr(b.amount)}</span>
                    </span>
                    <GlowBar value={b.amount} max={max} colors={[AGE[i], AGE[Math.min(i + 1, AGE.length - 1)]]} />
                    <span className="mt-0.5 block text-[11px] text-slate-600">{num(b.count)} orders</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-900">Clients who owe the most</h4>
          <p className="text-xs text-slate-600 mt-0.5 mb-3">Click a name to see their unpaid orders.</p>
          {!debtors.length ? <Empty>No unpaid orders.</Empty> : (
            <ol className="space-y-2">
              {debtors.map((d, i) => {
                const color = ORDER[i % ORDER.length];
                return (
                  <li key={d.client}>
                    <button type="button" onClick={() => onDebtor(d)} className="w-full flex items-center gap-3 rounded-xl px-2 -mx-2 py-1 text-left hover:bg-white/70">
                      <span className="h-9 w-9 shrink-0 rounded-full grid place-items-center text-xs font-semibold text-white" style={{ background: cssGrad(color, 135) }}>{initialsOf(d.name)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900">{d.name}</span>
                          <span className="tabular-nums text-sm font-bold text-slate-900">{inr(d.amount)}</span>
                        </span>
                        <GlowBar value={d.amount} max={debtMax} colors={grad(color)} />
                        <span className="mt-0.5 block text-[11px] text-slate-600">{num(d.count)} unpaid {d.count === 1 ? 'order' : 'orders'}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-900">Pending work</h4>
          <p className="text-xs text-slate-600 mt-0.5 mb-3">Things waiting for your action.</p>
          <ul className="space-y-2.5">
            {todo.map((t, i) => {
              const color = [NEON.violet, NEON.green, NEON.pink][i % 3];
              return (
                <li key={t.key}>
                  <button type="button" onClick={t.onClick}
                    className="w-full flex items-center gap-3 rounded-2xl border border-white/80 bg-white/60 px-3 py-2.5 text-left hover:bg-white/90 shadow-[0_6px_20px_-12px_rgba(49,46,129,0.35)]">
                    <span className="h-10 w-10 shrink-0 rounded-xl grid place-items-center text-white" style={{ background: cssGrad(color, 135), boxShadow: `0 6px 16px -6px ${color}` }}><t.icon className="h-5 w-5" aria-hidden /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900">{t.label}</span>
                      {t.note && <span className="block text-[11px] text-slate-600">{t.note}</span>}
                    </span>
                    <span className="text-xl font-bold tabular-nums text-slate-900">{num(t.value)}</span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Card>
  );
};

/* ── Value booked and orders: neon columns, one scale per chart ─────────── */
const PHONE = '(max-width: 639px)';
const watchPhone = (cb) => { const m = window.matchMedia(PHONE); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };
const useIsPhone = () => useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches);

const NeonBars = ({ points, dataKey, color, format, axis, name, onPick, many }) => {
  const id = useSvgId();
  // Twelve month names run into each other on a phone, so they are written at a slant there.
  const slant = useIsPhone() && points.length > 6;
  return (
    <div className={`${slant ? 'h-52' : 'h-44'} sm:h-48 -mx-1`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap={many ? '14%' : '26%'}
          onClick={(e) => { const p = e?.activePayload?.[0]?.payload; if (p && onPick) onPick(p); }}>
          <defs><Grad id={id} color={color} /></defs>
          <CartesianGrid {...grid} />
          <XAxis dataKey="label" interval={many ? 'preserveStartEnd' : 0} axisLine={false} tickLine={false} tick={tick} minTickGap={4}
            {...(slant && { angle: -45, textAnchor: 'end', height: 46, tickMargin: 4 })} />
          <YAxis axisLine={false} tickLine={false} width={44} tick={tick} tickFormatter={axis} allowDecimals={false} />
          <Tooltip cursor={{ fill: 'rgba(15,23,42,0.04)' }} content={<Tip rows={(d) => [[name, format(d[dataKey]), color]]} />} />
          <Bar dataKey={dataKey} name={name} fill={`url(#${id})`} radius={[6, 6, 0, 0]} maxBarSize={26} style={{ cursor: 'pointer', filter: `drop-shadow(0 0 6px ${color}66)` }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const RevenueOrdersCard = ({ title, subtitle, points, onPick, className = '' }) => {
  const revenue = points.reduce((s, p) => s + p.revenue, 0);
  const orders = points.reduce((s, p) => s + p.orders, 0);
  const many = points.length > 14;
  return (
    <Card className={className} icon={BarChart3} tint={NEON.orange} title={title} subtitle={subtitle}>
      {revenue === 0 && orders === 0 ? <Empty>No orders booked in this period.</Empty> : (
        <div className="space-y-3">
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1"><Swatch color={NEON.orange} />Order value (₹)</h4>
            <NeonBars points={points} dataKey="revenue" color={NEON.orange} format={inr} axis={axisInr} name="Order value" onPick={onPick} many={many} />
          </div>
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1"><Swatch color={NEON.pink} />Number of orders</h4>
            <NeonBars points={points} dataKey="orders" color={NEON.pink} format={num} axis={(v) => num(v)} name="Orders" onPick={onPick} many={many} />
          </div>
        </div>
      )}
    </Card>
  );
};

/* ── Payment status: one big collection ring, three small order rings ──── */
export const PaymentCard = ({ received, pending, counts, onPick, className = '' }) => {
  const total = received + pending;
  const rows = [
    { key: 'Paid', label: 'Fully paid', value: counts.paid, color: NEON.green },
    { key: 'Partial', label: 'Part paid', value: counts.partial, color: NEON.orange },
    { key: 'Unpaid', label: 'Not paid', value: counts.unpaid, color: NEON.pink },
  ];
  const n = rows.reduce((s, r) => s + r.value, 0);
  const parts = [
    { key: 'received', label: 'Received', value: received, color: NEON.green, onClick: () => onPick('received') },
    { key: 'due', label: 'Pending', value: pending, color: NEON.pink, onClick: () => onPick('due') },
  ];
  return (
    <Card className={className} icon={Wallet} tint={NEON.green} title="Payment status" subtitle="On orders booked in this period">
      {total === 0 ? <Empty>No order value in this period.</Empty> : (
        <div className="flex flex-col items-center gap-4">
          <button type="button" onClick={() => onPick('received')} className="rounded-full" aria-label={`${pct(received, total)}% collected, open received orders`}>
            <Ring value={pct(received, total)} color={NEON.green} size={176} stroke={18} label={`${pct(received, total)}% collected`}>
              <span>
                <span className="block text-3xl font-bold text-slate-900 tabular-nums">{pct(received, total)}%</span>
                <span className="block text-[11px] text-slate-600">collected</span>
              </span>
            </Ring>
          </button>
          <div className="w-full"><Legend parts={parts} format={inr} /></div>
          <ul className="w-full grid grid-cols-3 gap-2">
            {rows.map((r) => (
              <li key={r.key}>
                <button type="button" onClick={() => onPick(r.key)} className="w-full flex flex-col items-center gap-1 rounded-xl py-2 hover:bg-white/70">
                  <Ring value={pct(r.value, n)} color={r.color} size={52} stroke={5} label={`${r.label}: ${pct(r.value, n)}% of orders`}>
                    <span className="text-[11px] font-bold text-slate-900 tabular-nums">{pct(r.value, n)}%</span>
                  </Ring>
                  <span className="text-sm font-bold text-slate-900 tabular-nums">{num(r.value)}</span>
                  <span className="text-[11px] text-slate-600">{r.label} orders</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
};

/* ── Services: the job pipeline as connected step rings, then ranked bars ── */
const STAGE_ORDER = ['design', 'printing', 'installation', 'inprogress', 'completed'];
export const JobsCard = ({ parts, className = '' }) => {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const max = Math.max(...parts.map((p) => p.value), 1);
  const open = total - (parts.find((p) => p.key === 'completed')?.value || 0);
  const steps = STAGE_ORDER.map((k) => parts.find((p) => p.key === k)).filter(Boolean);
  return (
    <Card className={className} icon={Wrench} tint={NEON.cyan} title="Services" subtitle="Every job on the orders in this period, step by step"
      action={<Pill>{num(open)} open · {num(total)} jobs</Pill>}>
      {total === 0 ? <Empty>No jobs in this period.</Empty> : (
        <>
          <ol className="relative grid grid-cols-5 gap-1">
            <span aria-hidden className="absolute left-[10%] right-[10%] top-[34px] border-t-2 border-dotted border-slate-300" />
            {steps.map((p, i) => (
              <li key={p.key} className="relative">
                <button type="button" onClick={p.onClick} className="w-full flex flex-col items-center gap-1.5 rounded-xl py-1 hover:bg-white/70">
                  <span className="text-[10px] font-semibold text-slate-600">Step {i + 1}</span>
                  <span className="rounded-full bg-white p-0.5">
                    <Ring value={pct(p.value, total)} color={p.color} size={60} stroke={6} label={`${p.label} ${p.value} jobs`}>
                      <span className="text-base font-bold text-slate-900 tabular-nums">{p.value}</span>
                    </Ring>
                  </span>
                  <span className="text-[11px] sm:text-xs font-medium text-slate-700 text-center leading-tight">{p.label}</span>
                  <span className="text-[11px] text-slate-600 tabular-nums">{pct(p.value, total)}%</span>
                </button>
              </li>
            ))}
          </ol>
          <ul className="mt-5 space-y-2.5">
            {[...parts].sort((a, b) => b.value - a.value).map((p) => (
              <li key={p.key}>
                <button type="button" onClick={p.onClick} className="w-full text-left rounded-xl px-2 -mx-2 py-1 hover:bg-white/70">
                  <div className="flex items-center gap-3">
                    <span className="w-28 sm:w-40 shrink-0 truncate text-sm text-slate-700">{p.label}</span>
                    <span className="flex-1 h-3 rounded-full bg-slate-200/70 overflow-hidden">
                      <span className="block h-full rounded-full" style={{ width: `${Math.max(3, (p.value / max) * 100)}%`, background: cssGrad(p.color), boxShadow: `0 0 10px ${p.color}88` }} />
                    </span>
                    <span className="w-8 text-right tabular-nums text-sm font-semibold text-slate-900">{p.value}</span>
                  </div>
                  {p.hint && <div className="mt-1 text-[11px] text-slate-600 sm:pl-[10.75rem]">{p.hint}</div>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
};

/* ── Last three months: glowing revenue wave, then month pins ───────────── */
const Bubble = ({ x, y, value }) => {
  if (value == null || x == null) return null;
  const t = inr(value);
  const w = t.length * 6.4 + 14;
  return (
    <g pointerEvents="none">
      <rect x={x - w / 2} y={y - 30} width={w} height={20} rx={6} fill="#7C6CF0" opacity="0.95" />
      <path d={`M${x - 4},${y - 10.5} L${x},${y - 5.5} L${x + 4},${y - 10.5}Z`} fill="#7C6CF0" />
      <text x={x} y={y - 16} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">{t}</text>
    </g>
  );
};
const Pin = ({ color, children }) => {
  const id = useSvgId();
  return (
    <span className="relative block h-[62px] w-[54px]">
      <svg viewBox="0 0 56 66" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs><Grad id={id} color={color} /></defs>
        <path d="M28 3a25 25 0 0 1 17.7 42.7L28 63 10.3 45.7A25 25 0 0 1 28 3z" fill={SURFACE} stroke={`url(#${id})`} strokeWidth="4" style={{ filter: `drop-shadow(0 0 6px ${color}AA)` }} />
      </svg>
      <span className="absolute inset-x-0 top-[14px] text-center">{children}</span>
    </span>
  );
};

export const GrowthCard = ({ months, before, onPick, className = '' }) => {
  const id = useSvgId();
  const orders = months.reduce((s, m) => s + m.orders, 0);
  const revenue = months.reduce((s, m) => s + m.revenue, 0);
  const last = months[months.length - 1];
  const prev = months[months.length - 2];
  const growth = prev?.revenue > 0 ? ((last.revenue - prev.revenue) / prev.revenue) * 100 : null;
  const up = growth == null || growth >= 0;
  const PIN = [NEON.cyan, NEON.violet, NEON.pink];
  return (
    <Card className={className} icon={TrendingUp} tint={NEON.violet} title="Last 3 months"
      subtitle={`${months[0]?.full} to ${last?.full}, completed months`}
      action={growth != null && (
        <span className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${up ? 'bg-emerald-100 text-emerald-800' : 'bg-pink-100 text-pink-800'}`}>
          {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}{up ? '+' : '−'}{Math.abs(growth).toFixed(0)}%
        </span>
      )}
      footer={
        <p className={`text-sm font-medium text-center ${growth == null ? 'text-slate-600' : up ? 'text-emerald-800' : 'text-pink-800'}`}>
          {growth == null ? 'No orders in the month before to compare.' : `Order value ${up ? 'grew' : 'fell'} ${Math.abs(growth).toFixed(1)}% in ${last.full} vs ${prev.full}`}
        </p>
      }>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[['Orders', num(orders)], ['Order value', inr(revenue)], ['Orders a month', num(orders / (months.length || 1))]].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-white/60 py-2">
            <div className="text-base font-bold tabular-nums text-slate-900">{v}</div>
            <div className="text-[11px] text-slate-600">{k}</div>
          </div>
        ))}
      </div>
      <div className="h-40 mt-3 -mx-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={months} margin={{ top: 34, right: 34, left: 34, bottom: 0 }}
            onClick={(e) => { const p = e?.activePayload?.[0]?.payload; if (p) onPick(p); }}>
            <defs>
              <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#4BE3FF" /><stop offset="50%" stopColor="#8B7CFF" /><stop offset="100%" stopColor="#FF3CAC" /></linearGradient>
              <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8B7CFF" stopOpacity="0.45" /><stop offset="100%" stopColor="#8B7CFF" stopOpacity="0" /></linearGradient>
            </defs>
            <CartesianGrid {...grid} />
            <XAxis dataKey="short" axisLine={false} tickLine={false} tick={tick} />
            <YAxis hide domain={[0, 'dataMax']} />
            <Tooltip cursor={{ stroke: 'rgba(15,23,42,0.2)', strokeDasharray: '3 3' }}
              content={<Tip hint={null} rows={(d) => [['Order value', inr(d.revenue), NEON.violet], ['Orders', num(d.orders)]]} />} />
            <Area type="monotone" dataKey="revenue" stroke={`url(#${id}s)`} strokeWidth={3} fill={`url(#${id}f)`}
              dot={{ r: 5, fill: SURFACE, stroke: '#7C6CF0', strokeWidth: 2.5 }} activeDot={{ r: 7, fill: '#FF3CAC', stroke: '#fff', strokeWidth: 2, style: { cursor: 'pointer' } }}
              style={{ filter: 'drop-shadow(0 0 8px rgba(139,124,255,0.6))' }}>
              <LabelList dataKey="revenue" content={Bubble} />
            </Area>
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <ul className="relative mt-4 grid grid-cols-3 gap-2">
        <span aria-hidden className="absolute left-[16%] right-[16%] top-[70px] border-t-2 border-dotted border-slate-300" />
        {months.map((m, i) => {
          const base = i === 0 ? before : months[i - 1];
          const ch = base ? m.orders - base.orders : null;
          return (
            <li key={m.full}>
              <button type="button" onClick={() => onPick(m)} className="w-full flex flex-col items-center rounded-xl py-1 hover:bg-white/70">
                <Pin color={PIN[i % PIN.length]}><span className="text-[13px] font-bold text-slate-900">{m.short}</span></Pin>
                <span className="relative z-[1] mt-1 h-2.5 w-2.5 rounded-full ring-4 ring-white" style={{ background: PIN[i % PIN.length] }} />
                <span className="mt-1.5 text-lg font-bold tabular-nums text-slate-900 leading-tight">{m.orders}</span>
                <span className="text-[11px] text-slate-600">orders</span>
                {ch != null && ch !== 0 && (
                  <span className={`mt-1 rounded-full px-1.5 text-[11px] font-semibold ${ch > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-pink-100 text-pink-800'}`}>{ch > 0 ? '↑' : '↓'} {Math.abs(ch)}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
};

/* ── Top products: 3D columns by sales value, then picture cards ────────── */
const MEDALS = ['#F5B400', '#B8C2D6', '#D9874A'];
const ProductPicture = ({ src, name, color }) => {
  const [broken, setBroken] = useState(false);
  if (src && !broken) return <img src={assetUrl(src)} alt={name} onError={() => setBroken(true)} className="h-16 w-16 rounded-2xl object-cover ring-2 ring-white bg-white" />;
  return (
    <span className="h-16 w-16 rounded-2xl grid place-items-center text-white" style={{ background: cssGrad(color, 135) }}>
      <Package className="h-7 w-7" />
    </span>
  );
};

const Columns3D = ({ items, onPick }) => {
  const id = useSvgId();
  const [hover, setHover] = useState(null);
  const W = 400; const base = 236; const top = 40;
  const slot = W / Math.max(items.length, 1);
  const cw = Math.min(50, slot * 0.5); const d = cw * 0.42; const rise = d * 0.55;
  const max = Math.max(...items.map((p) => p.revenue), 1);
  return (
    <svg viewBox={`0 0 ${W} ${base + 30}`} className="w-full h-auto" role="img" aria-label={items.map((p) => `${p.name} ${inr(p.revenue)}`).join(', ')}>
      <defs>{items.map((p, i) => <Grad key={p.name} id={`${id}${i}`} color={p.color} />)}</defs>
      {items.map((p, i) => {
        const h = Math.max(10, (p.revenue / max) * (base - top - rise));
        const x = i * slot + (slot - cw - d) / 2; const y = base - h;
        const [light, dark] = grad(p.color);
        return (
          <g key={p.name} onClick={() => onPick(p)} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className="cursor-pointer"
            opacity={hover != null && hover !== i ? 0.5 : 1} style={{ transition: 'opacity .2s' }}>
            <title>{`${p.name}: ${inr(p.revenue)}, ${p.quantity} units, ${p.orders} orders`}</title>
            <ellipse cx={x + (cw + d) / 2} cy={base + 2} rx={(cw + d) / 1.6} ry={5} fill={p.color} opacity="0.25" />
            <path d={`M${x + cw},${y} L${x + cw + d},${y - rise} L${x + cw + d},${base - rise} L${x + cw},${base}Z`} fill={dark} />
            <path d={`M${x + cw},${y} L${x + cw + d},${y - rise} L${x + cw + d},${base - rise} L${x + cw},${base}Z`} fill="#000" opacity="0.3" />
            <rect x={x} y={y} width={cw} height={h} fill={`url(#${id}${i})`} />
            <path d={`M${x},${y} L${x + d},${y - rise} L${x + cw + d},${y - rise} L${x + cw},${y}Z`} fill={light} />
            <text x={x + (cw + d) / 2} y={y - rise - 10} textAnchor="middle" fontSize="14" fontWeight="600" fill="#0F172A">{inr(p.revenue)}</text>
            <text x={x + cw / 2} y={base - 8} textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff" opacity="0.9">{`0${i + 1}`}</text>
            <text x={x + (cw + d) / 2} y={base + 22} textAnchor="middle" fontSize="11" fill={SOFT}>{p.name.length > 12 ? `${p.name.slice(0, 11)}…` : p.name}</text>
          </g>
        );
      })}
    </svg>
  );
};

export const TopProductsCard = ({ products, total, onPick, onViewAll, basedOn, className = '' }) => {
  const top = products.slice(0, 5).map((p, i) => ({ ...p, color: ORDER[i], full: p.name }));
  return (
    <Card className={className} icon={Trophy} tint={NEON.pink} title="Top products" subtitle="Ranked by sales value in this period"
      action={total > 0 && onViewAll && (
        <button type="button" onClick={onViewAll} className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-white/70 hover:bg-white px-3 min-h-[2.25rem] text-xs font-semibold text-slate-900">
          View all ({total})<ChevronRight className="h-3.5 w-3.5" />
        </button>
      )}>
      {!top.length ? <Empty>No products ordered in this period.</Empty> : (
        <div className="grid lg:grid-cols-[1.3fr_1fr] gap-5 items-center">
          <Columns3D items={top} onPick={onPick} />
          <ol className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2.5">
            {top.slice(0, 3).map((p, i) => (
              <li key={p.name}>
                <button type="button" onClick={() => onPick(p)}
                  className="relative w-full rounded-2xl border border-slate-200/80 bg-white/50 p-2.5 flex items-center gap-3 text-left hover:bg-white/90 transition-colors">
                  <span className="relative shrink-0">
                    <ProductPicture src={p.image} name={p.name} color={p.color} />
                    <span className="absolute -top-1.5 -left-1.5 h-6 w-6 rounded-full grid place-items-center text-white shadow ring-2 ring-white" style={{ background: MEDALS[i] }}>
                      <Medal className="h-3.5 w-3.5" aria-label={`Rank ${i + 1}`} />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug text-slate-900 truncate" title={p.name}>{p.name}</span>
                    <span className="mt-1 flex items-center gap-1.5 text-sm font-bold text-slate-900 tabular-nums"><Swatch color={p.color} round />{inr(p.revenue)}</span>
                    <span className="block text-xs text-slate-600 tabular-nums">{num(p.quantity)} units · {p.orders} {p.orders === 1 ? 'order' : 'orders'}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
      {top.length > 0 && <p className="mt-3 text-xs text-slate-600">From {num(basedOn)} orders in this period. Click a product to see its orders.</p>}
    </Card>
  );
};

/* ── Where orders come from: concentric neon arcs, one ring per client group */
const Arcs = ({ rows, orders }) => {
  const id = useSvgId();
  const S = 210; const cx = S / 2; const sw = 10; const gap = 15;
  const max = Math.max(...rows.map((r) => r.revenue), 1);
  return (
    <div className="relative mx-auto" style={{ width: S, height: S }}>
      <svg viewBox={`0 0 ${S} ${S}`} width={S} height={S} role="img" aria-label={rows.map((r) => `${r.label} ${inr(r.revenue)}`).join(', ')}>
        <defs>{rows.map((r, i) => <Grad key={r.key} id={`${id}${i}`} color={r.color} horizontal />)}</defs>
        {rows.map((r, i) => {
          const rad = cx - sw / 2 - 2 - i * gap;
          const c = 2 * Math.PI * rad; const sweep = 0.75 * c;
          const len = r.revenue > 0 ? Math.max(4, (r.revenue / max) * sweep) : 0;
          return (
            <g key={r.key} transform={`rotate(135 ${cx} ${cx})`} onClick={r.onClick} className="cursor-pointer">
              <circle cx={cx} cy={cx} r={rad} fill="none" stroke="rgba(15,23,42,0.07)" strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${sweep} ${c}`} />
              {len > 0 && <circle cx={cx} cy={cx} r={rad} fill="none" stroke={`url(#${id}${i})`} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${len} ${c}`} style={{ filter: `drop-shadow(0 0 4px ${r.color}AA)` }} />}
            </g>
          );
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center pointer-events-none">
        <span className="text-center">
          <span className="block text-lg font-bold text-slate-900 tabular-nums">{num(orders)}</span>
          <span className="block text-[11px] text-slate-600">orders</span>
        </span>
      </div>
    </div>
  );
};

export const ClientMixCard = ({ rows, className = '' }) => {
  const orders = rows.reduce((s, r) => s + r.orders, 0);
  const revenue = rows.reduce((s, r) => s + r.revenue, 0);
  return (
    <Card className={className} icon={Users} tint={NEON.cyan} title="Where orders come from" subtitle="Retail, renewals, agents and partners">
      {orders === 0 ? <Empty>No orders in this period.</Empty> : (
        <div className="flex flex-col gap-4">
          <Arcs rows={rows} orders={orders} />
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.key}>
                <button type="button" onClick={r.onClick} className="w-full flex items-center gap-2 text-left rounded-full hover:brightness-110">
                  <span className="flex-1 min-w-0 flex items-center gap-2 rounded-full pl-3 pr-1 py-1 text-sm font-semibold text-white" style={{ background: cssGrad(r.color), boxShadow: `0 0 14px -4px ${r.color}` }}>
                    <span className="flex-1 truncate drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]">{r.label}</span>
                    <span className="h-7 min-w-[1.75rem] px-1.5 rounded-full grid place-items-center bg-white text-xs font-bold text-slate-900 tabular-nums ring-2 ring-slate-200" title={`${r.orders} orders`}>{num(r.orders)}</span>
                  </span>
                  <span className="w-20 text-right tabular-nums text-sm font-semibold text-slate-900">{inr(r.revenue)}<span className="block text-[11px] font-normal text-slate-600">{pct(r.revenue, revenue)}%</span></span>
                </button>
              </li>
            ))}
          </ul>
          <p className="-mt-1 text-[11px] text-slate-600">Circle shows number of orders; right side shows order value and its share.</p>
        </div>
      )}
    </Card>
  );
};

/* ── Appointments: neon spikes, with a share ring under each ────────────── */
const SHORT = { completed: 'Done', pending: 'Pending', progress: 'Ongoing', cancelled: 'Missed' };
const Spikes = ({ parts }) => {
  const id = useSvgId();
  const [hover, setHover] = useState(null);
  const W = 320; const base = 150; const top = 30;
  const slot = W / parts.length; const half = Math.min(26, slot * 0.32);
  const max = Math.max(...parts.map((p) => p.value), 1);
  return (
    <svg viewBox={`0 0 ${W} ${base + 4}`} className="w-full h-auto" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
      <defs>{parts.map((p, i) => <Grad key={p.key} id={`${id}${i}`} color={p.color} />)}</defs>
      <line x1="0" x2={W} y1={base} y2={base} stroke="rgba(15,23,42,0.12)" />
      {parts.map((p, i) => {
        const cx = slot * i + slot / 2;
        const h = p.value > 0 ? Math.max(14, (p.value / max) * (base - top)) : 4;
        return (
          <g key={p.key} onClick={p.onClick} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className="cursor-pointer"
            opacity={hover != null && hover !== i ? 0.5 : 1} style={{ transition: 'opacity .2s' }}>
            <title>{`${p.label}: ${p.value}`}</title>
            <path d={`M${cx - half},${base} L${cx},${base - h} L${cx},${base}Z`} fill={`url(#${id}${i})`} />
            <path d={`M${cx},${base - h} L${cx + half},${base} L${cx},${base}Z`} fill={`url(#${id}${i})`} />
            <path d={`M${cx},${base - h} L${cx + half},${base} L${cx},${base}Z`} fill="#000" opacity="0.28" />
            <text x={cx} y={base - h - 8} textAnchor="middle" fontSize="15" fontWeight="700" fill="#0F172A">{p.value}</text>
          </g>
        );
      })}
    </svg>
  );
};

export const AppointmentsCard = ({ parts, onAll, className = '' }) => {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <Card className={className} icon={CalendarCheck} tint={NEON.violet} title="Appointments" subtitle="Client meetings created in this period"
      action={total > 0 && (
        <button type="button" onClick={onAll} className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-white/70 hover:bg-white px-3 min-h-[2.25rem] text-xs font-semibold text-slate-900">
          All {num(total)}<ChevronRight className="h-3.5 w-3.5" />
        </button>
      )}>
      {total === 0 ? <Empty>No appointments in this period.</Empty> : (
        <div className="flex flex-col gap-2">
          <Spikes parts={parts} />
          <ul className="grid grid-cols-4 gap-1">
            {parts.map((p) => (
              <li key={p.key}>
                <button type="button" onClick={p.onClick} className="w-full flex flex-col items-center gap-1 rounded-xl py-1.5 hover:bg-white/70" aria-label={`${p.label}: ${p.value}, ${pct(p.value, total)}%`}>
                  <Ring value={pct(p.value, total)} color={p.color} size={46} stroke={5}>
                    <span className="text-[10px] font-bold text-slate-900 tabular-nums">{pct(p.value, total)}%</span>
                  </Ring>
                  <span className="text-[11px] font-medium text-slate-700">{SHORT[p.key] || p.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
};

/* ── Top sales people ───────────────────────────────────────────────────── */
export const TopPeopleCard = ({ rows, onPick, className = '' }) => {
  const max = Math.max(...rows.map((r) => r.revenue), 1);
  return (
    <Card className={className} icon={Medal} tint={NEON.orange} title="Top sales people" subtitle="Their order value, and how much their clients still have to pay">
      {!rows.length ? <Empty>No orders in this period.</Empty> : (
        <ol className="space-y-3">
          {rows.map((r, i) => {
            const color = ORDER[i % ORDER.length];
            return (
              <li key={r.id}>
                <button type="button" onClick={() => onPick(r)} className="w-full flex items-center gap-3 text-left rounded-xl -mx-2 px-2 py-1.5 hover:bg-white/70">
                  <span className="relative shrink-0">
                    {r.photo
                      ? <img src={assetUrl(r.photo)} alt="" className="h-10 w-10 rounded-full object-cover ring-2" style={{ '--tw-ring-color': color }} />
                      : <span className="h-10 w-10 rounded-full grid place-items-center text-sm font-semibold text-white" style={{ background: cssGrad(color, 135) }}>{initialsOf(r.name)}</span>}
                    {i < 3 && <span className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full grid place-items-center text-[10px] font-bold text-white ring-2 ring-white" style={{ background: MEDALS[i] }}>{i + 1}</span>}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">{r.name}</span>
                      <span className="tabular-nums text-sm font-bold text-slate-900">{inr(r.revenue)}</span>
                    </span>
                    <span className="mt-1.5 block h-2.5 rounded-full bg-slate-200/70 overflow-hidden">
                      <span className="block h-full rounded-full" style={{ width: `${(r.revenue / max) * 100}%`, background: cssGrad(color), boxShadow: `0 0 10px ${color}88` }} />
                    </span>
                    <span className="mt-1 flex justify-between text-[11px] text-slate-600 tabular-nums">
                      <span>{r.orders} orders</span>
                      <span>{r.due > 0 ? `${inr(r.due)} pending` : 'Nothing pending'}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
};

/* ── Prospective clients: one person icon per prospect, coloured by group ─ */
const Person = ({ color }) => (
  <svg viewBox="0 0 16 22" className="h-[22px] w-4" aria-hidden>
    <circle cx="8" cy="4.5" r="3.6" fill={color} />
    <path d="M2 21v-7.2A4.8 4.8 0 0 1 6.8 9h2.4A4.8 4.8 0 0 1 14 13.8V21z" fill={color} />
  </svg>
);

export const ProspectsCard = ({ parts, className = '' }) => {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const per = Math.max(1, Math.ceil(total / 48));
  const icons = parts.flatMap((p) => Array.from({ length: Math.ceil(p.value / per) }, (_, i) => ({ key: `${p.key}${i}`, color: p.color })));
  return (
    <Card className={className} icon={Target} tint={NEON.pink} title="Prospective clients" subtitle="Prospects by how likely they are to buy"
      action={total > 0 && <Pill>{num(total)} prospects</Pill>}>
      {total === 0 ? <Empty>No prospects in this period.</Empty> : (
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl bg-white/50 p-3">
            <div className="flex flex-wrap gap-x-1.5 gap-y-1 justify-center" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
              {icons.map((ic) => <Person key={ic.key} color={ic.color} />)}
            </div>
            <p className="mt-2 text-center text-[11px] text-slate-600">{per === 1 ? 'Each figure is one prospect' : `Each figure is about ${per} prospects`}</p>
          </div>
          <Legend parts={parts} />
        </div>
      )}
    </Card>
  );
};
