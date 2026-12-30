/* One calculation for the ledger page, its PDF, print and Excel, so every copy shows the same totals. */
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const money = (n) => r2(n).toLocaleString('en-IN', { minimumFractionDigits: r2(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
/** '2026-12-30' to '30 Dec 2026' */
export const niceDate = (d) => {
  if (!d) return '';
  const [y, m, x] = d.split('-').map(Number);
  return `${String(x).padStart(2, '0')} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`;
};
export const daysBetween = (a, b) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5));
const later = (a, b) => (a > b ? a : b);
const sum = (list, f) => r2(list.reduce((s, x) => s + f(x), 0));

/** Indian financial year (April to March) that a day falls in. */
const yearStart = (day) => (Number(day.slice(5, 7)) >= 4 ? Number(day.slice(0, 4)) : Number(day.slice(0, 4)) - 1);
export const periodsFor = (today) => {
  const y = yearStart(today);
  return [
    { id: 'all', label: 'All time', from: '', to: '' },
    { id: 'this', label: `This year (${y}-${String(y + 1).slice(2)})`, from: `${y}-04-01`, to: '' },
    { id: 'last', label: `Last year (${y - 1}-${String(y).slice(2)})`, from: `${y - 1}-04-01`, to: `${y}-03-31` },
    { id: 'pick', label: 'Pick dates' },
  ];
};

/**
 * The ledger up to `to`, with everything before `from` in one opening line.
 *   orders   one row per order: debit (value), credit (paid), settled, balance
 *   entries  one row per order and payment by date, with the running balance
 * balance = value - paid - settled. Below zero the client has paid extra.
 */
export function makeStatement(data, { business = '', from = '', to = '', orderId = '' } = {}) {
  const end = to && to < data.today ? to : data.today;
  const mine = data.orders.filter((o) => (!business || o.businessKey === business) && (!orderId || o.id === orderId));
  // An order entered with a future date still counts when no end date is asked for.
  const live = mine.filter((o) => o.counted && (!to || o.date <= to));
  const until = (d) => !to || d <= to;

  const all = live.map((o) => {
    // A payment taken before its order date counts from the order date, so no period can split the two.
    const payments = o.payments.filter((p) => p.status === 'Verified').map((p) => ({ ...p, on: later(p.date, o.date) })).filter((p) => until(p.on));
    const settlements = o.settlements.map((s) => ({ ...s, on: later(s.date, o.date) })).filter((s) => until(s.on));
    const waiting = o.payments.filter((p) => p.status === 'Pending');
    const paid = sum(payments, (p) => p.amount);
    const settled = sum(settlements, (s) => s.amount);
    const balance = r2(o.value - paid - settled);
    return { ...o, payments, settlements, waiting, paid, settledNow: settled, balance, days: daysBetween(o.date, end) };
  });
  const before = from ? all.filter((o) => o.date < from) : [];
  const orders = from ? all.filter((o) => o.date >= from) : all;
  const totalsOf = (list) => ({ count: list.length, value: sum(list, (o) => o.value), paid: sum(list, (o) => o.paid), settled: sum(list, (o) => o.settledNow), balance: sum(list, (o) => o.balance) });

  const lines = all.flatMap((o) => [
    { on: o.date, date: o.date, rank: 0, kind: 'order', order: o, debit: o.value, credit: 0 },
    ...o.payments.map((p) => ({ on: p.on, date: p.date, rank: 1, kind: 'payment', order: o, payment: p, debit: p.amount < 0 ? -p.amount : 0, credit: p.amount > 0 ? p.amount : 0 })),
    ...o.settlements.map((s) => ({ on: s.on, date: s.date, rank: 2, kind: 'settled', order: o, debit: 0, credit: s.amount })),
  ]).sort((a, b) => a.on.localeCompare(b.on) || a.rank - b.rank);
  const opening = sum(lines.filter((l) => from && l.on < from), (l) => l.debit - l.credit);
  let run = opening;
  const entries = lines.filter((l) => !from || l.on >= from).map((l) => { run = r2(run + l.debit - l.credit); return { ...l, balance: run }; });

  const total = totalsOf(all);
  const newest = all.at(-1) || mine.at(-1);
  const many = new Set(mine.map((o) => o.businessKey)).size > 1;
  return {
    from, to: end, today: data.today, orders, entries, opening,
    before: before.length ? totalsOf(before) : null,
    total, // everything up to the end date, earlier orders too
    period: { debit: sum(entries, (e) => e.debit), credit: sum(entries, (e) => e.credit) },
    due: sum(all, (o) => Math.max(0, o.balance)),
    extra: sum(all, (o) => Math.max(0, -o.balance)),
    waiting: sum(all.flatMap((o) => o.waiting), (p) => p.amount),
    pending: all.filter((o) => o.balance >= 1),
    services: all.reduce((s, o) => s + o.services.length, 0),
    left: mine.filter((o) => !o.counted),
    cancelledPaid: sum(mine.filter((o) => /cancel/i.test(o.status)), (o) => o.received),
    many,
    // Several businesses on one number: no single name, GST or address is right for all of them.
    billTo: newest ? (many ? { name: newest.billTo.name, phone: newest.billTo.phone } : newest.billTo) : null,
    since: all[0]?.date || '',
  };
}

export const lineText = (l) => (l.kind === 'order' ? 'Order placed' : l.kind === 'settled' ? 'Settled, not to be paid' : `Payment received${l.payment.method ? ` by ${l.payment.method}` : ''}${l.payment.reference ? `, ref ${l.payment.reference}` : ''}`);
export const servicesText = (o) => o.services.map((s) => s.name).filter(Boolean).join(', ');
export const balanceWord = (n) => (n > 0 ? 'Balance to pay' : n < 0 ? 'Paid extra' : 'Balance');
/** The name on the ledger: the chosen business, or the person when one number has several. */
export const clientName = (data, business) => data.businesses.find((b) => b.key === business)?.name || (data.businesses.length === 1 && data.businesses[0].name) || data.profile?.name || data.profile?.company || data.profile?.phone || 'Client';
