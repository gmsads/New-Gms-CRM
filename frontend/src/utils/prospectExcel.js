const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const PHONE_HEADINGS = ['phonenumber', 'phone', 'mobilenumber', 'mobile', 'contactnumber', 'contactno', 'phoneno', 'mobileno', 'contact', 'whatsappnumber'];

/** Rows of the first sheet that has a phone column. Title lines above the headings are skipped. */
export const readProspectSheet = async (file) => {
  const XLSX = await import('xlsx');
  const book = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  for (const name of book.SheetNames) {
    const lines = XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: '', blankrows: true });
    const top = lines.slice(0, 15).findIndex((l) => l.filter((c) => c !== '').length > 1 && l.some((c) => PHONE_HEADINGS.includes(squash(c))));
    if (top < 0) continue;
    const heads = lines[top].map((h) => String(h).trim());
    // __row is the line number people see in Excel, so a problem row is easy to find
    const start = XLSX.utils.decode_range(book.Sheets[name]['!ref']).s.r;
    return lines.slice(top + 1)
      .map((l, i) => ({ ...Object.fromEntries(heads.map((h, c) => [h, l[c] ?? '']).filter(([h]) => h)), __row: start + top + i + 2, __empty: l.every((c) => c === '') }))
      .filter((r) => !r.__empty)
      .map(({ __empty, ...r }) => r);
  }
  throw new Error('No phone number column was found. The sheet needs headings such as Business Name, Contact Person and Phone Number.');
};
