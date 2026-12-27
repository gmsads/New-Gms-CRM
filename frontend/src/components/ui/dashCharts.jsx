// Chart cards for the home dashboard: donut, gauge, columns and ranked product bars.
// Brand colours only; every chart has a hover/tap readout and a labelled legend,
// so nothing is told by colour alone.
import { useState } from 'react';
import {
  ResponsiveContainer, PieChart, Pie, Cell, RadialBarChart, RadialBar, PolarAngleAxis,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LabelList, AreaChart, Area,
} from 'recharts';
import { ChartCard } from './viz';
import { LOGO, LOGO_GRADIENT, RAMP6, onRamp } from './brand';

const TIP = {
  contentStyle: { background: 'rgba(47,42,116,0.96)', border: 'none', borderRadius: 14, boxShadow: '0 12px 32px rgba(32,35,90,0.35)', padding: '10px 14px' },
  labelStyle: { color: '#fff', fontWeight: 700, fontSize: 13, marginBottom: 2 },
  itemStyle: { color: '#DDE8F6', fontSize: 12, fontWeight: 600 },
  cursor: { fill: 'rgba(20,121,194,0.07)' },
};

const pctOf = (v, t) => (t > 0 ? Math.round((v / t) * 100) : 0);

/**
 * Donut with the total (or the hovered slice) in the middle and a legend underneath.
 * parts: [{ key, label, value, color, onClick? }]
 */
export function DonutCard({ title, subtitle, parts, centerLabel = 'Total', format = (v) => v, empty = 'Nothing in this period.', className = '' }) {
  const [active, setActive] = useState(null);
  const total = parts.reduce((s, p) => s + p.value, 0);
  const shown = active != null ? parts[active] : null;
  return (
    <ChartCard title={title} subtitle={subtitle} className={className}>
      {total === 0 ? <p className="text-sm text-paper-500 py-10 text-center">{empty}</p> : (
        <>
          <div className="relative h-[200px]" onMouseLeave={() => setActive(null)}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={parts.filter((p) => p.value > 0)}
                  dataKey="value"
                  nameKey="label"
                  innerRadius="66%"
                  outerRadius="92%"
                  paddingAngle={3}
                  cornerRadius={8}
                  stroke="none"
                  startAngle={90}
                  endAngle={-270}
                  isAnimationActive
                  onMouseEnter={(_, i) => setActive(parts.findIndex((p) => p.key === parts.filter((x) => x.value > 0)[i].key))}
                  onClick={(d) => d?.payload?.onClick?.()}
                >
                  {parts.filter((p) => p.value > 0).map((p) => (
                    <Cell key={p.key} fill={p.color} opacity={shown && shown.key !== p.key ? 0.35 : 1} className={p.onClick ? 'cursor-pointer' : ''} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className={`${String(format(shown ? shown.value : total)).length > 6 ? 'text-xl' : 'text-[28px]'} font-bold leading-none tabular-nums text-paper-900`}>{format(shown ? shown.value : total)}</span>
              <span className="mt-1 text-xs font-medium text-paper-500 max-w-[110px] truncate">{shown ? `${shown.label} · ${pctOf(shown.value, total)}%` : centerLabel}</span>
            </div>
          </div>
          <ul className="mt-3 space-y-1.5">
            {parts.map((p, i) => (
              <li key={p.key}>
                <button
                  type="button"
                  onClick={p.onClick}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  className="w-full flex items-center gap-2.5 rounded-xl px-2 py-1.5 -mx-2 text-sm hover:bg-paper-50 text-left"
                >
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: p.color }} />
                  <span className="flex-1 min-w-0 truncate text-paper-700">{p.label}</span>
                  <span className="font-semibold tabular-nums text-paper-900">{format(p.value)}</span>
                  <span className="w-10 text-right text-xs tabular-nums text-paper-500">{pctOf(p.value, total)}%</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </ChartCard>
  );
}

/** Half-circle gauge for one percentage, with figures underneath. stats: [{ label, value, tone? }] */
export function GaugeCard({ title, subtitle, percent, caption, stats = [], color = '#2559A7', className = '' }) {
  const p = Math.max(0, Math.min(100, Math.round(percent || 0)));
  const id = `g-${title.replace(/\W/g, '')}`;
  return (
    <ChartCard title={title} subtitle={subtitle} className={className}>
      <div className="relative h-[170px]">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart cx="50%" cy="85%" innerRadius="115%" outerRadius="160%" startAngle={180} endAngle={0} data={[{ value: p }]} barSize={18}>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={color} stopOpacity={0.55} />
                <stop offset="100%" stopColor={color} />
              </linearGradient>
            </defs>
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} angleAxisId={0} />
            <RadialBar dataKey="value" cornerRadius={12} fill={`url(#${id})`} background={{ fill: '#EEF0F6' }} angleAxisId={0} />
          </RadialBarChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center">
          <div className="text-[40px] font-bold leading-none tabular-nums text-paper-900">{p}<span className="text-xl text-paper-400">%</span></div>
          {caption && <div className="mt-1 text-xs text-paper-500">{caption}</div>}
        </div>
      </div>
      {stats.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl bg-paper-50 px-3 py-2.5">
              <div className="text-[11px] font-medium text-paper-500">{s.label}</div>
              <div className={`text-base font-bold tabular-nums ${s.tone || 'text-paper-900'}`}>{s.value}</div>
            </div>
          ))}
        </div>
      )}
    </ChartCard>
  );
}

/** Vertical columns, one colour per row, value on top. rows: [{ key, label, value, sub?, color, onClick? }] */
export function ColumnsCard({ title, subtitle, rows, format = (v) => v, valueName = 'Value', empty = 'Nothing in this period.', className = '' }) {
  const data = rows.filter((r) => r.value > 0);
  return (
    <ChartCard title={title} subtitle={subtitle} className={className}>
      {!data.length ? <p className="text-sm text-paper-500 py-10 text-center">{empty}</p> : (
        <div className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 22, right: 4, left: -18, bottom: 0 }}>
              <defs>
                {data.map((r) => (
                  <linearGradient key={r.key} id={`col-${r.key.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={r.color} />
                    <stop offset="100%" stopColor={r.color} stopOpacity={0.55} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid vertical={false} stroke="#EEF0F6" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#6B7280' }} interval="preserveStartEnd" minTickGap={10} />
              <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#9CA3AF' }} tickFormatter={(v) => (v === 0 ? '0' : format(v))} width={60} />
              <Tooltip {...TIP} formatter={(v, _n, item) => [`${format(v)}${item.payload.sub ? ` · ${item.payload.sub}` : ''}`, valueName]} />
              <Bar dataKey="value" radius={[10, 10, 4, 4]} maxBarSize={46} onClick={(d) => d?.onClick?.()} className="cursor-pointer">
                {data.map((r) => <Cell key={r.key} fill={`url(#col-${r.key.replace(/\W/g, '')})`} />)}
                <LabelList dataKey="value" content={({ x, y, width, value }) => width >= 16 && <text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={11} fontWeight={700} fill="#2A2470">{format(value)}</text>} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
}

const MEDAL = ['#EDA52E', '#A5A9E2', '#C98B5A'];

/** Ranked list with gradient bars and medals for the top three. rows: [{ key, label, value, display, sub? }] */
export function RankCard({ title, subtitle, rows, empty = 'Nothing in this period.', className = '' }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  return (
    <ChartCard title={title} subtitle={subtitle} className={className}>
      {!rows.length || max === 0 ? <p className="text-sm text-paper-500 py-10 text-center">{empty}</p> : (
        <ol className="space-y-3.5">
          {rows.map((r, i) => (
            <li key={r.key} className="flex items-center gap-3">
              <span
                className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-xs font-bold ${i < 3 ? 'text-white shadow-sm' : 'bg-paper-100 text-paper-500'}`}
                style={i < 3 ? { background: `linear-gradient(135deg, ${MEDAL[i]}, ${MEDAL[i]}cc)` } : undefined}
              >{i + 1}</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-medium text-paper-800" title={r.label}>{r.label}</span>
                  <span className="shrink-0 font-bold tabular-nums text-paper-900">{r.display}</span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-paper-100 overflow-hidden">
                  <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.max(4, (r.value / max) * 100)}%`, background: `linear-gradient(90deg, ${LOGO.azure}, ${LOGO.indigo})` }} />
                </div>
                {r.sub && <div className="mt-1 text-[11px] text-paper-500">{r.sub}</div>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </ChartCard>
  );
}

/* ── Style 2: funnel, rings, area trend, needle gauge, progress list ───────────── */
// Light at the wide top, darkest at Won.
const FUNNEL_COLORS = RAMP6;

/**
 * Funnel drawn as stacked trapezoids, each as wide as its count (with a floor so the
 * small end stays readable). levels: [{ key, label, hint, value }]; first level = 100%.
 */
export function FunnelCard({ title, subtitle, levels, onPick, empty = 'Nothing in this period.', className = '', glass = false }) {
  // glass: same funnel in a frosted card for the owner dashboard (only the frame changes).
  const Frame = glass ? GlassFrame : ChartCard;
  const dark = false;
  const [hover, setHover] = useState(null);
  const top = levels[0]?.value || 0;
  const W = 520; const rowH = 46; const gap = 5; const H = levels.length * (rowH + gap);
  const minW = 0.2;
  const widthOf = (v) => (top ? Math.max(minW, v / top) : minW) * W;
  return (
    <Frame title={title} subtitle={subtitle} className={className}>
      {!top ? <p className={`text-sm py-10 text-center ${dark ? 'text-[#A3AAD6]' : 'text-paper-500'}`}>{empty}</p> : (
        <div className="grid gap-5 md:grid-cols-[minmax(0,230px)_1fr] md:items-center">
          <ol className="space-y-1">
            {levels.map((l, i) => (
              <li key={l.key}>
                <button
                  type="button"
                  onClick={() => onPick?.(l)}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className={`w-full flex items-center gap-3 rounded-xl px-2.5 py-1.5 text-left transition-colors ${hover === i ? (dark ? 'bg-white/5' : 'bg-paper-50') : ''}`}
                >
                  <span className="w-11 shrink-0 rounded-lg py-1 text-center text-xs font-bold tabular-nums" style={{ background: FUNNEL_COLORS[i % FUNNEL_COLORS.length], color: onRamp(FUNNEL_COLORS[i % FUNNEL_COLORS.length]) }}>
                    {Math.round((l.value / top) * 100)}%
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-semibold truncate ${dark ? 'text-white' : 'text-paper-900'}`}>{l.label}</span>
                    {l.hint && <span className={`block text-[11px] truncate ${dark ? 'text-[#A3AAD6]' : 'text-paper-500'}`}>{l.hint}</span>}
                  </span>
                  <span className={`text-sm font-bold tabular-nums ${dark ? 'text-white' : 'text-paper-900'}`}>{l.value}</span>
                </button>
              </li>
            ))}
          </ol>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={levels.map((l) => `${l.label} ${l.value}`).join(', ')}>
            <defs>
              {levels.map((l, i) => (
                <linearGradient key={l.key} id={`fn-${i}`} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor={FUNNEL_COLORS[i % FUNNEL_COLORS.length]} stopOpacity="0.85" />
                  <stop offset="50%" stopColor={FUNNEL_COLORS[i % FUNNEL_COLORS.length]} />
                  <stop offset="100%" stopColor={FUNNEL_COLORS[i % FUNNEL_COLORS.length]} stopOpacity="0.85" />
                </linearGradient>
              ))}
            </defs>
            {levels.map((l, i) => {
              const wTop = widthOf(l.value);
              const wBot = i < levels.length - 1 ? widthOf(levels[i + 1].value) : wTop * 0.8;
              const y = i * (rowH + gap);
              const pts = [[(W - wTop) / 2, y], [(W + wTop) / 2, y], [(W + wBot) / 2, y + rowH], [(W - wBot) / 2, y + rowH]];
              return (
                <g key={l.key} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => onPick?.(l)} className="cursor-pointer">
                  <path
                    d={`M${pts.map((p) => p.join(',')).join(' L')} Z`}
                    fill={`url(#fn-${i})`}
                    stroke={dark ? '#181B3A' : '#fff'}
                    strokeWidth="2"
                    strokeLinejoin="round"
                    opacity={hover != null && hover !== i ? 0.45 : 1}
                    style={{ transition: 'opacity .2s' }}
                  />
                  <text x={W / 2} y={y + rowH / 2 + 5} textAnchor="middle" fontSize="14" fontWeight="700" fill={onRamp(FUNNEL_COLORS[i % FUNNEL_COLORS.length])} style={{ pointerEvents: 'none' }}>
                    {Math.min(wTop, wBot) > 150 ? `${l.label} · ${l.value}` : l.value}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </Frame>
  );
}

/** Frosted-glass card frame for the owner dashboard. */
const GlassFrame = ({ title, subtitle, children, className = '' }) => (
  <section className={`relative rounded-3xl border border-white/80 bg-white/55 backdrop-blur-xl shadow-[0_10px_40px_-16px_rgba(49,46,129,0.28)] p-4 sm:p-5 flex flex-col min-w-0 ${className}`}>
    <header className="mb-4">
      <h3 className="text-[15px] font-semibold text-slate-900 leading-snug">{title}</h3>
      {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
    </header>
    <div className="flex-1 min-w-0 flex flex-col">{children}</div>
  </section>
);

/** Row of progress rings. items: [{ key, label, hint, percent, color, onClick? }] */
export function RingsCard({ title, subtitle, items, className = '' }) {
  const r = 34; const c = 2 * Math.PI * r;
  return (
    <ChartCard title={title} subtitle={subtitle} className={className}>
      <div className="my-auto grid grid-cols-2 sm:grid-cols-4 gap-3">
        {items.map((it) => {
          const p = Math.max(0, Math.min(100, Math.round(it.percent || 0)));
          return (
            <button key={it.key} type="button" onClick={it.onClick} className="group rounded-2xl bg-paper-50 hover:bg-ink-50/60 p-3 flex flex-col items-center text-center transition-colors">
              <svg viewBox="0 0 84 84" className="h-[88px] w-[88px] -rotate-90" aria-hidden="true">
                <circle cx="42" cy="42" r={r} fill="none" stroke="#E3ECF6" strokeWidth="7" />
                {p > 0 && <circle cx="42" cy="42" r={r} fill="none" stroke={it.color} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(c * p) / 100} ${c}`} style={{ transition: 'stroke-dasharray 1s cubic-bezier(.2,.8,.2,1)' }} />}
              </svg>
              <span className="-mt-[60px] mb-[30px] text-lg font-bold tabular-nums" style={{ color: it.color }}>{p}%</span>
              <span className="mt-2 text-[13px] font-semibold text-paper-900 leading-tight">{it.label}</span>
              {it.hint && <span className="mt-0.5 text-[11px] text-paper-500 leading-snug">{it.hint}</span>}
              <span className="mt-2 h-1 w-10 rounded-full" style={{ background: it.color }} />
            </button>
          );
        })}
      </div>
    </ChartCard>
  );
}

/**
 * Smooth area trend for one series, with summary chips underneath.
 * points: [{ key, label, value, sub? }]; chips: [{ label, value, color }]
 */
export function AreaTrendCard({ title, subtitle, points, chips = [], format = (v) => v, valueName = 'Value', color = LOGO.azure, className = '' }) {
  const id = `area-${title.replace(/\W/g, '')}`;
  const any = points.some((p) => p.value > 0);
  return (
    <ChartCard title={title} subtitle={subtitle} className={className}>
      {!any ? <p className="text-sm text-paper-500 py-10 text-center">Nothing in this period.</p> : (
        <div className="h-[240px] -mx-1">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id={`${id}-l`} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor={LOGO.indigo} />
                  <stop offset="100%" stopColor={LOGO.azure} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#EEF0F6" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#6B7280' }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#9CA3AF' }} tickFormatter={(v) => (v === 0 ? '0' : format(v))} width={60} />
              <Tooltip {...TIP} cursor={{ stroke: color, strokeDasharray: '4 4' }} formatter={(v, _n, item) => [`${format(v)}${item.payload.sub ? ` · ${item.payload.sub}` : ''}`, valueName]} />
              <Area type="monotone" dataKey="value" stroke={`url(#${id}-l)`} strokeWidth={3} fill={`url(#${id})`} dot={{ r: 3.5, fill: '#fff', stroke: color, strokeWidth: 2 }} activeDot={{ r: 6, fill: color, stroke: '#fff', strokeWidth: 2 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
      {chips.length > 0 && (
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {chips.map((ch) => (
            <div key={ch.label} className="flex items-center gap-2 rounded-xl bg-paper-50 px-3 py-2">
              <span className="h-3 w-3 shrink-0 rounded" style={{ background: ch.color }} />
              <span className="min-w-0">
                <span className="block text-sm font-bold tabular-nums text-paper-900 truncate">{ch.value}</span>
                <span className="block text-[11px] text-paper-500 truncate">{ch.label}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </ChartCard>
  );
}

// The logo gradient, azure (low) to indigo (high), one colour per gauge segment.
const NEEDLE_STEPS = ['#1479C2', '#1873BD', '#1C6CB6', '#2065AF', '#245EA9', '#2957A3', '#2D4F9C', '#314894', '#35408D', '#393185'];

/** Semicircle gauge in segments with a needle. buttons: [{ label, value }] shown as two pills. */
export function NeedleGaugeCard({ title, subtitle, percent, caption, pills = [], className = '' }) {
  const p = Math.max(0, Math.min(100, Math.round(percent || 0)));
  const cx = 120; const cy = 120; const R = 92; const segs = 10;
  const pt = (deg, rad) => [cx + rad * Math.cos((Math.PI * deg) / 180), cy - rad * Math.sin((Math.PI * deg) / 180)];
  const arc = (a0, a1, rad) => { const [x0, y0] = pt(a0, rad); const [x1, y1] = pt(a1, rad); return `M${x0},${y0} A${rad},${rad} 0 0 1 ${x1},${y1}`; };
  const needle = 180 - (p / 100) * 180;
  const [nx, ny] = pt(needle, R - 26);
  return (
    <ChartCard title={title} subtitle={subtitle} className={className}>
      <div className="flex flex-col items-center">
        <svg viewBox="0 0 240 140" className="w-full max-w-[300px]" role="img" aria-label={`${p}%`}>
          {Array.from({ length: segs }, (_, i) => {
            const a0 = 180 - i * (180 / segs) - 2; const a1 = 180 - (i + 1) * (180 / segs) + 2;
            const on = (i + 0.5) * (100 / segs) <= p;
            return <path key={i} d={arc(a0, a1, R)} fill="none" stroke={on ? NEEDLE_STEPS[i] : '#E6E8F2'} strokeWidth="18" strokeLinecap="round" />;
          })}
          <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={LOGO.charcoal} strokeWidth="6" strokeLinecap="round" style={{ transition: 'all 1s cubic-bezier(.2,.8,.2,1)' }} />
          <circle cx={cx} cy={cy} r="15" fill="#fff" stroke={LOGO.azure} strokeWidth="6" />
        </svg>
        <div className="-mt-1 text-[34px] font-bold leading-none tabular-nums text-paper-900">{p}%</div>
        {caption && <div className="mt-1 text-xs text-paper-500">{caption}</div>}
        {pills.length > 0 && (
          <div className="mt-4 grid w-full grid-cols-2 gap-2">
            {pills.map((pl, i) => (
              <div key={pl.label} className="rounded-xl px-3 py-2 text-center text-white" style={{ background: i === 0 ? 'linear-gradient(135deg,#1C68B4,#1479C2)' : 'linear-gradient(135deg,#393185,#2559A7)' }}>
                <div className="text-[11px] opacity-85">{pl.label}</div>
                <div className="text-sm font-bold tabular-nums">{pl.value}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ChartCard>
  );
}

/** Labelled progress bars with an insight box at the bottom. rows: [{ key, label, value, display, color, onClick? }] */
export function ProgressListCard({ title, subtitle, rows, insight, className = '' }) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <ChartCard title={title} subtitle={subtitle} className={className}>
      <ul className="space-y-3.5">
        {rows.map((r) => {
          const pc = total ? Math.round((r.value / total) * 100) : 0;
          return (
            <li key={r.key}>
              <button type="button" onClick={r.onClick} className="w-full text-left group">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-semibold group-hover:underline" style={{ color: r.color }}>{r.label}</span>
                  <span className="tabular-nums text-paper-900 font-bold">{r.display ?? r.value} <span className="text-xs font-medium text-paper-500">{pc}%</span></span>
                </div>
                <div className="mt-1.5 h-2.5 rounded-full bg-paper-100 overflow-hidden">
                  <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.max(r.value ? 3 : 0, pc)}%`, background: `linear-gradient(90deg, ${r.color}99, ${r.color})` }} />
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {insight && (
        <div className="mt-5 rounded-2xl p-4 text-white" style={{ background: LOGO_GRADIENT }}>
          <div className="text-sm font-bold">{insight.title}</div>
          <p className="mt-1 text-xs leading-relaxed text-white/90">{insight.text}</p>
        </div>
      )}
    </ChartCard>
  );
}