import { balanceWord, lineText, servicesText } from './statementMath';

const asDate = (d) => (d ? new Date(Date.UTC(...d.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0)))) : '');
/** The same ledger as an Excel file, with real numbers and dates that can be added and sorted. */
export async function saveExcel(s, { who, file }) {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  const PLAIN = ['S.No', 'Quantity', 'Discount %', 'GST %']; // counts, not money
  const add = (name, rows, widths) => {
    const sheet = XLSX.utils.aoa_to_sheet(rows, { cellDates: true, UTC: true });
    Object.keys(sheet).forEach((k) => {
      const c = sheet[k]; if (k.startsWith('!')) return;
      const { r, c: col } = XLSX.utils.decode_cell(k);
      if (c.t === 'd') c.z = 'dd-mmm-yyyy'; else if (c.t === 'n' && !PLAIN.includes(rows[0][col]) && rows[r][0] !== 'Total orders') c.z = '#,##0.00';
    });
    sheet['!cols'] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(book, sheet, name);
  };
  const t = s.total; const b = s.billTo || {};
  add('Summary', [
    ['Client ledger'], ['Client', who], ['Contact', b.name || ''], ['Mobile', b.phone || ''], ['GSTIN', b.gst || ''], ['Address', b.address || ''],
    ...(s.from ? [['From', asDate(s.from)]] : []), ['Up to', asDate(s.to)], [],
    ['Total orders', t.count], ['Total order value', t.value], ['Amount paid', t.paid], ['Settled', t.settled], [balanceWord(t.balance), Math.abs(t.balance)],
    ...(s.waiting > 0 ? [['Received, not checked yet', s.waiting]] : []), ...(s.cancelledPaid > 0 ? [['Paid on cancelled orders, not counted', s.cancelledPaid]] : []),
  ], [36, 44]);
  add('Orders', [
    ['S.No', 'Order no', 'Order date', 'Services', 'Debit (order value)', 'Credit (paid)', 'Settled', 'Balance'],
    ...(s.before ? [['', `Earlier orders (${s.before.count})`, '', '', s.before.value, s.before.paid, s.before.settled, s.before.balance]] : []),
    ...s.orders.map((o, i) => [i + 1, o.number, asDate(o.date), servicesText(o), o.value, o.paid, o.settledNow, o.balance]),
    ['', 'Total', '', '', t.value, t.paid, t.settled, t.balance],
  ], [7, 22, 13, 44, 18, 15, 12, 14]);
  add('Account by date', [
    ['S.No', 'Date', 'Particulars', 'Order no', 'Debit', 'Credit', 'Balance'],
    ...(s.from ? [['', asDate(s.from), 'Opening balance', '', '', '', s.opening]] : []),
    ...s.entries.map((e, i) => [i + 1, asDate(e.date), lineText(e), e.order.number, e.debit || '', e.credit || '', e.balance]),
    ['', '', 'Closing balance', '', s.period.debit, s.period.credit, t.balance],
  ], [7, 13, 44, 22, 14, 14, 14]);
  add('Services', [
    ['S.No', 'Order no', 'Order date', 'Service', 'Details', 'Quantity', 'Unit', 'Rate', 'Discount %', 'GST %', 'Amount'],
    ...s.orders.flatMap((o) => o.services.map((x) => [o, x])).map(([o, x], i) => [i + 1, o.number, asDate(o.date), x.name, x.note, x.quantity, x.unit, x.price, x.discount, x.gstRate, x.amount]),
  ], [7, 22, 13, 36, 36, 10, 8, 12, 11, 8, 14]);
  XLSX.writeFile(book, `${file}.xlsx`);
}
