import { STATES, niceDay, plural, roleName } from './payFormat';

// The built-in PDF letters have no rupee sign, so amounts say "Rs."
const rs = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN')}`;
// Names in Telugu or Hindi can't be drawn with these letters either; the page itself shows them.
const plain = (s) => String(s || '').replace(/₹/g, 'Rs. ').replace(/[–—−]/g, '-').replace(/[^\x20-\x7E]/g, '').trim();

export async function downloadPayslip(p, company) {
  const { default: JsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new JsPDF();
  const right = 196;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(plain(company?.name || company?.companyName) || 'Payslip', 14, 18);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
  const address = doc.splitTextToSize(plain(company?.address), 110).slice(0, 3);
  doc.text(address, 14, 24);
  doc.setTextColor(20); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(`Payslip, ${p.label}`, right, 18, { align: 'right' });
  const e = p.employee || {};
  autoTable(doc, {
    startY: 26 + address.length * 4, theme: 'plain', styles: { fontSize: 9.5, cellPadding: 1.2 }, columnStyles: { 0: { textColor: 110, cellWidth: 32 }, 2: { textColor: 110, cellWidth: 32 } },
    body: [
      ['Name', plain(e.name) || plain(e.code), 'Employee number', plain(e.code)],
      ['Role', roleName(e.role), 'Joined', p.joined ? niceDay(p.joined) : '-'],
      ['Days paid', `${p.paidDays} of ${p.basis}`, 'Late', plural(p.lateDays || 0, 'day')],
      ['Paid on', p.paidOn ? niceDay(p.paidOn) : 'Not paid yet', 'Paid by', p.paidOn ? plain(p.method) : '-'],
    ],
  });
  const rows = [
    ['Monthly salary', rs(p.salary), ''],
    ...p.cuts.map((c) => [`${c.label}, ${plural(c.days, 'day')}`, '', rs(c.amount)]),
    ...p.additions.map((a) => [plain(a.label), rs(a.amount), '']),
    ...p.deductions.map((d) => [plain(d.label), '', rs(d.amount)]),
  ];
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 5, theme: 'grid', styles: { fontSize: 9.5, cellPadding: 2.4, lineColor: 215 }, headStyles: { fillColor: [48, 66, 148] }, footStyles: { fillColor: [239, 241, 246], textColor: 20, fontSize: 11 },
    columnStyles: { 1: { halign: 'right', cellWidth: 40 }, 2: { halign: 'right', cellWidth: 40 } },
    head: [['', { content: 'Added', styles: { halign: 'right' } }, { content: 'Cut', styles: { halign: 'right' } }]], body: rows,
    foot: [['Pay for the month', { content: rs(p.net), colSpan: 2, styles: { halign: 'right' } }]],
  });
  const y = doc.lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(90);
  const days = Object.entries(p.count || {}).map(([k, n]) => `${STATES[k]?.label || k} ${n}`).join(', ');
  doc.text(doc.splitTextToSize(`Days: ${days}. One day is ${rs(p.perDay)}.`, 182), 14, y);
  doc.text('Made by computer, no signature needed.', 14, y + 10);
  doc.save(`Payslip ${p.month} ${plain(e.name) || plain(e.code)}.pdf`);
}
