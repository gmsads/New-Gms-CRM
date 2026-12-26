import { customerAddress, dayValue } from '../../../utils/customer';
import DateInput from '../../../components/ui/DateInput';
import React, { useState, useEffect, useMemo } from 'react';
import { ArrowLeft, Settings, Search, Plus, Trash2, Calendar, Phone, Mail, ShoppingBag, Eye, Printer, MessageCircle } from 'lucide-react';
import { productApi, quotationApi } from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { ProductCatalogueModal } from './ProductCatalogueModal';
import { ViewQuotationModal } from '../../../components/common/DocumentPreviews';
import PaymentQr from '../../../components/quotationDoc/PaymentQr';
import { prepareImage } from '../../../modules/admin/pages/brandingImage';

const QuotationBuilder = ({ prospect, onClose, onSave }) => {
  const { user } = useAuth();
  
  // -- Helper for Terms & Conditions validity sync --
  const updateTermsValidity = (currentTerms, days) => {
    if (!currentTerms) return currentTerms;
    const regex = /Validity[:\s-]+\d+\s*Days/i;
    if (regex.test(currentTerms)) {
      return currentTerms.replace(regex, `Validity: ${days} Days`);
    }
    return currentTerms;
  };
  
  // -- State --
  const [products, setProducts] = useState([]);
  const [items, setItems] = useState([]);
  
  const [discountType, setDiscountType] = useState('FLAT');
  const [discountValue, setDiscountValue] = useState(0);
  const [applyGst, setApplyGst] = useState(true);
  
  const [additionalCharges, setAdditionalCharges] = useState([]);
  
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState('1. 50% Advance Payment\n2. Validity: 15 Days');
  
  const [saving, setSaving] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [isCatalogueOpen, setIsCatalogueOpen] = useState(false);

  const [poNumber, setPoNumber] = useState('');
  const [quoteDate, setQuoteDate] = useState(dayValue(new Date()));

  // -- Extended state variables for premium quotation workflow --
  const [showValidity, setShowValidity] = useState(false);
  const [validDays, setValidDays] = useState('');
  const [validityDate, setValidityDate] = useState('');

  const [showNotes, setShowNotes] = useState(false);
  const [showBank, setShowBank] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [showAdditional, setShowAdditional] = useState(false);

  // Bank and UPI come from Quotation branding; they can be changed for this quotation only.
  const [upiId, setUpiId] = useState('');
  const [qrImage, setQrImage] = useState('');
  const [qrBusy, setQrBusy] = useState(false);
  const [bankDetails, setBankDetails] = useState({ accountName: '', accountNo: '', ifsc: '', bankName: '', branch: '' });

  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [addGst, setAddGst] = useState(false);
  const [clientGstNumber, setClientGstNumber] = useState(prospect?.gstin || prospect?.gstNumber || '');
  const [clientPanNumber, setClientPanNumber] = useState(prospect?.panNumber || '');
  const [clientCompany, setClientCompany] = useState(prospect?.company || prospect?.companyName || prospect?.name || '');
  const [clientContactPerson, setClientContactPerson] = useState(prospect?.contactPerson || prospect?.contactPersonName || (prospect?.company ? prospect?.name : '') || '');
  const [clientAddress, setClientAddress] = useState(customerAddress(prospect));
  const [clientPhone, setClientPhone] = useState(prospect?.phone || prospect?.mobile || prospect?.mobileNumber || '');
  // What the boxes held when the form opened.
  const [shownClient] = useState({ company: clientCompany, contactPerson: clientContactPerson, address: clientAddress, phone: clientPhone, gstin: clientGstNumber, panNumber: clientPanNumber });
  
  const [template, setTemplate] = useState(null);

  // -- Fetch Products & Template Settings --
  useEffect(() => {
    const fetchData = async () => {
      if (!user?.token) return;
      try {
        const [prodRes, tempRes] = await Promise.all([
          productApi.list(user.token).catch(() => ({ success: false, data: [] })),
          quotationApi.getTemplate(user.token).catch(() => ({ success: false, data: null }))
        ]);
        
        if (prodRes.success) {
          setProducts(prodRes.data.filter(p => p.status === 'Active'));
        }
        
        if (tempRes.success && tempRes.data) {
          const tData = tempRes.data;
          setTemplate(tData);
          
          const accts = Array.isArray(tData.bankAccounts) ? tData.bankAccounts : [];
          const acct = accts.find((a) => a?.active !== false && a?.isDefault) || accts.find((a) => a?.active !== false && a?.accountNumber);
          const bd = acct
            ? { accountName: acct.accountName, accountNumber: acct.accountNumber, ifscCode: acct.ifsc || acct.ifscCode, bankName: acct.bankName, branch: acct.branch }
            : (tData.bankDetails || {});
          if (bd.accountNumber) {
            setBankDetails({
              accountName: bd.accountName || '', accountNo: bd.accountNumber || '', ifsc: bd.ifscCode || bd.ifsc || '',
              bankName: bd.bankName || '', branch: bd.branch || ''
            });
            setShowBank(true);
          }
          
          let initialTerms = '';
          if (tData.termsAndConditions?.length) {
            initialTerms = tData.termsAndConditions.filter(t => t.trim()).join('\n');
          }
          
          if (tData.defaultValidityDays) {
            setValidDays(tData.defaultValidityDays.toString());
            const baseDate = new Date();
            baseDate.setDate(baseDate.getDate() + tData.defaultValidityDays);
            setValidityDate(baseDate.toISOString().split('T')[0]);
            setShowValidity(true);
            
            if (initialTerms) {
              setTerms(updateTermsValidity(initialTerms, tData.defaultValidityDays));
            } else {
              setTerms(updateTermsValidity('1. 50% Advance Payment\n2. Validity: 15 Days', tData.defaultValidityDays));
            }
          } else {
            if (initialTerms) {
              setTerms(initialTerms);
            }
          }
          
          if (tData.footerNotes || tData.footerText) {
            setNotes(tData.footerNotes || tData.footerText || '');
          }
          
          if (tData.qrCode?.upiId || tData.qrCode?.imageUrl) {
            setUpiId(tData.qrCode.upiId || '');
            setQrImage(tData.qrCode.imageUrl || '');
            if (tData.qrCode.enabled !== false) setShowQR(true);
          }
        }
      } catch (err) {
        console.error('Error fetching builder details', err);
      }
    };
    fetchData();
  }, [user]);

  // -- Computations --
  const subtotal = items.reduce((acc, item) => acc + (Number(item.quantity || 0) * Number(item.unitPrice || 0)), 0);
  const totalAdditional = (showAdditional ? additionalCharges : []).reduce((acc, c) => acc + Number(c.amount || 0), 0);
  const totalBeforeDiscount = subtotal + totalAdditional;
  
  let discountAmount = 0;
  if (discountType === 'PERCENT') {
    discountAmount = (totalBeforeDiscount * Number(discountValue || 0)) / 100;
  } else {
    discountAmount = Number(discountValue || 0);
  }
  
  const taxableAmount = totalBeforeDiscount - discountAmount;
  const gstAmount = addGst ? (taxableAmount * 0.18) : 0;
  const finalTotal = taxableAmount + gstAmount;

  // -- Handlers --
  const getProductSlabPrice = (product, qty) => {
    if (!product) return 0;
    let basePrice = product.pricingRules?.sellingPrice || product.pricingRules?.totalBasePrice || product.basePrice || 0;
    const slabs = product.pricingRules?.quantitySlabs || [];
    if (slabs && slabs.length > 0) {
      const match = slabs.find(s => qty >= s.minQty && qty <= s.maxQty);
      if (match) {
        return Number(match.price);
      }
      const sorted = [...slabs].sort((a, b) => Number(a.maxQty) - Number(b.maxQty));
      if (sorted.length > 0 && qty > sorted[sorted.length - 1].maxQty) {
        return Number(sorted[sorted.length - 1].price);
      }
    }
    return basePrice;
  };

  const handleProductSelect = (productOrId) => {
    if (!productOrId) return;
    const product = typeof productOrId === 'object' ? productOrId : products.find(p => p._id === productOrId);
    if (!product) return;

    const exists = items.find(i => (i.product && (i.product === product._id || i.product._id === product._id)) || i.name === (product.productName || product.name));
    if (exists) {
      setSelectedProduct('');
      return; 
    }
    
    const moq = product.minimumOrderQuantity || product.moq || 1;
    const slabPrice = getProductSlabPrice(product, moq);
    
    setItems([...items, {
      product: product._id || product.id,
      name: product.productName || product.name || 'Selected Item',
      description: product.description || product.productName || product.name || '',
      originalPrice: slabPrice,
      unitPrice: slabPrice,
      quantity: moq,
      isCustomPrice: false,
      hsn: product.hsn || '',
      taxRate: 18
    }]);
    setSelectedProduct('');
  };

  const updateItem = (index, field, value) => {
    const newItems = [...items];
    newItems[index][field] = value;
    if (field === 'quantity' && !newItems[index].isCustomPrice && newItems[index].product) {
      const prod = products.find(p => p._id === newItems[index].product);
      if (prod && prod.pricingRules?.quantitySlabs?.length > 0) {
        const newPrice = getProductSlabPrice(prod, Number(value) || 1);
        newItems[index].unitPrice = newPrice;
        newItems[index].originalPrice = newPrice;
      }
    }
    setItems(newItems);
  };

  const removeItem = (index) => {
    setItems(items.filter((_, i) => i !== index));
  };

  // -- Bi-directional validity date calculation helpers --
  const calculateDateFromDays = (daysStr) => {
    const days = parseInt(daysStr, 10);
    if (isNaN(days)) return '';
    const baseDate = new Date(quoteDate);
    baseDate.setDate(baseDate.getDate() + days);
    return baseDate.toISOString().split('T')[0];
  };

  const calculateDaysFromDate = (dateStr) => {
    if (!dateStr) return '';
    const baseDate = new Date(quoteDate);
    const targetDate = new Date(dateStr);
    const diffTime = targetDate.getTime() - baseDate.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return isNaN(diffDays) ? '' : diffDays;
  };

  const handleValidDaysChange = (val) => {
    setValidDays(val);
    if (val === '') {
      setValidityDate('');
    } else {
      const newDate = calculateDateFromDays(val);
      setValidityDate(newDate);
      setTerms(prev => updateTermsValidity(prev, val));
    }
  };

  const handleValidityDateChange = (val) => {
    setValidityDate(val);
    if (val === '') {
      setValidDays('');
    } else {
      const newDays = calculateDaysFromDate(val);
      setValidDays(newDays);
      setTerms(prev => updateTermsValidity(prev, newDays));
    }
  };

  // -- WhatsApp Send Redirect Sequence --
  const handleSend = async () => {
    const savedQuote = await handleSave('Sent', true);
    if (!savedQuote) return;
    
    const phoneClean = prospect?.phone?.replace(/\D/g, '') || '';
    const formattedPhone = phoneClean.length === 10 ? `91${phoneClean}` : phoneClean;
    
    const itemsList = savedQuote.items.map(i => `• ${i.name} (x${i.quantity}): ₹${(i.totalCost || 0).toLocaleString()}`).join('\n');
    
    const validityStr = validityDate ? `\n*Validity:* ${validDays} Days (Until ${validityDate})` : '';
    const bankDetailsStr = showBank ? `\n*Bank Details:*\nAccount Name: ${bankDetails.accountName}\nAccount No: ${bankDetails.accountNo}\nIFSC: ${bankDetails.ifsc}\nBank: ${bankDetails.bankName}\nBranch: ${bankDetails.branch}` : '';
    
    const text = `*QUOTATION: ${template?.companyName || 'GMS ADS & MARKETING'}*

Hello *${prospect?.name || 'Client'}* (${prospect?.company || 'N/A'}),

Following is the estimate for your requirement:

${itemsList}
${validityStr}

--------------------------
*Subtotal:* ₹${savedQuote.subtotal.toLocaleString()}
${savedQuote.discount?.amount > 0 ? `*Discount:* -₹${savedQuote.discount.amount.toLocaleString()}\n` : ''}${savedQuote.additionalCharges?.length > 0 ? `*Additional Charges:* ₹${savedQuote.additionalCharges.reduce((sum, c) => sum + c.amount, 0).toLocaleString()}\n` : ''}*TOTAL AMOUNT:* ₹${Math.round(savedQuote.totalAmount).toLocaleString()}
--------------------------
${bankDetailsStr}

*Terms & Conditions:*
${terms}

Regards,
*${user?.name || 'GMS Sales Team'}*
Sales Executive`;

    const encodedText = encodeURIComponent(text);
    window.open(`https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodedText}`, '_blank');
    onClose();
  };

  // Client details typed over on this quotation. Untouched ones keep following the prospect.
  const changedClient = () => {
    const typed = { company: clientCompany, contactPerson: clientContactPerson, address: clientAddress, phone: clientPhone, gstin: clientGstNumber, panNumber: clientPanNumber };
    return Object.fromEntries(Object.entries(typed).filter(([k, v]) => v !== shownClient[k]).map(([k, v]) => [k, v.trim()]));
  };

  const handleSave = async (status = 'Draft', silent = false) => {
    if (items.length === 0) {
      alert('Please add at least one item');
      return null;
    }
    setSaving(true);
    try {
      const payload = {
        prospect: prospect?._id,
        quotationDate: quoteDate || undefined,
        clientSnapshot: changedClient(),
        items: items.map(i => ({
          product: i.product,
          name: i.name,
          quantity: Number(i.quantity || 1),
          unitCost: Number(i.unitPrice || 0),
          totalCost: Number(i.quantity || 1) * Number(i.unitPrice || 0),
          isCustomPrice: i.isCustomPrice,
          originalPrice: i.originalPrice
        })),
        subtotal,
        discount: { type: discountType, value: Number(discountValue), amount: discountAmount },
        tax: {
          enabled: addGst,
          rate: addGst ? 18 : 0,
          cgst: addGst ? gstAmount / 2 : 0,
          sgst: addGst ? gstAmount / 2 : 0,
          amount: gstAmount
        },
        additionalCharges: showAdditional ? additionalCharges : [],
        totalAmount: finalTotal,
        status,
        notes: showNotes ? notes : '',
        terms,
        validUntil: validityDate ? new Date(validityDate) : undefined,
        paymentDetails: paymentDetails()
      };
      
      const res = await quotationApi.create(payload, user?.token);
      if (res.success) {
        if (onSave) onSave(res.data);
        if (!silent) {
          onClose();
        }
        return res.data;
      }
    } catch (err) {
      alert(err.message || 'Failed to save quotation');
    } finally {
      setSaving(false);
    }
    return null;
  };

  // -- Helper to render local preview modal matching exact Quotation PDF format --
  const paymentDetails = () => ({
    showBank,
    bank: { accountName: bankDetails.accountName, accountNumber: bankDetails.accountNo, ifsc: bankDetails.ifsc, bankName: bankDetails.bankName, branch: bankDetails.branch },
    showQR,
    upiId: upiId.trim(),
    qrImageUrl: qrImage,
  });
  // The template with this quotation's bank and QR choices applied (same rules as the server).
  const snapshotWithPayment = () => {
    const snap = { ...(template || {}) };
    const pay = paymentDetails();
    if (!pay.showBank) { snap.bankAccounts = []; snap.bankDetails = {}; }
    else if (pay.bank.accountNumber) {
      snap.bankAccounts = [];
      snap.bankDetails = { accountName: pay.bank.accountName, accountNumber: pay.bank.accountNumber, ifscCode: pay.bank.ifsc, bankName: pay.bank.bankName, branch: pay.bank.branch };
    }
    snap.qrCode = { enabled: pay.showQR && !!(pay.upiId || pay.qrImageUrl), upiId: pay.upiId, imageUrl: pay.qrImageUrl };
    return snap;
  };

  const pickQr = async (file) => {
    if (!file) return;
    setQrBusy(true);
    try {
      const { url } = await prepareImage(file, { maxWidth: 600, maxHeight: 600 });
      setQrImage(url);
    } catch (err) {
      alert(err.message || 'Could not use this picture.');
    } finally {
      setQrBusy(false);
    }
  };

  const renderPreviewModal = () => {
    if (!isPreviewOpen) return null;
    
    const previewQuoteObj = {
      templateSnapshot: snapshotWithPayment(),
      prospect: prospect || {},
      clientSnapshot: changedClient(),
      additionalCharges: showAdditional ? additionalCharges : [],
      items: items.map(it => {
        const q = Number(it.qty || it.quantity || 1);
        const rate = Number(it.rate || it.unitCost || it.unitPrice || 0);
        return {
          name: it.name || it.description || 'ITEM',
          description: it.description || it.name,
          details: it.details || '',
          quantity: q,
          unitCost: rate,
          taxAmount: Number(it.taxAmount !== undefined ? it.taxAmount : (q * rate * (addGst ? 0.18 : 0))),
          totalCost: Number(it.amount !== undefined ? it.amount : (it.totalCost !== undefined ? it.totalCost : q * rate))
        };
      }),
      subtotal: subtotal,
      discount: { amount: discountAmount, type: discountType, value: discountValue },
      tax: { enabled: addGst, amount: gstAmount },
      totalAmount: finalTotal,
      notes: notes || template?.termsAndConditions?.[0] || '70% ADVANCE PAYMENT NEED TO START WORK',
      quotationDate: quoteDate ? (quoteDate.includes('-') ? new Date(quoteDate).toLocaleDateString('en-GB') : quoteDate) : new Date().toLocaleDateString('en-GB')
    };
    
    return (
      <ViewQuotationModal 
        quotation={previewQuoteObj} 
        onClose={() => setIsPreviewOpen(false)}
        onSendWhatsApp={() => {
          setIsPreviewOpen(false);
          handleSend();
        }}
      />
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 sm:p-8 overflow-y-auto animate-in fade-in duration-200 modal-backdrop">
      <div className="bg-white w-full max-w-6xl rounded-xl shadow-2xl flex flex-col font-sans text-sm animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50/50 rounded-t-xl">
          <div className="flex items-center gap-4">
            <button onClick={onClose} className="p-2 hover:bg-gray-200 rounded-full transition-colors">
              <ArrowLeft className="h-5 w-5 text-gray-700" />
            </button>
            <h2 className="text-xl font-semibold text-gray-800">Create Quotation</h2>
          </div>
        </div>

        {/* Content */}
        <div className="p-8">
          {/* Top Section */}
          <div className="flex flex-col lg:flex-row gap-10 mb-8">
            <div className="flex-1">
              <p className="text-gray-600 mb-3 font-semibold tracking-wide uppercase text-xs">Bill To (Editable Client Details)</p>
              <div className="border border-indigo-200 rounded-xl p-4 bg-indigo-50/20 w-full lg:max-w-md space-y-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-indigo-700 mb-1">Company Name</label>
                  <input
                    type="text"
                    value={clientCompany}
                    onChange={e => setClientCompany(e.target.value)}
                    placeholder="e.g. EBO MART PRIVATE LIMITED"
                    className="w-full h-9 px-3 bg-white border border-indigo-200 rounded-lg text-xs font-bold text-gray-900 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-indigo-700 mb-1">Contact Person Name</label>
                  <input
                    type="text"
                    value={clientContactPerson}
                    onChange={e => setClientContactPerson(e.target.value)}
                    placeholder="e.g. Rajesh Kumar"
                    className="w-full h-9 px-3 bg-white border border-indigo-200 rounded-lg text-xs font-medium text-gray-800 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-indigo-700 mb-1">Company Address</label>
                  <textarea
                    rows={2}
                    value={clientAddress}
                    onChange={e => setClientAddress(e.target.value)}
                    placeholder="e.g. Ground, First Floor, 5-4-156, Secunderabad, Hyderabad, Telangana, 500003"
                    className="w-full p-2.5 bg-white border border-indigo-200 rounded-lg text-xs font-medium text-gray-800 outline-none focus:border-indigo-500 resize-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-indigo-700 mb-1">Mobile Number</label>
                  <input
                    type="text"
                    value={clientPhone}
                    onChange={e => setClientPhone(e.target.value)}
                    placeholder="e.g. 6300380539"
                    className="w-full h-9 px-3 bg-white border border-indigo-200 rounded-lg text-xs font-medium text-gray-800 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>
            <div className="w-full lg:w-96 flex flex-col gap-5">
              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="text-xs text-gray-500 font-semibold block mb-1.5 uppercase tracking-wide">Quotation No</label>
                  <input type="text" disabled value="Auto-generated" className="w-full h-10 px-3 bg-gray-50 border border-gray-200 rounded-lg text-gray-500 text-sm outline-none font-medium" />
                </div>
                <div className="flex-1">
                  <label className="text-xs text-gray-500 font-semibold block mb-1.5 uppercase tracking-wide">Quotation Date</label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                    <DateInput value={quoteDate} onChange={e => setQuoteDate(e.target.value)} className="w-full h-10 pl-10 pr-3 border border-gray-300 rounded-lg text-gray-800 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 font-medium transition-all" />
                  </div>
                </div>
              </div>
              
              {/* Validity / Due Date Block with Dual Sync */}
              <div>
                {!showValidity ? (
                  <button 
                    type="button"
                    onClick={() => {
                      setShowValidity(true);
                      handleValidDaysChange(15);
                    }} 
                    className="w-full h-10 border-2 border-dashed border-indigo-300 text-indigo-600 rounded-lg flex items-center justify-center text-sm font-semibold hover:bg-indigo-50 transition-colors"
                  >
                    + Add Validity / Due Date
                  </button>
                ) : (
                  <div className="border border-indigo-100 rounded-xl p-4 bg-indigo-50/10 space-y-3 relative">
                    <button
                      type="button"
                      onClick={() => {
                        setShowValidity(false);
                        setValidDays('');
                        setValidityDate('');
                      }}
                      className="absolute right-3 top-2.5 text-xs text-gray-400 hover:text-red-500 font-bold"
                    >
                      Remove
                    </button>
                    <p className="text-xs text-indigo-700 font-bold uppercase tracking-wider">Validity Period</p>
                    <div className="flex gap-3">
                      <div className="flex-1">
                        <label className="text-[10px] text-gray-400 font-bold block mb-1">VALID FOR (DAYS)</label>
                        <input
                          type="number"
                          value={validDays}
                          onChange={e => handleValidDaysChange(e.target.value)}
                          className="w-full h-9 px-2.5 border border-gray-300 rounded-lg text-xs font-semibold outline-none focus:border-indigo-500"
                          placeholder="e.g. 15"
                        />
                      </div>
                      <div className="flex-1">
                        <label className="text-[10px] text-gray-400 font-bold block mb-1">VALIDITY DATE</label>
                        <DateInput
                          value={validityDate}
                          onChange={e => handleValidityDateChange(e.target.value)}
                          className="w-full h-9 px-2.5 border border-gray-300 rounded-lg text-xs font-semibold outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm mb-8">
            <div className="overflow-x-auto w-full pb-4">
<table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider font-semibold">
                  <th className="py-3 px-4 w-12 border-r border-gray-200 text-center">No</th>
                  <th className="py-3 px-4 border-r border-gray-200">Items/Services</th>
                  <th className="py-3 px-4 w-28 border-r border-gray-200 text-center">Qty</th>
                  <th className="py-3 px-4 w-32 border-r border-gray-200 text-right">Price/Item (₹)</th>
                  <th className="py-3 px-4 w-32 border-r border-gray-200 text-right">Amount (₹)</th>
                  <th className="py-3 px-4 w-12 text-center border-l border-gray-200"></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => {
                  const prod = products.find(p => p._id === item.product);
                  const moq = prod ? (prod.minimumOrderQuantity || 1) : 1;
                  return (
                    <tr key={idx} className="border-b border-gray-100 hover:bg-gray-50/50 transition-colors group">
                      <td className="py-3 px-4 text-gray-500 border-r border-gray-200 text-center font-medium">{idx + 1}</td>
                      <td className="py-3 px-4 border-r border-gray-200">
                        <input type="text" value={item.name} onChange={e => updateItem(idx, 'name', e.target.value)} className="w-full bg-transparent outline-none text-gray-900 font-medium" />
                      </td>
                      <td className="py-3 px-4 border-r border-gray-200 relative">
                        <input 
                          type="number" 
                          min={moq}
                          value={item.quantity} 
                          onChange={e => {
                            const val = e.target.value === '' ? '' : parseInt(e.target.value, 10);
                            updateItem(idx, 'quantity', isNaN(val) ? '' : val);
                          }}
                          onBlur={() => {
                            if (item.quantity === '' || item.quantity < moq) {
                              updateItem(idx, 'quantity', moq);
                            }
                          }}
                          title={`Minimum Order Quantity: ${moq}`}
                          className="w-full bg-transparent outline-none text-gray-900 text-center font-bold" 
                        />
                        {moq > 1 && <span className="absolute bottom-0.5 right-1 text-[8px] text-emerald-600 font-bold">MOQ:{moq}</span>}
                      </td>
                    <td className="py-3 px-4 border-r border-gray-200">
                      <div className="flex flex-col gap-1 items-end">
                        <input 
                          type="number" 
                          value={item.unitPrice} 
                          onChange={e => {
                            const val = Number(e.target.value);
                            const original = item.originalPrice;
                            updateItem(idx, 'unitPrice', val);
                            updateItem(idx, 'isCustomPrice', val !== original);
                          }} 
                          className="w-full text-right outline-none font-medium px-2 py-1 rounded bg-transparent text-gray-900 hover:bg-gray-50 focus:bg-white focus:border focus:border-gray-200 transition-all" 
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 border-r border-gray-200 text-right font-bold text-gray-900 bg-gray-50/50">
                      {(Number(item.quantity || 1) * Number(item.unitPrice || 0)).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button onClick={() => removeItem(idx)} className="text-gray-400 hover:text-red-500 hover:bg-red-50 p-1.5 rounded transition-all">
                        <Trash2 className="h-4 w-4 mx-auto" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              </tbody>
            </table>
</div>
            
            <div className="p-4 bg-white border-b border-gray-200 flex gap-3">
              <div className="flex-1 relative">
                <select 
                  value={selectedProduct}
                  onChange={e => handleProductSelect(e.target.value)}
                  className="w-full h-11 border-2 border-dashed border-indigo-300 text-indigo-600 rounded-lg bg-indigo-50/30 px-4 outline-none cursor-pointer text-sm font-bold hover:bg-indigo-50 transition-colors appearance-none"
                >
                  <option value="" disabled>+ Select Product / Service to Add</option>
                  {products.map(p => (
                    <option key={p._id} value={p._id}>{p.productName || p.name} - ₹{(p.pricingRules?.totalBasePrice || p.basePrice || 0).toLocaleString()}</option>
                  ))}
                </select>
              </div>
              <button 
                type="button" 
                onClick={() => setIsCatalogueOpen(true)} 
                className="h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm transition-colors flex items-center gap-1.5 shadow shrink-0"
                title="Browse Catalogue"
              >
                <ShoppingBag className="h-4 w-4" /> Catalogue
              </button>
            </div>
            
            <div className="flex bg-gray-50/80 border-t border-gray-200">
              <div className="flex-1 text-right py-3.5 px-5 font-bold text-gray-500 uppercase tracking-widest text-xs flex items-center justify-end">Subtotal</div>
              <div className="w-24 py-3 px-4 text-center font-bold border-l border-gray-200 text-gray-700">
                {items.reduce((acc, i) => acc + (Number(i.quantity) || 0), 0)}
              </div>
              <div className="w-32 py-3 px-4 text-right font-bold border-l border-gray-200 text-gray-700">
                ₹{items.reduce((acc, i) => acc + ((Number(i.quantity) || 0) * (Number(i.unitPrice) || 0)), 0).toLocaleString()}
              </div>
              <div className="w-32 py-3 px-4 text-right font-black border-l border-r border-gray-200 text-indigo-700 text-base">
                ₹{subtotal.toLocaleString()}
              </div>
              <div className="w-12"></div>
            </div>
          </div>

          {/* Bottom Section */}
          <div className="flex flex-col md:flex-row gap-12">
            {/* Left Options - Collapsible Panel Forms */}
            <div className="flex-[3] space-y-4">
              {/* Notes */}
              <div>
                <button 
                  type="button"
                  onClick={() => setShowNotes(!showNotes)} 
                  className="text-indigo-600 font-bold text-sm hover:underline block transition-all"
                >
                  {showNotes ? 'Hide Notes' : '+ Add Notes'}
                </button>
                {showNotes && (
                  <div className="border border-gray-200 rounded-xl p-4 bg-gray-50/50 mt-2">
                    <p className="text-xs text-gray-500 mb-2 font-bold uppercase tracking-wider">Notes</p>
                    <textarea 
                      value={notes} 
                      onChange={e => setNotes(e.target.value)} 
                      placeholder="Add internal or customer notes..."
                      className="w-full bg-transparent outline-none text-slate-700 text-sm resize-none h-20 leading-relaxed font-medium" 
                    />
                  </div>
                )}
              </div>
              
              {/* Terms and Conditions */}
              <div className="border border-gray-200 rounded-xl p-4 bg-gray-50/50">
                <p className="text-xs text-gray-500 mb-2 font-bold uppercase tracking-wider">Terms and Conditions</p>
                <textarea 
                  value={terms} 
                  onChange={e => setTerms(e.target.value)} 
                  className="w-full bg-transparent outline-none text-slate-700 text-sm resize-none h-20 leading-relaxed font-medium" 
                />
              </div>
              
              {/* Bank Account */}
              <div>
                <button 
                  type="button"
                  onClick={() => setShowBank(!showBank)} 
                  className="text-indigo-600 font-bold text-sm hover:underline block transition-all"
                >
                  {showBank ? 'Hide Bank Account' : '+ Add Bank Account'}
                </button>
                {showBank && (
                  <div className="border border-gray-200 rounded-xl p-4 bg-gray-50/50 grid grid-cols-2 gap-3 mt-2">
                    <div className="col-span-2">
                      <p className="text-xs text-slate-700 font-bold uppercase tracking-wider">Bank Account Details</p>
                    </div>
                    <div>
                      <label className="text-[10px] text-gray-400 font-bold block mb-1">ACCOUNT NAME</label>
                      <input 
                        type="text" 
                        value={bankDetails.accountName} 
                        onChange={e => setBankDetails({...bankDetails, accountName: e.target.value})} 
                        className="w-full h-9 px-3 border border-gray-300 rounded-lg text-xs font-semibold outline-none focus:border-indigo-500" 
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-gray-400 font-bold block mb-1">ACCOUNT NUMBER</label>
                      <input 
                        type="text" 
                        value={bankDetails.accountNo} 
                        onChange={e => setBankDetails({...bankDetails, accountNo: e.target.value})} 
                        className="w-full h-9 px-3 border border-gray-300 rounded-lg text-xs font-semibold outline-none focus:border-indigo-500" 
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-gray-400 font-bold block mb-1">IFSC CODE</label>
                      <input 
                        type="text" 
                        value={bankDetails.ifsc} 
                        onChange={e => setBankDetails({...bankDetails, ifsc: e.target.value})} 
                        className="w-full h-9 px-3 border border-gray-300 rounded-lg text-xs font-semibold outline-none focus:border-indigo-500" 
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-gray-400 font-bold block mb-1">BANK NAME</label>
                      <input 
                        type="text" 
                        value={bankDetails.bankName} 
                        onChange={e => setBankDetails({...bankDetails, bankName: e.target.value})} 
                        className="w-full h-9 px-3 border border-gray-300 rounded-lg text-xs font-semibold outline-none focus:border-indigo-500" 
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="text-[10px] text-gray-400 font-bold block mb-1">BRANCH</label>
                      <input 
                        type="text" 
                        value={bankDetails.branch} 
                        onChange={e => setBankDetails({...bankDetails, branch: e.target.value})} 
                        className="w-full h-9 px-3 border border-gray-300 rounded-lg text-xs font-semibold outline-none focus:border-indigo-500" 
                      />
                    </div>
                  </div>
                )}
              </div>
              
              {/* Payment QR */}
              <div>
                <button 
                  type="button"
                  onClick={() => setShowQR(!showQR)} 
                  className="text-indigo-600 font-bold text-sm hover:underline block transition-all"
                >
                  {showQR ? 'Hide Payment QR' : '+ Add Payment QR'}
                </button>
                {showQR && (
                  <div className="border border-gray-200 rounded-xl p-4 bg-gray-50/50 mt-2 flex flex-col sm:flex-row sm:items-center gap-4 animate-in slide-in-from-top-2 duration-200">
                    <div className="w-28 h-28 shrink-0 rounded-xl border border-gray-200 bg-white grid place-items-center overflow-hidden">
                      {(qrImage || upiId.trim())
                        ? <PaymentQr imageUrl={qrImage} upiId={upiId.trim()} payee={template?.companyName} amount={finalTotal} size={104} />
                        : <span className="text-[10px] text-gray-400 text-center px-2">Enter a UPI ID or upload a QR</span>}
                    </div>
                    <div className="flex-1 min-w-0">
                      <label className="text-[10px] text-gray-400 font-bold block mb-1">UPI ID</label>
                      <input
                        type="text"
                        value={upiId}
                        onChange={e => setUpiId(e.target.value)}
                        placeholder="e.g. company@okaxis"
                        className="w-full h-9 px-3 border border-gray-300 rounded-lg text-xs font-semibold outline-none focus:border-indigo-500"
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                          {qrBusy ? 'Loading…' : qrImage ? 'Change QR picture' : 'Upload QR picture'}
                          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { pickQr(e.target.files[0]); e.target.value = ''; }} />
                        </label>
                        {qrImage && <button type="button" onClick={() => setQrImage('')} className="h-8 px-2 text-xs font-semibold text-red-600 hover:underline">Remove picture</button>}
                      </div>
                      <p className="text-[10px] text-gray-400 mt-1 font-medium">{qrImage ? 'Your uploaded QR prints on the quotation.' : 'A scan-to-pay QR with the total amount is made from this UPI ID.'}</p>
                    </div>
                  </div>
                )}
              </div>
              

            </div>
            
            {/* Right Totals */}
            <div className="flex-[2] flex flex-col gap-4 text-sm min-w-[320px]">
              <div className="flex justify-between items-center text-gray-600 font-medium">
                <button 
                  type="button"
                  onClick={() => setShowAdditional(!showAdditional)} 
                  className="text-indigo-600 font-semibold hover:underline"
                >
                  {showAdditional ? 'Hide Additional Charges' : '+ Add Additional Charges'}
                </button>
                <span>₹{totalAdditional.toLocaleString()}</span>
              </div>
              
              {/* Additional Charges Input Panel under button in right-side */}
              {showAdditional && (
                <div className="border border-gray-200 rounded-xl p-3 bg-gray-50/50 space-y-3 animate-in slide-in-from-top-2 duration-200">
                  <p className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Itemize Additional Charges</p>
                  {additionalCharges.map((charge, idx) => (
                    <div key={idx} className="flex gap-1.5 items-center">
                      <input
                        type="text"
                        value={charge.name}
                        onChange={e => {
                          const newCharges = [...additionalCharges];
                          newCharges[idx].name = e.target.value;
                          setAdditionalCharges(newCharges);
                        }}
                        placeholder="Name (e.g. Delivery)"
                        className="flex-1 h-8 px-2 border border-gray-300 rounded-lg text-[11px] font-semibold outline-none focus:border-indigo-500"
                      />
                      <input
                        type="number"
                        value={charge.amount}
                        onChange={e => {
                          const newCharges = [...additionalCharges];
                          newCharges[idx].amount = Number(e.target.value);
                          setAdditionalCharges(newCharges);
                        }}
                        placeholder="Amt"
                        className="w-16 h-8 px-2 border border-gray-300 rounded-lg text-[11px] font-semibold text-right outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => setAdditionalCharges(additionalCharges.filter((_, i) => i !== idx))}
                        className="text-gray-400 hover:text-red-500 p-1 hover:bg-red-50 rounded transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setAdditionalCharges([...additionalCharges, { name: '', amount: 0 }])}
                    className="text-xs text-indigo-600 font-bold flex items-center gap-1 hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Charge Row
                  </button>
                </div>
              )}
              
              <div className="flex justify-between items-center font-bold text-gray-800 text-base mt-2">
                <span>Taxable Amount</span>
                <span>₹{subtotal.toLocaleString()}</span>
              </div>
              
              <div className="flex justify-between items-center text-gray-600 font-medium mt-1">
                <div className="flex items-center gap-2">
                  <span className="text-indigo-600 font-semibold cursor-pointer hover:underline">+ Add Discount</span>
                  <select value={discountType} onChange={e => setDiscountType(e.target.value)} className="border border-gray-200 bg-gray-50 rounded px-1 py-1 outline-none text-xs font-bold">
                    <option value="FLAT">₹</option>
                    <option value="PERCENT">%</option>
                  </select>
                  <input type="number" value={discountValue} onChange={e => setDiscountValue(e.target.value)} className="w-16 border border-gray-200 rounded px-2 py-1 outline-none text-right font-semibold" />
                </div>
                <span className="text-rose-500 font-bold">- ₹{discountAmount.toLocaleString()}</span>
              </div>
              
              {/* GST Checkbox Section */}
              <div className="mt-4 border border-gray-200 rounded-xl p-3 bg-gray-50/60 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-gray-800 text-xs">
                    <input 
                      type="checkbox" 
                      checked={addGst} 
                      onChange={e => setAddGst(e.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Add GST (18%)</span>
                  </label>
                  {addGst && <span className="font-bold text-gray-800">₹{Math.round(gstAmount).toLocaleString()}</span>}
                </div>
                {addGst && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-200 animate-in slide-in-from-top-1 duration-150">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-1">GST NUMBER (GSTIN)</label>
                      <input 
                        type="text" 
                        value={clientGstNumber} 
                        onChange={e => setClientGstNumber(e.target.value)}
                        placeholder="e.g. 36AAQFG7654Q1Z1" 
                        className="w-full h-8 px-2 border border-gray-300 rounded text-xs font-semibold uppercase outline-none focus:border-indigo-500 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-1">PAN NUMBER</label>
                      <input 
                        type="text" 
                        value={clientPanNumber} 
                        onChange={e => setClientPanNumber(e.target.value)}
                        placeholder="e.g. AAQFG7654Q" 
                        className="w-full h-8 px-2 border border-gray-300 rounded text-xs font-semibold uppercase outline-none focus:border-indigo-500 bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-3 mt-4 bg-indigo-50/50 p-4 rounded-xl border border-indigo-100">
                <div className="flex justify-between items-center">
                  <span className="font-black text-gray-900 text-lg uppercase tracking-wider">Total Amount</span>
                  <span className="font-black text-indigo-700 text-2xl">₹{Math.round(finalTotal).toLocaleString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Action Bar at end of pop-up */}
        <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex flex-wrap items-center justify-between gap-4 shrink-0 rounded-b-xl">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 border border-gray-300 text-gray-600 font-bold rounded-xl hover:bg-gray-100 transition-all text-xs"
          >
            Cancel
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setIsPreviewOpen(true)}
              className="px-5 py-2.5 bg-gray-800 text-white font-bold rounded-xl hover:bg-gray-900 transition-all flex items-center gap-2 text-xs shadow-md"
            >
              <Eye className="h-4 w-4 text-blue-400" /> Preview
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPreviewOpen(true);
                setTimeout(() => window.print(), 600);
              }}
              className="px-5 py-2.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition-all flex items-center gap-2 text-xs shadow-md"
            >
              <Printer className="h-4 w-4" /> Download
            </button>
            <button
              type="button"
              onClick={handleSend}
              disabled={saving || items.length === 0}
              className="px-6 py-2.5 bg-[#25d366] text-white font-black rounded-xl hover:bg-[#1ebd5b] transition-all flex items-center gap-2 text-xs shadow-md disabled:opacity-50"
            >
              <MessageCircle className="h-4 w-4" /> {saving ? 'Sending...' : 'Send via WhatsApp'}
            </button>
          </div>
        </div>
      </div>
      
      <ProductCatalogueModal
        isOpen={isCatalogueOpen}
        onClose={() => setIsCatalogueOpen(false)}
        mode="single"
        onSelectProduct={(product) => {
          handleProductSelect(product);
        }}
      />
      {renderPreviewModal()}
    </div>
  );
};

export default QuotationBuilder;
