// Excel sheets for the product catalog: export, sample sheet and reading an uploaded file.
// Export and sample use the same columns, so an exported file can be edited and imported back.

const loadXLSX = () => import('xlsx');

export const PRICING_LABELS = {
  FIXED_PRICE: 'Fixed Price', PER_SFT: 'Per Square Foot', SIZE_BASED: 'Size Based',
  QUANTITY_BASED: 'Quantity Slab', RENTAL_BASED: 'Rental',
};
const pairs = (list, name) => (list || []).map((x) => `${name(x)}=${x.price}`).join('; ');
const slabRange = (s) => (Number(s.maxQty) >= 999999 ? `${s.minQty}+` : `${s.minQty}-${s.maxQty}`);
const only = (type, get) => (p) => (p.pricingRules?.type === type ? get(p.pricingRules) : '');
const rent = (field) => only('RENTAL_BASED', (r) => r.rentalRates?.[field] || '');

// key (sent to the server), column heading, width, value for export, help text
const COLUMNS = [
  ['productCode', 'Product Code', 20, (p) => p.productCode, 'Leave empty for a new product. Exported files have it filled, so the right product is updated.'],
  ['productName', 'Product Name', 30, (p) => p.productName, 'Required for a new product.'],
  ['category', 'Category', 22, (p) => p.category?.name, 'Required for a new product. Use a name from the Categories sheet, or a new one.'],
  ['sku', 'SKU', 16, (p) => p.sku, 'Optional. Your own item code; no two products can share it.'],
  ['description', 'Description', 36, (p) => p.description, 'Optional.'],
  ['unit', 'Unit', 9, (p) => p.unit, 'Optional: pcs, sft, month. Empty means pcs.'],
  ['status', 'Status', 11, (p) => ({ Active: 'Active', Draft: 'Inactive', Out_of_Stock: 'Out of Stock' }[p.status] || p.status), 'Active or Inactive. Empty means Active for a new product.'],
  ['pricingType', 'Pricing Type', 17, (p) => PRICING_LABELS[p.pricingRules?.type], 'Fixed Price, Per Square Foot, Size Based, Quantity Slab or Rental.'],
  ['sellingPrice', 'Selling Price', 13, only('FIXED_PRICE', (r) => r.sellingPrice), 'For Fixed Price.'],
  ['ratePerSft', 'Rate per SFT', 13, only('PER_SFT', (r) => r.ratePerSft), 'For Per Square Foot.'],
  ['minArea', 'Minimum Area (SFT)', 19, only('PER_SFT', (r) => r.minArea), 'For Per Square Foot.'],
  ['sizePrices', 'Size Prices', 28, only('SIZE_BASED', (r) => pairs(r.sizePrices, (s) => s.sizeLabel)), 'For Size Based. Write size=price and separate with ; like 12x9=500; 10x5=300'],
  ['quantitySlabs', 'Quantity Slabs', 34, only('QUANTITY_BASED', (r) => pairs(r.quantitySlabs, slabRange)), 'For Quantity Slab. Write from-to=price and separate with ; like 1-100=45; 101-500=40; 501+=38'],
  ['dailyRent', 'Daily Rent', 11, rent('daily'), 'For Rental. Fill at least one rent price.'],
  ['weeklyRent', 'Weekly Rent', 12, rent('weekly'), 'For Rental.'],
  ['monthlyRent', 'Monthly Rent', 13, rent('monthly'), 'For Rental.'],
  ['yearlyRent', 'Yearly Rent', 12, rent('yearly'), 'For Rental.'],
  ['customRentDays', 'Custom Rent Days', 17, rent('customDays'), 'For Rental with your own number of days.'],
  ['customRentPrice', 'Custom Rent Price', 17, rent('customPrice'), 'Price for those days.'],
  ['securityDeposit', 'Security Deposit', 16, rent('securityDeposit'), 'For Rental.'],
  ['taxPercentage', 'GST %', 8, (p) => p.pricingRules?.taxPercentage, 'Empty means 18 for a new product.'],
  ['installationCharge', 'Installation Charge', 18, (p) => p.pricingRules?.installationCharge, 'Optional.'],
  ['minimumMargin', 'Minimum Margin %', 17, (p) => p.pricingRules?.minimumMargin, 'Empty means 20 for a new product.'],
  ['minimumOrderQuantity', 'Minimum Order Qty', 18, (p) => p.minimumOrderQuantity, 'Empty means 1, or the first quantity slab.'],
  ['costBreakdown', 'Cost Breakdown', 40, (p) => Object.entries(p.costBreakdown || {}).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${k}=${v}`).join('; '), 'Optional. Write name=amount and separate with ; like Material Cost=100; Labor Cost=50'],
  ['imageUrl', 'Image URL', 40, (p) => (/^https?:/i.test(p.thumbnail || '') ? p.thumbnail : ''), 'Optional web address of a picture. You can also upload the picture later in the product form.'],
];
const HEADERS = COLUMNS.map((c) => c[1]);
const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
// Other headings people use for the same column.
const ALIASES = {
  code: 'productCode', name: 'productName', product: 'productName', categoryname: 'category', skucode: 'sku',
  price: 'sellingPrice', rate: 'sellingPrice', gst: 'taxPercentage', tax: 'taxPercentage', taxpercentage: 'taxPercentage',
  moq: 'minimumOrderQuantity', minimumorderquantity: 'minimumOrderQuantity', image: 'imageUrl', minimumarea: 'minArea',
};
const KEY_BY_HEADING = { ...ALIASES, ...Object.fromEntries(COLUMNS.map(([key, heading]) => [squash(heading), key])) };

const sheetOf = (XLSX, rows, widths) => {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = widths.map((wch) => ({ wch }));
  return ws;
};
const productSheet = (XLSX, rows) => {
  const ws = sheetOf(XLSX, [HEADERS, ...rows], COLUMNS.map((c) => c[2]));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: COLUMNS.length - 1 } }) };
  return ws;
};
const helpSheet = (XLSX) => sheetOf(XLSX, [
  ['How to fill the Products sheet'],
  ['Write one product per row. Keep the headings in the first row as they are.'],
  ['When you update an existing product, an empty cell keeps the saved value.'],
  [],
  ['Column', 'What to write'],
  ...COLUMNS.map((c) => [c[1], c[4]]),
], [22, 100]);
const today = () => new Date().toLocaleDateString('en-CA');

export async function exportProducts(products) {
  const XLSX = await loadXLSX();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, productSheet(XLSX, products.map((p) => COLUMNS.map((c) => c[3](p) ?? ''))), 'Products');
  XLSX.utils.book_append_sheet(wb, helpSheet(XLSX), 'How to fill');
  XLSX.writeFile(wb, `GMS_Products_${today()}.xlsx`);
}

const SAMPLES = [
  { productName: 'Sample Visiting Card', category: 'Printing', sku: 'SAMPLE-VC-01', description: 'Matte finish, both sides', unit: 'pcs', status: 'Active', pricingType: 'Quantity Slab', quantitySlabs: '100-499=2.5; 500-999=2; 1000+=1.5', taxPercentage: 18, minimumMargin: 20, minimumOrderQuantity: 100, costBreakdown: 'Material Cost=0.8; Printing Cost=0.4' },
  { productName: 'Sample Flex Banner', category: 'Flex Printing', sku: 'SAMPLE-FB-01', description: 'Star flex with eyelets', unit: 'sft', status: 'Active', pricingType: 'Per Square Foot', ratePerSft: 25, minArea: 10, taxPercentage: 18, installationCharge: 500, minimumMargin: 20, minimumOrderQuantity: 1, costBreakdown: 'Material Cost=9; Printing Cost=5' },
  { productName: 'Sample Flute Board', category: 'Flute Boards', sku: 'SAMPLE-FL-01', unit: 'pcs', status: 'Active', pricingType: 'Size Based', sizePrices: '12x18=120; 18x24=180', taxPercentage: 18, minimumOrderQuantity: 50 },
  { productName: 'Sample Auto Branding', category: 'Vehicle Rental', sku: 'SAMPLE-AR-01', unit: 'month', status: 'Active', pricingType: 'Rental', dailyRent: 1500, monthlyRent: 30000, securityDeposit: 5000, taxPercentage: 18 },
  { productName: 'Sample Roll-up Standee', category: 'Events', sku: 'SAMPLE-RS-01', description: '3 x 6 ft with carry bag', unit: 'pcs', status: 'Active', pricingType: 'Fixed Price', sellingPrice: 1800, taxPercentage: 18, minimumMargin: 20, minimumOrderQuantity: 1 },
];

export async function downloadProductSample(categories = []) {
  const XLSX = await loadXLSX();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, productSheet(XLSX, SAMPLES.map((s) => COLUMNS.map((c) => s[c[0]] ?? ''))), 'Products');
  XLSX.utils.book_append_sheet(wb, helpSheet(XLSX), 'How to fill');
  XLSX.utils.book_append_sheet(wb, sheetOf(XLSX, [['Categories in your catalog'], ...categories.map((c) => [c.name])], [34]), 'Categories');
  XLSX.writeFile(wb, 'GMS_Products_Sample.xlsx');
}

/** Reads an uploaded sheet. Returns { rows, unknown } or throws a message to show. */
export async function readProductFile(file) {
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error('Choose an Excel (.xlsx, .xls) or CSV file.');
  if (file.size > 10 * 1024 * 1024) throw new Error('This file is larger than 10 MB. Split it into smaller files.');
  const XLSX = await loadXLSX();
  let grid;
  try {
    // CSV is read as text: read as bytes, ₹ and other non-English letters come out wrong.
    const wb = /\.csv$/i.test(file.name)
      ? XLSX.read(await file.text(), { type: 'string', raw: true })
      : XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const name = wb.SheetNames.find((n) => squash(n) === 'products') || wb.SheetNames[0];
    grid = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: true });
  } catch {
    throw new Error('This file could not be read. Save it again as .xlsx and try once more.');
  }

  const headAt = grid.findIndex((r) => r.some((c) => KEY_BY_HEADING[squash(c)] === 'productName' || KEY_BY_HEADING[squash(c)] === 'productCode'));
  if (headAt < 0) throw new Error('No "Product Name" heading found. Use the headings from the sample sheet.');
  const keys = grid[headAt].map((c) => KEY_BY_HEADING[squash(c)]);
  const unknown = grid[headAt].filter((c, i) => String(c).trim() && !keys[i]).map(String);

  const rows = [];
  grid.slice(headAt + 1).forEach((cells, i) => {
    if (!cells.some((c) => String(c).trim())) return;
    const row = { row: headAt + i + 2 };
    keys.forEach((k, col) => { if (k && String(cells[col] ?? '').trim()) row[k] = String(cells[col]).trim(); });
    rows.push(row);
  });
  if (!rows.length) throw new Error('The sheet has headings but no products under them.');
  return { rows, unknown };
}
