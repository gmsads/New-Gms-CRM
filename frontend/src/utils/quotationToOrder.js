// The order's client: details changed on the quotation win, the rest is filled in by the server from the prospect.
export const orderClientFromQuotation = (q) => {
  const p = q.prospect || {};
  const c = q.clientSnapshot || {};
  return {
    name: c.contactPerson || c.name || p.name,
    phone: c.phone || p.phone,
    company: c.company || p.company,
    ...(c.gstin && { gstin: c.gstin }),
    ...(c.panNumber && { panNumber: c.panNumber }),
    ...(c.address && { address: c.address, billingAddress: { line1: c.address }, state: p.billingAddress?.state }),
  };
};

// The order made from a quotation must come to exactly the same total: extra charges become lines,
// the discount is spread over every line as a percentage, and GST follows the quotation.
export const orderLinesFromQuotation = (q) => {
  const base = [
    ...(q.items || []).map((it) => ({ productId: it.product?._id || it.product || undefined, description: it.name, quantity: it.quantity, unitPrice: it.unitCost })),
    ...(q.additionalCharges || []).filter((c) => Number(c.amount) > 0).map((c) => ({ description: c.name || 'Other charges', quantity: 1, unitPrice: Number(c.amount) })),
  ];
  const before = base.reduce((t, l) => t + Number(l.quantity || 0) * Number(l.unitPrice || 0), 0);
  const off = Number(q.discount?.amount) || 0;
  const discount = before > 0 ? Math.min(100, (off / before) * 100) : 0;
  const gstRate = q.tax?.enabled && Number(q.tax.amount) > 0 ? Number(q.tax.rate) || 18 : 0;
  return { lineItems: base.map((l) => ({ ...l, discount, gstRate })) };
};
