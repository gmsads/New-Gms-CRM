import { niceDay } from './peopleUtils';

// The built-in PDF letters have no rupee sign or curly quotes.
const plain = (s) => String(s || '').replace(/₹/g, 'Rs. ').replace(/[–—−]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim();
const nameOf = (company) => company?.companyName || company?.name || 'the company';
export const withCompany = (t, company) => String(t || '').replaceAll('{company}', nameOf(company));

const picture = async (url) => {
  try {
    const blob = await (await fetch(url)).blob();
    if (!/^image\/(png|jpe?g)$/.test(blob.type)) return null;
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = data; });
    return { data, type: blob.type.includes('png') ? 'PNG' : 'JPEG', ratio: img.width / img.height };
  } catch { return null; }
};

/** A made letter on company paper, drawn only from what was saved when it was made. */
export async function downloadLetter(letter, company) {
  const c = letter.content;
  const body = c.paragraphs.map((p) => plain(withCompany(p, company)));
  const facts = (c.facts || []).map(([k, v]) => [plain(k), plain(v)]);
  const all = [c.to?.name, c.subject, c.signer?.name, c.signer?.job, ...body, ...facts.flat()].map(plain).join('');
  if ([...all].some((ch) => ch.charCodeAt(0) > 255)) throw new Error('This letter has Telugu or Hindi letters, which the PDF cannot show. Write it in English letters.');
  const { default: JsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new JsPDF();
  const L = 20; const R = 190; const W = R - L; const BOTTOM = 272;
  let y = 18;
  const logo = company?.logoUrl ? await picture(company.logoUrl) : null;
  if (logo) { const w = Math.min(44, 16 * logo.ratio); doc.addImage(logo.data, logo.type, R - w, 12, w, w / logo.ratio, undefined, 'FAST'); }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(20);
  const name = doc.splitTextToSize(plain(nameOf(company)), 115); doc.text(name, L, y); y += name.length * 6;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
  const address = doc.splitTextToSize([plain(company?.address), [company?.contactEmail, company?.website].filter(Boolean).join(', ')].filter(Boolean).join('\n'), 115);
  doc.text(address, L, y); y = Math.max(y + address.length * 4, 30) + 3;
  doc.setDrawColor(48, 66, 148); doc.setLineWidth(0.6); doc.line(L, y, R, y); y += 10;

  const room = (h) => { if (y + h > BOTTOM) { doc.addPage(); y = 22; } };
  const write = (t, { bold, size = 11, gap = 4 } = {}) => {
    const h = size * 0.5;
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(25);
    for (const line of doc.splitTextToSize(t, W)) { room(h); doc.text(line, L, y); y += h; }
    y += gap;
  };
  doc.setFontSize(10); doc.setTextColor(60); doc.text(`Ref: ${letter.refNo}`, L, y); doc.text(`Date: ${niceDay(`${c.date}T12:00:00+05:30`)}`, R, y, { align: 'right' }); y += 11;
  if (!['EXPERIENCE_LETTER', 'SALARY_CERTIFICATE'].includes(letter.type)) {
    write(plain(c.to?.name), { bold: true, gap: 0 });
    write(plain([c.to?.job, c.to?.code && `Employee number ${c.to.code}`].filter(Boolean).join(', ')), { size: 10, gap: 6 });
  }
  write(plain(c.subject), { bold: true, size: 12.5, gap: 6 });
  const cut = facts.length ? Math.min(/^Dear /.test(body[0]) ? 2 : 1, body.length) : body.length;
  body.slice(0, cut).forEach((p) => write(p));
  if (facts.length) {
    autoTable(doc, { startY: y, margin: { left: L, right: 20 }, theme: 'grid', styles: { fontSize: 10.5, cellPadding: 2.6, lineColor: 215, textColor: 25 }, columnStyles: { 0: { cellWidth: 70, textColor: 90 }, 1: { fontStyle: 'bold' } }, body: facts });
    y = doc.lastAutoTable.finalY + 8;
    body.slice(cut).forEach((p) => write(p));
  }
  room(42); y += 4;
  write(`For ${plain(nameOf(company))}`, { gap: 18 });
  write(plain(c.signer?.name), { bold: true, gap: 0 }); write(plain(c.signer?.job), { size: 10 });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120); doc.text(`${letter.refNo}, page ${i} of ${pages}`, R, 286, { align: 'right' });
    if (letter.cancelled) { doc.setFontSize(48); doc.setTextColor(215, 160, 160); doc.text('CANCELLED', 60, 190, { angle: 35 }); }
  }
  doc.save(`${letter.title} ${plain(c.to?.name)}.pdf`.replace(/[\\/:*?"<>|]/g, ''));
}
