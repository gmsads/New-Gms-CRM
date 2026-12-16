import React from 'react';
import { SERIES } from './vizTokens';

/*
 * Chart kit. One place for chart colors, axis styling and the small HTML charts the
 * dashboards share. Rules (from the data-viz method):
 *  - one y-axis per chart; two measures get two charts or a tooltip line
 *  - one series = one color (SERIES[0]); categorical hues in this fixed order only
 *  - status colors only when a value means good / pending / bad, always with a label
 *  - values are printed as text next to the marks, so nothing is readable by hover alone
 */

/** Recharts tooltip body: light card, ink text, values in tabular figures. */
export const ChartTooltip = ({ active, payload, label, format = (v) => v, extra }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-paper-200 bg-white px-3 py-2 shadow-lg text-xs min-w-[140px]">
      {label != null && <div className="font-semibold text-paper-900 mb-1">{label}</div>}
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4 tabular-nums">
          <span className="flex items-center gap-1.5 text-paper-500">
            <span className="h-2 w-2 rounded-sm" style={{ background: p.color || p.fill }} />
            {p.name}
          </span>
          <span className="font-semibold text-paper-900">{format(p.value, p)}</span>
        </div>
      ))}
      {extra && extra(payload[0]?.payload)}
    </div>
  );
};

/** Card frame for a chart or metric group. Title in sentence case; subtitle says what is measured. */
export const ChartCard = ({ title, subtitle, action, children, className = '' }) => (
  <section className={`bg-white rounded-2xl border border-paper-200 p-4 sm:p-5 flex flex-col min-w-0 ${className}`}>
    <header className="flex items-start justify-between gap-3 mb-4">
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-paper-900 leading-snug">{title}</h3>
        {subtitle && <p className="text-xs text-paper-500 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </header>
    <div className="flex-1 min-w-0 flex flex-col">{children}</div>
  </section>
);

/**
 * Ranked horizontal bars in plain HTML: label, bar, value. Single color (one series).
 * rows: [{ key, label, value, display?, sub?, onClick? }]
 */
export const RankedBars = ({ rows, color = SERIES[0], format = (v) => v, empty = 'Nothing to show for this period.' }) => {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (!rows.length || max === 0) return <p className="text-sm text-paper-500 py-6 text-center">{empty}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const Row = r.onClick ? 'button' : 'div';
        return (
          <li key={r.key ?? r.label}>
            <Row
              type={r.onClick ? 'button' : undefined}
              onClick={r.onClick}
              className={`w-full text-left group ${r.onClick ? 'cursor-pointer' : ''}`}
            >
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate text-paper-700 group-hover:text-paper-900">{r.label}</span>
                <span className="shrink-0 tabular-nums font-semibold text-paper-900">
                  {r.display ?? format(r.value)}
                  {r.sub && <span className="ml-1.5 font-normal text-paper-500">{r.sub}</span>}
                </span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-paper-100 overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{ width: `${Math.max(r.value > 0 ? 2 : 0, (r.value / max) * 100)}%`, background: color }}
                />
              </div>
            </Row>
          </li>
        );
      })}
    </ul>
  );
};

/**
 * Part-to-whole bar with a labelled legend underneath. Segments are separated by a
 * 2px gap; every segment's count is written in the legend, never only in color.
 * parts: [{ key, label, value, color, icon?, onClick? }]
 */
export const PartBar = ({ parts, total: totalProp, format = (v) => v, height = 'h-3' }) => {
  const total = totalProp ?? parts.reduce((s, p) => s + p.value, 0);
  return (
    <div>
      <div className={`flex w-full gap-[2px] ${height} rounded-full overflow-hidden bg-paper-100`} role="img"
        aria-label={parts.map((p) => `${p.label} ${format(p.value)}`).join(', ')}>
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.key ?? p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} className="h-full first:rounded-l-full last:rounded-r-full" />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-1 gap-1">
        {parts.map((p) => {
          const Row = p.onClick ? 'button' : 'div';
          const Icon = p.icon;
          return (
            <li key={p.key ?? p.label}>
              <Row type={p.onClick ? 'button' : undefined} onClick={p.onClick}
                className={`w-full flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 -mx-2 text-sm ${p.onClick ? 'hover:bg-paper-50 cursor-pointer' : ''}`}>
                <span className="flex items-center gap-2 text-paper-700 min-w-0">
                  {Icon ? <Icon className="h-4 w-4 shrink-0" style={{ color: p.color }} /> : <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: p.color }} />}
                  <span className="truncate">{p.label}</span>
                </span>
                <span className="tabular-nums text-paper-900 font-semibold shrink-0">
                  {format(p.value)}
                  {total > 0 && <span className="ml-2 font-normal text-paper-500 w-10 inline-block text-right">{Math.round((p.value / total) * 100)}%</span>}
                </span>
              </Row>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/** A row of figures separated by hairlines, for secondary numbers under a heading. */
export const FigureStrip = ({ items }) => (
  <dl className="grid grid-cols-2 sm:grid-cols-4 bg-white rounded-2xl border border-paper-200 divide-paper-200 overflow-hidden
    [&>div]:border-paper-200 [&>div:nth-child(odd)]:border-r sm:[&>div]:border-r sm:[&>div:last-child]:border-r-0 [&>div:nth-child(-n+2)]:border-b sm:[&>div:nth-child(-n+2)]:border-b-0">
    {items.map((it) => {
      const Box = it.onClick ? 'button' : 'div';
      return (
        <div key={it.label} className="min-w-0">
          <Box type={it.onClick ? 'button' : undefined} onClick={it.onClick}
            className={`w-full h-full text-left p-4 sm:p-5 ${it.onClick ? 'hover:bg-paper-50 cursor-pointer' : ''}`}>
            <dt className="text-xs text-paper-500 flex items-center gap-1.5">
              {it.icon && <it.icon className="h-3.5 w-3.5" />}
              {it.label}
            </dt>
            <dd className="mt-1.5 text-2xl font-semibold text-paper-900 tracking-tight truncate">{it.value}</dd>
            {it.note && <dd className="mt-0.5 text-xs text-paper-500 truncate">{it.note}</dd>}
          </Box>
        </div>
      );
    })}
  </dl>
);
