const mongoose = require('mongoose');
const Product = require('../domains/products/product.model');
const ClientType = require('../domains/products/clientType.model');

// The price fixed in the catalogue for this order type and quantity.
// The order form works it out the same way (getProductPriceForOrderType in Panels.jsx): change both together.
const listPrice = (product, orderType, qty, clientTypes = []) => {
  const rules = product.pricingRules || {};
  let price = rules.sellingPrice || rules.totalBasePrice || product.basePrice || 0;
  const slabs = rules.quantitySlabs || [];
  if (slabs.length) {
    const match = slabs.find((s) => qty >= s.minQty && qty <= s.maxQty);
    const last = [...slabs].sort((a, b) => Number(a.maxQty) - Number(b.maxQty)).pop();
    if (match) price = Number(match.price);
    else if (qty > last.maxQty) price = Number(last.price);
  }
  if (!orderType) return price;
  const type = String(orderType).toLowerCase();
  const own = product.clientTypePricing || {};
  const key = own[orderType] !== undefined ? orderType : Object.keys(own).find((k) => k.toLowerCase() === type);
  if (key !== undefined && own[key] !== undefined) return Number(own[key]) || 0;
  const ct = clientTypes.find((c) => c.key?.toLowerCase() === type || c.name?.toLowerCase() === type);
  return ct && ct.multiplier !== undefined ? parseFloat((price * (ct.multiplier || 1)).toFixed(2)) : price;
};

const idOf = (v) => String(v?._id || v || '');

/**
 * Stops an order line from costing less than the price fixed for its product.
 * Two prices agreed earlier are still allowed: the one already saved on this order, and the one on its quotation.
 */
const checkLowestCost = async (lines, orderType, { oldOrder, quotationId } = {}) => {
  if (!Array.isArray(lines)) return;
  const ids = [...new Set(lines.map((l) => idOf(l?.productId)).filter((id) => mongoose.isValidObjectId(id)))];
  if (!ids.length) return;
  const [products, clientTypes, quotation] = await Promise.all([
    Product.find({ _id: { $in: ids } }).select('productName pricingRules clientTypePricing').lean(),
    ClientType.find({ 'softDelete.isDeleted': { $ne: true } }).sort({ createdAt: 1 }).lean(),
    mongoose.isValidObjectId(quotationId) ? require('../domains/sales/quotations/quotation.model').findById(quotationId).select('items').lean() : null,
  ]);
  const byId = new Map(products.map((p) => [String(p._id), p]));
  for (const line of lines) {
    const id = idOf(line?.productId);
    const product = byId.get(id);
    if (!product) continue;
    let lowest = Number(listPrice(product, orderType, Number(line.quantity) || 1, clientTypes)) || 0;
    const old = line._id && oldOrder?.lineItems?.find((l) => String(l._id) === String(line._id) && (l.productId ? idOf(l.productId) === id : l.description === product.productName));
    if (old && Number(old.unitPrice) < listPrice(product, oldOrder.orderType, Number(old.quantity) || 1, clientTypes)) lowest = Math.min(lowest, Number(old.unitPrice));
    for (const q of quotation?.items || []) if (idOf(q.product) === id) lowest = Math.min(lowest, Number(q.unitCost) || 0);
    if (!(Number(line.unitPrice) >= lowest - 0.001)) {
      throw new Error(`The cost of ${product.productName} cannot be less than ₹${lowest}. Please enter ₹${lowest} or more.`);
    }
  }
};

module.exports = { listPrice, checkLowestCost };
