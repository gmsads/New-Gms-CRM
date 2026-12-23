/**
 * Product import from Excel. The browser reads the sheet and sends plain rows; every rule is
 * checked here, both for the preview (dryRun) and again when saving.
 *
 * Matching an existing product: Product Code, then SKU, then the exact name.
 * On an update, an empty cell keeps the saved value, so a half-filled sheet never wipes anything.
 */
const Product = require('../domains/products/product.model');
const Category = require('../domains/products/productCategory.model');
const productService = require('./product.service');

const MAX_ROWS = 2000;
const PRICING = {
  FIXED_PRICE: 'Fixed Price', PER_SFT: 'Per Square Foot', SIZE_BASED: 'Size Based',
  QUANTITY_BASED: 'Quantity Slab', RENTAL_BASED: 'Rental',
};
const PRICING_ALIASES = {
  fixed: 'FIXED_PRICE', persft: 'PER_SFT', sft: 'PER_SFT', persqft: 'PER_SFT', size: 'SIZE_BASED',
  quantity: 'QUANTITY_BASED', quantityslabs: 'QUANTITY_BASED', rent: 'RENTAL_BASED',
};
const STATUSES = { active: 'Active', inactive: 'Draft', draft: 'Draft', archived: 'Archived', outofstock: 'Out_of_Stock' };
const RENT = { dailyRent: 'daily', weeklyRent: 'weekly', monthlyRent: 'monthly', yearlyRent: 'yearly', customRentDays: 'customDays', customRentPrice: 'customPrice', securityDeposit: 'securityDeposit' };
const LABELS = {
  sellingPrice: 'Selling Price', ratePerSft: 'Rate per SFT', minArea: 'Minimum Area (SFT)',
  dailyRent: 'Daily Rent', weeklyRent: 'Weekly Rent', monthlyRent: 'Monthly Rent', yearlyRent: 'Yearly Rent',
  customRentDays: 'Custom Rent Days', customRentPrice: 'Custom Rent Price', securityDeposit: 'Security Deposit',
  taxPercentage: 'GST %', installationCharge: 'Installation Charge', minimumMargin: 'Minimum Margin %',
  minimumOrderQuantity: 'Minimum Order Qty',
};

const text = (v) => (v === null || v === undefined ? '' : String(v).trim());
const low = (v) => text(v).toLowerCase();
const squash = (v) => low(v).replace(/[^a-z0-9]/g, '');
const amount = (v) => {
  const s = text(v).replace(/₹|,|\s/g, '').replace(/^rs\.?/i, '').replace(/%$/, '');
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
};
const parts = (v) => text(v).split(/[;\n]+/).map((p) => p.trim()).filter(Boolean);
// "12x9 = 500" -> ["12x9", 500]
const pair = (p) => {
  const at = p.lastIndexOf('=');
  return at < 1 ? [p, NaN] : [p.slice(0, at).trim(), amount(p.slice(at + 1))];
};

const readPricingType = (v) => {
  const s = squash(v);
  return Object.keys(PRICING).find((k) => squash(k) === s || squash(PRICING[k]) === s) || PRICING_ALIASES[s] || null;
};

const readSizes = (v, errors) => parts(v).map((p) => {
  const [sizeLabel, price] = pair(p);
  if (Number.isNaN(price)) errors.push(`Size Prices: write "${p}" as size=price, e.g. 12x9=500`);
  return { sizeLabel, price };
});

const readSlabs = (v, errors) => {
  const slabs = parts(v).map((p) => {
    const [range, price] = pair(p);
    const m = /^(\d+)\s*(?:(?:-|–|to)\s*(\d+)|(\+))$/i.exec(range);
    if (!m || Number.isNaN(price)) { errors.push(`Quantity Slabs: write "${p}" as from-to=price, e.g. 1-100=45 or 501+=38`); return null; }
    const slab = { minQty: Number(m[1]), maxQty: m[3] ? 999999 : Number(m[2]), price };
    if (slab.maxQty < slab.minQty) errors.push(`Quantity Slabs: "${range}" ends before it starts`);
    return slab;
  }).filter(Boolean).sort((a, b) => a.minQty - b.minQty);
  slabs.forEach((s, i) => { if (i && s.minQty <= slabs[i - 1].maxQty) errors.push(`Quantity Slabs: ${slabs[i - 1].minQty}-${slabs[i - 1].maxQty} and ${s.minQty}-${s.maxQty} overlap`); });
  return slabs;
};

const readCosts = (v, errors) => {
  const out = {};
  parts(v).forEach((p) => {
    const [name, cost] = pair(p);
    if (Number.isNaN(cost)) errors.push(`Cost Breakdown: write "${p}" as name=amount, e.g. Material Cost=100`);
    else if (/\.|^\$/.test(name)) errors.push(`Cost Breakdown: "${name}" can't contain a dot or start with $`);
    else out[name] = cost;
  });
  return out;
};

const plain = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));
// Key order, unset fields and the soft-delete marks Mongoose adds inside lists don't count as a change.
const MARKS = ['isDeleted', 'deletedAt', 'deletedBy', 'restoredAt', 'restoredBy'];
const canon = (v) => {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') return Object.keys(v).sort().reduce((o, k) => (MARKS.includes(k) || v[k] === undefined || v[k] === null ? o : { ...o, [k]: canon(v[k]) }), {});
  return v;
};
const same = (a, b) => JSON.stringify(canon(plain(a) ?? '')) === JSON.stringify(canon(plain(b) ?? ''));

/** Turns one sheet row into the fields to save. Returns { data, errors }. */
function readRow(row, existing) {
  const errors = [];
  const data = {};
  const has = (k) => text(row[k]) !== '';
  const num = (k) => {
    const n = amount(row[k]);
    if (Number.isNaN(n)) errors.push(`${LABELS[k]}: "${text(row[k])}" is not a valid number`);
    return n;
  };

  if (has('productName')) data.productName = text(row.productName);
  else if (!existing) errors.push('Product Name is missing');
  if (!has('category') && !existing) errors.push('Category is missing');

  if (has('sku')) data.sku = text(row.sku);
  if (has('description')) data.description = text(row.description);
  if (has('unit')) data.unit = text(row.unit);
  if (has('status')) {
    data.status = STATUSES[squash(row.status)];
    if (!data.status) errors.push(`Status: use Active or Inactive, not "${text(row.status)}"`);
  } else if (!existing) data.status = 'Active';
  if (has('imageUrl')) {
    const url = text(row.imageUrl);
    if (/^https?:\/\/\S+$/i.test(url)) data.thumbnail = url;
    else errors.push('Image URL must start with http:// or https://');
  }

  // Pricing: start from what is saved, then lay the filled cells over it.
  const rules = { taxPercentage: 18, installationCharge: 0, minimumMargin: 20, ...(plain(existing?.pricingRules) || {}) };
  if (has('pricingType')) {
    const type = readPricingType(row.pricingType);
    if (type) rules.type = type;
    else errors.push(`Pricing Type: use ${Object.values(PRICING).join(', ')}, not "${text(row.pricingType)}"`);
  } else if (!rules.type) {
    rules.type = has('ratePerSft') ? 'PER_SFT' : has('sizePrices') ? 'SIZE_BASED' : has('quantitySlabs') ? 'QUANTITY_BASED'
      : Object.keys(RENT).some(has) ? 'RENTAL_BASED' : 'FIXED_PRICE';
  }
  ['sellingPrice', 'ratePerSft', 'minArea', 'taxPercentage', 'installationCharge', 'minimumMargin'].forEach((k) => { if (has(k)) rules[k] = num(k); });
  if (rules.taxPercentage > 100) errors.push('GST % can\'t be more than 100');
  Object.entries(RENT).forEach(([k, field]) => { if (has(k)) rules.rentalRates = { ...(rules.rentalRates || {}), [field]: num(k) }; });
  if (has('sizePrices')) rules.sizePrices = readSizes(row.sizePrices, errors);
  if (has('quantitySlabs')) rules.quantitySlabs = readSlabs(row.quantitySlabs, errors);

  // The chosen pricing type must have its price (NaN was already reported above).
  const rent = rules.rentalRates || {};
  const missing = {
    FIXED_PRICE: rules.sellingPrice == null && 'Selling Price is missing',
    PER_SFT: rules.ratePerSft == null && 'Rate per SFT is missing',
    SIZE_BASED: !rules.sizePrices?.length && 'Size Prices is missing',
    QUANTITY_BASED: !rules.quantitySlabs?.length && 'Quantity Slabs is missing',
    RENTAL_BASED: !['daily', 'weekly', 'monthly', 'yearly', 'customPrice'].some((k) => rent[k] != null) && 'Fill at least one rent price',
  }[rules.type];
  const pricingTouched = !existing || ['pricingType', 'sizePrices', 'quantitySlabs', 'sellingPrice', 'ratePerSft', 'minArea', 'taxPercentage', 'installationCharge', 'minimumMargin', ...Object.keys(RENT)].some(has);
  if (missing && pricingTouched) errors.push(missing);
  if (pricingTouched) { delete rules.totalBasePrice; data.pricingRules = rules; }

  if (has('minimumOrderQuantity')) data.minimumOrderQuantity = num('minimumOrderQuantity');
  else if (!existing) data.minimumOrderQuantity = (rules.type === 'QUANTITY_BASED' && rules.quantitySlabs?.[0]?.minQty) || 1;
  if (has('costBreakdown')) data.costBreakdown = readCosts(row.costBreakdown, errors);

  return { data, errors };
}

const FIELD_NAMES = {
  productName: 'name', sku: 'SKU', description: 'description', unit: 'unit', status: 'status', thumbnail: 'image',
  pricingRules: 'pricing', minimumOrderQuantity: 'minimum order', costBreakdown: 'costs', category: 'category',
};

/** Drops fields that already hold the same value; returns the names of the ones that differ. */
function keepChanges(data, existing) {
  const changed = [];
  Object.keys(data).forEach((k) => {
    let before = plain(existing[k]);
    if (k === 'pricingRules' && before) delete before.totalBasePrice;
    if (same(before, data[k])) delete data[k];
    else changed.push(FIELD_NAMES[k]);
  });
  return changed;
}

async function createWithRetry(data, userId) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await productService.createProduct({ ...data }, userId);
    } catch (err) {
      // Product codes are made from the clock plus three random digits; try again if two collide.
      if (err.code === 11000 && err.keyPattern?.productCode && attempt < 5) continue;
      throw err;
    }
  }
}

async function importProducts({ rows, mode = 'update', createCategories = true, dryRun = false }, userId) {
  const fail = (message) => Object.assign(new Error(message), { statusCode: 400 });
  if (!Array.isArray(rows) || !rows.length) throw fail('The sheet has no products.');
  if (rows.length > MAX_ROWS) throw fail(`Import up to ${MAX_ROWS} products at a time.`);

  const [products, categories] = await Promise.all([Product.find({}).lean(), Category.find({}).lean()]);
  const byCode = new Map(products.map((p) => [low(p.productCode), p]));
  const bySku = new Map(products.filter((p) => p.sku).map((p) => [low(p.sku), p]));
  const byName = new Map();
  products.forEach((p) => byName.set(low(p.productName), [...(byName.get(low(p.productName)) || []), p]));
  const catByName = new Map(categories.map((c) => [low(c.name), c]));
  const newCategories = new Map();
  const seen = new Map();
  const results = [];

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i] && typeof rows[i] === 'object' ? rows[i] : {};
    const out = { row: Number(row.row) || i + 2, name: text(row.productName), category: text(row.category), errors: [], changes: [] };
    results.push(out);

    // Which product is this?
    let existing = null;
    const code = low(row.productCode);
    const sku = low(row.sku);
    if (code) {
      existing = byCode.get(code);
      if (!existing) out.errors.push(`No product has the code ${text(row.productCode)}. Leave Product Code empty for a new product`);
      const owner = sku && bySku.get(sku);
      if (existing && owner && String(owner._id) !== String(existing._id)) out.errors.push(`SKU ${text(row.sku)} already belongs to ${owner.productName}`);
    } else if (sku && bySku.has(sku)) {
      existing = bySku.get(sku);
    } else {
      const matches = (byName.get(low(row.productName)) || []).filter((p) => !sku || !p.sku);
      if (matches.length > 1) out.errors.push('Several products have this name. Fill Product Code to say which one');
      else existing = matches[0] || null;
    }
    out.code = existing?.productCode || '';
    if (!out.name && existing) out.name = existing.productName;

    // Two rows for one product in the same sheet
    const keys = existing ? [`id:${existing._id}`] : [sku ? `sku:${sku}` : `name:${low(row.productName)}`];
    if (existing && sku) keys.push(`sku:${sku}`);
    const twin = keys.map((k) => seen.get(k)).find(Boolean);
    if (twin && (existing || out.name)) out.errors.push(`Same product as row ${twin}`);
    else keys.forEach((k) => seen.set(k, out.row));

    const { data, errors } = readRow(row, existing);
    out.errors.push(...errors);

    const catName = text(row.category);
    if (catName) {
      const cat = catByName.get(low(catName));
      if (cat) data.category = String(cat._id);
      else if (!createCategories) out.errors.push(`Category "${catName}" does not exist`);
    }
    out.price = data.pricingRules?.type ? PRICING[data.pricingRules.type] : PRICING[existing?.pricingRules?.type] || '';

    if (out.errors.length) { out.action = 'error'; continue; }
    if (existing && mode === 'skip') { out.action = 'skip'; continue; }

    const needsCategory = catName && !data.category;
    if (needsCategory && !newCategories.has(low(catName))) newCategories.set(low(catName), catName);
    if (existing) {
      out.changes = keepChanges(data, existing);
      if (needsCategory) out.changes.push('category');
      out.action = out.changes.length ? 'update' : 'same';
    } else out.action = 'create';
    if (dryRun || out.action === 'same') continue;

    try {
      if (needsCategory) {
        const cat = await productService.createCategory({ name: catName }, userId);
        catByName.set(low(catName), cat);
        data.category = String(cat._id);
      }
      if (existing) await productService.updateProduct(existing._id, data, userId);
      else out.code = (await createWithRetry(data, userId)).productCode;
    } catch (err) {
      out.action = 'error';
      out.errors.push(err.code === 11000 ? 'This SKU is already used by another product' : err.message);
    }
  }

  const count = (a) => results.filter((r) => r.action === a).length;
  return {
    results,
    newCategories: [...newCategories.values()],
    summary: { total: rows.length, create: count('create'), update: count('update'), same: count('same'), skip: count('skip'), error: count('error') },
  };
}

module.exports = { importProducts, MAX_ROWS };
