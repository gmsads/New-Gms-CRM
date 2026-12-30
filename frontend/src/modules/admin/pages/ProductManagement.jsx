import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Edit2, Trash2, Package, Layers, Download, Upload } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import api, { productApi } from '../../../services/api';
import Modal from '../../../components/ui/Modal';
import EmptyState from '../../../components/ui/EmptyState';
import { exportProducts, PRICING_LABELS } from '../../../utils/productExcel';
import { btnPrimary, btnQuiet, inputCls } from '../../finance/components/moneyUtils';
import ProductModal from '../components/products/ProductModal';
import CategoryModal from '../components/products/CategoryModal';
import ImportProductsModal from '../components/products/ImportProductsModal';

// The server lets only these roles change products (product.routes.js).
const EDIT_ROLES = ['ADMIN', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const money = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const priceText = (rules = {}) => {
  switch (rules.type) {
    case 'FIXED_PRICE': return `${money(rules.sellingPrice)} each`;
    case 'PER_SFT': return `${money(rules.ratePerSft)} per sft, from ${rules.minArea || 0} sft`;
    case 'SIZE_BASED': return rules.sizePrices?.map((s) => s.sizeLabel).join(', ') || 'No sizes added';
    case 'QUANTITY_BASED': return `${rules.quantitySlabs?.length || 0} quantity slabs`;
    case 'RENTAL_BASED': {
      const r = rules.rentalRates || {};
      const [amount, per] = [[r.daily, 'per day'], [r.weekly, 'per week'], [r.monthly, 'per month'], [r.yearly, 'per year'], [r.customPrice, `for ${r.customDays || 0} days`]].find(([v]) => v) || [];
      return amount ? `${money(amount)} ${per}` : 'No rent added';
    }
    default: return 'No price added';
  }
};
// Margin over cost, for the pricing types that have one unit price.
const marginOf = (p) => {
  const price = { FIXED_PRICE: p.pricingRules?.sellingPrice, PER_SFT: p.pricingRules?.ratePerSft }[p.pricingRules?.type];
  return p.totalBaseCost > 0 && price > 0 ? ((price - p.totalBaseCost) / p.totalBaseCost) * 100 : null;
};
const isLowMargin = (p) => { const m = marginOf(p); return m !== null && m < (p.pricingRules?.minimumMargin ?? 20); };

const Tile = ({ label, value, tone = 'text-ink-950' }) => (
  <div className="rounded-3xl bg-white p-5 ring-1 ring-paper-200">
    <p className="text-sm text-paper-500">{label}</p>
    <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</p>
  </div>
);

const Picture = ({ src }) => {
  const [broken, setBroken] = useState('');
  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-paper-50 ring-1 ring-paper-200">
      {src && broken !== src
        ? <img src={src} alt="" loading="lazy" onError={() => setBroken(src)} className="h-full w-full object-contain" />
        : <Package className="h-6 w-6 text-paper-400" aria-hidden="true" />}
    </div>
  );
};

export default function ProductManagement() {
  const { user } = useAuth();
  const token = user?.token;
  const canEdit = EDIT_ROLES.includes(user?.role);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(''); // 'product' | 'categories' | 'import'
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([productApi.list(token), productApi.getCategories(token)]);
      setProducts(p.data || []);
      setCategories(c.data || []);
      setError('');
    } catch (e) { setError(e.message || 'Products could not be loaded.'); } finally { setLoading(false); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const run = async (work, fallback) => {
    setBusy(true); setError('');
    try { await work(); } catch (e) { setError(e.message || fallback); } finally { setBusy(false); }
  };
  const toggle = (p) => run(async () => {
    await api.patch(`/products/${p._id}/status`, { status: p.status === 'Active' ? 'Draft' : 'Active' }, token);
    await load();
  }, 'The status could not be changed.');
  const remove = () => run(async () => {
    try { await api.delete(`/products/${deleting._id}`, token); } finally { setDeleting(null); }
    await load();
  }, 'The product could not be deleted.');

  const words = search.trim().toLowerCase();
  const shown = products.filter((p) => (!words || [p.productName, p.sku, p.productCode].some((v) => v?.toLowerCase().includes(words)))
    && (!category || p.category?._id === category)
    && (!status || (status === 'Active') === (p.status === 'Active')));
  const active = products.filter((p) => p.status === 'Active').length;
  const edit = (p) => { setEditing(p); setOpen('product'); };
  const close = () => { setOpen(''); setEditing(null); };

  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6 p-4 md:p-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink-950">Product catalog</h1>
          <p className="mt-1 text-sm text-paper-500">Products, prices and pictures used in quotations and orders.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btnQuiet} disabled={busy || !shown.length} onClick={() => run(() => exportProducts(shown), 'The Excel file could not be made.')}>
            <Download className="h-4 w-4" />Export{shown.length ? ` (${shown.length})` : ''}
          </button>
          {canEdit && (
            <>
              <button type="button" className={btnQuiet} onClick={() => setOpen('import')}><Upload className="h-4 w-4" />Import</button>
              <button type="button" className={btnQuiet} onClick={() => setOpen('categories')}><Layers className="h-4 w-4" />Categories</button>
              <button type="button" className={btnPrimary} onClick={() => edit(null)}><Plus className="h-4 w-4" />Add product</button>
            </>
          )}
        </div>
      </header>

      {error && <div role="alert" className="rounded-2xl bg-stop-50 px-4 py-3 text-sm text-stop-700">{error}</div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Products" value={products.length} />
        <Tile label="Active" value={active} tone="text-go-700" />
        <Tile label="Inactive" value={products.length - active} />
        <Tile label="Below minimum margin" value={products.filter(isLowMargin).length} tone={products.some(isLowMargin) ? 'text-stop-700' : 'text-ink-950'} />
      </div>

      <section className="overflow-hidden rounded-3xl bg-white ring-1 ring-paper-200">
        <div className="flex flex-col gap-2 border-b border-paper-100 p-4 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-400" aria-hidden="true" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, SKU or code" aria-label="Search products" className={`${inputCls} !pl-9`} />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" className={`${inputCls} md:!w-56`}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className={`${inputCls} md:!w-44`}>
            <option value="">Active and inactive</option><option value="Active">Active</option><option value="Inactive">Inactive</option>
          </select>
        </div>

        {loading ? <div className="m-4 h-64 animate-pulse rounded-2xl bg-paper-100" /> : shown.length === 0 ? (
          <EmptyState icon={Package} title={products.length ? 'No products match' : 'No products yet'}
            description={products.length ? 'Change the search or the filters.' : 'Add products one by one, or import them all from an Excel sheet.'}
            action={!products.length && canEdit && <button type="button" className={btnPrimary} onClick={() => setOpen('import')}><Upload className="h-4 w-4" />Import from Excel</button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-paper-100 text-xs text-paper-500">
                <th className="px-5 py-3 font-medium">Product</th><th className="px-3 py-3 font-medium">Pricing</th>
                <th className="px-3 py-3 text-right font-medium">Price with GST</th><th className="px-3 py-3 text-right font-medium sm:max-lg:hidden">Minimum order</th>
                <th className="px-3 py-3 font-medium">Status</th>{canEdit && <th className="px-5 py-3 text-right font-medium">Actions</th>}
              </tr></thead>
              <tbody className="divide-y divide-paper-100">
                {shown.map((p) => {
                  const margin = marginOf(p);
                  const on = p.status === 'Active';
                  return (
                    <tr key={p._id} className="hover:bg-paper-50">
                      <td className="px-5 py-3 sm:max-lg:px-3">
                        <div className="flex items-center gap-4">
                          <Picture src={p.thumbnail} />
                          <div className="min-w-0">
                            <p className="max-w-[200px] sm:max-w-[150px] truncate font-semibold lg:max-w-xs text-ink-950" title={p.productName}>{p.productName}</p>
                            <p className="text-xs text-paper-500">{p.category?.name || 'No category'}</p>
                            <p className="text-xs text-paper-500">{p.sku || p.productCode}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <p className="text-ink-900">{PRICING_LABELS[p.pricingRules?.type] || 'Not set'}</p>
                        <p className="max-w-[150px] truncate text-xs lg:max-w-[220px] text-paper-500" title={priceText(p.pricingRules)}>{priceText(p.pricingRules)}</p>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <p className="font-semibold tabular-nums text-ink-950">{money(p.pricingRules?.totalBasePrice)}</p>
                        {margin !== null && <p className={`text-xs tabular-nums ${isLowMargin(p) ? 'text-stop-700' : 'text-go-700'}`}>{margin.toFixed(1)}% margin</p>}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-paper-700 sm:max-lg:hidden">{p.minimumOrderQuantity || 1}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          {canEdit && (
                            <button type="button" role="switch" aria-checked={on} aria-label={`${p.productName} is active`} disabled={busy} onClick={() => toggle(p)}
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500 focus-visible:ring-offset-2 ${on ? 'bg-go-500' : 'bg-paper-300'}`}>
                              <span className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
                            </button>
                          )}
                          <span className={`text-xs font-semibold ${on ? 'text-go-700' : 'text-paper-500'}`}>{on ? 'Active' : 'Inactive'}</span>
                        </div>
                      </td>
                      {canEdit && (
                        <td className="whitespace-nowrap px-5 py-3 text-right sm:max-lg:px-2">
                          <button type="button" onClick={() => edit(p)} aria-label={`Edit ${p.productName}`} className="rounded-lg p-2 text-ink-600 hover:bg-ink-50"><Edit2 className="h-4 w-4" /></button>
                          <button type="button" onClick={() => setDeleting(p)} aria-label={`Delete ${p.productName}`} className="rounded-lg p-2 text-paper-400 hover:bg-stop-50 hover:text-stop-700"><Trash2 className="h-4 w-4" /></button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {open === 'product' && <ProductModal isOpen onClose={close} product={editing} categories={categories} onSuccess={load} />}
      {open === 'categories' && <CategoryModal isOpen onClose={close} onSuccess={load} categories={categories} />}
      {open === 'import' && <ImportProductsModal onClose={close} onDone={load} categories={categories} token={token} />}

      <Modal open={Boolean(deleting)} onClose={() => setDeleting(null)} title="Delete product?" size="sm">
        <p className="text-sm text-paper-700"><strong className="text-ink-950">{deleting?.productName}</strong> will be removed for good. To only hide it, switch it to Inactive instead.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={btnQuiet} onClick={() => setDeleting(null)}>Cancel</button>
          <button type="button" disabled={busy} onClick={remove} className="inline-flex items-center rounded-xl bg-stop-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stop-700 disabled:opacity-50">Delete product</button>
        </div>
      </Modal>
    </div>
  );
}
