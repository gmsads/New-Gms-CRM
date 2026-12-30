import { hasAddress, withStreet } from '../../utils/customer';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, FileText, AlertCircle, MessageCircle, Send } from 'lucide-react';
import { numberToWords } from '../../utils/numberToWords';
import { useAuth } from '../../context/AuthContext';
import { useCompanyProfile } from '../../context/CompanyProfileContext';
import { quotationApi } from '../../services/api';
import { QuotationDocument, ScaledSheet } from '../quotationDoc/QuotationDocument';
import { brandFrom, quoteFrom, money } from '../quotationDoc/quoteDocUtils';
import SendDocumentDialog from './SendDocumentDialog';

// Default GMS Company Logo SVG component matching the PDF logo
const DefaultLogo = () => (
  <div className="flex flex-col items-center shrink-0 w-[80px] select-none">
    <div className="relative flex items-center justify-center mb-0.5">
      <svg className="w-10 h-10 text-[#1d4ed8]" viewBox="0 0 50 50" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M10 25C10 14 20 6 35 6C45 6 52 11 54 18" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M54 18L46 13M54 18L49 26" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M50 26C50 37 40 45 25 45C15 45 8 40 6 33" stroke="#e11d48" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M6 33L14 38M6 33L11 25" stroke="#e11d48" strokeWidth="4.5" strokeLinecap="round" />
        <circle cx="30" cy="25.5" r="8" fill="#1e40af" />
      </svg>
    </div>
    <div className="text-center">
      <span className="block font-black text-[13px] tracking-tight leading-none text-[#1e40af]">GLOBAL</span>
      <span className="block font-bold text-[8.5px] text-[#e11d48] tracking-widest leading-tight mt-0.5">MARKETING SOLUTIONS</span>
      <span className="block font-medium text-[4.8px] text-slate-500 tracking-[0.1em] mt-0.5 uppercase">ADVERTISING | BRANDING | PRINTING | EVENTS</span>
    </div>
  </div>
);

// CSS applied globally when modal is printed to ensure exact A4 sheet print
const printStyles = `
  @media print {
    body * {
      visibility: hidden !important;
    }
    .printable-document-sheet, .printable-document-sheet * {
      visibility: visible !important;
    }
    .printable-document-sheet {
      position: absolute !important;
      left: 0 !important;
      top: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding: 15mm 15mm !important;
      border: none !important;
      box-shadow: none !important;
      background: white !important;
    }
    .print-hidden {
      display: none !important;
    }
    /* Undo the on-screen shrink-to-fit so the printed page is full A4. */
    .quote-sheet-zoom {
      zoom: 1 !important;
      width: auto !important;
      box-shadow: none !important;
    }
  }
`;

const formatUKDate = (dateVal) => {
  if (!dateVal) return new Date().toLocaleDateString('en-GB');
  if (typeof dateVal === 'string') {
    const trimmed = dateVal.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const [y, m, d] = trimmed.split('-');
      return `${d}/${m}/${y}`;
    }
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
      return trimmed;
    }
  }
  const d = new Date(dateVal);
  return isNaN(d.getTime()) ? String(dateVal) : d.toLocaleDateString('en-GB');
};

const formatAddress = (addr) => {
  if (!addr) return '';
  if (typeof addr === 'string') return addr;
  const parts = [];
  if (addr.line1) parts.push(addr.line1);
  if (addr.line2) parts.push(addr.line2);
  if (addr.landmark) parts.push(`Landmark: ${addr.landmark}`);
  let cityState = [];
  if (addr.city) cityState.push(addr.city);
  if (addr.state) cityState.push(addr.state);
  if (cityState.length) {
    let csStr = cityState.join(', ');
    if (addr.pincode) csStr += ` - ${addr.pincode}`;
    parts.push(csStr);
  } else if (addr.pincode) {
    parts.push(`PIN: ${addr.pincode}`);
  }
  if (addr.country && addr.country !== 'India') parts.push(addr.country);
  return parts.join(', ');
};

// Print only the quotation sheet, across as many A4 pages as it needs.
const quotePrintStyles = `
  @media print {
    @page { size: A4; margin: 0; }
    html, body { background: #fff !important; height: auto !important; overflow: visible !important; }
    body > *:not(.doc-print-root) { display: none !important; }
    .doc-print-root, .doc-print-root .print-flow {
      position: static !important; display: block !important; inset: auto !important;
      width: auto !important; height: auto !important; max-height: none !important; min-height: 0 !important;
      overflow: visible !important; padding: 0 !important; margin: 0 !important;
      background: #fff !important; box-shadow: none !important; border: 0 !important; border-radius: 0 !important;
      backdrop-filter: none !important; transform: none !important;
    }
    .doc-print-root .print-hidden { display: none !important; }
    .doc-print-root .quote-sheet-zoom { zoom: 1 !important; width: 210mm !important; box-shadow: none !important; }
    .doc-print-root .quote-sheet { width: 210mm !important; min-height: 297mm !important; }
    .doc-print-root .quote-sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .doc-print-root .avoid-break, .doc-print-root tr { break-inside: avoid; }
    .doc-print-root thead { display: table-header-group; }
  }
`;

const STATUS_TONE = {
  Draft: 'bg-paper-100 text-ink-700',
  Sent: 'bg-blue-50 text-blue-700',
  Viewed: 'bg-blue-50 text-blue-700',
  Approved: 'bg-go-50 text-go-700',
  'Converted to Order': 'bg-go-50 text-go-700',
  Rejected: 'bg-stop-50 text-stop-700',
};

// clientView: the client's own page (no close, approve or send buttons).
export const ViewQuotationModal = ({ quotation, onClose, onSendWhatsApp, watermark, clientView }) => {
  const { user } = useAuth();
  const [sendOpen, setSendOpen] = useState(false);
  const { profile } = useCompanyProfile();
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  const brand = quotation ? brandFrom(profile, quotation.templateSnapshot || quotation.template || {}) : null;
  const quote = quotation ? quoteFrom(quotation, brand) : null;
  const pdfName = quote ? `Quotation ${quote.number}${quote.client.company ? ` - ${quote.client.company}` : ''}` : '';

  useEffect(() => {
    if (!quotation) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current?.(); };
    // The browser uses the page title as the PDF file name.
    let saved = '';
    const before = () => { saved = document.title; document.title = pdfName; };
    const after = () => { if (saved) document.title = saved; };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
      document.body.style.overflow = overflow;
    };
  }, [quotation, pdfName]);

  if (!quotation) return null;

  // A saved quotation is sent through Communication Center; unsaved previews keep the old WhatsApp button.
  const savedId = !clientView && !watermark && !onSendWhatsApp ? (quotation._id || quotation.id) : null;
  const canApprove = !clientView && quotation.requiresApproval && quotation.status === 'Draft' && ['ADMIN', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'MD_CEO'].includes(user?.role);
  const waitingApproval = !clientView && quotation.requiresApproval && quotation.status === 'Draft' && !canApprove;

  const sendWhatsApp = () => {
    if (onSendWhatsApp) return onSendWhatsApp();
    const digits = (quote.client.phone || '').replace(/\D/g, '');
    const phone = digits.length === 10 ? `91${digits}` : digits;
    const lines = quote.items.map((i) => `• ${i.name} × ${i.qty}: ₹${money(i.amount)}`).join('\n');
    const text = `*Quotation ${quote.number} from ${brand.name}*\n\nHello ${quote.client.person || quote.client.company || ''},\n\nHere is the estimate for your requirement:\n\n${lines}\n\n*Total: ₹${money(quote.total)}*${quote.taxOn ? ' (incl. GST)' : ''}\nValid until ${quote.validUntil}\n\nRegards,\n${brand.name}`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    return undefined;
  };

  const approve = async () => {
    if (!window.confirm('Approve this quotation?')) return;
    await quotationApi.updateStatus(quotation._id || quotation.id, { status: 'Approved' }, user?.token);
    onClose?.(true);
  };
  const reject = async () => {
    const reason = window.prompt('Reason for rejection:');
    if (reason === null) return;
    await quotationApi.update(quotation._id || quotation.id, { status: 'Rejected', notes: reason }, user?.token);
    onClose?.(true);
  };

  return createPortal(
    <div
      className="doc-print-root fixed inset-0 z-[9999] flex items-end sm:items-center justify-center sm:p-4 modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quote-preview-title"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <style>{quotePrintStyles}</style>
      <div className="print-flow bg-[#e9ecf1] w-full sm:max-w-[900px] h-[94dvh] sm:h-auto sm:max-h-[94vh] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">

        <div className="print-hidden bg-white border-b border-paper-200 px-4 sm:px-6 py-3 flex items-center gap-3 shrink-0">
          <div className="h-9 w-9 rounded-xl bg-ink-950 text-white flex items-center justify-center shrink-0">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h2 id="quote-preview-title" className="text-[15px] font-bold text-ink-950 truncate">Quotation {quote.number}</h2>
              {quotation.status && !clientView && (
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${STATUS_TONE[quotation.status] || STATUS_TONE.Draft}`}>{quotation.status}</span>
              )}
            </div>
            <p className="text-xs text-ink-500 truncate">
              {quote.client.company || 'No client yet'} · ₹{money(quote.total)}
            </p>
          </div>
          {!clientView && (
            <button type="button" onClick={() => onClose?.()} aria-label="Close preview" className="h-9 w-9 rounded-xl text-ink-500 hover:bg-paper-100 flex items-center justify-center shrink-0">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="print-flow flex-1 overflow-y-auto overscroll-contain p-3 sm:p-6">
          <ScaledSheet>
            <QuotationDocument brand={brand} quote={quote} watermark={watermark} />
          </ScaledSheet>
        </div>

        <div className="print-hidden bg-white border-t border-paper-200 px-4 sm:px-6 py-3 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {(canApprove || waitingApproval) && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {canApprove ? (
                <>
                  <span className="text-xs font-semibold text-ink-600 mr-auto">Needs your approval</span>
                  <button type="button" onClick={reject} className="h-9 px-4 rounded-xl bg-stop-50 text-stop-700 text-sm font-semibold hover:bg-stop-100">Reject</button>
                  <button type="button" onClick={approve} className="h-9 px-4 rounded-xl bg-go-600 text-white text-sm font-semibold hover:bg-go-700">Approve</button>
                </>
              ) : (
                <p className="text-xs font-semibold text-gold-700 flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4" /> Waiting for manager approval
                </p>
              )}
            </div>
          )}
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => window.print()} className="flex-1 sm:flex-none h-11 px-5 rounded-xl bg-ink-950 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-ink-800">
              <Printer className="h-4 w-4" aria-hidden="true" /> <span>Download PDF</span>
            </button>
            {savedId && (
              <button type="button" onClick={() => setSendOpen(true)} disabled={waitingApproval} title={waitingApproval ? 'Waiting for approval' : undefined} className="flex-1 sm:flex-none h-11 px-5 rounded-xl bg-[#25d366] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#1ebd5b] disabled:opacity-50">
                <Send className="h-4 w-4" aria-hidden="true" /> <span>Send to client</span>
              </button>
            )}
            {!watermark && !clientView && !savedId && <button type="button" onClick={sendWhatsApp} className="flex-1 sm:flex-none h-11 px-5 rounded-xl bg-[#25d366] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#1ebd5b]">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> <span>WhatsApp</span>
            </button>}
            <p className="hidden sm:block ml-auto text-xs text-ink-400">In the print window choose “Save as PDF”.</p>
          </div>
        </div>
      </div>
      {sendOpen && savedId && <SendDocumentDialog type="quotation" id={savedId} onClose={() => setSendOpen(false)} />}
    </div>,
    document.body
  );
};



// ─── View Invoice Modal matching exact Tax Invoice PDF format ───────────────────
// invoiceId: shows "Send to client" for a saved invoice. clientView: the client's own page.
export const ViewInvoiceModal = ({ order, onClose, invoiceId, clientView }) => {
  const { profile } = useCompanyProfile();
  const [sendOpen, setSendOpen] = useState(false);
  if (!order) return null;

  const rawCompany = order.companySnapshot || order.companyDetails || {};
  const companySnapshot = { ...profile, ...rawCompany };
  
  const activeBank = (companySnapshot.bankAccounts?.find(b => b.active && b.isDefault) || 
                      companySnapshot.bankAccounts?.find(b => b.active) || 
                      companySnapshot.bankAccounts?.[0]) || 
                      {
                        bankName: companySnapshot.bankDetails?.bankName,
                        accountName: companySnapshot.bankDetails?.accountName,
                        accountNumber: companySnapshot.bankDetails?.accountNumber,
                        ifscCode: companySnapshot.bankDetails?.ifscCode || companySnapshot.bankDetails?.ifsc,
                        branch: companySnapshot.bankDetails?.branch
                      };

  const clientSnapshot = order.clientSnapshot || order.prospect || {};
  const lineItems = order.lineItems || [];
  
  // Calculations
  const subtotal = order.subtotal || lineItems.reduce((acc, it) => acc + (Number(it.amount || (Number(it.quantity || 1) * Number(it.unitPrice || 0))) || 0), 0);
  const totalQty = lineItems.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);
  
  const taxAmount = order.totalGST !== undefined 
    ? Number(order.totalGST) 
    : lineItems.reduce((acc, it) => acc + (Number(it.taxAmount) || (Number(it.amount || (Number(it.quantity || 1) * Number(it.unitPrice || 0))) * 0.18)), 0);
    
  const totalAmount = order.grandTotal !== undefined 
    ? Number(order.grandTotal) 
    : (order.totalAmount !== undefined ? Number(order.totalAmount) : subtotal + taxAmount);

  const settledAmount = Number(order.settledAmount || 0);
  const receivedAmount = order.totalPaid !== undefined ? Number(order.totalPaid) : 0;
  
  const isNonGst = order.invoiceType === 'NON_GST' || (!order.invoiceType && (order.totalGST === 0 || taxAmount === 0));

  // Dates & IDs (Follow exact guidelines: Delivery Date -> Invoice Date -> Due Date = Invoice Date + Credit Period)
  const invoiceNo = order.invoiceNumber || order.orderNumber || order.orderId || order._id?.slice(-6)?.toUpperCase() || '2074';
  
  // 1. Delivery Date from order form
  const rawDeliveryDateVal = order.deliveryDate || order.lineItems?.[0]?.deliveryDate || order.orderDate || order.date || order.createdAt || new Date();
  const deliveryDate = formatUKDate(rawDeliveryDateVal);

  // 2. Invoice Date (Bill Date / Date of Invoice - date on which invoice is raised/issued)
  const rawInvoiceDateVal = order.invoiceDate || order.billDate || order.orderDate || order.createdAt || new Date();
  const rawInvoiceDate = new Date(rawInvoiceDateVal);
  const invoiceDate = formatUKDate(rawInvoiceDateVal);

  // 3. Due Date = Invoice Date + Credit Period (or explicit order.dueDate)
  const creditDays = Number(order.creditDays || order.creditPeriod || (order.orderType === 'corporate' ? 30 : 30));
  const dueDateVal = order.dueDate ? new Date(order.dueDate) : new Date(rawInvoiceDate.getTime() + creditDays * 24 * 60 * 60 * 1000);
  const dueDate = formatUKDate(dueDateVal);

  // Place of supply and tax breakdown (Compare supplier location with POS)
  const supplierGst = companySnapshot.gstin || profile?.gstin || '36AAQFG7654Q2ZB';
  const supplierStateCode = supplierGst.replace(/\D/g, '').slice(0, 2) || '36';
  const supplierStateName = supplierStateCode === '36' ? 'Telangana' : (companySnapshot.state || profile?.state || 'Telangana');

  const clientGst = clientSnapshot.gstin || clientSnapshot.gstNumber || order.gstNumber || '';
  const clientStateCode = clientGst ? clientGst.replace(/\D/g, '').slice(0, 2) : '';
  const placeOfSupply = clientSnapshot.placeOfSupply || clientSnapshot.state || order.state || 'Telangana';
  
  const isIntrastate = (clientStateCode && clientStateCode === supplierStateCode) || (!clientStateCode && (placeOfSupply.toLowerCase().includes(supplierStateName.toLowerCase()) || placeOfSupply.toLowerCase().includes('telangana')));
  
  const cgstAmount = isIntrastate ? taxAmount / 2 : 0;
  const sgstAmount = isIntrastate ? taxAmount / 2 : 0;
  const igstAmount = !isIntrastate ? taxAmount : 0;

  const termsText = order.termsAndConditions || [
    '1) Payment should be Crossed and Made to "GLOBAL MARKETING SOLUTIONS", AXIS BANK, BRANCH: Champapet, A/C: 917020030786090, IFSCcode:UTIB0001305'
  ];

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200 modal-backdrop">
      <style>{printStyles}</style>
      <div className="bg-slate-100 w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[96vh] text-slate-800">
        
        {/* Modal Top Bar */}
        <div className="bg-white border-b px-4 sm:px-6 py-3 sm:py-4 flex justify-between items-center gap-3 shrink-0 print-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-slate-900 flex items-center justify-center shrink-0">
              <FileText className="h-4 w-4 text-emerald-400" />
            </div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 truncate">{isNonGst ? 'Invoice Preview' : 'Tax Invoice Preview'}</h2>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={() => window.print()}
              className="px-3 sm:px-5 py-2 bg-[#0284c7] text-white rounded-xl font-bold text-xs flex items-center gap-2 hover:bg-[#0369a1] transition-all shadow-md"
            >
              <Printer className="h-4 w-4" /> <span className="hidden sm:inline">Download PDF / </span>Print
            </button>
            {invoiceId && !clientView && (
              <button onClick={() => setSendOpen(true)} className="px-5 py-2 bg-[#25d366] text-white rounded-xl font-bold text-xs flex items-center gap-2 hover:bg-[#1ebd5b] transition-all shadow-md">
                <Send className="h-4 w-4" /> Send<span className="hidden sm:inline"> to client</span>
              </button>
            )}
            {onClose && !clientView && (
              <button 
                onClick={onClose} 
                className="h-9 w-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-400 hover:bg-slate-50 transition-all"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>

        {/* Printable Sheet Wrapper */}
        {/* The sheet is always laid out at A4 width and shrunk to fit narrow screens (like the quotation). */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-8 bg-slate-200/80">
          <ScaledSheet>
          <div className="printable-document-sheet bg-white mx-auto shadow-xl rounded-sm w-full max-w-[210mm] min-h-[297mm] p-[15mm] flex flex-col justify-between font-sans text-slate-800 border border-slate-300">
            
            {/* Top Section */}
            <div>
              {/* Top Document Header Bar: TAX INVOICE & ORIGINAL FOR RECIPIENT */}
              <div className="flex justify-between items-center mb-4 text-slate-900">
                <span className="font-bold text-sm tracking-wide uppercase">{isNonGst ? 'INVOICE' : 'TAX INVOICE'}</span>
                <span className="border border-slate-400 px-2.5 py-0.5 text-xs font-semibold text-slate-700 tracking-wide uppercase bg-slate-50">
                  ORIGINAL FOR RECIPIENT
                </span>
              </div>

              {/* Header: Logo & Company Address */}
              <div className="flex items-stretch justify-between gap-6 pb-4">
                {/* Logo Container: Centered Horizontally & Vertically */}
                <div className="w-[185px] shrink-0 flex items-center justify-center pr-5">
                  {companySnapshot.logoUrl ? (
                    <img src={companySnapshot.logoUrl} alt="Logo" className="max-h-20 w-auto object-contain max-w-full mx-auto my-auto" />
                  ) : (
                    <div className="flex items-center justify-center w-full h-full my-auto">
                      <DefaultLogo />
                    </div>
                  )}
                </div>

                {/* Company Details Content */}
                <div className="flex-1 text-left pl-3 flex flex-col justify-center">
                  <h1 className="text-[27px] font-extrabold text-[#0284c7] tracking-tight leading-tight">
                    {companySnapshot.companyName || profile?.companyName || 'Global Marketing Solutions Pvt Ltd'}
                  </h1>
                  <p className="text-[13px] text-slate-700 font-medium leading-relaxed mt-1">
                    {companySnapshot.address || profile?.address || '2nd floor, Plot no 204, Kamineni Hospital Bypass Rd, Suvidha Arcade, RTC Colony, L. B. Nagar, Hyderabad, Telangana, PIN:500060.'}
                  </p>
                  
                  {/* Row 1: Mobile & Email */}
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px] text-slate-800 font-normal mt-2">
                    <div>
                      <span className="font-bold text-slate-900">Mobile:</span> {companySnapshot.contactPhone || companySnapshot.mobile || profile?.contactPhone || profile?.mobile || '+91 98765 43210'}
                    </div>
                    <div>
                      <span className="font-bold text-slate-900">Email:</span> {companySnapshot.contactEmail || companySnapshot.email || profile?.contactEmail || profile?.email || 'info@globalmarketingsolutions.in'}
                    </div>
                  </div>

                  {/* Row 2: GSTIN, PAN */}
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px] text-slate-800 font-normal mt-1">
                    <div>
                      <span className="font-bold text-slate-900">GSTIN:</span> {companySnapshot.gstin || profile?.gstin || '36AAGCE2149M1Z8'}
                    </div>
                    <div>
                      <span className="font-bold text-slate-900">PAN Number:</span> {companySnapshot.panNumber || profile?.panNumber || 'AABCU9603R'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Invoice Metadata Bar */}
              <div className="bg-[#f0f6fa] border-t-[3.5px] border-[#0284c7] py-2 px-5 mt-3 grid grid-cols-3 gap-2 text-[13px] font-normal text-slate-900">
                <div>
                  <span className="font-bold">Invoice No.:</span> {invoiceNo}
                </div>
                <div className="text-center">
                  <span className="font-bold">Invoice Date:</span> {invoiceDate}
                </div>
                <div className="text-right">
                  <span className="font-bold">Due Date:</span> {dueDate}
                </div>
              </div>

              {/* BILL TO & SHIP TO */}
              {(() => {
                const companyName = clientSnapshot.company || clientSnapshot.companyName || (clientSnapshot.name && !clientSnapshot.contactPerson ? clientSnapshot.name : '');
                const contactPerson = clientSnapshot.contactPerson || clientSnapshot.contactPersonName || (clientSnapshot.company && clientSnapshot.name ? clientSnapshot.name : '');
                const rawBillAddr = (hasAddress(clientSnapshot.billingAddress) && withStreet(clientSnapshot.billingAddress, clientSnapshot.address)) || clientSnapshot.address || clientSnapshot.location || order.location || order.address || '';
                const rawShipAddr = (hasAddress(clientSnapshot.shippingAddress) && clientSnapshot.shippingAddress) || order.shippingAddress || rawBillAddr;
                const billAddr = formatAddress(rawBillAddr);
                const shipAddr = formatAddress(rawShipAddr);
                const phone = clientSnapshot.phone || clientSnapshot.mobile || clientSnapshot.mobileNumber || clientSnapshot.alternateMobile || '';
                const gstin = clientSnapshot.gstin || clientSnapshot.gstNumber || order.gstNumber || '';
                const pan = clientSnapshot.panNumber || clientSnapshot.pan || '';
                const showPlaceOfSupply = placeOfSupply || clientSnapshot.state;

                return (
                  <div className="grid grid-cols-2 gap-6 py-5 px-1 border-b border-slate-100 text-[13px]">
                    <div>
                      <h3 className="font-bold text-slate-900 text-xs tracking-wider uppercase mb-1">BILL TO</h3>
                      {companyName ? <p className="font-bold text-slate-900 text-[13.5px]">{companyName}</p> : <p className="font-bold text-slate-400 italic text-xs">No Client Name Specified</p>}
                      {contactPerson && <p className="text-slate-800 mt-0.5"><span className="font-semibold">Contact Person:</span> {contactPerson}</p>}
                      {billAddr && <p className="text-slate-800 mt-0.5 leading-snug">{billAddr}</p>}
                      {phone && <p className="text-slate-800 mt-1"><span className="font-semibold">Mobile:</span> {phone}</p>}
                      {gstin && <p className="text-slate-800"><span className="font-semibold">GSTIN:</span> {gstin}</p>}
                      {pan && <p className="text-slate-800"><span className="font-semibold">PAN Number:</span> {pan}</p>}
                      {showPlaceOfSupply && <p className="text-slate-800"><span className="font-semibold">Place of Supply:</span> {showPlaceOfSupply} ({isIntrastate ? 'Intra-State' : 'Inter-State'})</p>}
                    </div>
                    {(companyName || shipAddr) && (
                      <div>
                        <h3 className="font-bold text-slate-900 text-xs tracking-wider uppercase mb-1">SHIP TO</h3>
                        {companyName && <p className="font-bold text-slate-900 text-[13.5px]">{companyName}</p>}
                        {contactPerson && <p className="text-slate-800 mt-0.5"><span className="font-semibold">Contact Person:</span> {contactPerson}</p>}
                        {shipAddr && <p className="text-slate-800 mt-0.5 leading-snug">{shipAddr}</p>}
                        {phone && <p className="text-slate-800 mt-1"><span className="font-semibold">Mobile:</span> {phone}</p>}
                        {gstin && <p className="text-slate-800"><span className="font-semibold">GSTIN:</span> {gstin}</p>}
                        {pan && <p className="text-slate-800"><span className="font-semibold">PAN Number:</span> {pan}</p>}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Table Section */}
              <div className="mt-4">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-t-2 border-b-2 border-slate-900 text-slate-900 font-bold">
                      <th className="py-2.5 px-3">ITEMS</th>
                      <th className="py-2.5 px-3 text-center">QTY.</th>
                      <th className="py-2.5 px-3 text-right">RATE</th>
                      {!isNonGst && <th className="py-2.5 px-3 text-right">TAX</th>}
                      <th className="py-2.5 px-3 text-right">AMOUNT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80">
                    {lineItems.map((it, idx) => {
                      const qty = Number(it.quantity || 1);
                      const unit = it.unit || 'PCS';
                      const rate = Number(it.unitPrice || it.rate || 0);
                      // An order's line amount includes GST; the invoice column is before GST and after discount.
                      const off = Number(it.discount || 0);
                      const isOrderLine = it.gstRate !== undefined;
                      const itemAmt = isOrderLine ? qty * rate * (1 - off / 100) : Number(it.amount ?? (qty * rate));
                      const itemTax = isOrderLine ? itemAmt * (Number(it.gstRate) / 100) : Number(it.taxAmount ?? (itemAmt * 0.18));
                      const desc = it.description || it.name || 'SERVICE ITEM';
                      const subDesc = it.details || it.notes || '';

                      return (
                        <tr key={idx} className="align-top">
                          <td className="py-3 px-3">
                            <span className="font-semibold text-slate-900 block">{desc}</span>
                            {subDesc && <span className="text-[11px] text-slate-600 font-normal block mt-0.5">{subDesc}</span>}
                            {off > 0 && <span className="text-[11px] text-slate-600 font-normal block mt-0.5">Less discount {Number(off.toFixed(2))}%</span>}
                          </td>
                          <td className="py-3 px-3 text-center font-normal text-slate-900 whitespace-nowrap">
                            {qty} {unit}
                          </td>
                          <td className="py-3 px-3 text-right font-normal text-slate-900 whitespace-nowrap">
                            {rate.toLocaleString('en-IN')}
                          </td>
                          {!isNonGst && (
                            <td className="py-3 px-3 text-right font-normal text-slate-900 whitespace-nowrap">
                              <div>{itemTax.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">{isIntrastate ? '(CGST 9% + SGST 9%)' : '(IGST 18%)'}</div>
                            </td>
                          )}
                          <td className="py-3 px-3 text-right font-normal text-slate-900 whitespace-nowrap">
                            {itemAmt.toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {/* Subtotal Row */}
                  <tfoot>
                    <tr className="border-t-2 border-b-2 border-slate-900 font-bold text-slate-900">
                      <td className="py-2.5 px-3 uppercase">SUBTOTAL</td>
                      <td className="py-2.5 px-3 text-center">{totalQty}</td>
                      <td className="py-2.5 px-3 text-right"></td>
                      {!isNonGst && <td className="py-2.5 px-3 text-right">₹ {taxAmount.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</td>}
                      <td className="py-2.5 px-3 text-right">₹ {subtotal.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Bottom Details Section: Terms & Totals Breakdown */}
              <div className="grid grid-cols-2 gap-8 pt-6 px-3 text-[13px]">
                {/* Terms and Conditions */}
                <div>
                  <h4 className="font-bold text-slate-900 uppercase tracking-wider mb-1">TERMS AND CONDITIONS</h4>
                  <p className="font-bold text-slate-800 text-[12.5px] mt-1">TERMS AND CONDITIONS (Credit Period: Net {creditDays} Days):</p>
                  <div className="text-slate-800 font-normal mt-0.5 leading-relaxed space-y-1">
                    {Array.isArray(termsText) ? (
                      termsText.map((term, i) => <p key={i}>{term}</p>)
                    ) : (
                      <p>{termsText}</p>
                    )}
                  </div>
                  {activeBank && (
                    <div className="mt-4 pt-3 border-t border-slate-200 text-slate-800">
                      <p className="font-bold text-slate-900 mb-0.5">Bank Account Details:</p>
                      <div className="text-sm space-y-0.5 mt-2">
                        <p><span className="font-semibold">Bank:</span> {activeBank.bankName}</p>
                        <p><span className="font-semibold">Account Name:</span> {activeBank.accountName}</p>
                        <p><span className="font-semibold">A/C No:</span> {activeBank.accountNumber}</p>
                        <p><span className="font-semibold">IFSC:</span> {activeBank.ifscCode || activeBank.ifsc}</p>
                        {activeBank.branch && <p><span className="font-semibold">Branch:</span> {activeBank.branch}</p>}
                      </div>
                    </div>
                  )}
                </div>

                {/* Totals Table */}
                <div className="flex flex-col items-end">
                  <div className="w-full max-w-[280px] space-y-1.5 text-right">
                    <div className="flex justify-between font-normal text-slate-900">
                      <span>Taxable Amount</span>
                      <span>₹ {subtotal.toLocaleString('en-IN')}</span>
                    </div>
                    {!isNonGst && (
                      isIntrastate ? (
                        <>
                          <div className="flex justify-between font-normal text-slate-900">
                            <span>CGST @9% (Intra-State)</span>
                            <span>₹ {cgstAmount.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</span>
                          </div>
                          <div className="flex justify-between font-normal text-slate-900">
                            <span>SGST @9% (Intra-State)</span>
                            <span>₹ {sgstAmount.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</span>
                          </div>
                        </>
                      ) : (
                        <div className="flex justify-between font-normal text-slate-900">
                          <span>IGST @18% (Inter-State)</span>
                          <span>₹ {igstAmount.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</span>
                        </div>
                      )
                    )}
                    <div className="border-t border-slate-300 my-2 pt-1.5 flex justify-between font-bold text-slate-900 text-[14px]">
                      <span>Total Amount</span>
                      <span>₹ {totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</span>
                    </div>
                    <div className="flex justify-between font-normal text-slate-800 pt-0.5">
                      <span>Received Amount</span>
                      <span>₹ {receivedAmount.toLocaleString('en-IN')}</span>
                    </div>
                    {settledAmount > 0 && (
                      <div className="flex justify-between font-normal text-slate-800 pt-0.5">
                        <span>Settled Amount</span>
                        <span>₹ {settledAmount.toLocaleString('en-IN')}</span>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 w-full text-right">
                    <p className="font-normal text-slate-700 text-[12px]">Total Amount (in words)</p>
                    <p className="font-bold text-slate-900 text-[13px] mt-0.5 leading-snug">
                      {numberToWords(totalAmount)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Signature Block */}
            <div className="pt-12 pb-2 text-right pr-2 flex flex-col items-end shrink-0">
              {companySnapshot.signatureUrl ? (
                <img src={companySnapshot.signatureUrl} alt="Signature" className="h-12 object-contain mb-1" />
              ) : (
                <div className="h-12 w-32 border-b border-slate-300 flex items-center justify-end font-serif italic text-slate-400 text-sm">
                </div>
              )}
              <p className="text-[12.5px] font-bold text-slate-900 tracking-wider uppercase mt-1">
                AUTHORISED SIGNATORY FOR
              </p>
              <p className="text-[13px] text-slate-800 font-normal mt-0.5">
                Global Marketing Solutions
              </p>
            </div>

          </div>
          </ScaledSheet>
        </div>

      </div>
      {sendOpen && invoiceId && <SendDocumentDialog type="invoice" id={invoiceId} onClose={() => setSendOpen(false)} />}
    </div>,
    document.body
  );
};
