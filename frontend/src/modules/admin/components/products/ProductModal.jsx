import React, { useState, useEffect } from 'react';
import { m, LazyMotion, domAnimation, AnimatePresence } from 'framer-motion';
import { 
  X, ChevronRight, ChevronLeft, Package, DollarSign, Activity, 
  UploadCloud, Plus, Trash2, AlertCircle, CheckCircle2, Layers 
} from 'lucide-react';
import useApi from '../../../../hooks/useApi';
import { useAuth } from '../../../../context/AuthContext';
import { productApi } from '../../../../services/api';
import ProductImageField from './ProductImageField';

const PRICING_TYPES = [
  { id: 'FIXED_PRICE', label: 'Fixed Price', desc: 'Single fixed price per unit' },
  { id: 'PER_SFT', label: 'Per Square Foot', desc: 'Calculated by width × height' },
  { id: 'SIZE_BASED', label: 'Size Based', desc: 'Specific price for standard sizes' },
  { id: 'QUANTITY_BASED', label: 'Quantity Slab', desc: 'Price changes based on volume' },
  { id: 'RENTAL_BASED', label: 'Rental', desc: 'Daily, Weekly, or Monthly rates' }
];

const COST_TEMPLATES = {
  'FLUTE': { fields: ['Material Cost', 'Printing Cost', 'Pole/Fabrication Cost', 'Labor/Installation', 'Transport Cost', 'Miscellaneous Cost'], type: 'SIZE_BASED' },
  'LED': { fields: ['Acrylic Cost', 'LED Cost', 'Printing Cost', 'Frame Fabrication', 'Wiring Cost', 'Installation Cost', 'Transport Cost', 'Miscellaneous Cost'], type: 'PER_SFT' },
  'SIGN': { fields: ['Acrylic Cost', 'LED Cost', 'Printing Cost', 'Frame Fabrication', 'Wiring Cost', 'Installation Cost', 'Transport Cost', 'Miscellaneous Cost'], type: 'PER_SFT' },
  'PRINTING': { fields: ['Material Cost', 'Printing Cost', 'Lamination Cost', 'Framing Cost', 'Installation Cost', 'Transport Cost', 'Miscellaneous Cost'], type: 'PER_SFT' },
  'FLEX': { fields: ['Material Cost', 'Printing Cost', 'Lamination Cost', 'Framing Cost', 'Installation Cost', 'Transport Cost', 'Miscellaneous Cost'], type: 'PER_SFT' },
  'RENTAL': { fields: ['Vehicle Rent', 'Fuel Cost', 'Driver Cost', 'Daily Charges', 'Maintenance Cost', 'Branding, printing and instalation cost', 'Miscellaneous Cost'], type: 'RENTAL_BASED' },
  'EVENT': { fields: ['Tent/Structure Cost', 'Branding Print Cost', 'Setup Labor', 'Transport Cost', 'Event Staff Charges', 'Electricity Cost', 'Miscellaneous Cost'], type: 'FIXED_PRICE' },
  'STICKER': { fields: ['Vinyl Cost', 'Printing Cost', 'Lamination Cost', 'Cutting Cost', 'Installation Cost', 'Transport Cost', 'Miscellaneous Cost'], type: 'PER_SFT' },
  'VINYL': { fields: ['Vinyl Cost', 'Printing Cost', 'Lamination Cost', 'Cutting Cost', 'Installation Cost', 'Transport Cost', 'Miscellaneous Cost'], type: 'PER_SFT' },
  'DEFAULT': { fields: ['Material Cost', 'Labor Cost', 'Transport Cost', 'Miscellaneous Cost'], type: 'FIXED_PRICE' }
};

export default function ProductModal({ isOpen, onClose, product = null, categories = [], onSuccess }) {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [rentalType, setRentalType] = useState('daily');
  const { request } = useApi();
  const { user } = useAuth();
  const [image, setImage] = useState({ url: product?.thumbnail || '', file: null });

  // Unified State
  const [formData, setFormData] = useState({
    productName: '',
    category: '',
    sku: '',
    description: '',
    minimumOrderQuantity: 1,
    pricingRules: {
      type: 'FIXED_PRICE',
      sellingPrice: 0,
      ratePerSft: 0,
      minArea: 0,
      sizePrices: [],
      quantitySlabs: [],
      rentalRates: { daily: 0, weekly: 0, monthly: 0, securityDeposit: 0 },
      minimumSellingPrice: 0,
      minimumMargin: 20,
      taxPercentage: 18,
      installationCharge: 0
    },
    costBreakdown: {}
  });

  useEffect(() => {
    if (product) {
      setFormData({
        productName: product.productName || '',
        category: product.category?._id || product.category || '',
        sku: product.sku || '',
        description: product.description || '',
        minimumOrderQuantity: product.minimumOrderQuantity || 1,
        pricingRules: {
          ...formData.pricingRules,
          ...(product.pricingRules || {})
        },
        costBreakdown: product.costBreakdown || {}
      });
    }
  }, [product]);

  const calculateTotalCost = () => {
    let sum = 0;
    for (const val of Object.values(formData.costBreakdown || {})) {
      sum += Number(val) || 0;
    }
    return sum;
  };

  const handleCategoryChange = (categoryId) => {
    const catObj = categories.find(c => c._id === categoryId || c.name === categoryId);
    const catName = (catObj?.name || '').toUpperCase();
    
    let templateMatch = COST_TEMPLATES['DEFAULT'];
    for (const [key, tpl] of Object.entries(COST_TEMPLATES)) {
      if (key !== 'DEFAULT' && catName.includes(key)) {
        templateMatch = tpl;
        break;
      }
    }

    const newCostBreakdown = {};
    templateMatch.fields.forEach(f => newCostBreakdown[f] = 0);

    setFormData(prev => ({
      ...prev,
      category: categoryId,
      costBreakdown: newCostBreakdown,
      pricingRules: {
        ...prev.pricingRules,
        type: templateMatch.type
      }
    }));
  };

  const baseCost = calculateTotalCost();
  const minimumMarginPct = Number(formData.pricingRules.minimumMargin) || 0;
  const totalBaseCost = baseCost + (baseCost * (minimumMarginPct / 100)); // Minimum allowed selling price

  const totalBasePriceValue = (
    (
      formData.pricingRules.type === 'FIXED_PRICE' ? Number(formData.pricingRules.sellingPrice) || 0 : 
      formData.pricingRules.type === 'PER_SFT' ? (Number(formData.pricingRules.ratePerSft) || 0) * (Number(formData.pricingRules.minArea) || 0) : 
      formData.pricingRules.type === 'SIZE_BASED' ? Number(formData.pricingRules.sizePrices?.[0]?.price) || 0 : 
      formData.pricingRules.type === 'QUANTITY_BASED' ? Number(formData.pricingRules.quantitySlabs?.[0]?.price) || 0 : 
      formData.pricingRules.type === 'RENTAL_BASED' ? (rentalType === 'custom' ? Number(formData.pricingRules.rentalRates?.customPrice) || 0 : Number(formData.pricingRules.rentalRates?.[rentalType]) || 0) : 
      0
    ) 
    * (1 + (Number(formData.pricingRules.taxPercentage) || 0) / 100) 
    + (Number(formData.pricingRules.installationCharge) || 0)
  );

  const handleSubmit = async () => {
    setLoading(true);
    try {
      const endpoint = product ? `/products/${product._id}` : '/products';
      const method = product ? 'PATCH' : 'POST';
      
      const slabs = formData.pricingRules?.quantitySlabs || [];
      const derivedMoq = slabs.length > 0 && slabs[0].minQty ? Number(slabs[0].minQty) : (Number(formData.minimumOrderQuantity) || 1);
      const payload = { ...formData, minimumOrderQuantity: derivedMoq };
      delete payload.__v;

      if (image.file) {
        const uploaded = await productApi.uploadImage(image.file, user.token);
        payload.thumbnail = uploaded.data.url;
        // If saving fails below, trying again must not upload the picture twice.
        setImage({ url: uploaded.data.url, file: null });
      } else if (image.url !== (product?.thumbnail || '')) {
        payload.thumbnail = image.url;
      }
      
      const res = await request(method, endpoint, payload);
      if (res && res.success) {
        onSuccess();
        onClose();
      } else {
        alert(res?.message || 'Failed to save product. Please check required fields.');
      }
    } catch (err) {
      alert(err.message || 'Error saving product. Please check the form data.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <LazyMotion features={domAnimation}>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 modal-backdrop">
        <m.div 
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-white w-full max-w-4xl rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[96dvh] sm:max-h-[90vh] [@media(max-height:500px)]:max-h-[96dvh] [@media(max-height:500px)]:overflow-y-auto"
        >
        {/* Header */}
        <div className="px-4 py-3 sm:px-8 sm:py-6 shrink-0 gap-3 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
          <div>
            <h2 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight">
              {product ? 'Edit product' : 'Add product'}
            </h2>
            <p className="hidden sm:block text-slate-500 font-medium mt-1">Details, costs and prices</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Live Total Base Price</p>
              <p className="text-xl font-black text-blue-600">₹{totalBasePriceValue.toFixed(2)}</p>
            </div>
            <button onClick={onClose} aria-label="Close" className="p-2 hover:bg-slate-200 rounded-full transition-colors">
              <X className="h-6 w-6 text-slate-500" />
            </button>
          </div>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-4 shrink-0 border-b border-slate-100 px-1 sm:px-8 bg-white relative z-10 shadow-sm">
          {[
            { num: 1, title: 'Basic Info', icon: Package },
            { num: 2, title: 'Total Base Price', icon: Activity },
            { num: 3, title: 'Pricing Engine', icon: DollarSign },
            { num: 4, title: 'Quantity Tiers', icon: Layers }
          ].map((s) => (
            <button
              key={s.num}
              onClick={() => setStep(s.num)}
              className={`min-w-0 py-2 md:py-4 px-1 md:px-2 flex flex-col md:flex-row items-center justify-start md:justify-center gap-1 md:gap-2 border-b-2 transition-all ${
                step === s.num 
                  ? 'border-blue-600 text-blue-600' 
                  : 'border-transparent text-slate-400 hover:text-slate-600'
              }`}
            >
              <s.icon className={`h-5 w-5 flex-shrink-0 ${step === s.num ? 'text-blue-600' : 'text-slate-400'}`} />
              <span className="font-bold text-[11px] sm:text-xs lg:text-sm leading-tight text-center">{s.title}</span>
            </button>
          ))}
        </div>

        {/* Content Area */}
        <div className="p-4 sm:p-8 overflow-y-auto flex-1 [@media(max-height:500px)]:flex-none [@media(max-height:500px)]:overflow-visible bg-slate-50/30">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <m.div key="step1" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} transition={{ duration: 0.12 }} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">Product Name</label>
                    <input 
                      type="text" 
                      className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                      value={formData.productName}
                      onChange={e => setFormData({ ...formData, productName: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">Category</label>
                    <select 
                      className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                      value={formData.category}
                      onChange={e => handleCategoryChange(e.target.value)}
                    >
                      <option value="">Select Category</option>
                      {categories && categories.length > 0 ? categories.map(c => (
                        <option key={c._id || Math.random()} value={c._id || c.name}>
                          {c.name || 'Unnamed Category'}
                        </option>
                      )) : (
                        <option value="" disabled>No categories available</option>
                      )}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-bold text-slate-700 mb-2">SKU Code</label>
                    <input 
                      type="text" 
                      className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                      value={formData.sku}
                      onChange={e => setFormData({ ...formData, sku: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-bold text-slate-700 mb-2">Description</label>
                    <textarea 
                      rows={3}
                      className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                      value={formData.description}
                      onChange={e => setFormData({ ...formData, description: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <ProductImageField value={image} onChange={setImage} />
                  </div>
                </div>
              </m.div>
            )}

            {step === 3 && (
              <m.div key="step3" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} transition={{ duration: 0.12 }} className="space-y-8">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-3">Select Pricing Architecture</label>
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
                    {PRICING_TYPES.map(type => (
                      <button
                        key={type.id}
                        onClick={() => setFormData({ ...formData, pricingRules: { ...formData.pricingRules, type: type.id } })}
                        className={`p-4 rounded-xl border-2 text-left transition-all ${
                          formData.pricingRules.type === type.id 
                            ? 'border-blue-600 bg-blue-50 shadow-md shadow-blue-100' 
                            : 'border-slate-100 bg-white hover:border-blue-300'
                        }`}
                      >
                        <p className={`font-bold ${formData.pricingRules.type === type.id ? 'text-blue-700' : 'text-slate-800'}`}>
                          {type.label}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">{type.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
                  {formData.pricingRules.type === 'FIXED_PRICE' && (
                    <div className="grid grid-cols-1 gap-6">
                      <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">Selling Price (₹)</label>
                        <input type="number" className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          value={formData.pricingRules.sellingPrice}
                          onChange={e => setFormData({ ...formData, pricingRules: { ...formData.pricingRules, sellingPrice: e.target.value } })}
                        />
                      </div>
                    </div>
                  )}

                  {formData.pricingRules.type === 'PER_SFT' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                      <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">Rate Per SFT (₹)</label>
                        <input type="number" className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          value={formData.pricingRules.ratePerSft}
                          onChange={e => setFormData({ ...formData, pricingRules: { ...formData.pricingRules, ratePerSft: e.target.value } })}
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">Minimum Billable Area (SFT)</label>
                        <input type="number" className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          value={formData.pricingRules.minArea}
                          onChange={e => setFormData({ ...formData, pricingRules: { ...formData.pricingRules, minArea: e.target.value } })}
                        />
                      </div>
                    </div>
                  )}

                  {formData.pricingRules.type === 'SIZE_BASED' && (
                    <div>
                      <p className="text-sm font-bold text-slate-700 mb-4">Size Configurations</p>
                      {formData.pricingRules.sizePrices.map((sp, idx) => (
                        <div key={idx} className="flex gap-2 sm:gap-4 mb-3">
                          <input type="text" placeholder="Size (e.g. 12x9)" className="min-w-0 flex-1 px-3 sm:px-4 py-2 bg-slate-50 border rounded-lg"
                            value={sp.sizeLabel} onChange={e => {
                              const arr = [...formData.pricingRules.sizePrices];
                              arr[idx].sizeLabel = e.target.value;
                              setFormData({ ...formData, pricingRules: { ...formData.pricingRules, sizePrices: arr } });
                            }}
                          />
                          <input type="number" placeholder="Price" className="w-24 sm:w-32 px-3 sm:px-4 py-2 bg-slate-50 border rounded-lg appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            value={sp.price} onChange={e => {
                              const arr = [...formData.pricingRules.sizePrices];
                              arr[idx].price = e.target.value;
                              setFormData({ ...formData, pricingRules: { ...formData.pricingRules, sizePrices: arr } });
                            }}
                          />
                          <button 
                            onClick={() => {
                              const arr = [...formData.pricingRules.sizePrices];
                              arr.splice(idx, 1);
                              setFormData({ ...formData, pricingRules: { ...formData.pricingRules, sizePrices: arr } });
                            }}
                            className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Remove Size"
                          >
                            <X className="h-5 w-5" />
                          </button>
                        </div>
                      ))}
                      <button 
                        onClick={() => setFormData({ ...formData, pricingRules: { ...formData.pricingRules, sizePrices: [...formData.pricingRules.sizePrices, { sizeLabel: '', price: 0 }] } })}
                        className="text-sm text-blue-600 font-bold flex items-center mt-2"
                      ><Plus className="h-4 w-4 mr-1"/> Add Size</button>
                    </div>
                  )}

                  {formData.pricingRules.type === 'QUANTITY_BASED' && (
                    <div className="p-6 bg-blue-50/60 rounded-2xl border border-blue-200 flex flex-col sm:flex-row gap-4 sm:items-center justify-between">
                      <div>
                        <h4 className="font-black text-slate-800 text-base">Quantity & Volume Tiers Enabled</h4>
                        <p className="text-xs text-slate-600 mt-1">Tiered pricing slabs (e.g., 1-100 = ₹45, 101-500 = ₹40) are configured in the next step.</p>
                      </div>
                      <button 
                        onClick={() => setStep(4)}
                        className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 shadow-md transition-all whitespace-nowrap"
                      >
                        Configure Quantity Tiers <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {formData.pricingRules.type === 'RENTAL_BASED' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">Rental Period Type</label>
                        <select 
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                          value={rentalType}
                          onChange={e => setRentalType(e.target.value)}
                        >
                          <option value="daily">Daily</option>
                          <option value="weekly">Weekly</option>
                          <option value="monthly">Monthly</option>
                          <option value="yearly">Yearly</option>
                          <option value="custom">Custom</option>
                        </select>
                      </div>
                      
                      {rentalType === 'custom' && (
                        <div>
                          <label className="block text-sm font-bold text-slate-700 mb-2">Number of Days</label>
                          <input type="number" className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            value={formData.pricingRules.rentalRates.customDays || ''}
                            onChange={e => setFormData({ ...formData, pricingRules: { ...formData.pricingRules, rentalRates: { ...formData.pricingRules.rentalRates, customDays: e.target.value } } })}
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">Cost (₹)</label>
                        <input type="number" className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          value={rentalType === 'custom' ? (formData.pricingRules.rentalRates.customPrice || '') : (formData.pricingRules.rentalRates[rentalType] || '')}
                          onChange={e => {
                            const val = e.target.value;
                            if (rentalType === 'custom') {
                              setFormData({ ...formData, pricingRules: { ...formData.pricingRules, rentalRates: { ...formData.pricingRules.rentalRates, customPrice: val } } });
                            } else {
                              setFormData({ ...formData, pricingRules: { ...formData.pricingRules, rentalRates: { ...formData.pricingRules.rentalRates, [rentalType]: val } } });
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mt-6 pt-6 border-t border-slate-100">
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">Tax Percentage (%)</label>
                      <input type="number" className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        value={formData.pricingRules.taxPercentage}
                        onChange={e => setFormData({ ...formData, pricingRules: { ...formData.pricingRules, taxPercentage: e.target.value } })}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">Default Installation Charge (₹)</label>
                      <input type="number" className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        value={formData.pricingRules.installationCharge}
                        onChange={e => setFormData({ ...formData, pricingRules: { ...formData.pricingRules, installationCharge: e.target.value } })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-bold text-slate-700 mb-2">Total Base Price (₹)</label>
                      <input type="text" readOnly className="w-full px-4 py-3 bg-slate-100 border border-slate-200 rounded-xl font-bold text-slate-600 cursor-not-allowed"
                        value={totalBasePriceValue.toFixed(2)}
                      />
                      <p className="text-xs text-slate-400 mt-1">Calculated as: Price + Tax + Installation Charge</p>
                      {totalBasePriceValue > 0 && totalBasePriceValue < totalBaseCost && (
                        <p className="text-xs text-rose-600 font-bold mt-2 flex items-center">
                          <AlertCircle className="h-4 w-4 mr-1"/> Warning: Rate is below Total Base Cost
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </m.div>
            )}

            {step === 2 && (
              <m.div key="step2" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} transition={{ duration: 0.12 }} className="space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                  {/* Cost Breakdown Inputs */}
                  <div className="space-y-4">
                    <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest">Base Cost Breakdown</h3>
                    {Object.keys(formData.costBreakdown || {}).length === 0 ? (
                      <div className="text-sm text-slate-500 italic p-4 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                        Please select a category in the Basic Info step to load the appropriate costing template.
                      </div>
                    ) : (
                      Object.keys(formData.costBreakdown).map(key => (
                        <div key={key} className="flex items-center justify-between gap-3">
                          <span className="min-w-0 text-sm font-bold text-slate-600">{key}</span>
                          <div className="relative shrink-0">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">₹</span>
                            <input type="number" className="w-32 pl-7 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-right font-bold focus:ring-2 focus:ring-blue-500 outline-none appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              value={formData.costBreakdown[key]}
                              onChange={e => setFormData({ 
                                ...formData, 
                                costBreakdown: { ...formData.costBreakdown, [key]: e.target.value } 
                              })}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Financial Intelligence Engine */}
                  <div>
                    <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest mb-4">Financial Intelligence</h3>
                    
                    <div className="p-4 sm:p-6 rounded-2xl border-2 transition-colors bg-blue-50 border-blue-200">
                      <div className="grid grid-cols-1 gap-4 mb-6">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Raw Material & Operation Cost</p>
                          <p className="text-xl font-black break-words text-slate-900">₹{baseCost.toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Target Total Base Cost</p>
                          <p className="text-2xl font-black break-words text-blue-700">₹{totalBaseCost.toFixed(2)}</p>
                        </div>
                      </div>

                      <div className="space-y-3 pt-6 border-t border-slate-200/50">
                        <div className="flex justify-between items-center">
                          <label className="text-sm font-bold text-slate-700">Add Standard Margin (%)</label>
                          <input type="number" className="w-24 px-3 py-1.5 bg-white border rounded-lg text-right font-bold appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            value={formData.pricingRules.minimumMargin}
                            onChange={e => setFormData({ ...formData, pricingRules: { ...formData.pricingRules, minimumMargin: e.target.value } })}
                          />
                        </div>
                        
                        <div className="flex items-center gap-2 text-blue-800 bg-blue-100/50 p-3 rounded-lg mt-2 border border-blue-200">
                          <Activity className="h-5 w-5 flex-shrink-0" />
                          <p className="text-xs font-bold leading-tight">
                            Total Base Cost = Operation Cost (₹{baseCost.toFixed(2)}) + {minimumMarginPct}% Margin. <br/>
                            Any price configured below ₹{totalBaseCost.toFixed(2)} in the Pricing Engine will trigger a Manager Approval alert.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </m.div>
            )}

            {step === 4 && (
              <m.div key="step4" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} transition={{ duration: 0.12 }} className="space-y-6">
                <div>
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                    <div>
                      <h3 className="text-xl font-black text-slate-900 tracking-tight">Volume & Quantity Pricing Slabs</h3>
                      <p className="text-xs text-slate-500 font-medium mt-1">Set unit costs based on order quantity ranges. The lowest minimum quantity acts as the product MOQ.</p>
                    </div>
                    <button 
                      onClick={() => {
                        const slabs = formData.pricingRules?.quantitySlabs || [];
                        const lastMax = slabs.length > 0 ? Number(slabs[slabs.length - 1].maxQty) : 0;
                        const newMin = lastMax > 0 && lastMax < 999999 ? lastMax + 1 : 1;
                        const newMax = newMin > 1000 ? 999999 : newMin + 99;
                        setFormData({ 
                          ...formData, 
                          pricingRules: { 
                            ...formData.pricingRules, 
                            type: 'QUANTITY_BASED',
                            quantitySlabs: [...slabs, { minQty: newMin, maxQty: newMax, price: 0 }] 
                          } 
                        });
                      }}
                      className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-blue-100 transition-all active:scale-95 whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4"/> Add Quantity Tier
                    </button>
                  </div>

                  {(!formData.pricingRules.quantitySlabs || formData.pricingRules.quantitySlabs.length === 0) ? (
                    <div className="p-5 sm:p-10 text-center bg-white rounded-3xl border-2 border-dashed border-slate-200">
                      <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-4 text-blue-600">
                        <Layers className="h-8 w-8" />
                      </div>
                      <h4 className="text-base font-black text-slate-800">No Quantity Tiers Configured</h4>
                      <p className="text-xs text-slate-400 mt-1 mb-6 max-w-md mx-auto">Offer volume discounting by defining quantity ranges (e.g. 1-100 = ₹45, 101-500 = ₹40, &gt;500 = ₹38).</p>
                      <button 
                        onClick={() => setFormData({ 
                          ...formData, 
                          pricingRules: { 
                            ...formData.pricingRules, 
                            type: 'QUANTITY_BASED', 
                            quantitySlabs: [
                              { minQty: 1, maxQty: 100, price: 45 }, 
                              { minQty: 101, maxQty: 500, price: 40 }, 
                              { minQty: 501, maxQty: 1000, price: 38 }, 
                              { minQty: 1001, maxQty: 999999, price: 35 }
                            ] 
                          } 
                        })}
                        className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs inline-flex items-center gap-2 shadow-lg transition-all active:scale-95"
                      >
                        Load Preset Example (1-100, 101-500, &gt;1000)
                      </button>
                    </div>
                  ) : (
                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm divide-y divide-slate-100">
                      <div className="hidden sm:grid grid-cols-[4rem_1fr_1fr_1fr_2.5rem] gap-3 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-500">
                        <span>Tier</span><span>From quantity</span><span>To quantity</span><span>Price each (₹)</span><span />
                      </div>
                      {formData.pricingRules.quantitySlabs.map((slab, idx) => {
                        const setSlab = (field, value) => setFormData({
                          ...formData,
                          pricingRules: {
                            ...formData.pricingRules,
                            quantitySlabs: formData.pricingRules.quantitySlabs.map((x, i) => (i === idx ? { ...x, [field]: Number(value) || 0 } : x)),
                          },
                        });
                        const box = 'w-full min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 appearance-none [&::-webkit-inner-spin-button]:appearance-none';
                        return (
                          <div key={idx} className="grid grid-cols-2 sm:grid-cols-[4rem_1fr_1fr_1fr_2.5rem] gap-3 px-4 py-3 text-sm sm:items-start">
                            <span className="self-center font-black text-slate-500">Tier {idx + 1}</span>
                            <button
                              type="button"
                              onClick={() => setFormData({ ...formData, pricingRules: { ...formData.pricingRules, quantitySlabs: formData.pricingRules.quantitySlabs.filter((_, i) => i !== idx) } })}
                              className="justify-self-end sm:order-last p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                              aria-label={`Remove tier ${idx + 1}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                            <label className="min-w-0">
                              <span className="sm:sr-only mb-1 block text-xs text-slate-500">From quantity</span>
                              <input type="number" min="1" className={box} value={slab.minQty} onChange={e => setSlab('minQty', e.target.value)} />
                            </label>
                            <label className="min-w-0">
                              <span className="sm:sr-only mb-1 block text-xs text-slate-500">To quantity</span>
                              <input type="number" min="1" className={box} value={slab.maxQty} onChange={e => setSlab('maxQty', e.target.value)} />
                              {Number(slab.maxQty) >= 999999 && <span className="mt-1 block text-xs font-bold text-emerald-700">{slab.minQty} and above</span>}
                            </label>
                            <label className="col-span-2 sm:col-span-1 min-w-0">
                              <span className="sm:sr-only mb-1 block text-xs text-slate-500">Price each (₹)</span>
                              <input type="number" min="0" step="0.01" className={box} value={slab.price} onChange={e => setSlab('price', e.target.value)} />
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </m.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer Actions */}
        <div className="p-3 sm:p-6 shrink-0 border-t border-slate-100 bg-white flex justify-between items-center gap-2">
          {step > 1 ? (
            <button onClick={() => setStep(step - 1)} className="px-2 sm:px-6 py-2.5 whitespace-nowrap text-slate-600 font-bold hover:bg-slate-100 rounded-xl transition-colors flex items-center">
              <ChevronLeft className="h-5 w-5 mr-1" /> Back
            </button>
          ) : <div></div>}
          
          <div className="flex items-center gap-2 sm:gap-3">
          {/* When editing, one small change (say, a new picture) can be saved from any step. */}
          {product && step < 4 && (
            <button onClick={handleSubmit} disabled={loading} className="px-3 sm:px-6 py-2.5 whitespace-nowrap text-sm sm:text-base border border-slate-200 text-blue-700 font-bold rounded-xl hover:bg-blue-50 transition-colors disabled:opacity-50">
              {loading ? 'Saving...' : 'Save changes'}
            </button>
          )}
          {step < 4 ? (
            <button onClick={() => setStep(step + 1)} className="px-4 sm:px-8 py-2.5 whitespace-nowrap text-sm sm:text-base bg-slate-900 text-white font-bold rounded-xl shadow-lg shadow-slate-300 hover:bg-slate-800 transition-all active:scale-95 flex items-center">
              Next <ChevronRight className="h-5 w-5 ml-1" />
            </button>
          ) : (
            <button onClick={handleSubmit} disabled={loading} className="px-4 sm:px-8 py-2.5 whitespace-nowrap text-sm sm:text-base bg-blue-600 text-white font-bold rounded-xl shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all active:scale-95 flex items-center">
              {loading ? 'Saving...' : 'Save product'}
            </button>
          )}
          </div>
        </div>
        </m.div>
      </div>
    </LazyMotion>
  );
}
