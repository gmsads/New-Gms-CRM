import { balanceWord, lineText, money, niceDate, servicesText } from './statementMath';

/**
 * The client ledger as a PDF. Preview, download, share and print all use this one file.
 * Four samples: orders (one row per order), account (by date, running balance), details (services
 * and payments of every order) and pending (only unpaid orders, with how to pay).
 */
export const SAMPLES = [
  { id: 'orders', name: 'Order wise', text: 'One line per order: value, paid and balance' },
  { id: 'account', name: 'Date wise account', text: 'Every order and payment by date, with running balance' },
  { id: 'details', name: 'Full details', text: 'Each order with its services and payment dates' },
  { id: 'pending', name: 'Pending payment', text: 'Only unpaid orders, with how to pay' },
];

const INDIGO = [42, 36, 112]; const BLUE = [37, 89, 167]; const TEXT = [23, 27, 43]; const SOFT = [97, 104, 128];
const LINE = [214, 219, 230]; const PANEL = [245, 247, 251]; const RED = [163, 38, 38]; const GREEN = [20, 97, 64]; const PURPLE = [101, 37, 150];

// The built-in PDF letters cover English only. Other scripts are drawn as a picture.
const tidy = (s) => String(s ?? '').replace(/₹/g, 'Rs. ').replace(/[–—−]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/•/g, '-').replace(/″/g, '"').replace(/′/g, "'").replace(/™/g, '(TM)').replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, (c) => (c === '\u200b' || c === '\ufeff' ? '' : c)).trim();
const foreign = (s) => [...s].some((c) => c.charCodeAt(0) > 255);
const FONT = '"Inter","Noto Sans Telugu","Noto Sans Devanagari","Nirmala UI",sans-serif';

const K = 6; // pixels for each point, sharp enough for print
const fontOf = (size, bold) => `${bold ? 700 : 400} ${size * K}px ${FONT}`;
/** Letters with their signs, so a Telugu or Hindi letter is never cut in the middle. */
const letters = (s) => (Intl.Segmenter ? [...new Intl.Segmenter().segment(s)].map((x) => x.segment) : [s]);
function wrapForeign(text, { size, bold, width }) {
  const g = document.createElement('canvas').getContext('2d'); g.font = fontOf(size, bold);
  const max = width ? width * 2.8346 * K : Infinity; const fits = (s) => g.measureText(s).width <= max;
  return text.split('\n').flatMap((part) => {
    const lines = []; let line = '';
    const words = part.split(/\s+/).flatMap((w) => { if (fits(w)) return [w]; const bits = ['']; letters(w).forEach((l) => { if (bits.at(-1) && !fits(bits.at(-1) + l)) bits.push(''); bits[bits.length - 1] += l; }); return bits; });
    words.forEach((w) => { const next = line ? `${line} ${w}` : w; if (line && !fits(next)) { lines.push(line); line = w; } else line = next; });
    return [...lines, line];
  });
}
const LEAD = 0.5; // mm between lines for each point of letter size: Indian scripts stand taller

function drawForeign(doc, t, x, y, { size, bold, color, align = 'left' }) {
  const k = K; const c = document.createElement('canvas'); const g = c.getContext('2d');
  const font = fontOf(size, bold);
  g.font = font;
  const w = Math.ceil(g.measureText(t).width) + 4; const h = Math.ceil(size * k * 1.7);
  c.width = w; c.height = h;
  g.font = font; g.fillStyle = `rgb(${color.join(',')})`; g.textBaseline = 'alphabetic'; g.fillText(t, 2, size * k * 1.15);
  const mw = w / k / 2.8346; const mh = h / k / 2.8346;
  doc.addImage(c.toDataURL('image/png'), 'PNG', align === 'right' ? x - mw : align === 'center' ? x - mw / 2 : x, y - (size * 1.15) / 2.8346, mw, mh, undefined, 'FAST');
}

/** Cuts the empty border off a logo, so it starts exactly at the page margin. */
const trim = (c) => {
  const { width: w, height: h } = c; const px = c.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (px[i + 3] > 16 && (px[i] < 245 || px[i + 1] < 245 || px[i + 2] < 245)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  if (x1 <= x0 || y1 <= y0) return { data: c.toDataURL('image/png'), ratio: w / h };
  const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(c, -x0, -y0);
  return { data: out.toDataURL('image/png'), ratio: out.width / out.height };
};

const picture = async (url) => {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    if (!res.ok || !blob.type.startsWith('image/')) return null;
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = data; });
    // A big logo would make a big file: 600 pixels is plenty on paper.
    const k = Math.min(1, 600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return trim(c);
  } catch { return null; }
};

/** Everything slow, done once and shared by all four samples. `company` is only what the company saved. */
export async function prepare(company, payAmount) {
  const c = company || {};
  const accounts = (c.bankAccounts || []).filter((a) => a.active !== false && a.accountNumber);
  const b = accounts.find((a) => a.isDefault) || accounts[0] || (c.bankDetails?.accountNumber ? c.bankDetails : null);
  const name = c.companyName && c.companyName !== 'Your Company Name' ? c.companyName : 'Global Marketing Solutions';
  const upi = c.qrCode?.enabled ? c.qrCode.upiId || b?.upiId || '' : b?.upiId || '';
  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([import('jspdf'), import('jspdf-autotable'), picture(c.logoUrl || '/logo.png').then((p) => p || picture('/logo.png'))]);
  let qr = c.qrCode?.enabled && c.qrCode.imageUrl ? await picture(c.qrCode.imageUrl) : null;
  if (!qr && upi) {
    const { default: QR } = await import('qrcode');
    const q = new URLSearchParams({ pa: upi, pn: name, cu: 'INR', ...(payAmount > 0 ? { am: payAmount.toFixed(2) } : {}) });
    qr = { data: await QR.toDataURL(`upi://pay?${q}`, { margin: 1, width: 400 }), ratio: 1 };
  }
  return {
    jsPDF, autoTable, logo, qr, upi, name,
    address: c.address || '', gst: c.gstin || c.gstNumber || '',
    contact: [c.contactPhone || c.mobile, c.contactEmail || c.email, c.website].filter(Boolean).join('  |  '),
    bank: b ? [['Account name', b.accountName], ['Bank', [b.bankName, b.branch].filter(Boolean).join(', ')], ['Account number', b.accountNumber], ['IFSC', b.ifsc || b.ifscCode]].filter(([, v]) => v) : [],
  };
}

export function makePdf(kit, s, { sample = 'orders', landscape = false, showBank = true, client, single = false }) {
  const doc = new kit.jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
  const PW = doc.internal.pageSize.getWidth(); const PH = doc.internal.pageSize.getHeight();
  const L = 14; const R = PW - 14; const W = R - L; const BOTTOM = PH - 18;
  const plainStyle = sample === 'account'; // like a printed account book: black lines, no colour panels
  const main = plainStyle ? TEXT : INDIGO;
  let y = 14;

  const put = (value, x, at, { size = 9, bold = false, color = TEXT, align = 'left', width } = {}) => {
    const t = tidy(value); if (!t) return 0;
    if (foreign(t)) { const rows = wrapForeign(t, { size, bold, width }); rows.forEach((r, i) => drawForeign(doc, r, x, at + i * size * LEAD, { size, bold, color, align })); return rows.length > 1 ? rows.length * 1.25 : 1; }
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color);
    const lines = width ? doc.splitTextToSize(t, width) : [t];
    doc.text(lines, x, at, { align }); return lines.length;
  };
  /** Amount with a drawn rupee sign: the PDF letters have none. */
  const rupees = (n, x, at, { size = 13, color = TEXT, align = 'left' } = {}) => {
    const t = `${n < 0 ? '-' : ''}${money(Math.abs(n))}`; const h = size * 0.25; const w = h * 0.62; const gap = h * 0.32;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(size);
    const x0 = align === 'right' ? x - doc.getTextWidth(t) - w - gap : x; const top = at - h;
    doc.setDrawColor(...color); doc.setLineWidth(size * 0.028); doc.setLineCap('butt');
    doc.line(x0, top, x0 + w, top); doc.line(x0, top + h * 0.27, x0 + w, top + h * 0.27);
    doc.lines([[h * 0.36, 0, h * 0.36, h * 0.54, 0, h * 0.54]], x0 + w * 0.2, top); // the round part
    doc.line(x0 + w * 0.06, top + h * 0.54, x0 + w * 0.2, top + h * 0.54);
    doc.line(x0 + w * 0.06, top + h * 0.54, x0 + w * 0.78, at);
    doc.setTextColor(...color); doc.text(t, x0 + w + gap, at);
  };
  const need = (h) => { if (y + h > BOTTOM) { doc.addPage(); y = 18; return true; } return false; };
  const dated = s.from ? `${niceDate(s.from)} to ${niceDate(s.to)}` : `Up to ${niceDate(s.to)}`;
  const title = single ? 'Order statement' : { orders: 'Client ledger', account: 'Statement of account', details: 'Detailed ledger', pending: 'Pending payment statement' }[sample];

  // ── Company ─────────────────────────────────────────────────────────────
  const logoH = kit.logo ? Math.min(17, 46 / kit.logo.ratio) : 0;
  if (plainStyle) {
    put(kit.name, PW / 2, y + 4, { size: 15, bold: true, align: 'center' }); y += 9;
    const lines = doc.setFont('helvetica', 'normal').setFontSize(8.5).splitTextToSize(tidy(kit.address), W * 0.62);
    lines.forEach((l) => { put(l, PW / 2, y, { size: 8.5, color: SOFT, align: 'center' }); y += 4; });
    if (kit.contact) { put(kit.contact, PW / 2, y, { size: 8.5, color: SOFT, align: 'center' }); y += 4; }
    if (kit.gst) { put(`GSTIN: ${kit.gst}`, PW / 2, y, { size: 8.5, color: SOFT, align: 'center' }); y += 4; }
    if (kit.logo) { const w = Math.min(30, 14 * kit.logo.ratio); doc.addImage(kit.logo.data, 'PNG', L, 12, w, w / kit.logo.ratio, 'logo', 'FAST'); }
    y = Math.max(y, 28); doc.setDrawColor(...TEXT); doc.setLineWidth(0.4); doc.line(L, y, R, y); y += 6.5;
    put(title, PW / 2, y, { size: 12, bold: true, align: 'center' }); y += 5;
    put(dated, PW / 2, y, { size: 9, color: SOFT, align: 'center' }); y += 6;
  } else {
    if (kit.logo) doc.addImage(kit.logo.data, 'PNG', L, y - 2, logoH * kit.logo.ratio, logoH, 'logo', 'FAST');
    const cw = W * 0.56;
    put(kit.name, R, y + 2.5, { size: 12.5, bold: true, color: main, align: 'right' });
    let cy = y + 7;
    doc.setFont('helvetica', 'normal').setFontSize(8);
    [...doc.splitTextToSize(tidy(kit.address), cw), kit.contact, kit.gst && `GSTIN: ${kit.gst}`].filter(Boolean).forEach((l) => { put(l, R, cy, { size: 8, color: SOFT, align: 'right' }); cy += 3.7; });
    y = Math.max(y + logoH, cy) + 2;
    doc.setFillColor(...main); doc.rect(L, y, W, 0.9, 'F'); y += 8.5;
    put(title, L, y, { size: 17, bold: true, color: main });
    put(dated, R, y, { size: 9.5, color: SOFT, align: 'right' }); y += 7.5;
  }

  // ── Client ──────────────────────────────────────────────────────────────
  const bill = s.billTo || {};
  const who = client || bill.company || bill.name || 'Client';
  const half = W / 2 - 4;
  const facts = [bill.name && bill.name !== who ? ['Contact', bill.name] : null, bill.phone ? ['Mobile', bill.phone] : null, bill.gst ? ['GSTIN', bill.gst] : null, bill.address ? ['Address', bill.address] : null].filter(Boolean);
  const first = y;
  put(plainStyle ? 'Account of' : 'Prepared for', L, y, { size: 8.5, color: SOFT }); y += 5;
  if (foreign(tidy(who))) y += 1.8; // Indian scripts stand taller
  y += (put(who, L, y, { size: 12, bold: true, width: half }) || 1) * 5;
  facts.forEach(([k, v]) => { put(k, L, y, { size: 8.5, color: SOFT }); y += Math.max(1, put(v, L + 17, y, { size: 8.5, width: half - 17 })) * 4; });
  let ry = first;
  const right = (k, v) => { put(k, L + W / 2 + 8, ry, { size: 8.5, color: SOFT }); put(v, R, ry, { size: 9, bold: true, align: 'right' }); ry += 5; };
  if (single) {
    const o = s.orders[0];
    right('Order number', o.number); right('Order date', niceDate(o.date)); if (o.poNumber) right('PO number', o.poNumber); if (o.deliveryDate) right('Delivery date', niceDate(o.deliveryDate)); right('Services', String(o.services.length));
  } else {
    right('Total orders', String(s.total.count)); right('Services and products', String(s.services)); if (s.since) right('With us since', niceDate(s.since)); right('Made on', niceDate(s.today));
  }
  y = Math.max(y, ry) + 3;

  // ── The answer, before the rows ─────────────────────────────────────────
  const t = s.total;
  const boxes = [['Total order value', t.value, TEXT], ['Amount paid', t.paid, GREEN], ...(t.settled > 0 ? [['Settled', t.settled, PURPLE]] : []), [balanceWord(t.balance), Math.abs(t.balance), t.balance > 0 ? RED : GREEN]];
  const bw = W / boxes.length;
  if (plainStyle) { doc.setDrawColor(...TEXT); doc.setLineWidth(0.25); doc.rect(L, y, W, 15); } else { doc.setFillColor(...PANEL); doc.roundedRect(L, y, W, 18, 2, 2, 'F'); }
  boxes.forEach(([k, v, color], i) => {
    const x = L + bw * i; const h = plainStyle ? 15 : 18;
    if (i) { doc.setDrawColor(...(plainStyle ? TEXT : LINE)); doc.setLineWidth(0.25); doc.line(x, y + (plainStyle ? 0 : 3.5), x, y + h - (plainStyle ? 0 : 3.5)); }
    put(k, x + 5, y + (plainStyle ? 5.5 : 6.5), { size: 8.5, color: SOFT }); rupees(v, x + 5, y + (plainStyle ? 11.5 : 13.6), { size: bw < 40 ? 11 : 13.5, color: plainStyle ? TEXT : color });
  });
  y += plainStyle ? 20 : 24;

  // ── Tables ──────────────────────────────────────────────────────────────
  const amt = (n) => (n ? money(n) : '-');
  const right1 = { halign: 'right' };
  const signed = (n) => (n < 0 ? `${money(-n)} extra` : money(n));
  const table = (o) => {
    // Every table has one column that takes the space left: needed to wrap Telugu or Hindi text.
    const fixed = Object.values(o.columnStyles || {}).reduce((sum, c) => sum + (c.cellWidth || 0), 0);
    const roomOf = (i) => (o.columnStyles?.[i]?.cellWidth || W - fixed) - 4.6;
    kit.autoTable(doc, {
      startY: y, margin: { left: L, right: 14, top: 18, bottom: 20 }, theme: 'plain', showFoot: 'lastPage', rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: { top: 2.4, bottom: 2.4, left: 2.2, right: 2.2 }, textColor: TEXT, valign: 'top', overflow: 'linebreak', ...(plainStyle ? { lineColor: [120, 125, 140], lineWidth: 0.15 } : {}) },
      headStyles: plainStyle ? { fillColor: [235, 237, 242], textColor: TEXT, fontStyle: 'bold' } : { fillColor: main, textColor: 255, fontStyle: 'bold' },
      footStyles: plainStyle ? { fillColor: [235, 237, 242], textColor: TEXT, fontStyle: 'bold' } : { fillColor: PANEL, textColor: TEXT, fontStyle: 'bold', fontSize: 9.5 },
      ...o,
      didParseCell: (d) => {
        if (d.section === 'head' && o.columnStyles?.[d.column.index]?.halign) d.cell.styles.halign = o.columnStyles[d.column.index].halign;
        const raw = d.cell.text.join(' ');
        if (foreign(tidy(raw))) {
          d.cell.foreign = wrapForeign(tidy(d.cell.text.join('\n')), { size: d.cell.styles.fontSize || 9, bold: d.cell.styles.fontStyle === 'bold', width: roomOf(d.column.index) });
          d.cell.text = Array(Math.ceil(d.cell.foreign.length * 1.25)).fill(' '); // keeps the row tall enough
        } else d.cell.text = d.cell.text.map(tidy);
        o.didParseCell?.(d);
      },
      didDrawCell: (d) => {
        d.cell.foreign?.forEach((r, i) => drawForeign(doc, r, d.cell.x + 2.2, d.cell.y + 5.4 + i * d.cell.styles.fontSize * LEAD, { size: d.cell.styles.fontSize, bold: d.cell.styles.fontStyle === 'bold', color: TEXT }));
        if (!plainStyle && d.section === 'body' && d.column.index === 0) { doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(L, d.cell.y + d.cell.height, R, d.cell.y + d.cell.height); }
      },
    });
    y = doc.lastAutoTable.finalY + 6;
  };
  const tint = (col) => (d) => { if (d.section !== 'head' && d.column.index === col && !plainStyle) { const n = d.row.raw?.due; if (n !== undefined) { d.cell.styles.textColor = n > 0 ? RED : GREEN; d.cell.styles.fontStyle = 'bold'; } } };
  const row = (cells, due) => Object.assign(cells, { due });

  if (!t.count) {
    put('No orders in these dates.', L, y + 4, { size: 11, color: SOFT }); y += 14;
  } else if (sample === 'orders') {
    const hasSettled = t.settled > 0;
    const body = s.orders.map((o, i) => row([String(i + 1), s.many ? `${o.number}\n${o.business}` : o.number, niceDate(o.date), servicesText(o), money(o.value), amt(o.paid), ...(hasSettled ? [amt(o.settledNow)] : []), signed(o.balance)], o.balance));
    if (s.before) body.unshift(row(['', { content: `Earlier orders (${s.before.count}), before ${niceDate(s.from)}`, colSpan: 3 }, money(s.before.value), amt(s.before.paid), ...(hasSettled ? [amt(s.before.settled)] : []), signed(s.before.balance)], s.before.balance));
    const last = hasSettled ? 7 : 6;
    table({
      head: [['S.No', 'Order no', 'Order date', 'Services', 'Debit (Rs.)\nOrder value', 'Credit (Rs.)\nPaid', ...(hasSettled ? ['Settled\n(Rs.)'] : []), 'Balance\n(Rs.)']], body,
      foot: [row([{ content: 'Total', colSpan: 4 }, { content: money(t.value), styles: right1 }, { content: money(t.paid), styles: right1 }, ...(hasSettled ? [{ content: money(t.settled), styles: right1 }] : []), { content: signed(t.balance), styles: right1 }], t.balance)],
      columnStyles: { 0: { cellWidth: 13.5 }, 1: { cellWidth: 31, fontStyle: 'bold' }, 2: { cellWidth: 23 }, 4: { ...right1, cellWidth: 23 }, 5: { ...right1, cellWidth: 23 }, 6: { ...right1, cellWidth: hasSettled ? 17 : 24 }, ...(hasSettled ? { 7: { ...right1, cellWidth: 21 } } : {}) },
      didParseCell: tint(last),
    });
  } else if (sample === 'account') {
    const drcr = (n) => (Math.abs(n) < 0.005 ? '0' : `${money(Math.abs(n))} ${n > 0 ? 'Dr' : 'Cr'}`);
    const body = s.entries.map((e, i) => [String(i + 1), niceDate(e.date) || 'Not recorded', e.kind === 'order' ? `Order: ${servicesText(e.order) || 'services'}` : lineText(e), e.order.number, e.debit ? money(e.debit) : '', e.credit ? money(e.credit) : '', drcr(e.balance)]);
    if (s.from) body.unshift(['', niceDate(s.from), 'Opening balance', '', '', '', drcr(s.opening)]);
    table({
      head: [['S.No', 'Date', 'Particulars', 'Order no', 'Debit (Rs.)', 'Credit (Rs.)', 'Balance (Rs.)']], body,
      foot: [[{ content: 'Closing balance', colSpan: 4 }, { content: money(s.period.debit), styles: right1 }, { content: money(s.period.credit), styles: right1 }, { content: drcr(t.balance), styles: right1 }]],
      columnStyles: { 0: { cellWidth: 13.5 }, 1: { cellWidth: 23 }, 3: { cellWidth: 31 }, 4: { ...right1, cellWidth: 25 }, 5: { ...right1, cellWidth: 25 }, 6: { ...right1, cellWidth: 29 } },
    });
    put('Dr: amount the client has to pay. Cr: amount the client has paid extra.', L, y, { size: 8, color: SOFT }); y += 6;
  } else if (sample === 'pending') {
    if (!s.pending.length) { put('Nothing is pending. Thank you.', L, y + 4, { size: 12, bold: true, color: GREEN }); y += 14; } else {
      table({
        head: [['S.No', 'Order no', 'Order date', 'Services', 'Days', 'Order value\n(Rs.)', 'Paid\n(Rs.)', 'To pay\n(Rs.)']],
        body: s.pending.map((o, i) => row([String(i + 1), o.number, niceDate(o.date), servicesText(o), String(o.days), money(o.value), amt(o.paid), money(o.balance)], o.balance)),
        foot: [
          row([{ content: s.extra > 0 ? 'Total of unpaid orders' : 'Total to pay', colSpan: 7 }, { content: money(s.due), styles: right1 }], s.due),
          ...(s.extra > 0 ? [row([{ content: 'Less: paid extra on other orders', colSpan: 7 }, { content: `- ${money(s.extra)}`, styles: right1 }], 0), row([{ content: balanceWord(t.balance), colSpan: 7 }, { content: money(Math.abs(t.balance)), styles: right1 }], t.balance)] : []),
        ],
        columnStyles: { 0: { cellWidth: 13.5 }, 1: { cellWidth: 31, fontStyle: 'bold' }, 2: { cellWidth: 23 }, 4: { ...right1, cellWidth: 13 }, 5: { ...right1, cellWidth: 25 }, 6: { ...right1, cellWidth: 23 }, 7: { ...right1, cellWidth: 25 } },
        didParseCell: tint(7),
      });
    }
  } else {
    if (s.before) { put(`Earlier orders before ${niceDate(s.from)}: ${s.before.count}. Value Rs. ${money(s.before.value)}, paid Rs. ${money(s.before.paid)}, balance Rs. ${signed(s.before.balance)}.`, L, y, { size: 9, color: SOFT, width: W }); y += 8; }
    s.orders.forEach((o, i) => {
      need(48);
      if (!single) {
        doc.setFillColor(...PANEL); doc.rect(L, y, W, 9, 'F'); doc.setFillColor(...BLUE); doc.rect(L, y, 1.2, 9, 'F');
        put(`${i + 1}.  ${o.number}`, L + 4, y + 5.9, { size: 10.5, bold: true, color: main }); put(niceDate(o.date), L + W / 2, y + 5.9, { size: 9, color: SOFT, align: 'center' });
        put(o.balance > 0 ? `To pay Rs. ${money(o.balance)}` : o.balance < 0 ? `Paid extra Rs. ${money(-o.balance)}` : o.settledNow > 0 ? 'Settled' : 'Fully paid', R - 3, y + 5.9, { size: 9.5, bold: true, color: o.balance > 0 ? RED : o.settledNow > 0 ? PURPLE : GREEN, align: 'right' });
        y += 9;
      }
      table({
        head: [['Service', 'Quantity', 'Rate (Rs.)', 'GST', 'Amount (Rs.)']],
        body: o.services.map((x) => [[x.name, x.note].filter(Boolean).join(': '), `${money(x.quantity)} ${x.unit}`, `${money(x.price)}${x.discount ? ` (${x.discount}% off)` : ''}`, x.gstRate ? `${x.gstRate}%` : '-', money(x.amount)]),
        foot: [[{ content: 'Order value', colSpan: 4 }, { content: money(o.value), styles: right1 }]],
        headStyles: { fillColor: [255, 255, 255], textColor: SOFT, fontStyle: 'bold', fontSize: 8.5 }, footStyles: { fillColor: [255, 255, 255], textColor: TEXT, fontStyle: 'bold' },
        columnStyles: { 1: { ...right1, cellWidth: 25 }, 2: { ...right1, cellWidth: 36 }, 3: { ...right1, cellWidth: 16 }, 4: { ...right1, cellWidth: 32 } },
      });
      y -= 3; need(26);
      const paid = [...o.payments.map((p) => [niceDate(p.date) || 'Date not recorded', `Paid${p.method ? ` by ${p.method}` : ''}${p.reference ? `, ref ${p.reference}` : ''}`, money(p.amount)]), ...o.settlements.map((x) => [niceDate(x.date), 'Settled, not to be paid', money(x.amount)])];
      table({
        head: [['Payment date', 'Details', 'Credit (Rs.)']], body: paid.length ? paid : [['-', 'No payment received yet', '-']],
        foot: [row([{ content: balanceWord(o.balance), colSpan: 2 }, { content: money(Math.abs(o.balance)), styles: right1 }], o.balance)],
        headStyles: { fillColor: [255, 255, 255], textColor: SOFT, fontStyle: 'bold', fontSize: 8.5 }, footStyles: { fillColor: [255, 255, 255], fontStyle: 'bold', textColor: TEXT, fontSize: 10 },
        columnStyles: { 0: { cellWidth: 36 }, 2: { ...right1, cellWidth: 36 } }, didParseCell: tint(2),
      });
      y += 3;
    });
  }

  // ── Notes, then how to pay ──────────────────────────────────────────────
  const notes = [
    s.waiting > 0 && `Rs. ${money(s.waiting)} is received but not checked yet, so it is not counted above.`,
    s.extra > 0 && s.due > 0 && sample !== 'pending' && `Rs. ${money(s.extra)} paid extra on some orders is taken off the balance. Unpaid orders alone come to Rs. ${money(s.due)}.`,
    s.cancelledPaid > 0 && `Rs. ${money(s.cancelledPaid)} was paid on cancelled orders. It is not counted above.`,
    !single && s.from && sample !== 'account' && 'The totals at the top include earlier orders.',
  ].filter(Boolean);
  notes.forEach((n) => { need(9); y += put(n, L, y, { size: 8.5, color: SOFT, width: W }) * 4 + 1; });
  if (showBank && t.balance > 0 && (kit.bank.length || kit.upi)) {
    const h = Math.max(kit.qr ? 34 : 0, kit.bank.length * 5 + 12 + (kit.upi ? 5 : 0)); y += 2; need(h + 4);
    doc.setDrawColor(...(plainStyle ? TEXT : LINE)); doc.setLineWidth(0.3); doc.roundedRect(L, y, W, h, plainStyle ? 0 : 2, plainStyle ? 0 : 2);
    put('How to pay', L + 5, y + 6.5, { size: 10, bold: true, color: main });
    let by = y + 12.5; [...kit.bank, ...(kit.upi ? [['UPI ID', kit.upi]] : [])].forEach(([k, v]) => { put(k, L + 5, by, { size: 8.5, color: SOFT }); put(v, L + 34, by, { size: 9, bold: true }); by += 5; });
    if (kit.qr) { const q = 27; const qw = Math.min(q, q * kit.qr.ratio); const qh = qw / kit.qr.ratio; doc.addImage(kit.qr.data, 'PNG', R - 5 - q / 2 - qw / 2, y + 2 + (q - qh) / 2, qw, qh, 'qr', 'FAST'); put('Scan to pay', R - 5 - q / 2, y + 31.5, { size: 7.5, color: SOFT, align: 'center' }); }
    y += h + 5;
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(L, PH - 13, R, PH - 13);
    put('Made by computer, no signature needed. Please tell us if any entry is not right.', L, PH - 8.5, { size: 7.5, color: SOFT });
    put(`Page ${i} of ${pages}`, R, PH - 8.5, { size: 7.5, color: SOFT, align: 'right' });
    if (i > 1) { put(who, L, 11, { size: 8.5, bold: true, color: SOFT, width: W / 2 }); put(`${title}, ${dated}`, R, 11, { size: 8.5, color: SOFT, align: 'right' }); }
  }
  doc.setProperties({ title: `${title} - ${foreign(tidy(who)) ? bill.phone || '' : tidy(who)}`, author: tidy(kit.name) });
  return doc;
}

export const fileName = (who, sample, today, single) => `${[who, single || SAMPLES.find((x) => x.id === sample)?.name, 'ledger', today].filter(Boolean).join(' ')}`.replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

/** Pages of a PDF as pictures: what the preview shows and the printer gets. */
export async function drawPages(bytes, { scale = 1.6, only } = {}) {
  const pdfjs = await import('pdfjs-dist');
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)) }); // a copy: the reader empties what it is given
  try {
    const pdf = await task.promise; const out = [];
    for (let i = 1; i <= Math.min(pdf.numPages, only || pdf.numPages); i++) {
      const page = await pdf.getPage(i); const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas'); canvas.width = viewport.width; canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport, canvas }).promise;
      const blob = await new Promise((ok) => { canvas.toBlob(ok, 'image/png'); });
      out.push({ url: URL.createObjectURL(blob), ratio: viewport.width / viewport.height });
    }
    return { pages: out, count: pdf.numPages };
  } finally { await task.destroy(); }
}

/** Sends every page to the printer. Works the same on phones, where a PDF cannot be printed from a page. */
export async function printPdf(bytes, landscape) {
  const { pages } = await drawPages(bytes, { scale: 3 });
  const frame = document.createElement('iframe');
  frame.title = 'Ledger to print'; frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.appendChild(frame);
  const d = frame.contentDocument;
  const style = d.createElement('style');
  style.textContent = `@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:0}html,body{margin:0}img{display:block;width:${landscape ? 297 : 210}mm;height:${landscape ? 209.6 : 296.6}mm;break-after:page}img:last-child{break-after:auto}`;
  d.head.appendChild(style);
  await Promise.all(pages.map((p) => new Promise((ok, no) => { const i = d.createElement('img'); i.onload = ok; i.onerror = no; i.src = p.url; d.body.appendChild(i); })));
  const clean = () => { frame.remove(); pages.forEach((p) => URL.revokeObjectURL(p.url)); };
  frame.contentWindow.addEventListener('afterprint', () => setTimeout(clean, 1000));
  setTimeout(clean, 10 * 60e3);
  frame.contentWindow.focus(); frame.contentWindow.print();
}
