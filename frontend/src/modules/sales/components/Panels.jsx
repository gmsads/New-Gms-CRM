import DateInput from '../../../components/ui/DateInput';
import { dial } from '../../../modules/calls/openCall';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { addressText, customerAddress, customerAddresses, customerErrors, customerFormValues, dayValue, refillCustomer, isOtherState, orderDay, realGst, servicesOf } from '../../../utils/customer';
import {
  Calendar, CheckCircle, Clock, MapPin, ShieldCheck,
  Plus, X, Upload, Printer, IndianRupee, AlertCircle, FileText, MessageCircle, Image, Link, Edit, Trash2, XCircle, AlertTriangle, Quote, User, Phone, Eye, ShoppingBag, RefreshCw, Filter, Search
} from 'lucide-react';
import { requirementTypes } from '../data/constants';
import { useAuth } from '../../../context/AuthContext';
import {
  prospectApi, orderApi, appointmentApi,
  employeeApi, productApi, quotationApi
} from '../../../services/api';
import { yearOptions } from '../../../utils/years';
import { ProductCatalogueModal } from '../../../pages/SalesExec/components/ProductCatalogueModal';
import { exportOrdersToExcel } from '../../../utils/orderExcel';
import Pager from '../../../components/ui/Pager';
import { orderDelivery } from '../../../utils/deliveryUtils';
import { getOrderProgress } from './orderProgress';
import SettlementCard from './SettlementCard';
import OrderTypeCard from './OrderTypeCard';
import { BASE_ORDER_TYPES, RENEWAL_ORDER_TYPES, RENEWAL_OF, baseTypeOf, orderTypeName } from '../../../utils/orderTypes';
import ClientRiskNote from './ClientRiskNote';
import { isTop } from '../../../utils/settle';
import { ViewQuotationModal, ViewInvoiceModal } from '../../../components/common/DocumentPreviews';
import CustomerInformationForm from '../../../components/common/CustomerInformationForm';
import DateRangeFields from '../../../components/ui/DateRangeFields';
import { inDateRange } from '../../../components/ui/dateRange';
import OrderCard from './OrderCard';
import { closerOf } from '../../../utils/orderPeople';
import OrderPeople from '../../../components/common/OrderPeople';
import ClientLinkCard from '../../client-updates/ClientLinkCard';
import PaymentLinkCard from './PaymentLinkCard';

import { API_BASE } from '../../../utils/apiBase';
const getAbsoluteUrl = (path) => {
  if (!path) return path;
  if (path.startsWith('http')) return path;
  let url = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  if (url === '/api') url = 'http://localhost:5000/api';
  if (url.startsWith('/')) url = window.location.origin + url;
  return url.replace(/\/api$/, '') + path;
};

// ─── Appointment Hub ──────────────────────────────────────────────────────────
export const AppointmentHub = ({ appointments = [], onSchedule }) => (
  <div className="rounded-2xl border bg-white shadow-sm overflow-hidden">
    <div className="flex items-center justify-between p-5 border-b">
      <div>
        <h3 className="font-bold text-base">📅 Appointment Hub</h3>
        <p className="text-xs text-muted-foreground mt-0.5">{appointments.length} upcoming meetings</p>
      </div>
      <button onClick={onSchedule}
        className="btn-icon-sm h-8 px-3 rounded-lg text-white text-xs font-semibold flex items-center gap-1.5"
        style={{ background: '#3F45A8' }}>
        <Plus className="h-3.5 w-3.5" /> Schedule
      </button>
    </div>
    {appointments.length === 0 ? (
      <div className="p-8 text-center text-muted-foreground text-sm">
        <Calendar className="h-8 w-8 mx-auto mb-2 opacity-30" />
        No appointments scheduled
      </div>
    ) : (
      <div className="divide-y divide-border">
        {appointments.map((apt, i) => (
          <div key={apt._id || i} className="flex items-start gap-4 p-4 hover:bg-purple-50/30 transition-colors">
            <div className="h-10 w-10 rounded-xl flex flex-col items-center justify-center shrink-0 text-white font-bold text-xs" style={{ background: '#3F45A8' }}>
              <span>{apt.date === 'Today' ? 'NOW' : (apt.date || '').replace('Apr ', '')}</span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-sm">{apt.client || apt.prospect?.name}</span>
                {apt.verified && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-green-100 text-green-700 text-[10px] font-bold px-2 py-0.5">
                    <ShieldCheck className="h-3 w-3" /> Manager Verified
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{apt.company || apt.prospect?.company}</p>
              <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                <span className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3 w-3" />{apt.time}</span>
                <span className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{apt.location}</span>
              </div>
              <span className="inline-block mt-1.5 rounded-full bg-purple-100 text-purple-700 text-[10px] font-semibold px-2 py-0.5">{apt.purpose}</span>
            </div>
            <div className="flex flex-col gap-1 shrink-0">
              <button className="h-7 px-2 rounded-lg bg-green-50 text-green-700 text-xs font-medium hover:bg-green-100 transition-colors">Confirm</button>
              <button className="h-7 px-2 rounded-lg bg-muted text-muted-foreground text-xs font-medium hover:bg-muted/80 transition-colors">Reschedule</button>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

// ─── Order List ───────────────────────────────────────────────────────────────

export const canModifyOrder = (order, user) => {
  if (!user || !order || user.role === 'BRANCH_HEAD') return false; // the server lets a branch head look, not edit or delete
  const isPrivileged = ['ADMIN', 'MD_CEO', 'CEO', 'COO'].includes(user.role);
  if (isPrivileged) return true;
  const ageInMs = new Date() - new Date(order.createdAt || order.date);
  return ageInMs <= 24 * 60 * 60 * 1000;
};

// A form longer than the screen hid its own errors: the button seemed to do nothing. These name
// what is missing beside the button, and bring the first one into view.
const PROBLEM_NAMES = {
  company: 'Company name', name: 'Contact person', phone: 'Mobile number', alternateMobile: 'Alternate mobile', email: 'Email', gstNumber: 'GST number', panNumber: 'PAN number',
  billingCity: 'Billing city', billingPincode: 'Billing pincode', shippingCity: 'Shipping city', shippingPincode: 'Shipping pincode',
  source: 'Lead from', priority: 'Prospect type', nextFollowUpDate: 'Follow-up date', products: 'Products / services needed',
  orderType: 'Client type', deliveryDate: 'Delivery date', poNumber: 'PO number', poDate: 'PO date', poDocument: 'PO document', advance: 'Advance amount', paymentProof: 'Payment proof', designFile: 'Design file',
};
const FormProblems = ({ errors }) => {
  const names = [...new Set(Object.keys(errors || {}).filter((k) => errors[k]).map((k) => PROBLEM_NAMES[k] || (k.startsWith('item_') ? 'Product details' : k.startsWith('designFile_') ? 'Design file' : k)))];
  if (!names.length) return null;
  return <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">Please check: {names.join(', ')}</p>;
};
const showFirstProblem = (ref) => setTimeout(() => ref.current?.querySelector('.border-red-500, .text-red-500, .text-red-600')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);

// The server accepts edits only until the order is confirmed, and only from these roles.
const ORDER_EDITORS = ['SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'ACCOUNTS', 'HR', 'DESIGNER', 'OPERATION_EXEC', 'OPERATION_MANAGER', 'ADMIN', 'MD_CEO'];
export const canEditOrder = (order, user) => canModifyOrder(order, user) && ORDER_EDITORS.includes(user.role) && ['Draft', 'Pending_Approval'].includes(order.status);

// After that, only the client's details can be corrected; amounts stay locked.
const CLIENT_CORRECTORS = ['SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'ACCOUNTS', 'ADMIN', 'MD_CEO', 'MD', 'CEO'];
export const canCorrectClient = (order, user) => CLIENT_CORRECTORS.includes(user?.role) && !canEditOrder(order, user)
  && !['Cancelled', 'Canceled'].includes(order?.status) && order?.orderType !== 'Historical';

export const OrderList = ({
  orders = [],
  onCreateOrder,
  needsPerson = 0, // open orders with nobody to look after them
  onUploadPayment,
  onViewDetails,
  onLineItemUpdated,
  compact,
  hideCompleted,
  hideVerification,
  totalCount,
  totals, // { value, received, due, extra, cancelled } of every order matching the filters; without it the shown orders are added up
  page, // with perPage and onPage: the server sends one page at a time
  perPage,
  onPage,
  fetchAll, // loads every matching order, for Excel and print
  serverSideFiltering = false,
  onFilterChange,
  loading = false,
  pageSize, // when set, cards are shown this many at a time with a "Show more" button
}) => {
  const { user } = useAuth();
  const [visible, setVisible] = useState(pageSize || 0);
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [updatingLineItem, setUpdatingLineItem] = useState(null);
  const [editingOrder, setEditingOrder] = useState(null);
  const [deletingOrder, setDeletingOrder] = useState(null);
  const [verificationTab, setVerificationTab] = useState(searchParams.get('verificationStatus') || 'All');
  const isVerifier = !hideVerification && (isTop(user) || ['SALES_MANAGER', 'SR_SALES_MANAGER', 'ACCOUNTS'].includes(user?.role));
  const isOpsOrAdmin = ['ADMIN', 'OPERATION_MANAGER', 'MD_CEO'].includes(user?.role);
  const pendingVerificationCount = (orders || []).filter(o => o.verificationStatus === 'Pending').length;

  const handleDeleteLineItem = async (orderId, itemIndex) => {
    if (!window.confirm('Are you sure you want to cancel/delete this service? This may auto-push the order to production if other services are completed.')) return;
    try {
      const res = await orderApi.deleteLineItem(orderId, itemIndex, user.token);
      if (res.success) {
        alert('Service deleted successfully');
        onLineItemUpdated?.();
      }
    } catch (err) {
      alert(err.message || 'Failed to delete service');
    }
  };

  const [clientTypes, setClientTypes] = useState([]);
  const [employeeList, setEmployeeList] = useState([]);

  useEffect(() => {
    if (user?.token) {
      productApi.getClientTypes(user.token)
        .then(res => { if (res.data) setClientTypes(res.data); })
        .catch(console.error);

      if (['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER'].includes(user?.role)) {
        employeeApi.list({ role: 'SALES_EXEC,SR_SALES_EXEC,FIELD_EXEC' }, user.token)
          .then(res => {
            if (res.success && res.data) {
              setEmployeeList(res.data.map(e => e.name).filter(Boolean));
            }
          })
          .catch(console.error);
      }
    }
  }, [user]);

  const statusColors = { Confirmed: 'bg-blue-100 text-blue-700', 'In Production': 'bg-amber-100 text-amber-700', 'Design Review': 'bg-purple-100 text-purple-700', Completed: 'bg-green-100 text-green-700' };

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [typeFilter, setTypeFilter] = useState(() => {
    const t = searchParams.get('orderType');
    return t ? t.toLowerCase().replace(/\s+/g, '-') : 'All';
  });
  const [paymentFilter, setPaymentFilter] = useState(() => {
    const p = searchParams.get('paymentStatus') || location.state?.paymentFilter;
    if (p?.toLowerCase() === 'pending') return 'Unpaid';
    return p || 'All';
  });
  const [monthFilter, setMonthFilter] = useState(searchParams.get('month') || 'All Months');
  const [yearFilter, setYearFilter] = useState(searchParams.get('year') || 'All Years');
  // Custom dates (From – To). Picking dates clears Year/Month, and the other way round.
  const [dateRange, setDateRange] = useState({ from: searchParams.get('dateFrom') || '', to: searchParams.get('dateTo') || '' });
  const pickDates = (r) => { setDateRange(r); if (r.from || r.to) { setYearFilter('All Years'); setMonthFilter('All Months'); } };
  const pickYear = (v) => { setYearFilter(v); setDateRange({ from: '', to: '' }); };
  const pickMonth = (v) => { setMonthFilter(v); setDateRange({ from: '', to: '' }); };
  const [employeeFilter, setEmployeeFilter] = useState(searchParams.get('employee') || 'All Employees');
  const [needsOnly, setNeedsOnly] = useState(searchParams.get('needsPerson') === 'true');
  const [showFilters, setShowFilters] = useState(false);
  const months = ['All Months', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const activeFiltersCount = [
    yearFilter !== 'All Years',
    monthFilter !== 'All Months',
    !!(dateRange.from || dateRange.to),
    typeFilter !== 'All',
    paymentFilter !== 'All',
    employeeFilter !== 'All Employees'
  ].filter(Boolean).length;

  const uniqueEmployees = Array.from(new Set([
    ...employeeList,
    ...(orders || []).flatMap(o => [closerOf(o)?.name, o.people?.handler?.name]).filter(name => typeof name === 'string' && name)
  ])).sort();

  useEffect(() => {
    const timer = setTimeout(() => {
      onFilterChange?.({
        search,
        orderType: typeFilter,
        paymentStatus: paymentFilter,
        month: monthFilter,
        year: yearFilter,
        dateFrom: dateRange.from,
        dateTo: dateRange.to,
        employee: employeeFilter,
        verificationStatus: verificationTab,
        hideCompleted,
        needsPerson: needsOnly
      });

      const params = new URLSearchParams(searchParams);
      if (search) params.set('search', search); else params.delete('search');
      if (typeFilter !== 'All') params.set('orderType', typeFilter); else params.delete('orderType');
      if (paymentFilter !== 'All') params.set('paymentStatus', paymentFilter); else params.delete('paymentStatus');
      if (monthFilter !== 'All Months') params.set('month', monthFilter); else params.delete('month');
      if (yearFilter !== 'All Years') params.set('year', yearFilter); else params.delete('year');
      if (dateRange.from) params.set('dateFrom', dateRange.from); else params.delete('dateFrom');
      if (dateRange.to) params.set('dateTo', dateRange.to); else params.delete('dateTo');
      if (employeeFilter !== 'All Employees') params.set('employee', employeeFilter); else params.delete('employee');
      if (verificationTab !== 'All') params.set('verificationStatus', verificationTab); else params.delete('verificationStatus');
      if (needsOnly) params.set('needsPerson', 'true'); else params.delete('needsPerson');

      setSearchParams(params, { replace: true });
    }, 350);
    return () => clearTimeout(timer);
  }, [search, typeFilter, paymentFilter, monthFilter, yearFilter, dateRange.from, dateRange.to, employeeFilter, verificationTab, hideCompleted, needsOnly]);

  const filteredOrders = serverSideFiltering ? (orders || []).filter(o => {
    const isSalesExec = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC'].includes(user?.role);
    return !(isSalesExec && o.status === 'Pending_Approval');
  }) : (orders || []).filter(o => {
    // Hide Pending_Approval orders from general lists for Sales Execs
    const isSalesExec = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC'].includes(user?.role);
    if (isSalesExec && o.status === 'Pending_Approval') return false;

    const searchTerms = [
      o.orderNumber, o.id, o.clientSnapshot?.name, o.clientSnapshot?.company, o.client, closerOf(o)?.name, o.people?.handler?.name
    ];
    const matchSearch = !search || searchTerms.some(v => String(v || '').toLowerCase().includes(search.toLowerCase()));
    const matchType = typeFilter === 'All' || String(o.orderType || '').toLowerCase() === String(typeFilter).toLowerCase();
    const matchPayment = paymentFilter === 'All' || (paymentFilter === 'Extra' ? getOrderProgress(o).extra > 0 : ['Unpaid', 'Partial', 'Due'].includes(paymentFilter) ? o.status !== 'Cancelled' && (paymentFilter === 'Due' ? ['Unpaid', 'Partial'] : [paymentFilter]).includes(o.paymentStatus || 'Unpaid') : o.paymentStatus === paymentFilter);
    let matchMonth = true;
    if (monthFilter !== 'All Months') {
      const oMonth = new Date(o.createdAt || o.date || new Date()).toLocaleString('default', { month: 'long' });
      matchMonth = oMonth === monthFilter;
    }
    const matchEmployee = employeeFilter === 'All Employees' || [closerOf(o)?.name, o.people?.handler?.name].some(n => String(n || '').toLowerCase() === String(employeeFilter).toLowerCase());
    const oDate = o.createdAt || o.date;
    const matchYear = yearFilter === 'All Years' || new Date(oDate || Date.now()).getFullYear() === Number(yearFilter);
    const matchDates = inDateRange(oDate, dateRange.from, dateRange.to);
    const matchHide = hideCompleted ? !['Completed', 'Cancelled'].includes(o.status) : true;
    const matchVerification = verificationTab === 'All' || o.verificationStatus === 'Pending';
    return matchSearch && matchType && matchPayment && matchMonth && matchYear && matchDates && matchEmployee && matchHide && matchVerification;
  });

  // Changing page starts at the top of the list again.
  const listTop = useRef(null);
  const goToPage = (n) => { onPage(n); listTop.current?.scrollIntoView({ block: 'start' }); };

  const handleVerifyOrder = async (order) => {
    if (!window.confirm(`Verify payments and confirm order ${order.orderNumber}?`)) return;
    try {
      const res = await orderApi.verify(order._id || order.id, user.token);
      if (res.success) {
        alert('Order verified.');
        onLineItemUpdated?.();
        window.dispatchEvent(new Event('refreshSidebarStats'));
      }
    } catch (err) {
      alert(err.message || 'Verification failed');
    }
  };

  // Excel and print cover every matching order, not only the page on screen.
  const [gathering, setGathering] = useState('');
  const [printOrders, setPrintOrders] = useState(null);
  const gather = async (what) => {
    if (!fetchAll) return filteredOrders;
    setGathering(what);
    try { return await fetchAll(); } catch (err) { alert(err.message || 'Could not load the orders. Try again.'); return null; } finally { setGathering(''); }
  };
  useEffect(() => {
    if (!printOrders) return undefined;
    const done = () => setPrintOrders(null);
    window.addEventListener('afterprint', done);
    window.print();
    return () => window.removeEventListener('afterprint', done);
  }, [printOrders]);

  const handleExportExcel = async () => {
    const all = await gather('excel');
    if (all) exportOrdersToExcel(all, `GMS_Orders_Export_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handlePrintReport = async () => {
    const all = await gather('print');
    if (all) setPrintOrders(all);
  };

  return (
    <div className="space-y-4">
      {/* Filters and Controls */}
      {!compact && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 sm:p-4 print:hidden">
          <div className="flex items-center gap-2 sm:hidden">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-400" />
              <input
                value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search order, client or phone"
                aria-label="Search orders"
                className="h-11 w-full rounded-xl border border-paper-200 bg-paper-50 pl-9 pr-9 text-sm outline-none focus:border-ink-500 focus:bg-white focus:ring-1 focus:ring-ink-500"
              />
              {search && (
                <button type="button" aria-label="Clear search" onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-paper-400"><X className="h-4 w-4" /></button>
              )}
            </div>
            <button type="button" onClick={() => setShowFilters(v => !v)} aria-expanded={showFilters} className={`relative flex h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold ${showFilters || activeFiltersCount ? 'border-ink-300 bg-ink-50 text-ink-700' : 'border-paper-200 text-paper-700'}`}>
              <Filter className="h-4 w-4" /> Filters
              {activeFiltersCount > 0 && <span className="ml-0.5 rounded-full bg-ink-700 px-1.5 text-[10px] font-bold text-white">{activeFiltersCount}</span>}
            </button>
          </div>
          <div className={`${showFilters ? 'grid' : 'hidden'} sm:grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4 mt-3 sm:mt-0 sm:mb-4`}>
            <div className="flex flex-col gap-1.5 min-w-0">
              <label className="text-xs sm:text-sm font-semibold text-slate-600 sm:text-slate-700">Year:</label>
              <select value={yearFilter} onChange={e => pickYear(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white">
                <option>All Years</option>
                {yearOptions(yearFilter === 'All Years' ? [] : [yearFilter]).map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1.5 min-w-0">
              <label className="text-xs sm:text-sm font-semibold text-slate-600 sm:text-slate-700">Month:</label>
              <select value={monthFilter} onChange={e => pickMonth(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white">
                {months.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div className="col-span-2 flex flex-col gap-1.5 min-w-0">
              <span className="text-xs sm:text-sm font-semibold text-slate-600 sm:text-slate-700">Or pick dates:</span>
              <DateRangeFields from={dateRange.from} to={dateRange.to} onChange={pickDates} />
            </div>
            <div className="flex flex-col gap-1.5 min-w-0">
              <label className="text-xs sm:text-sm font-semibold text-slate-600 sm:text-slate-700">Order Type:</label>
              <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white capitalize">
                <option value="All">All Types</option>
                {clientTypes.length === 0 ? (
                  [
                    "retail", "retail-agent", "renewal", "renewal-agent",
                    "agent", "corporate", "corporate-renewal", "website", "walk-in"
                  ].map(t => <option key={t} value={t}>{t}</option>)
                ) : (
                  clientTypes.map(ct => <option key={ct._id || ct.key} value={ct.key}>{ct.name}</option>)
                )}
              </select>
            </div>
            <div className="flex flex-col gap-1.5 min-w-0">
              <label className="text-xs sm:text-sm font-semibold text-slate-600 sm:text-slate-700">Payment:</label>
              <select value={paymentFilter} onChange={e => setPaymentFilter(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white">
                <option value="All">All Payments</option>
                <option value="Unpaid">Fully unpaid</option>
                <option value="Partial">Partially paid</option>
                <option value="Due">Total pending amount</option>
                <option value="Paid">Paid</option>
                <option value="Settled">Settled</option>
                <option value="Extra">Paid extra</option>
                <option value="Refunded">Refunded</option>
              </select>
            </div>
            {['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER'].includes(user?.role) && (
              <div className="flex flex-col gap-1.5 min-w-0">
                <label className="text-xs sm:text-sm font-semibold text-slate-600 sm:text-slate-700">All Employees:</label>
                <select value={employeeFilter} onChange={e => setEmployeeFilter(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white">
                  <option value="All Employees">All Employees</option>
                  {uniqueEmployees.map(emp => <option key={emp} value={emp}>{emp}</option>)}
                </select>
              </div>
            )}
          </div>

          <div className="mb-4 relative hidden sm:block">
            <input
              value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by order ID, client, business or phone"
              className="h-11 w-full rounded-full border border-slate-300 px-5 text-sm outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 placeholder:text-slate-400 bg-white shadow-sm"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className={`${showFilters ? 'flex' : 'hidden'} sm:flex flex-wrap items-center gap-2 sm:gap-3 mt-3 sm:mt-0`}>
            <button type="button" onClick={handleExportExcel} disabled={!!gathering} className="btn-icon-sm flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded shadow-sm text-white font-bold text-sm transition-opacity hover:opacity-90 whitespace-nowrap" style={{ background: '#18794D' }}>
              <FileText className="h-4 w-4" /> {gathering === 'excel' ? 'Preparing…' : 'Export to Excel'}
            </button>
            <button type="button" onClick={handlePrintReport} disabled={!!gathering} className="btn-icon-sm flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded shadow-sm text-white font-bold text-sm transition-opacity hover:opacity-90 whitespace-nowrap" style={{ background: '#4B5168' }}>
              <Printer className="h-4 w-4" /> {gathering === 'print' ? 'Preparing…' : 'Print Report'}
            </button>
          </div>
        </div>
      )}

      {!compact && (needsPerson > 0 || needsOnly) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3 print:hidden" role="status">
          <p className="text-sm font-semibold text-gold-900">{needsPerson > 0 ? `${needsPerson} open ${needsPerson === 1 ? 'order needs' : 'orders need'} a new person` : 'No order needs a new person'}</p>
          <button type="button" aria-pressed={needsOnly} onClick={() => setNeedsOnly(!needsOnly)} className="min-h-10 rounded-xl border border-gold-300 bg-white px-4 text-sm font-semibold text-gold-900 hover:bg-gold-100">{needsOnly ? 'Show all orders' : 'Show them'}</button>
        </div>
      )}

      <div ref={listTop} className="scroll-mt-20 rounded-2xl border bg-slate-50/50 shadow-sm print:border-none print:shadow-none">
        <div className="sm:sticky top-0 z-20 rounded-t-2xl px-4 py-4 sm:px-6 sm:py-5 text-white print:border-b-2 print:border-black" style={{ background: 'linear-gradient(135deg, #393185, #2A2470)' }}>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base sm:text-xl font-bold">{monthFilter !== 'All Months' ? `${monthFilter} ${yearFilter !== 'All Years' ? yearFilter : new Date().getFullYear()}` : 'My Orders'}</h3>
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold ring-1 ring-inset ring-white/20 whitespace-nowrap">{onPage ? totalCount : filteredOrders.length} order{(onPage ? totalCount : filteredOrders.length) === 1 ? '' : 's'}</span>
          </div>
          {(() => {
            const live = totals ? [] : filteredOrders.filter((o) => o.status !== 'Cancelled').map(getOrderProgress);
            const add = (key) => (totals ? totals[key] || 0 : live.reduce((s, o) => s + o[key], 0));
            const [sumTotal, sumPaid, sumDue] = totals ? [add('value'), add('received'), add('due')] : [add('total'), add('paid'), add('due')];
            const sumExtra = add('extra');
            const sumSettled = add('settled');
            const money = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
            const duePart = totals ? totals.duePartial || 0 : live.reduce((s, o) => s + (o.paid > 0 ? o.due : 0), 0);
            const cancelled = totals ? totals.cancelled || 0 : filteredOrders.length - live.length;
            const held = totals?.held || 0;
            const pct = sumTotal > 0 ? Math.max(0, Math.min(100, Math.round(((sumTotal - sumDue - sumSettled) / sumTotal) * 100))) : 0;
            return (
              <>
                <dl className="mt-3 grid grid-cols-3 gap-2 sm:gap-6">
                  <div><dt className="text-[10px] sm:text-xs text-ink-200">Order value</dt><dd className="text-sm sm:text-lg font-bold tabular-nums">₹{Math.round(sumTotal).toLocaleString('en-IN')}</dd></div>
                  <div><dt className="text-[10px] sm:text-xs text-ink-200">Received</dt><dd className="text-sm sm:text-lg font-bold tabular-nums text-go-300">₹{Math.round(sumPaid).toLocaleString('en-IN')}</dd></div>
                  <div className="text-right sm:text-left"><dt className="text-[10px] sm:text-xs text-ink-200">To collect</dt><dd className="text-sm sm:text-lg font-bold tabular-nums text-stop-300">₹{Math.round(sumDue).toLocaleString('en-IN')}</dd></div>
                </dl>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Collected across these orders">
                  <div className="h-full rounded-full bg-go-400" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1 text-[10px] text-ink-200">{pct}% collected</p>
                {paymentFilter === 'Due' && <p className="mt-2 text-xs text-white">Total pending {money(sumDue)} = fully unpaid {money(sumDue - duePart)} + partially paid {money(duePart)}</p>}
                {sumSettled > 0 && <p className="mt-2 text-xs font-semibold text-settle-200">{money(sumSettled)} was settled (given up), so it is not in the amount to collect.</p>}
                {sumExtra > 1 && (
                  <p className="mt-2 text-xs text-white">
                    Received includes ₹{Math.round(sumExtra).toLocaleString('en-IN')} paid above the order value.
                    {!compact && paymentFilter !== 'Extra' && <button type="button" onClick={() => setPaymentFilter('Extra')} className="ml-1.5 inline-flex min-h-8 items-center font-semibold underline underline-offset-2 print:hidden">See these orders</button>}
                  </p>
                )}
                {cancelled > 0 && <p className="mt-1 text-xs text-ink-200">{cancelled} cancelled {cancelled === 1 ? 'order is' : 'orders are'} not counted in these amounts.</p>}
                {held > 0 && <p className="mt-1 text-xs text-ink-200">{held} {held === 1 ? 'order is' : 'orders are'} waiting for client approval and not counted in these amounts.</p>}
              </>
            );
          })()}
        </div>

        {isVerifier && !compact && (
          <div className="bg-slate-50 border-b p-3 flex justify-center sticky top-[92px] z-10 shadow-sm">
            <div className="flex flex-wrap sm:flex-nowrap p-1 bg-white rounded-xl border w-full sm:w-fit overflow-x-auto gap-1 shadow-sm">
              <button
                type="button"
                onClick={() => setVerificationTab('All')}
                className={`flex-1 sm:flex-initial px-6 py-2 rounded-lg text-xs font-bold transition-all text-center justify-center whitespace-nowrap ${verificationTab === 'All' ? 'bg-blue-50 text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'}`}
              >
                All Orders
              </button>
              <button
                type="button"
                onClick={() => setVerificationTab('Pending')}
                className={`flex-1 sm:flex-initial px-6 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 whitespace-nowrap ${verificationTab === 'Pending' ? 'bg-blue-50 text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'}`}
              >
                Pending Verification
                {pendingVerificationCount > 0 && (
                  <span className="bg-red-500 text-white rounded-full px-2 py-0.5 text-[10px] font-bold leading-none">
                    {pendingVerificationCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}
        {loading ? (
          <div className="p-12 text-center text-slate-500 flex flex-col items-center justify-center min-h-[220px]">
            <RefreshCw className="h-8 w-8 animate-spin text-blue-600 mb-3" />
            <span className="text-sm font-semibold">Loading orders...</span>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground text-sm">
            <FileText className="h-8 w-8 mx-auto mb-2 opacity-30" />
            No orders match your filters
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3 sm:gap-5 p-3 sm:p-6">
            {(printOrders || (pageSize ? filteredOrders.slice(0, visible) : filteredOrders)).map((order, i) => (
              <OrderCard
                key={order._id || order.id || i}
                order={order}
                canModify={canModifyOrder(order, user)}
                canEdit={canEditOrder(order, user)}
                showExec={!['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC'].includes(user?.role)}
                isVerifier={isVerifier}
                onView={onViewDetails}
                onUploadPayment={user?.role === 'BRANCH_HEAD' ? null : onUploadPayment}
                onEdit={setEditingOrder}
                onDelete={setDeletingOrder}
                onVerify={handleVerifyOrder}
              />
            ))}
          </div>
        )}
        {pageSize && filteredOrders.length > visible && (
          <div className="px-3 pb-4 sm:px-6 sm:pb-6">
            <button type="button" onClick={() => setVisible((v) => v + pageSize)} className="h-12 w-full rounded-xl border border-ink-200 bg-white text-sm font-semibold text-ink-700 hover:bg-ink-50">
              Show {Math.min(pageSize, filteredOrders.length - visible)} more <span className="text-paper-500 font-normal">({filteredOrders.length - visible} left)</span>
            </button>
          </div>
        )}
        {onPage && !loading && totalCount > 0 && (
          <div className="border-t border-paper-200 px-3 py-4 sm:px-6 print:hidden"><Pager page={page} size={perPage} total={totalCount} onPage={goToPage} label="Order pages" /></div>
        )}
      </div>

      {updatingLineItem && (
        <UpdateLineItemModal
          order={updatingLineItem.order}
          itemIndex={updatingLineItem.itemIndex}
          item={updatingLineItem.item}
          user={user}
          onClose={() => setUpdatingLineItem(null)}
          onSuccess={() => {
            setUpdatingLineItem(null);
            onLineItemUpdated?.();
          }}
        />
      )}

      {editingOrder && (
        <EditOrderModal
          order={editingOrder}
          user={user}
          onClose={() => setEditingOrder(null)}
          onSuccess={() => {
            setEditingOrder(null);
            onLineItemUpdated?.();
          }}
        />
      )}

      {deletingOrder && (
        <DeleteOrderModal
          order={deletingOrder}
          user={user}
          onClose={() => setDeletingOrder(null)}
          onSuccess={() => {
            setDeletingOrder(null);
            onLineItemUpdated?.();
          }}
        />
      )}
    </div>
  );
};

// ─── Update Line Item Modal ───────────────────────────────────────────────────
export const UpdateLineItemModal = ({ order, itemIndex, item, user, onClose, onSuccess }) => {
  const isDesigner = user?.role === 'DESIGNER' || user?.role === 'ADMIN' || user?.role === 'MD_CEO';
  const isOps = user?.role === 'OPERATION_EXEC' || user?.role === 'OPERATION_MANAGER' || user?.role === 'ADMIN' || user?.role === 'MD_CEO';

  // Decide which tab to show by default
  const [activeTab, setActiveTab] = useState(isDesigner ? 'designer' : (isOps ? 'ops' : 'service'));

  const [designerStatus, setDesignerStatus] = useState(item.designerStatus || 'designer update pending');
  const [designFileUrl, setDesignFileUrl] = useState(item.designFileUrl || '');

  const [operationStatus, setOperationStatus] = useState(item.operationStatus || 'operation update pending');
  const [operationFileUrl, setOperationFileUrl] = useState(item.operationFileUrl || '');

  const [serviceStatus, setServiceStatus] = useState(item.serviceStatus || 'service update pending');
  const [serviceFileUrl, setServiceFileUrl] = useState(item.serviceFileUrl || '');

  const [loading, setLoading] = useState(false);

  const statusesDesigner = ['designer update pending', 'reached to designer', 'work-in progress', 'completed'];
  const statusesOps = ['operation update pending', 'reached to operation', 'work-in progress', 'completed'];
  const statusesService = ['service update pending', 'reached to service', 'work-in progress', 'completed', 'payment pending'];

  const handleFileChange = (e, setter) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setter(reader.result);
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = {};
      if (isDesigner) {
        payload.designerStatus = designerStatus;
        payload.designFileUrl = designFileUrl;
      }
      if (isOps) {
        payload.operationStatus = operationStatus;
        payload.operationFileUrl = operationFileUrl;
        payload.serviceStatus = serviceStatus;
        payload.serviceFileUrl = serviceFileUrl;
      }

      const res = await orderApi.updateLineItem(order._id || order.id, itemIndex, payload, user.token);

      if (res.success) {
        onSuccess?.();
      }
    } catch (err) {
      console.error(err);
      alert(err.message || 'Failed to update line item');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center px-4 py-6 modal-backdrop">
      <div className="w-full max-w-md rounded-2xl border bg-white shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-5 border-b" style={{ background: 'linear-gradient(135deg, #393185, #2A2470)' }}>
          <div>
            <h2 className="text-white font-bold text-lg">Update Status</h2>
            <p className="text-purple-200 text-xs mt-0.5">{item.description}</p>
          </div>
          <button onClick={onClose} className="text-purple-200 hover:text-white"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex border-b bg-slate-50">
          {isDesigner && (
            <button onClick={() => setActiveTab('designer')} className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider ${activeTab === 'designer' ? 'border-b-2 border-purple-600 text-purple-700' : 'text-slate-500 hover:text-slate-700'}`}>Designer</button>
          )}
          {isOps && (
            <>
              <button onClick={() => setActiveTab('service')} className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider ${activeTab === 'service' ? 'border-b-2 border-purple-600 text-purple-700' : 'text-slate-500 hover:text-slate-700'}`}>Service</button>
            </>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {activeTab === 'designer' && (
            <>
              <div>
                <label className="text-xs font-bold text-slate-800 mb-1 block">Designer Status</label>
                <select value={designerStatus} onChange={e => setDesignerStatus(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-purple-500 bg-white">
                  {statusesDesigner.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                </select>
              </div>
              {designerStatus === 'completed' && (
                <div>
                  <label className="text-xs font-bold text-slate-800 mb-1 block">Design Image / Document (completed only)</label>
                  <input type="file" accept="image/png, image/jpeg, image/webp, application/pdf, .doc, .docx" onChange={e => handleFileChange(e, setDesignFileUrl)} className="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100" />
                  {designFileUrl && (
                     <div className="mt-2 text-xs font-semibold text-emerald-600 flex items-center gap-1"><CheckCircle className="h-3 w-3" /> File ready</div>
                  )}
                </div>
              )}
            </>
          )}



          {activeTab === 'service' && (
            <>
              <div>
                <label className="text-xs font-bold text-slate-800 mb-1 block">Service Status</label>
                <select value={serviceStatus} onChange={e => setServiceStatus(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-purple-500 bg-white">
                  {statusesService.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                </select>
              </div>
              {(serviceStatus === 'completed' || serviceStatus === 'payment pending') && (
                <div>
                  <label className="text-xs font-bold text-slate-800 mb-1 block">Service Document / Receipt</label>
                  <input type="file" accept="image/png, image/jpeg, image/webp, application/pdf, .doc, .docx" onChange={e => handleFileChange(e, setServiceFileUrl)} className="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100" />
                  {serviceFileUrl && (
                     <div className="mt-2 text-xs font-semibold text-emerald-600 flex items-center gap-1"><CheckCircle className="h-3 w-3" /> File ready</div>
                  )}
                </div>
              )}
            </>
          )}

          <div className="pt-4 flex gap-3">
            <button type="button" onClick={onClose} className="h-10 flex-1 rounded-xl border border-slate-300 text-slate-700 font-bold text-sm hover:bg-slate-50 transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={loading} className="h-10 flex-1 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-70" style={{ background: '#3F45A8' }}>
              {loading ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ─── Schedule Appointment Modal ────────────────────────────────────────────────
export const ScheduleAppointmentModal = ({ prospect, onClose, onSaved }) => {
  const { user } = useAuth();
  const [formData, setFormData] = useState({
    date: '',
    time: '',
    venue: '',
    executiveRemark: ''
  });
  const [loading, setLoading] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState(null);

  const handleSubmit = async (e, forceCreate = false) => {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const res = await appointmentApi.create({
        prospectId: prospect._id || prospect.id,
        date: formData.date,
        time: formData.time,
        venue: formData.venue,
        executiveRemark: formData.executiveRemark,
        forceCreate
      }, user.token);
      if (res.success) {
        onSaved?.();
        onClose();
      }
    } catch (err) {
      if (err.status === 409 && err.data?.existingAppointment) {
        setDuplicateWarning(err.data.existingAppointment);
      } else {
        console.error(err);
        alert(err.message || 'Failed to schedule appointment');
      }
    } finally {
      setLoading(false);
    }
  };

  if (duplicateWarning) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 modal-backdrop">
        <div className="w-full max-w-md rounded-2xl border bg-white shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
          <div className="flex items-center justify-between p-5 border-b shrink-0 bg-red-600">
            <div>
              <h2 className="text-white font-bold text-lg flex items-center gap-2"><AlertTriangle className="h-5 w-5"/> APPOINTMENT ALREADY EXISTS</h2>
            </div>
            <button onClick={onClose} className="text-red-200 hover:text-white"><X className="h-5 w-5" /></button>
          </div>
          <div className="p-6 space-y-4">
            <p className="text-sm text-slate-700">An appointment is already scheduled for <strong>{prospect?.company}</strong>.</p>
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 space-y-2">
              <div className="flex justify-between"><span className="text-xs font-bold text-slate-500">Date:</span><span className="text-sm font-semibold">{new Date(duplicateWarning.date).toLocaleDateString()}</span></div>
              <div className="flex justify-between"><span className="text-xs font-bold text-slate-500">Time:</span><span className="text-sm font-semibold">{duplicateWarning.time}</span></div>
              <div className="flex justify-between"><span className="text-xs font-bold text-slate-500">Status:</span><span className="text-sm font-semibold text-blue-600">{duplicateWarning.status}</span></div>
              <div className="flex justify-between"><span className="text-xs font-bold text-slate-500">Venue:</span><span className="text-sm font-semibold truncate max-w-[200px]">{duplicateWarning.venue}</span></div>
            </div>
          </div>
          <div className="p-4 bg-gray-50 border-t flex flex-col gap-3">
            <button onClick={() => setDuplicateWarning(null)} className="h-10 w-full rounded-lg bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700">View / Edit Existing Details</button>
            <div className="flex gap-3">
              <button onClick={onClose} className="h-10 flex-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold text-sm hover:bg-slate-50">Cancel</button>
              <button onClick={() => handleSubmit(null, true)} className="h-10 flex-1 rounded-lg border border-red-600 text-red-600 bg-red-50 font-semibold text-sm hover:bg-red-100">Create New Anyway</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 modal-backdrop">
      <div className="w-full max-w-md rounded-2xl border bg-card shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-5 border-b shrink-0" style={{ background: 'linear-gradient(135deg, #393185, #2A2470)' }}>
          <div>
            <h2 className="text-white font-bold text-lg">📅 Schedule Appointment</h2>
            <p className="text-indigo-200 text-xs mt-0.5">Assign meeting for {prospect?.company}</p>
          </div>
          <button onClick={onClose} className="text-indigo-200 hover:text-white"><X className="h-5 w-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 flex-1 overflow-y-auto">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Executive Name</label>
            <input value={user?.name || ''} readOnly className="h-9 w-full rounded-lg border border-input bg-gray-50 px-3 text-sm text-gray-500 cursor-not-allowed outline-none" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Business Name</label>
              <input value={prospect?.company || ''} readOnly className="h-9 w-full rounded-lg border border-input bg-gray-50 px-3 text-sm text-gray-500 cursor-not-allowed outline-none" />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Contact Person</label>
              <input value={prospect?.name || ''} readOnly className="h-9 w-full rounded-lg border border-input bg-gray-50 px-3 text-sm text-gray-500 cursor-not-allowed outline-none" />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Phone Number</label>
            <input value={prospect?.phone || ''} readOnly className="h-9 w-full rounded-lg border border-input bg-gray-50 px-3 text-sm text-gray-500 cursor-not-allowed outline-none" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Date</label>
              <DateInput required min={new Date().toISOString().split('T')[0]} value={formData.date} onChange={e => setFormData({ ...formData, date: e.target.value })} className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-indigo-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Time</label>
              <input required type="time" value={formData.time} onChange={e => setFormData({ ...formData, time: e.target.value })} className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-indigo-500" />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Venue / Address</label>
            <textarea required rows={3} placeholder="Enter full address or meeting link..." value={formData.venue} onChange={e => setFormData({ ...formData, venue: e.target.value })} className="w-full rounded-lg border border-input bg-background p-3 text-sm outline-none focus:border-indigo-500 resize-none" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Executive Remark</label>
            <textarea rows={2} placeholder="Enter initial remark or notes..." value={formData.executiveRemark} onChange={e => setFormData({ ...formData, executiveRemark: e.target.value })} className="w-full rounded-lg border border-input bg-background p-3 text-sm outline-none focus:border-indigo-500 resize-none" />
          </div>

          <div className="pt-2 flex gap-3">
            <button type="button" onClick={onClose} className="h-9 flex-1 rounded-lg border border-input bg-background text-sm font-medium hover:bg-accent hover:text-accent-foreground transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={loading} className="h-9 flex-1 rounded-lg text-white text-sm font-medium flex justify-center items-center gap-2 hover:bg-indigo-700 transition-colors disabled:opacity-70" style={{ background: '#2559A7' }}>
              {loading ? 'Scheduling...' : 'Schedule Appointment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ─── Order Search Modal ───────────────────────────────────────────────────────
export const OrderSearchModal = ({ onClose, onSearch }) => {
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [error, setError] = useState('');

  const handleFormSubmit = (e) => {
    e.preventDefault();
    setError('');

    if (!phone) {
      setError('10-Digit Mobile Number is required');
      return;
    }
    if (phone.length !== 10) {
      setError('Mobile Number must be exactly 10 digits');
      return;
    }
    onSearch({ phone, company: (company || '').trim() }); // kept as typed: it becomes the business name on the form
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 modal-backdrop">
      <div className="w-full max-w-md rounded-xl border bg-white shadow-2xl overflow-hidden p-8 relative">
        <button onClick={onClose} className="absolute top-4 right-4 text-muted-foreground hover:text-slate-900">
          <X className="h-5 w-5" />
        </button>
        <h2 className="text-2xl font-bold text-center mb-6 text-slate-900">Search Client</h2>
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-lg">
            {error}
          </div>
        )}
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div>
            <label className="text-sm font-bold text-slate-800 mb-2 block">10-Digit Mobile Number:</label>
            <input
              value={phone}
              onChange={e => {
                setError('');
                setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
              }}
              placeholder="Enter mobile number"
              className="h-10 w-full rounded border border-slate-300 bg-background px-3 text-sm outline-none focus:border-[#003366]"
            />
          </div>
          <div>
            <label className="text-sm font-bold text-slate-800 mb-2 block">Business Name (optional):</label>
            <input
              value={company}
              onChange={e => {
                setError('');
                setCompany(e.target.value);
              }}
              placeholder="Only needed for a new client"
              className="h-10 w-full rounded border border-slate-300 bg-background px-3 text-sm outline-none focus:border-[#003366]"
            />
          </div>
          <button
            type="submit"
            className="w-full h-10 rounded text-white font-semibold text-sm transition-colors hover:opacity-90"
            style={{ background: '#003366' }}
          >
            Search
          </button>
        </form>
      </div>
    </div>
  );
};

const OTHERS_CLIENT = 'This client is looked after by someone outside your team, so only the name, business and type are filled. Type the address, GST and other details.';

// ─── Order Client Details Modal ───────────────────────────────────────────────
export const OrderClientDetailsModal = ({ client, onBack, onCreateOrder, onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 modal-backdrop">
      <div className="w-full max-w-2xl rounded-xl border bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col p-8 relative">
        <button onClick={onClose || onBack} className="absolute top-4 right-4 text-muted-foreground hover:text-slate-900">
          <X className="h-5 w-5" />
        </button>
        <h2 className="text-2xl font-bold text-center mb-6 text-slate-900">Client Details</h2>
        <div className="overflow-y-auto flex-1 space-y-4 pr-2">
          {client.limited && <p className="rounded-lg bg-gold-50 px-3 py-2 text-sm text-gold-900">{OTHERS_CLIENT}</p>}
          {/* Read only fields with light grey background */}
          {[
            { label: 'Business Name', value: client.company || client.businessName || 'N/A' },
            { label: 'Contact Person', value: client.name || client.contactPerson || 'N/A' },
            { label: 'Phone Number', value: client.phone || 'N/A' },
            { label: 'Address', value: customerAddress(client) || 'N/A' },
            { label: 'GST Number', value: realGst(client.gstNumber || client.gstin) || 'N/A' },
            { label: 'Client Type', value: client.clientType || 'N/A' },
          ].map((field, i) => (
            <div key={i}>
              <label className="text-xs font-bold text-slate-800 mb-1 block">{field.label}</label>
              <div className="w-full rounded bg-slate-100 px-3 py-2 text-sm text-slate-700 min-h-[36px]">
                {field.value || '-'}
              </div>
            </div>
          ))}
        </div>
        <div className="pt-6 flex justify-center gap-4 shrink-0">
          <button onClick={onBack} className="h-10 px-6 rounded text-white font-semibold text-sm transition-colors hover:bg-green-600" style={{ background: '#18794D' }}>
            Back to Search
          </button>
          <button onClick={() => onCreateOrder(client)} className="h-10 px-6 rounded text-white font-semibold text-sm transition-colors hover:bg-blue-600" style={{ background: '#3F45A8' }}>
            Create New Order
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Create Order Modal ───────────────────────────────────────────────────────
export const CreateOrderModal = ({ client, executiveName, onClose, onSubmit, existingOrder }) => {
  const formRef = useRef(null);
  const getDefaultDeliveryDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return dayValue(d);
  };

  const [formData, setFormData] = useState({
    executiveName: existingOrder?.salesExec?.name || executiveName || '',
    orderDate: dayValue(existingOrder ? orderDay(existingOrder) : new Date()),
    orderType: existingOrder?.orderType || baseTypeOf(client?.clientType),
    ...customerFormValues(existingOrder?.clientSnapshot || client),
    designStatus: existingOrder?.lineItems?.length && !existingOrder.lineItems.some(li => li.designerWorkflow?.workflowType === 'CLIENT_UPLOADED') ? 'Need Design' : 'Design Provided',
    deliveryDate: existingOrder?.deliveryDate ? existingOrder.deliveryDate.split('T')[0] : getDefaultDeliveryDate(),
  });

  const [lockedOrderType, setLockedOrderType] = useState(null); // eslint-disable-line no-unused-vars
  // Has this client ordered before? Then the order uses renewal prices.
  const [returning, setReturning] = useState({ checked: false, returning: false, count: 0 });
  // The client whose saved details are in the form now: the one picked before it opened, or the one found by the typed number.
  const [picked] = useState(() => ({ company: String(client?.company || '').trim().toLowerCase(), phone: String(client?.phone || '').replace(/\D/g, '').slice(-10), id: client?.prospectId || (client?.stage ? client._id : undefined) }));
  const [filled, setFilled] = useState(() => ({ values: customerFormValues(client), type: baseTypeOf(client?.clientType), limited: Boolean(client?.limited) }));
  const [typeByHand, setTypeByHand] = useState(false);

  const { user } = useAuth();
  const [availableProducts, setAvailableProducts] = useState([]);
  const [clientTypes, setClientTypes] = useState([]);
  const [categories, setCategories] = useState([]);

  React.useEffect(() => {
    Promise.all([
      productApi.list(user?.token),
      productApi.getClientTypes(user?.token).catch(() => ({ data: [] }))
    ])
      .then(([pRes, ctRes]) => {
        if (pRes.success) {
          const prods = pRes.data || [];
          setAvailableProducts(prods);

          // Dynamically extract unique categories
          const uniqueCats = new Map();
          prods.forEach(p => {
            if (p.category) {
              const catId = typeof p.category === 'object' ? p.category._id : p.category;
              const catName = typeof p.category === 'object' ? p.category.name : p.category;
              if (catId && catName) {
                uniqueCats.set(String(catId), catName);
              }
            }
          });
          setCategories(Array.from(uniqueCats.entries()).map(([id, name]) => ({ _id: id, name })));
        }
        if (ctRes.data) setClientTypes(ctRes.data);
      })
      .catch(console.error);
  }, [user]);

  const initialItems = existingOrder?.lineItems?.length > 0 ? existingOrder.lineItems.map(li => ({
    categoryId: '',
    productId: li.productId ? (typeof li.productId === 'object' ? li.productId._id : li.productId) : '',
    desc: li.description || '',
    isCustom: li.isCustom ?? !li.productId,
    customDesc: li.customization || (!li.productId ? li.description || '' : ''),
    qty: li.quantity || 1,
    cost: li.unitPrice || 0,
    saved: { productId: String(li.productId?._id || li.productId || ''), cost: Number(li.unitPrice) || 0, qty: li.quantity || 1 },
    deliveryDate: li.deliveryDate ? li.deliveryDate.split('T')[0] : (existingOrder.deliveryDate ? existingOrder.deliveryDate.split('T')[0] : getDefaultDeliveryDate()),
    designFileUrl: li.designFileUrl || null,
    _id: li._id
  })) : [{ categoryId: '', productId: '', desc: '', isCustom: false, customDesc: '', qty: 1, cost: 0, deliveryDate: getDefaultDeliveryDate(), designFileUrl: null }];

  const [items, setItems] = useState(initialItems);

  React.useEffect(() => {
    if (existingOrder && existingOrder.lineItems && availableProducts.length > 0) {
      setItems(prevItems => prevItems.map((item, i) => {
        const originalItem = existingOrder.lineItems[i];
        if (item.productId) {
          const product = availableProducts.find(p => p._id === item.productId);
          const name = product && (product.productName || product.name);
          if (!name || !originalItem || item._id !== originalItem._id || item.desc === name) return item;
          // Older orders kept the customization text in place of the product's name.
          const older = originalItem.isCustom === undefined && originalItem.description !== name;
          return { ...item, desc: name, ...(older && { isCustom: true, customDesc: originalItem.description }) };
        }
        if (originalItem && !originalItem.isCustom && originalItem.description) {
           const match = availableProducts.find(p => (p.productName || p.name) === originalItem.description);
           if (match) {
             return {
               ...item,
               productId: match._id,
               saved: { ...item.saved, productId: match._id },
               isCustom: false,
               desc: match.productName || match.name
             };
           }
        }
        return item;
      }));
    }
  }, [availableProducts, existingOrder]);

  const [isCatalogueOpen, setIsCatalogueOpen] = useState(false);
  const [activeItemIndex, setActiveItemIndex] = useState(null);

  // Try to find if advance is present in existing order
  let initialAdvance = '';
  if (existingOrder) {
    if (existingOrder.payment?.advance !== undefined) initialAdvance = existingOrder.payment.advance;
    else if (existingOrder.initialPayment?.amount !== undefined) initialAdvance = existingOrder.initialPayment.amount;
    else if (existingOrder.totalPaid !== undefined) initialAdvance = existingOrder.totalPaid;
  }

  const [advance, setAdvance] = useState(initialAdvance ? String(initialAdvance) : '');
  const [paymentMethod, setPaymentMethod] = useState(existingOrder?.payment?.paymentMethod || existingOrder?.initialPayment?.method || 'Cash');
  const [paymentProof, setPaymentProof] = useState(existingOrder?.payment?.paymentProof || existingOrder?.initialPayment?.proofUrl || null);
  const [isPO, setIsPO] = useState(existingOrder?.isPO || false);
  const [poNumber, setPoNumber] = useState(existingOrder?.poNumber || '');
  const [poDate, setPoDate] = useState(existingOrder?.poDate ? existingOrder.poDate.split('T')[0] : '');
  const [poDocument, setPoDocument] = useState(existingOrder?.poDocument || null);

  // GST and discount are kept on the order's lines.
  const savedLines = existingOrder?.lineItems || [];
  const initialGst = savedLines.some(li => Number(li.gstRate) > 0);
  const [applyGst, setApplyGst] = useState(initialGst);

  const lineBase = li => Number(li.quantity || 0) * Number(li.unitPrice || 0);
  const savedBase = savedLines.reduce((t, li) => t + lineBase(li), 0);
  const initialDiscount = savedLines.every(li => Number(li.discount || 0) === Number(savedLines[0].discount || 0))
    ? Number(savedLines[0]?.discount || 0)
    : (savedBase > 0 ? savedLines.reduce((t, li) => t + lineBase(li) * Number(li.discount || 0), 0) / savedBase : 0);
  const [discount, setDiscount] = useState(initialDiscount || 0);

  const [errors, setErrors] = useState({});
  const [designFile, setDesignFile] = useState(existingOrder?.designFileUrl || null);
  const getProductPriceForOrderType = (product, orderType, qty = 1) => {
    if (!product) return 0;
    let basePrice = product.pricingRules?.sellingPrice || product.pricingRules?.totalBasePrice || product.basePrice || 0;
    const slabs = product.pricingRules?.quantitySlabs || [];
    if (slabs && slabs.length > 0) {
      const match = slabs.find(s => qty >= s.minQty && qty <= s.maxQty);
      if (match) {
        basePrice = Number(match.price);
      } else {
        const sorted = [...slabs].sort((a, b) => Number(a.maxQty) - Number(b.maxQty));
        if (sorted.length > 0 && qty > sorted[sorted.length - 1].maxQty) {
          basePrice = Number(sorted[sorted.length - 1].price);
        }
      }
    }
    if (!orderType) return basePrice;

    if (product.clientTypePricing) {
      if (product.clientTypePricing[orderType] !== undefined) {
        return product.clientTypePricing[orderType];
      }
      const matchKey = Object.keys(product.clientTypePricing).find(
        k => k.toLowerCase() === orderType.toLowerCase()
      );
      if (matchKey && product.clientTypePricing[matchKey] !== undefined) {
        return product.clientTypePricing[matchKey];
      }
    }
    const ct = clientTypes.find(c => c.key?.toLowerCase() === orderType.toLowerCase() || c.name?.toLowerCase() === orderType.toLowerCase());
    if (ct && ct.multiplier !== undefined) {
      return parseFloat((basePrice * (ct.multiplier || 1)).toFixed(2));
    }
    return basePrice;
  };

  // The lowest cost allowed on a line: the price fixed in the catalogue for its order type and quantity.
  // A saved order that was already under that price may keep its own. The server checks the same (lowestCost.service).
  const lowestCost = (item, orderType = formData.orderType) => {
    if (!item.productId) return 0;
    const saved = item.saved?.productId === item.productId ? item.saved : null;
    const product = availableProducts.find(p => p._id === item.productId);
    if (!product) return saved?.cost || 0;
    const list = Number(getProductPriceForOrderType(product, orderType, Number(item.qty) || 1)) || 0;
    const wasUnder = saved && saved.cost < Number(getProductPriceForOrderType(product, existingOrder?.orderType, saved.qty));
    return wasUnder ? Math.min(list, saved.cost) : list;
  };
  const raised = (item, orderType) => {
    const lowest = lowestCost(item, orderType);
    return item.productId && !(item.cost !== '' && Number(item.cost) >= lowest) ? { ...item, cost: lowest } : item;
  };
  // Leaving the quantity or cost box: too little goes back up to the smallest allowed.
  const settleItem = (i, box) => setItems(prev => prev.map((item, idx) => {
    if (idx !== i) return item;
    const moq = availableProducts.find(p => p._id === item.productId)?.minimumOrderQuantity || 1;
    return raised(box === 'qty' && Number(item.qty) < moq ? { ...item, qty: moq, ...repriced(item, formData.orderType, moq) } : item);
  }));

  const handleSelectFromCatalogue = (product) => {
    const moq = product.minimumOrderQuantity || 1;
    const targetQty = activeItemIndex !== null ? Math.max(items[activeItemIndex]?.qty || 1, moq) : moq;
    const price = getProductPriceForOrderType(product, formData.orderType, targetQty);
    const desc = product.productName || product.name;

    if (activeItemIndex !== null) {
      setItems(prev => prev.map((item, idx) => {
        if (idx === activeItemIndex) {
          return {
            ...item,
            productId: product._id,
            desc: desc,
            cost: price,
            qty: Math.max(item.qty, moq),
            isCustom: false
          };
        }
        return item;
      }));
    } else {
      const newItem = {
        productId: product._id,
        desc: desc,
        isCustom: false,
        customDesc: '',
        qty: moq,
        cost: price,
        deliveryDate: formData.deliveryDate || getDefaultDeliveryDate()
      };
      if (items.length === 1 && !items[0].productId && !items[0].desc && items[0].cost === 0) {
        setItems([newItem]);
      } else {
        setItems(prev => [...prev, newItem]);
      }
    }
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.orderType) newErrors.orderType = 'Required';
    if (!formData.deliveryDate) newErrors.deliveryDate = 'Required';
    Object.assign(newErrors, customerErrors(formData));
    items.forEach((item, idx) => {
      if (!(item.isCustom ? (item.customDesc || item.desc) : item.desc)?.trim()) newErrors[`item_${idx}`] = 'Choose a product, or tick customization and describe it';
      else if (!(Number(item.qty) > 0)) newErrors[`item_${idx}`] = 'Enter the quantity';
      else if (item.cost === '' || !(Number(item.cost) >= 0)) newErrors[`item_${idx}`] = 'Enter the cost';
      else if (Number(item.cost) < lowestCost(item)) newErrors[`item_${idx}`] = `The cost cannot be less than ₹${lowestCost(item)}`;
    });

    if (isPO) {
      if (!poNumber) newErrors.poNumber = 'Required';
      if (!poDate) newErrors.poDate = 'Required';
      if (!poDocument) newErrors.poDocument = 'Required';
    } else if (!existingOrder) { // payments already recorded are changed from Payment, not here
      if (!advance || Number(advance) <= 0) {
        newErrors.advance = 'Required';
      } else if (Number(advance) > totalAmount) {
        newErrors.advance = 'You enter more then Final Amount';
      }
      if (!paymentProof) newErrors.paymentProof = 'Required';
    }

    if (formData.designStatus === 'Design Provided') {
      let missingAny = false;
      items.forEach((item, idx) => {
        if (!item.designFileUrl && !designFile) {
          newErrors[`designFile_${idx}`] = 'Required';
          missingAny = true;
        }
      });
      if (missingAny) {
        newErrors.designFile = 'Please upload design file for each item requirement below';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const states = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Other"];

  const addItem = () => setItems(prev => [...prev, { categoryId: '', productId: '', desc: '', isCustom: false, customDesc: '', qty: 1, cost: 0, deliveryDate: formData.deliveryDate || getDefaultDeliveryDate(), designFileUrl: null }]);
  const removeItem = i => setItems(prev => prev.filter((_, idx) => idx !== i));
  // The list price for a new quantity or order type. A cost typed by hand is kept.
  const repriced = (item, orderType, qty) => {
    const product = availableProducts.find(p => p._id === item.productId);
    if (!product) return {};
    const before = Number(getProductPriceForOrderType(product, formData.orderType, Number(item.qty) || 1));
    return Number(item.cost) === before ? { cost: getProductPriceForOrderType(product, orderType, Number(qty) || 1) } : {};
  };
  const updateItem = (i, k, v) => setItems(prev => prev.map((item, idx) => {
    if (idx !== i) return item;
    return { ...item, [k]: v, ...(k === 'qty' && repriced(item, formData.orderType, v)) };
  }));

  const handleProductSelect = (i, productId) => {
    const product = availableProducts.find(p => p._id === productId);
    if (!product) return;
    setItems(prev => prev.map((item, idx) => {
      if (idx === i) {
        const newQty = Math.max(item.qty, product.minimumOrderQuantity || 1);
        const newPrice = getProductPriceForOrderType(product, formData.orderType, newQty);
        return {
          ...item,
          productId,
          desc: product.productName || product.name,
          cost: newPrice,
          qty: newQty,
          isCustom: item.isCustom && Boolean(item.customDesc?.trim())
        };
      }
      return item;
    }));
  };

  // Calculations
  const rawSubtotal = items.reduce((s, item) => s + (item.qty * Number(item.cost || 0)), 0);
  const discountAmount = rawSubtotal * (Number(discount) / 100);
  const taxableAmount = rawSubtotal - discountAmount;

  const isInterState = isOtherState(formData);
  const cgst = applyGst && !isInterState ? taxableAmount * 0.09 : 0;
  const sgst = applyGst && !isInterState ? taxableAmount * 0.09 : 0;
  const igst = applyGst && isInterState ? taxableAmount * 0.18 : 0;
  const totalAmount = taxableAmount + cgst + sgst + igst;

  const advancePct = totalAmount > 0 ? (Number(advance) / totalAmount) * 100 : 0;
  const advanceLow = !existingOrder && totalAmount > 0 && advancePct < 50 && advance !== '';
  const recordedPayments = (existingOrder?.paymentRecords || []).filter(p => p.status !== 'Rejected');

  const handleChange = (e) => {
    const { name, value } = e.target;
    let finalValue = value;

    if (name === 'phone' || name === 'pincode') {
      finalValue = value.replace(/\D/g, '').slice(0, name === 'phone' ? 10 : 6);
    }

    setFormData(prev => ({ ...prev, [name]: finalValue }));
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: null }));

    if (name === 'orderType') {
      setItems(prevItems => prevItems.map(item => {
        if (!availableProducts.some(p => p._id === item.productId)) return item;
        return raised({ ...item, ...repriced(item, finalValue, item.qty) }, finalValue);
      }));
    }
    // Lines still on the old master date move with it; a line given its own date keeps it.
    if (name === 'deliveryDate' && finalValue) {
      const before = formData.deliveryDate;
      setItems(prev => prev.map(item => (!item.deliveryDate || item.deliveryDate === before ? { ...item, deliveryDate: finalValue } : item)));
    }
  };

  // Look up whether this client has ordered before (by prospect or phone number).
  const phone10 = String(formData.phone || '').replace(/\D/g, '');
  // Another client's number was typed: the order belongs to that client, not to the one picked first.
  const clientId = existingOrder ? (existingOrder.prospect?._id || existingOrder.prospect)
    : !filled.byPhone ? (filled.id || picked.id)
      : filled.byPhone === phone10 ? filled.id : undefined;

  // A number we already know fills the form with that client's earlier details.
  React.useEffect(() => {
    if (existingOrder || !user?.token || phone10.length !== 10) return undefined;
    let live = true;
    const fill = (found) => {
      const own = phone10 === picked.phone;
      // Two businesses can share one number. On their own number the client picked before the form opened stays.
      const isPicked = Boolean(found) && (picked.id ? String(found.prospectId || '') === String(picked.id)
        : !picked.company || String(found.company || '').trim().toLowerCase() === picked.company);
      const data = own && !isPicked ? client : found;
      // Nobody has the number: a client picked on purpose may simply have a new one, so their details stay.
      if (!data && !filled.byPhone) return;
      const values = data ? customerFormValues(data) : {};
      setFormData((prev) => refillCustomer(prev, values, filled.values, { sameClient: Boolean(data) && ((own && !filled.byPhone) || filled.byPhone === phone10) }));
      setFilled((was) => ({
        values, limited: Boolean(data?.limited), found: Boolean(data) && data === found,
        type: data?.clientType ? baseTypeOf(data.clientType) : own && !was.byPhone ? was.type : 'retail',
        byPhone: own ? undefined : phone10, id: own && picked.id ? picked.id : data?.prospectId,
      }));
    };
    const t = setTimeout(() => {
      orderApi.searchClient({ phone: phone10 }, user.token).then((r) => { if (live) fill(r?.found ? r.data : null); }).catch(() => { if (live) fill(null); });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [phone10, existingOrder, user?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!user?.token || (!clientId && phone10.length !== 10)) return undefined;
    let live = true;
    const t = setTimeout(() => {
      const params = {};
      if (clientId) params.prospect = clientId;
      if (phone10.length === 10) params.phone = phone10;
      if (existingOrder?._id) params.exclude = existingOrder._id;
      orderApi.returning(params, user.token)
        .then((r) => { if (live && r.success) setReturning({ checked: true, ...r.data, phone: phone10 }); })
        .catch(() => {});
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [clientId, phone10, existingOrder?._id, user?.token]);

  // Does this client owe money on older orders, or was one settled? Then a new order needs approval first.
  const [found, setFound] = useState(null);
  const altPhone = String(formData.alternateMobile || '').replace(/\D/g, '');
  const riskGst = realGst(formData.gstNumber) || '';
  const riskCompany = (formData.company || '').trim();
  const canCheck = Boolean(clientId || phone10.length >= 10 || riskGst || riskCompany);
  React.useEffect(() => {
    if (!user?.token || !canCheck) return undefined;
    let live = true;
    const t = setTimeout(() => {
      const params = { phone: phone10, alternate: altPhone, gst: riskGst, company: riskCompany };
      if (clientId) params.prospect = clientId;
      if (existingOrder?._id) params.exclude = existingOrder._id;
      orderApi.clientCheck(params, user.token).then((r) => { if (live) setFound(r.data?.level === 'clear' ? null : r.data); }).catch(() => { if (live) setFound(null); });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [clientId, phone10, altPhone, riskGst, riskCompany, canCheck, existingOrder?._id, user?.token]);
  const risk = canCheck ? found : null;
  const needsClientYes = risk?.level === 'stop' && !existingOrder && !isTop(user);

  // The type follows the client: their own price list, and its renewal prices when they ordered before.
  // Once somebody picks a type by hand it stays, except for one switch to renewal prices per client.
  const back = Boolean(returning.returning && returning.phone === phone10);
  const switchedFor = React.useRef(''); // the number that switch was made for
  React.useEffect(() => {
    if (existingOrder) return;
    let next;
    if (!typeByHand) next = back ? RENEWAL_OF[filled.type] : filled.type;
    else if (back && switchedFor.current !== phone10) next = RENEWAL_OF[formData.orderType];
    if (back) switchedFor.current = phone10;
    if (next && next !== formData.orderType) handleChange({ target: { name: 'orderType', value: next } });
  }, [back, filled.type, typeByHand, formData.orderType, existingOrder]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPaymentProof(reader.result);
        if (errors.paymentProof) setErrors(prev => ({ ...prev, paymentProof: null }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePoDocumentChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPoDocument(reader.result);
        if (errors.poDocument) setErrors(prev => ({ ...prev, poDocument: null }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePOToggle = (checked) => {
    setIsPO(checked);
    if (!checked) {
      setPoNumber('');
      setPoDate('');
      setPoDocument(null);
      setErrors(prev => ({ ...prev, poNumber: null, poDate: null, poDocument: null }));
    } else {
      setAdvance('');
      setPaymentProof(null);
      setErrors(prev => ({ ...prev, advance: null, paymentProof: null }));
    }
  };

  const handleDesignFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setDesignFile(reader.result);
        if (errors.designFile) setErrors(prev => ({ ...prev, designFile: null }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleItemDesignFileChange = (index, e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        updateItem(index, 'designFileUrl', reader.result);
        if (errors[`designFile_${index}`]) {
          setErrors(prev => ({ ...prev, [`designFile_${index}`]: null, designFile: null }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAdvanceChange = (val) => {
    setAdvance(val);
    if (Number(val) > totalAmount) {
      setErrors(prev => ({ ...prev, advance: 'You enter more then Final Amount' }));
    } else {
      setErrors(prev => ({ ...prev, advance: null }));
    }
  };

  const handleFormSubmit = () => {
    if (!validate()) { showFirstProblem(formRef); return; }

    const lineItems = items.map(it => ({
      _id: it._id,
      description: it.isCustom ? (it.customDesc?.trim() || it.desc) : it.desc,
      isCustom: Boolean(it.isCustom),
      customization: it.isCustom ? (it.customDesc || '').trim() : '',
      quantity: Number(it.qty),
      unitPrice: Number(it.cost),
      discount: Number(discount) || 0, // %, so the saved total is the one shown here
      gstRate: applyGst ? 18 : 0,
      deliveryDate: it.deliveryDate, // optional item level fallback
      designFileUrl: it.designFileUrl || designFile || null,
      productId: it.productId || null
    }));

    const { billingAddress, shippingAddress, shippingSameAsBilling } = customerAddresses(formData);
    const state = billingAddress.state || 'Telangana';

    onSubmit({
      ...formData,
      ...(!existingOrder && clientId && { prospect: clientId }),
      lineItems,
      deliveryDate: formData.deliveryDate,
      orderDate: formData.orderDate || dayValue(new Date()),
      designFileUrl: items[0]?.designFileUrl || designFile || null,
      billingAddress,
      shippingAddress,
      shippingSameAsBilling,
      clientSnapshot: {
        name: formData.name,
        phone: formData.phone,
        company: formData.company,
        contactPerson: formData.name,
        email: (formData.email || '').trim(),
        alternateMobile: formData.alternateMobile || '',
        address: addressText(billingAddress),
        billingAddress,
        shippingAddress,
        gstin: realGst(formData.gstNumber) || 'Unregistered',
        panNumber: (formData.panNumber || '').trim(),
        birthDate: formData.birthDate || null,
        anniversaryDate: formData.anniversaryDate || null,
        state,
        placeOfSupply: state,
        pincode: billingAddress.pincode || ''
      },
      payment: {
        rawSubtotal,
        discount,
        discountAmount,
        taxableAmount,
        cgst,
        sgst,
        igst,
        totalAmount,
        advance: isPO ? 0 : Number(advance),
        paymentMethod: isPO ? null : paymentMethod,
        paymentProof: isPO ? null : paymentProof,
        requiresApproval: isPO ? false : advanceLow
      },
      initialPayment: isPO ? null : {
        amount: Number(advance),
        method: paymentMethod,
        proofUrl: paymentProof
      },
      isPO,
      poNumber: isPO ? poNumber : null,
      poDate: isPO ? poDate : null,
      poDocument: isPO ? poDocument : null
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 modal-backdrop">
      <div className="w-full max-w-4xl rounded-2xl border bg-card shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b shrink-0" style={{ background: 'linear-gradient(135deg, #393185, #2A2470)' }}>
          <div>
            <h2 className="text-white font-bold text-lg">{existingOrder ? '🧾 Edit Order Form' : '🧾 Create New Order'}</h2>
            {client && <p className="text-emerald-200 text-xs mt-0.5">{existingOrder ? `Editing order for ${client.company || client.name}` : (client.company || client.name) ? `Creating for ${client.company || client.name}` : ''}</p>}
          </div>
          <button onClick={onClose} className="text-emerald-200 hover:text-white"><X className="h-5 w-5" /></button>
        </div>

        <div ref={formRef} className="overflow-y-auto flex-1 p-5 space-y-6 bg-slate-50">
          <div className="bg-white p-5 rounded-xl border shadow-sm">
            <h3 className="font-bold text-slate-800 mb-4 border-b pb-2">1. Basic Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-800 mb-1 block">Executive Name</label>
                <input name="executiveName" value={formData.executiveName} readOnly className="h-9 w-full rounded border bg-slate-100 px-3 text-sm outline-none text-slate-600 cursor-not-allowed" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-800 mb-1 block">Order Date</label>
                <DateInput name="orderDate" value={formData.orderDate} onChange={handleChange} className="h-9 w-full rounded border border-slate-300 px-3 text-sm outline-none focus:border-green-500" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-800 mb-1 block">Master Delivery Date *</label>
                <DateInput name="deliveryDate" value={formData.deliveryDate} onChange={handleChange} className={`h-9 w-full rounded border ${errors.deliveryDate ? 'border-red-500 bg-red-50' : 'border-slate-300'} px-3 text-sm outline-none focus:border-green-500`} />
                {errors.deliveryDate && <p className="text-[10px] text-red-500 mt-0.5 font-bold">{errors.deliveryDate}</p>}
              </div>
              <div>
                <label className="text-xs font-bold text-slate-800 mb-1 block">
                  Order Type *
                </label>
                <select
                  name="orderType"
                  value={formData.orderType}
                  onChange={(e) => { setTypeByHand(true); handleChange(e); }}
                  className={`h-9 w-full rounded border ${errors.orderType ? 'border-red-500 bg-red-50' : 'border-slate-300'} px-3 text-sm outline-none focus:border-green-500`}
                >
                  <option value="">Select Type...</option>
                  {back || (existingOrder && returning.returning) ? (
                    <>
                      <optgroup label="Returning client (renewal prices)">
                        {RENEWAL_ORDER_TYPES.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
                      </optgroup>
                      <optgroup label="New client prices">
                        {BASE_ORDER_TYPES.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
                      </optgroup>
                    </>
                  ) : BASE_ORDER_TYPES.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
                  {formData.orderType && ![...BASE_ORDER_TYPES, ...RENEWAL_ORDER_TYPES].some(t => t.key === formData.orderType) && (
                    <option value={formData.orderType}>{clientTypes.find(c => c.key === formData.orderType)?.name || formData.orderType}</option>
                  )}
                </select>
                {(back || (existingOrder && returning.returning)) && (
                  <p className="text-[10px] text-emerald-700 mt-0.5 font-bold">
                    Returning client ({returning.count} earlier order{returning.count === 1 ? '' : 's'}): renewal prices apply.
                  </p>
                )}
                {errors.orderType && <p className="text-[10px] text-red-500 mt-0.5 font-bold">{errors.orderType}</p>}
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border shadow-sm">
            <h3 className="font-bold text-slate-800 mb-4 border-b pb-2">2. Client Details</h3>
            <ClientRiskNote risk={risk} needsYes={needsClientYes} />
            {filled.found && (filled.byPhone || picked.phone) === phone10 && (
              <p role="status" className={`mb-4 rounded-lg px-3 py-2 text-sm ${filled.limited ? 'bg-gold-50 text-gold-900' : 'bg-go-50 text-go-800'}`}>
                {filled.limited ? OTHERS_CLIENT : 'We already have this number, so the client’s earlier details are filled in. Check them and correct anything that changed.'}
              </p>
            )}
            <CustomerInformationForm
              data={formData}
              errors={errors}
              onChange={(field, value) => {
                if (typeof field === 'object') {
                  setFormData(prev => ({ ...prev, ...field }));
                } else {
                  setFormData(prev => ({ ...prev, [field]: value }));
                }
                if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));
              }}
            />
            {!existingOrder && (
              <label className="mt-4 flex min-h-[44px] items-center gap-3 text-sm text-slate-800">
                <input type="checkbox" checked={!!formData.whatsappOptIn} onChange={(e) => setFormData(prev => ({ ...prev, whatsappOptIn: e.target.checked }))} className="h-5 w-5 shrink-0" style={{ accentColor: '#393185' }} />
                Client agreed to get order updates on WhatsApp
              </label>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6 pt-4 border-t border-slate-100">
              <div>
                <label className="text-xs font-bold text-slate-800 mb-1 block">Birth Date (Optional)</label>
                <DateInput name="birthDate" value={formData.birthDate} onChange={handleChange} className="h-9 w-full rounded border border-slate-300 px-3 text-sm outline-none focus:border-green-500" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-800 mb-1 block">Anniversary Date (Opt)</label>
                <DateInput name="anniversaryDate" value={formData.anniversaryDate} onChange={handleChange} className="h-9 w-full rounded border border-slate-300 px-3 text-sm outline-none focus:border-green-500" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-800 mb-1 block">Design Status</label>
                <select name="designStatus" value={formData.designStatus} onChange={handleChange} className="h-9 w-full rounded border border-slate-300 px-3 text-sm outline-none focus:border-green-500">
                  <option value="Design Provided">Design Provided</option>
                  <option value="Need Design">Need Design</option>
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border shadow-sm">
            <div className="flex items-center justify-between mb-4 border-b pb-2">
              <h3 className="font-bold text-slate-800">3. Order Requirements</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveItemIndex(null);
                    setIsCatalogueOpen(true);
                  }}
                  className="text-xs font-bold text-white bg-indigo-600 px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition flex items-center gap-1 shadow"
                >
                  <ShoppingBag className="h-3.5 w-3.5" /> Catalogue
                </button>
                <button onClick={addItem} className="btn-icon-sm text-xs font-bold text-white bg-green-600 px-3 py-1.5 rounded-lg hover:bg-green-700 transition flex items-center gap-1"><Plus className="h-3.5 w-3.5" />Add Item</button>
              </div>
            </div>

            <div className="space-y-4">
              {items.map((item, i) => {
                const prod = availableProducts.find(p => p._id === item.productId);
                const moq = prod ? (prod.minimumOrderQuantity || 1) : 1;
                const lowest = lowestCost(item);
                return (
                  <div key={i} className="rounded-xl border border-slate-200 bg-slate-50 p-4 relative">
                    {items.length > 1 && (
                      <button onClick={() => removeItem(i)} className="absolute top-2 right-2 h-7 w-7 rounded bg-red-100 hover:bg-red-200 flex items-center justify-center shrink-0"><X className="h-3 w-3 text-red-600" /></button>
                    )}
                    {errors[`item_${i}`] && <p className="mb-2 text-xs font-bold text-red-600">{errors[`item_${i}`]}</p>}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                      <div className="col-span-1 sm:col-span-2">
                        <label className="text-[10px] font-bold uppercase text-slate-500 mb-1 block">Requirement</label>
                        <div className="flex gap-2">
                          <select value={item.productId} onChange={e => handleProductSelect(i, e.target.value)} className="h-9 w-full rounded border border-slate-300 bg-white px-3 text-sm outline-none">
                            <option value="">Select product...</option>
                            {availableProducts.map(p => <option key={p._id} value={p._id}>{p.productName || p.name}</option>)}
                            {item.productId && !prod && <option value={item.productId}>{item.desc}</option>}
                          </select>
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <input type="checkbox" id={`custom-${i}`} checked={item.isCustom} onChange={e => updateItem(i, 'isCustom', e.target.checked)} className="rounded cursor-pointer" />
                          <label htmlFor={`custom-${i}`} className="text-xs font-bold text-slate-700 cursor-pointer">Customization Required</label>
                        </div>
                        {item.isCustom && (
                          <div className="mt-2">
                            <input value={item.customDesc} onChange={e => updateItem(i, 'customDesc', e.target.value)} placeholder="Describe customization..." className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs outline-none" />
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="text-[10px] font-bold uppercase text-slate-500 mb-1 block">Quantity (MOQ: {moq})</label>
                        <input
                          type="number"
                          value={item.qty}
                          onChange={e => updateItem(i, 'qty', e.target.value === '' ? '' : +e.target.value)}
                          onBlur={() => settleItem(i, 'qty')}
                          className="h-9 w-full rounded border border-slate-300 bg-white px-3 text-sm outline-none"
                          min={moq}
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold uppercase text-slate-500 mb-1 block">Cost (₹)</label>
                        <div className="relative">
                          <input
                            type="number"
                            value={item.cost}
                            onChange={e => {
                              updateItem(i, 'cost', e.target.value);
                              if (errors[`item_${i}`]) setErrors(prev => ({ ...prev, [`item_${i}`]: null }));
                            }}
                            onBlur={() => settleItem(i, 'cost')}
                            aria-describedby={lowest > 0 ? `lowest-${i}` : undefined}
                            min={lowest}
                            step="any"
                            className={`h-9 w-full rounded border px-3 pr-8 text-sm outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${lowest > 0 && Number(item.cost) <= lowest ? 'bg-slate-50 border-slate-200' : 'bg-white border-slate-300'}`}
                            placeholder="Enter cost"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const currentCost = Number(item.cost) || 0;
                              updateItem(i, 'cost', currentCost + 1);
                            }}
                            title="Increase Cost"
                            className="absolute right-1 top-1 bottom-1 w-6 bg-slate-100 hover:bg-slate-200 rounded text-slate-600 flex items-center justify-center transition-colors border border-slate-200 shadow-sm"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m18 15-6-6-6 6"/></svg>
                          </button>
                        </div>
                        {lowest > 0 && <p id={`lowest-${i}`} className="mt-1 text-xs text-slate-500">Lowest ₹{lowest.toLocaleString('en-IN')}</p>}
                      </div>

                      <div>
                        <label className="text-[10px] font-bold uppercase text-slate-500 mb-1 block">Delivery Date</label>
                        <DateInput value={item.deliveryDate} onChange={e => updateItem(i, 'deliveryDate', e.target.value)} className="h-9 w-full rounded border border-slate-300 bg-white px-3 text-sm outline-none" />
                      </div>
                    </div>

                    {formData.designStatus === 'Design Provided' && (
                      <div className="mt-4 pt-3 border-t border-slate-200 col-span-full">
                        <label className="text-xs font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
                          <FileText className="h-3.5 w-3.5 text-indigo-600" />
                          Upload Design File for {item.desc || `Item #${i + 1}`} *
                        </label>
                        <div className={`border-2 border-dashed rounded-xl p-3 flex flex-col items-center justify-center bg-white relative min-h-[100px] transition-colors ${errors[`designFile_${i}`] ? 'border-red-500 bg-red-50' : 'border-slate-300 hover:border-indigo-400'}`}>
                          {item.designFileUrl ? (
                            <div className="text-center w-full flex flex-col sm:flex-row items-center justify-between gap-2 px-3 py-2 bg-slate-50 rounded-lg border border-slate-200">
                              <div className="flex items-center gap-2.5 overflow-hidden">
                                {item.designFileUrl.startsWith('data:image/') ? (
                                  <img src={item.designFileUrl} alt="Design Preview" className="w-12 h-12 object-contain rounded border bg-white shrink-0" />
                                ) : (
                                  <div className="w-12 h-12 flex items-center justify-center bg-indigo-50 rounded shrink-0 border border-indigo-100">
                                    <FileText className="h-6 w-6 text-indigo-600" />
                                  </div>
                                )}
                                <span className="text-xs font-bold text-slate-700 truncate max-w-[180px] sm:max-w-[260px]">Design File Attached</span>
                              </div>
                              <button type="button" onClick={() => updateItem(i, 'designFileUrl', null)} className="text-xs text-red-600 font-bold hover:underline px-2 py-1 rounded hover:bg-red-50 transition">Remove File</button>
                            </div>
                          ) : (
                            <label className="cursor-pointer flex flex-col items-center justify-center w-full h-full py-3">
                              <Upload className={`h-6 w-6 mb-1 ${errors[`designFile_${i}`] ? 'text-red-300' : 'text-slate-400'}`} />
                              <span className={`text-[11px] font-bold ${errors[`designFile_${i}`] ? 'text-red-500' : 'text-slate-600'}`}>Click to upload design file for {item.desc || `Item #${i + 1}`}</span>
                              <input type="file" onChange={(e) => handleItemDesignFileChange(i, e)} className="hidden" />
                            </label>
                          )}
                        </div>
                        {errors[`designFile_${i}`] && <p className="text-[10px] text-red-500 mt-1 font-bold">{errors[`designFile_${i}`]}</p>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-6 border-t pt-4 space-y-3">
              <div className="flex justify-between items-center text-sm font-semibold text-slate-600">
                <span>Subtotal (Items):</span>
                <span>₹{rawSubtotal.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between items-center gap-4">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-700">Discount Percentage (%):</label>
                  <input type="number" value={discount} onChange={e => setDiscount(Math.min(100, Math.max(0, +e.target.value)))} className="h-8 w-20 rounded border border-slate-300 px-2 text-sm outline-none focus:border-green-500" />
                </div>
                <span className="text-sm font-medium text-red-600">- ₹{discountAmount.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex items-center gap-3 bg-slate-50 p-2 rounded border border-dashed border-slate-200">
                <input type="checkbox" id="gst-check" checked={applyGst} onChange={e => setApplyGst(e.target.checked)} className="h-4 w-4 cursor-pointer" />
                <label htmlFor="gst-check" className="text-sm font-bold text-slate-800 cursor-pointer">Apply GST (18%)</label>
              </div>

              {applyGst && (
                <div className="bg-blue-50/50 p-3 rounded-lg border border-blue-100 space-y-2">
                  {!isInterState ? (
                    <>
                      <div className="flex justify-between text-xs font-medium text-blue-800">
                        <span>CGST (9%):</span>
                        <span>₹{cgst.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between text-xs font-medium text-blue-800">
                        <span>SGST (9%):</span>
                        <span>₹{sgst.toLocaleString('en-IN')}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between text-xs font-medium text-blue-800">
                      <span>IGST (18%):</span>
                      <span>₹{igst.toLocaleString('en-IN')}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-4 rounded-xl border bg-green-50 p-4 flex justify-between items-center shadow-sm">
                <span className="text-sm font-bold text-slate-700">Final Total Amount</span>
                <span className="font-black text-2xl text-green-700">₹{totalAmount.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>
          <div className="bg-white p-5 rounded-xl border shadow-sm mb-6">
            <h3 className="font-bold text-slate-800 mb-4 border-b pb-2">Order Processing</h3>
            <label className="flex items-center gap-2 cursor-pointer w-max">
              <input type="checkbox" checked={isPO} onChange={(e) => handlePOToggle(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-green-600 focus:ring-green-500 cursor-pointer" />
              <span className="text-sm font-semibold text-slate-800">Purchase Order (PO)</span>
            </label>
          </div>

          <div className="bg-white p-5 rounded-xl border shadow-sm">
            {isPO ? (
              <>
                <h3 className="font-bold text-slate-800 mb-4 border-b pb-2">4. Purchase Order Details</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <div>
                      <label className="text-xs font-bold text-slate-800 mb-1 block">PO Number *</label>
                      <input type="text" value={poNumber} onChange={e => { setPoNumber(e.target.value); if(errors.poNumber) setErrors(prev => ({...prev, poNumber: null})) }} className={`h-10 w-full rounded-lg border bg-slate-50 px-3 text-sm outline-none transition-colors ${errors.poNumber ? 'border-red-500 bg-red-50' : 'border-slate-300 focus:border-green-500'}`} placeholder="Enter PO Number" />
                      {errors.poNumber && <p className="text-[10px] text-red-500 mt-0.5 font-bold">{errors.poNumber}</p>}
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-800 mb-1 block">PO Date *</label>
                      <DateInput value={poDate} onChange={e => { setPoDate(e.target.value); if(errors.poDate) setErrors(prev => ({...prev, poDate: null})) }} className={`h-10 w-full rounded-lg border bg-slate-50 px-3 text-sm outline-none transition-colors ${errors.poDate ? 'border-red-500 bg-red-50' : 'border-slate-300 focus:border-green-500'}`} />
                      {errors.poDate && <p className="text-[10px] text-red-500 mt-0.5 font-bold">{errors.poDate}</p>}
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-800 mb-2 block text-center">PO Document Upload *</label>
                    <div className={`border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center bg-slate-50 relative min-h-[120px] transition-colors ${errors.poDocument ? 'border-red-500 bg-red-50' : 'border-slate-300'}`}>
                      {poDocument ? (
                        <div className="w-full h-full relative">
                          <img src={poDocument} alt="PO Doc" className="w-full h-32 object-contain rounded-lg" />
                          <button onClick={() => setPoDocument(null)} className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1"><X className="h-3 w-3" /></button>
                        </div>
                      ) : (
                        <>
                          <Image className={`h-8 w-8 mb-2 ${errors.poDocument ? 'text-red-300' : 'text-slate-300'}`} />
                          <input type="file" accept="image/*,application/pdf" onChange={handlePoDocumentChange} className="absolute inset-0 opacity-0 cursor-pointer" />
                          <span className={`text-[10px] font-bold ${errors.poDocument ? 'text-red-500' : 'text-slate-500'}`}>Click to upload PO Document</span>
                        </>
                      )}
                    </div>
                    {errors.poDocument && <p className="text-[10px] text-red-500 mt-1 font-bold text-center">{errors.poDocument}</p>}
                  </div>
                </div>
              </>
            ) : existingOrder ? (
              <>
                <h3 className="font-bold text-slate-800 mb-4 border-b pb-2">4. Payments</h3>
                {recordedPayments.length ? (
                  <ul className="space-y-2 text-sm text-slate-800">
                    {recordedPayments.map((p, i) => (
                      <li key={p._id || i} className="flex justify-between gap-3">
                        <span>{p.method} ({p.status === 'Verified' ? 'verified' : 'waiting for accounts'})</span>
                        <span className="font-semibold">₹{Number(p.amount || 0).toLocaleString('en-IN')}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-slate-600">No payment recorded yet.</p>}
                <p className="mt-3 text-xs text-slate-600">To add another payment, use the payment button on the order.</p>
              </>
            ) : (
              <>
                <h3 className="font-bold text-slate-800 mb-4 border-b pb-2">4. Advanced Payment & Proof</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <div>
                      <label className="text-xs font-bold text-slate-800 mb-1 block">Advance Payment Received (₹) *</label>
                      <input type="number" value={advance} onChange={e => handleAdvanceChange(e.target.value)} placeholder={`Min 50% (₹${(totalAmount * 0.5).toLocaleString('en-IN')})`} className={`h-10 w-full rounded-lg border bg-slate-50 px-3 text-sm outline-none transition-colors ${errors.advance ? 'border-red-500 bg-red-50' : advanceLow ? 'border-red-400 focus:border-red-500' : 'border-slate-300 focus:border-green-500'}`} />
                      {errors.advance && <p className="text-[10px] text-red-500 mt-0.5 font-bold">{errors.advance}</p>}
                      {advanceLow && !errors.advance && (
                        <div className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                          <span className="font-medium">Advance is below 50% ({advancePct.toFixed(0)}%). Manager approval required.</span>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-800 mb-1 block">Payment Method</label>
                      <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-green-500 bg-slate-50">
                        <option value="Cash">Cash</option>
                        <option value="PhonePe">PhonePe / UPI</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-800 mb-2 block text-center">Payment Proof (Screenshot/Receipt) *</label>
                    <div className={`border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center bg-slate-50 relative min-h-[120px] transition-colors ${errors.paymentProof ? 'border-red-500 bg-red-50' : 'border-slate-300'}`}>
                      {paymentProof ? (
                        <div className="w-full h-full relative">
                          <img src={paymentProof} alt="Proof" className="w-full h-32 object-contain rounded-lg" />
                          <button onClick={() => setPaymentProof(null)} className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1"><X className="h-3 w-3" /></button>
                        </div>
                      ) : (
                        <>
                          <Image className={`h-8 w-8 mb-2 ${errors.paymentProof ? 'text-red-300' : 'text-slate-300'}`} />
                          <input type="file" accept="image/*" onChange={handleFileChange} className="absolute inset-0 opacity-0 cursor-pointer" />
                          <span className={`text-[10px] font-bold ${errors.paymentProof ? 'text-red-500' : 'text-slate-500'}`}>Click to upload image</span>
                        </>
                      )}
                    </div>
                    {errors.paymentProof && <p className="text-[10px] text-red-500 mt-1 font-bold text-center">{errors.paymentProof}</p>}
                    <p className="mt-3 text-[10px] text-muted-foreground text-center italic">Remaining balance: ₹{(totalAmount - Number(advance || 0)).toLocaleString('en-IN')}.</p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="px-5 bg-white"><FormProblems errors={errors} /></div>
        {needsClientYes && <p className="border-t border-stop-200 bg-stop-50 px-5 py-2 text-xs font-semibold text-stop-800">This client has old dues. The order waits until it is approved.</p>}
        <div className="p-5 border-t shrink-0 flex gap-4 bg-white">
          <button onClick={onClose} className="h-11 px-8 rounded-xl border-2 border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50 transition-colors">Cancel</button>
          <button
            onClick={handleFormSubmit}
            className="flex-1 h-11 rounded-xl text-white font-bold text-sm transition-all hover:opacity-90 flex items-center justify-center gap-2 shadow-sm"
            style={{ background: needsClientYes || advanceLow ? '#C42F2F' : '#18794D' }}
          >
            {needsClientYes ? 'Send for approval' : advanceLow ? '⚠ Request Manager Approval' : (existingOrder ? '✅ Update Order' : '✅ Submit & Create Order')}
          </button>
        </div>
      </div>

      <ProductCatalogueModal
        isOpen={isCatalogueOpen}
        onClose={() => setIsCatalogueOpen(false)}
        mode="single"
        onSelectProduct={handleSelectFromCatalogue}
      />
    </div>
  );
};

// ─── Phone Search Modal ───────────────────────────────────────────────────────
export const PhoneSearchModal = ({ onClose, onSearch }) => {
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [error, setError] = useState('');

  const handleFormSubmit = (e) => {
    e.preventDefault();
    setError('');

    if (!phone) {
      setError('10-Digit Mobile Number is required');
      return;
    }
    if (phone.length !== 10) {
      setError('Mobile Number must be exactly 10 digits');
      return;
    }
    if (!company.trim()) {
      setError('Business Name is required');
      return;
    }

    onSearch({ phone, company: (company || '').trim() }); // kept as typed: it becomes the business name on the form
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 modal-backdrop">
      <div className="w-full max-w-md rounded-xl border bg-white shadow-2xl overflow-hidden p-8 relative">
        <button onClick={onClose} className="absolute top-4 right-4 text-muted-foreground hover:text-slate-900">
          <X className="h-5 w-5" />
        </button>
        <h2 className="text-2xl font-bold text-center mb-6 text-slate-900">Search Prospect</h2>
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-lg">
            {error}
          </div>
        )}
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div>
            <label className="text-sm font-bold text-slate-800 mb-2 block">10-Digit Mobile Number:</label>
            <input
              value={phone}
              onChange={e => {
                setError('');
                setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
              }}
              placeholder="Enter mobile number"
              className="h-10 w-full rounded border border-slate-300 bg-background px-3 text-sm outline-none focus:border-[#003366]"
            />
          </div>
          <div>
            <label className="text-sm font-bold text-slate-800 mb-2 block">Business Name:</label>
            <input
              value={company}
              onChange={e => {
                setError('');
                setCompany(e.target.value);
              }}
              placeholder="Enter business name"
              className="h-10 w-full rounded border border-slate-300 bg-background px-3 text-sm outline-none focus:border-[#003366]"
            />
          </div>
          <button
            type="submit"
            className="w-full h-10 rounded text-white font-semibold text-sm transition-colors hover:opacity-90"
            style={{ background: '#003366' }}
          >
            Search
          </button>
        </form>
      </div>
    </div>
  );
};

// ─── Prospect Details Modal ───────────────────────────────────────────────────
export const ProspectDetailsModal = ({ prospect, onBack, onCreateNew, onClose }) => {
  const navigate = useNavigate(); // was missing: "Back to Dashboard" threw ReferenceError
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 modal-backdrop">
      <div className="w-full max-w-2xl rounded-xl border bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col p-8 relative">
        <button onClick={onClose || onBack} className="absolute top-4 right-4 text-muted-foreground hover:text-slate-900">
          <X className="h-5 w-5" />
        </button>
        <h2 className="text-2xl font-bold text-center mb-6 text-slate-900">Prospect Details</h2>
        <div className="overflow-y-auto flex-1 space-y-4 pr-2">
          {[
            { label: 'Prospect ID', value: prospect._id || prospect.id || 'N/A' },
            { label: 'Executive Name', value: (typeof prospect.assignedTo === 'object' ? prospect.assignedTo?.name : null) || prospect.executiveName || 'Not Assigned' },
            { label: 'Business Name', value: prospect.company },
            { label: 'Contact Person', value: prospect.name },
            { label: 'Phone Number', value: prospect.phone },
            { label: 'Address', value: customerAddress(prospect) },
            { label: 'Prospect Type', value: prospect.priority },
            { label: 'Client Type', value: prospect.clientType },
            { label: 'Lead From', value: prospect.source },
            { label: 'Follow-up Date', value: prospect.nextFollowUpDate ? new Date(prospect.nextFollowUpDate).toLocaleDateString() : 'N/A' },
            { label: 'Services Needed', value: prospect.requirement?.service },
            { label: 'Additional Notes', value: prospect.requirement?.notes }
          ].map((field, i) => (
            <div key={i}>
              <label className="text-xs font-bold text-slate-800 mb-1 block">{field.label}</label>
              <div className="w-full rounded bg-slate-100 px-3 py-2 text-sm text-slate-700 min-h-[36px]">
                {field.value}
              </div>
            </div>
          ))}
        </div>
        <div className="pt-6 flex justify-center gap-4 shrink-0">
          <button onClick={() => {
              if (onBack) onBack();
              navigate('/');
            }}  className="h-10 px-6 rounded text-white font-semibold text-sm transition-colors hover:bg-green-600" style={{ background: '#18794D' }}>
            Back to Dashboard
          </button>
          <button onClick={onCreateNew} className="h-10 px-6 rounded text-white font-semibold text-sm transition-colors hover:bg-blue-600" style={{ background: '#3F45A8' }}>
            Create New Prospect
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Create/Edit Prospect Modal ────────────────────────────────────────────────
export const CreateProspectModal = ({ phone, company, executiveName, onBack, onSubmit, onClose, initialData = null }) => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    executiveName: (typeof initialData?.assignedTo === 'object' ? initialData?.assignedTo?.name : null) || initialData?.executiveName || executiveName || '',
    ...customerFormValues(initialData || { phone, company }),
    source: initialData?.source || '',
    priority: initialData?.priority || '',
    nextFollowUpDate: dayValue(initialData?.nextFollowUpDate),
    notes: initialData?.requirement?.notes || (typeof initialData?.requirement === 'string' ? initialData.requirement : ''),
    clientType: initialData?.clientType || 'Retail',
    budget: initialData?.requirement?.budget || '',
  });

  const [predefinedProducts, setPredefinedProducts] = useState([]);
  const [clientTypes, setClientTypes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState(() => servicesOf(initialData?.requirement));
  const [customProduct, setCustomProduct] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isCatalogueOpen, setIsCatalogueOpen] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    const loadMasterData = async () => {
      try {
        const [pRes, ctRes] = await Promise.all([
          productApi.list(user?.token),
          productApi.getClientTypes(user?.token).catch(() => ({ data: [] }))
        ]);
        if (pRes.success) setPredefinedProducts(pRes.data);
        if (ctRes.data) setClientTypes(ctRes.data);
      } catch (err) { console.error(err); }
    };
    loadMasterData();
  }, [user]);

  const removeProduct = (prod) => {
    setProducts(products.filter(p => p !== prod));
  };

  const addCustomProduct = (e, val) => {
    e?.preventDefault();
    const toAdd = val || customProduct.trim();
    if (toAdd && !products.includes(toAdd)) {
      setProducts([...products, toAdd]);
    }
    setCustomProduct('');
    setShowSuggestions(false);
  };

  const filteredProducts = predefinedProducts
    .filter(p => p.status === 'Active') // Show only admin-added 'Active' products
    .filter(p => {
      const name = p.productName || p.name;
      if (!name || products.includes(name)) return false;
      if (!customProduct.trim()) return true;
      return name.toLowerCase().includes(customProduct.toLowerCase());
    })
    .slice(0, 10);

  const [errors, setErrors] = useState({});
  const formRef = useRef(null);

  const validate = (list) => {
    const newErrors = {};
    Object.assign(newErrors, customerErrors(formData));
    if (!formData.source) newErrors.source = 'Required';
    if (!formData.priority) newErrors.priority = 'Required';
    if (!formData.nextFollowUpDate) newErrors.nextFollowUpDate = 'Required';
    if (list.length === 0) newErrors.products = 'Add at least one product';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    let finalValue = value;

    if (name === 'phone') {
      finalValue = value.replace(/\D/g, '').slice(0, 10);
    }

    setFormData(prev => ({ ...prev, [name]: finalValue }));
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: null }));
  };

  const handleFormSubmit = () => {
    // A product typed without pressing Add counts too.
    const typed = customProduct.trim();
    const list = typed && !products.includes(typed) ? [...products, typed] : products;
    if (typed) { setProducts(list); setCustomProduct(''); }
    if (!validate(list)) { showFirstProblem(formRef); return; }
    const finalPayload = { ...formData, products: list };
    if (initialData?._id || initialData?.id) {
      finalPayload.id = initialData._id || initialData.id;
    }
    onSubmit(finalPayload);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 modal-backdrop">
      <div className="w-full max-w-2xl rounded-xl border bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col p-8 relative">
        <button onClick={onClose || onBack} className="absolute top-4 right-4 text-muted-foreground hover:text-slate-900">
          <X className="h-5 w-5" />
        </button>
        <h2 className="text-2xl font-bold text-center mb-6 text-slate-900">{initialData ? 'Edit Prospect' : 'Create New Prospect'}</h2>
        <div ref={formRef} className="overflow-y-auto flex-1 space-y-4 pr-2">
          <div><label className="text-xs font-bold text-slate-800 mb-1 block">Executive Name</label><input name="executiveName" value={formData.executiveName} readOnly className="h-9 w-full rounded border border-slate-300 px-3 text-sm outline-none bg-slate-50" /></div>
          <CustomerInformationForm
            data={formData}
            errors={errors}
            onChange={(field, value) => {
              if (typeof field === 'object') {
                setFormData(prev => ({ ...prev, ...field }));
              } else {
                setFormData(prev => ({ ...prev, [field]: value }));
              }
              if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));
            }}
          />
          <div><label className="text-xs font-bold text-slate-800 mb-1 block">Lead From *</label>
            <select name="source" value={formData.source} onChange={handleChange} className={`h-9 w-full rounded border ${errors.source ? 'border-red-500 bg-red-50' : 'border-slate-300'} px-3 text-sm outline-none focus:border-[#003366]`}>
              <option value="">Select Lead Source</option>
              <option>India mart</option><option>Just dial</option><option>TradeIndia</option><option>Sulekha</option><option>Google ads</option><option>Referral</option><option>Website</option><option>Meta (Facebook/Instagram)</option><option>Walk-in</option><option>Field visit</option><option>Other</option>
            </select>
            {errors.source && <p className="text-[10px] text-red-500 mt-0.5 font-bold">{errors.source}</p>}
          </div>
          <div><label className="text-xs font-bold text-slate-800 mb-1 block">Prospect Type *</label>
            <select name="priority" value={formData.priority} onChange={handleChange} className={`h-9 w-full rounded border ${errors.priority ? 'border-red-500 bg-red-50' : 'border-slate-300'} px-3 text-sm outline-none focus:border-[#003366]`}>
              <option value="">Select Type</option>
              <option>Hot</option><option>Warm</option><option>Cold</option><option>Expected in next month</option>
            </select>
            {errors.priority && <p className="text-[10px] text-red-500 mt-0.5 font-bold">{errors.priority}</p>}
          </div>
          <div><label className="text-xs font-bold text-slate-800 mb-1 block">Client Type (For Pricing) *</label>
            <select name="clientType" value={formData.clientType} onChange={handleChange} className="h-9 w-full rounded border border-slate-300 px-3 text-sm outline-none focus:border-[#003366]">
              {/* New clients are one of three types; renewal prices are picked on the order once they buy again. */}
              <option value="Retail">Retail</option>
              <option value="Agent">Agent / Channel partner</option>
              <option value="Corporate">Corporate</option>
              {formData.clientType && !['Retail', 'Agent', 'Corporate'].includes(formData.clientType) && (
                <option value={formData.clientType}>{formData.clientType}</option>
              )}
            </select>
          </div>
          <div><label className="text-xs font-bold text-slate-800 mb-1 block">Budget</label><input name="budget" value={formData.budget} onChange={handleChange} placeholder="e.g. 5000" className="h-9 w-full rounded border border-slate-300 px-3 text-sm outline-none focus:border-[#003366]" /></div>
          <div><label className="text-xs font-bold text-slate-800 mb-1 block">Follow-up Date *</label><DateInput name="nextFollowUpDate" value={formData.nextFollowUpDate} onChange={handleChange} className={`h-9 w-full rounded border ${errors.nextFollowUpDate ? 'border-red-500 bg-red-50' : 'border-slate-300'} px-3 text-sm outline-none focus:border-[#003366]`} />
            {errors.nextFollowUpDate && <p className="text-[10px] text-red-500 mt-0.5 font-bold">{errors.nextFollowUpDate}</p>}
          </div>

          <div>
            <label className="text-xs font-bold text-slate-800 mb-2 block">Products / Services Needed *</label>
            {products.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-3">
                {products.map(p => (
                  <button key={p} type="button" onClick={() => removeProduct(p)} className="px-3 py-1 rounded-full text-xs font-semibold border transition-colors bg-blue-600 text-white border-blue-600 shadow-sm flex items-center gap-1">
                    {p} <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            )}
            <div className="relative">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customProduct}
                  onChange={(e) => {
                    setCustomProduct(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                  onKeyDown={(e) => e.key === 'Enter' && addCustomProduct(e)}
                  placeholder="Type product name to search or add..."
                  className={`h-9 flex-1 rounded border ${errors.products ? 'border-red-500 bg-red-50' : 'border-slate-300'} px-3 text-sm outline-none focus:border-[#003366]`}
                />
                <button type="button" onClick={addCustomProduct} className="h-9 px-4 rounded bg-slate-800 text-white text-sm font-semibold hover:bg-slate-700 transition-colors">Add</button>
                <button type="button" onClick={() => setIsCatalogueOpen(true)} className="h-9 px-3 rounded bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-500 transition-colors flex items-center gap-1.5 shadow" title="Browse Product Catalogue">
                  <ShoppingBag className="h-4 w-4" /> Catalogue
                </button>
              </div>
              {errors.products && <p className="text-[10px] text-red-500 mt-1 font-bold">{errors.products}</p>}
              {showSuggestions && customProduct.trim() && (
                <div className="absolute top-full left-0 right-20 mt-1 bg-white border border-slate-200 rounded-md shadow-lg z-10 max-h-48 overflow-y-auto">
                  {filteredProducts.length > 0 ? filteredProducts.map(p => (
                    <div key={p._id} className="px-3 py-2 text-sm cursor-pointer hover:bg-blue-50 text-slate-700 font-medium" onMouseDown={(e) => { e.preventDefault(); addCustomProduct(e, p.productName || p.name); }}>
                      <div className="flex justify-between items-center">
                        <span>{p.productName || p.name}</span>
                        <span className="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded uppercase font-bold text-slate-500">₹{(p.pricingRules?.totalBasePrice || p.basePrice || 0).toLocaleString()}</span>
                      </div>
                    </div>
                  )) : <div className="px-3 py-2 text-sm text-muted-foreground italic">Press "Add" to create custom</div>}
                </div>
              )}
            </div>
          </div>
          <div><label className="text-xs font-bold text-slate-800 mb-1 block">Additional Requirement Notes</label><textarea name="notes" value={formData.notes} onChange={handleChange} className="w-full rounded border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#003366] min-h-[60px]" placeholder="Specific details..." /></div>
        </div>
        <FormProblems errors={errors} />
        <div className="pt-6 flex justify-between shrink-0">
          <button
            onClick={() => {
              if (onBack) onBack();
              navigate('/');
            }}
            className="h-10 px-6 rounded text-white font-semibold text-sm transition-colors hover:opacity-90"
            style={{ background: '#003366' }}
          >
            Back to Dashboard
          </button>
          <button
            onClick={() => handleFormSubmit()}
            className="h-10 px-6 rounded text-white font-semibold text-sm transition-colors hover:opacity-90"
            style={{ background: '#003366' }}
          >
            {initialData ? 'Update Prospect' : 'Submit Prospect'}
          </button>
        </div>

        <ProductCatalogueModal
          isOpen={isCatalogueOpen}
          onClose={() => setIsCatalogueOpen(false)}
          mode="multiple"
          title="Browse & Select Products"
          selectedIds={predefinedProducts.filter(ap => products.includes(ap.productName || ap.name)).map(ap => ap._id)}
          onSelectMultiple={(selectedProducts) => {
            const names = selectedProducts.map(p => p.productName || p.name);
            const merged = Array.from(new Set([...products, ...names]));
            setProducts(merged);
          }}
        />
      </div>
    </div>
  );
};

// ─── Quotation Modal ────────────────────────────────────────────────────────
export const QuotationModal = ({ prospect, onClose, onSubmit }) => {
  const { user } = useAuth();
  const [productList, setProductList] = useState([]);
  const [variants, setVariants] = useState({}); // { productId: [variants] }
  const [items, setItems] = useState([{ productId: '', variantId: '', name: '', qty: 1, unitPrice: 0, customPrice: false, systemPrice: 0 }]);
  const [isCatalogueOpen, setIsCatalogueOpen] = useState(false);
  const [activeItemIndex, setActiveItemIndex] = useState(null);
  const [taxEnabled, setTaxEnabled] = useState(true);
  const [discountType, setDiscountType] = useState('PERCENT'); // FLAT or PERCENT
  const [discountValue, setDiscountValue] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [clientGstNumber, setClientGstNumber] = useState(prospect?.gstin || prospect?.gstNumber || '');
  const [clientPanNumber, setClientPanNumber] = useState(prospect?.panNumber || '');
  const [clientCompany, setClientCompany] = useState(prospect?.company || prospect?.companyName || prospect?.name || '');
  const [clientContactPerson, setClientContactPerson] = useState(prospect?.contactPerson || prospect?.contactPersonName || (prospect?.company ? prospect?.name : '') || '');
  const [clientAddress, setClientAddress] = useState(prospect?.address || prospect?.location || prospect?.billingAddress || '');
  const [clientPhone, setClientPhone] = useState(prospect?.phone || prospect?.mobile || prospect?.mobileNumber || '');
  const [quoteDate, setQuoteDate] = useState(new Date().toISOString().split('T')[0]);

  const getProductPriceForClientType = (product, clientType) => {
    if (!product) return 0;
    if (product.clientTypePricing) {
      if (product.clientTypePricing[clientType] !== undefined) {
        return product.clientTypePricing[clientType];
      }
      const match = Object.keys(product.clientTypePricing).find(
        k => k.toLowerCase() === clientType?.toLowerCase()
      );
      if (match && product.clientTypePricing[match] !== undefined) {
        return product.clientTypePricing[match];
      }
    }
    return product.pricingRules?.sellingPrice || product.pricingRules?.totalBasePrice || product.basePrice || 0;
  };

  const handleSelectFromCatalogue = async (product) => {
    const clientType = prospect?.clientType || 'Retail';
    const price = getProductPriceForClientType(product, clientType);
    const name = product.productName || product.name;
    const moq = product.minimumOrderQuantity || 1;

    if (activeItemIndex !== null) {
      const newItems = [...items];
      newItems[activeItemIndex].productId = product._id;
      newItems[activeItemIndex].variantId = '';
      newItems[activeItemIndex].qty = Math.max(newItems[activeItemIndex].qty || 1, moq);
      newItems[activeItemIndex].unitPrice = price;
      newItems[activeItemIndex].systemPrice = price;
      newItems[activeItemIndex].customPrice = false;
      newItems[activeItemIndex].name = name;
      setItems(newItems);
      await fetchVariants(product._id);
    } else {
      const newItem = {
        productId: product._id,
        variantId: '',
        name: name,
        qty: moq,
        unitPrice: price,
        systemPrice: price,
        customPrice: false
      };
      let newItemsList;
      if (items.length === 1 && !items[0].productId) {
        newItemsList = [newItem];
      } else {
        newItemsList = [...items, newItem];
      }
      setItems(newItemsList);
      await fetchVariants(product._id);
    }
  };

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const res = await productApi.list(user.token);
        if (res.success) setProductList(res.data || []);
      } catch (err) { console.error(err); }
    };
    fetchProducts();
  }, [user.token]);

  const fetchVariants = async (productId) => {
    if (variants[productId]) return;
    try {
      const res = await fetch(`${API_BASE}/products/${productId}`, {
        headers: { 'Authorization': `Bearer ${user.token}` }
      }).then(async r => {
        const text = await r.text();
        return text ? JSON.parse(text) : {};
      });
      if (res.success) {
        setVariants(prev => ({ ...prev, [productId]: res.data.variants }));
      }
    } catch (err) { console.error(err); }
  };

  const updateItem = async (index, field, value) => {
    const newItems = [...items];
    if (field === 'productId') {
      newItems[index].productId = value;
      newItems[index].variantId = '';
      const prod = productList.find(p => p._id === value);
      if (prod) {
        const clientType = prospect?.clientType || 'Retail';
        const price = getProductPriceForClientType(prod, clientType);
        const moq = prod.minimumOrderQuantity || 1;
        newItems[index].unitPrice = price;
        newItems[index].systemPrice = price;
        newItems[index].customPrice = false;
        newItems[index].name = prod.productName || prod.name;
        newItems[index].qty = Math.max(newItems[index].qty || 1, moq);
      } else {
        newItems[index].unitPrice = 0;
        newItems[index].systemPrice = 0;
        newItems[index].customPrice = false;
        newItems[index].name = '';
      }
      await fetchVariants(value);
    } else if (field === 'variantId') {
      const v = variants[newItems[index].productId]?.find(v => v._id === value);
      if (v) {
        newItems[index].variantId = value;
        newItems[index].name = `${productList.find(p => p._id === newItems[index].productId)?.name} (${v.name})`;

        // Dynamic Price Fetch
        const clientType = prospect?.clientType || 'Retail';
        const priceRes = await fetch(`${API_BASE}/products/price-engine?variantId=${value}&clientType=${clientType}`, {
          headers: { 'Authorization': `Bearer ${user.token}` }
        }).then(async r => {
          const text = await r.text();
          return text ? JSON.parse(text) : {};
        });

        if (priceRes.success) {
          const systemPrice = priceRes.data.unitPrice;
          newItems[index].unitPrice = systemPrice;
          newItems[index].systemPrice = systemPrice;
          newItems[index].customPrice = false;
        }
      }
    } else if (field === 'unitPrice') {
      newItems[index].unitPrice = value;
      newItems[index].customPrice = value !== newItems[index].systemPrice;
    } else {
      newItems[index][field] = value;
    }
    setItems(newItems);
  };

  const addItem = () => setItems([...items, { productId: '', variantId: '', name: '', qty: 1, unitPrice: 0, customPrice: false, systemPrice: 0 }]);
  const removeItem = (index) => setItems(items.filter((_, i) => i !== index));

  const subtotal = items.reduce((sum, item) => sum + (item.qty * item.unitPrice), 0);
  const discountAmount = discountType === 'PERCENT' ? (subtotal * discountValue) / 100 : discountValue;
  const taxableAmount = subtotal - discountAmount;
  const gstAmount = taxEnabled ? (taxableAmount * 0.18) : 0;
  const total = taxableAmount + gstAmount;

  const handleSend = async () => {
    if (items.some(i => !i.productId)) return setError('Select products for all items');
    setLoading(true);
    try {
      const quoteData = {
        prospect: prospect._id || prospect.id,
        items: items.map(i => ({
          product: i.productId, name: i.name, quantity: i.qty,
          unitCost: i.unitPrice, totalCost: i.qty * i.unitPrice,
          isCustomPrice: i.customPrice, originalPrice: i.systemPrice
        })),
        subtotal, discount: { type: discountType, value: discountValue, amount: discountAmount },
        tax: { enabled: taxEnabled, rate: 18, cgst: gstAmount / 2, sgst: gstAmount / 2, amount: gstAmount },
        totalAmount: total, status: 'Sent'
      };

      const res = await quotationApi.create(quoteData, user.token);
      if (res.success) {
        const itemText = items.map(i => `• ${i.name} (x${i.qty}): ₹${(i.qty * i.unitPrice).toLocaleString()}`).join('\n');
        const text = `*QUOTATION: GMS ADS & MARKETING*\n\nHello *${prospect.name}* (${prospect.company}),\n\nFollowing is the estimate for your requirement:\n\n${itemText}\n\n--------------------------\n*Subtotal:* ₹${subtotal.toLocaleString()}\n*Discount:* ₹${discountAmount.toLocaleString()}\n*GST (18%):* ₹${gstAmount.toLocaleString()}\n*TOTAL:* ₹${Math.round(total).toLocaleString()}\n--------------------------\n\nRegards,\n*${user.name}*\nSales Executive`;

        window.open(`https://wa.me/${prospect.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`, '_blank');
        onSubmit(res.data);
        onClose();
      }
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300 modal-backdrop">
      <div className="bg-[#F7F8FB] w-full max-w-[95vw] lg:max-w-7xl h-[92vh] rounded-[3rem] shadow-[0_0_100px_rgba(0,0,0,0.2)] overflow-hidden flex flex-col animate-in zoom-in-95 duration-300">

        {/* Header */}
        <div className="bg-white border-b px-8 py-6 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-slate-900 flex items-center justify-center shadow-lg">
              <Quote className="h-6 w-6 text-blue-400" />
            </div>
            <div>
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">Professional Quotation Engine</h2>
              <p className="text-slate-500 text-xs font-bold uppercase tracking-widest mt-0.5">Enterprise Pricing Module • GMS CRM</p>
            </div>
          </div>
          <button onClick={onClose} className="h-12 w-12 rounded-2xl border border-slate-100 flex items-center justify-center text-slate-400 hover:bg-slate-50 hover:text-slate-900 transition-all">
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="flex-1 flex overflow-hidden">
          {/* Left: Input Configuration */}
          <div className="flex-1 overflow-y-auto p-10 space-y-10 border-r bg-white/50">

            {/* Client Context & Editable Snapshot */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-1">Editable Client Details & Date</label>
                <div className="bg-slate-50 border border-slate-200 rounded-[1.5rem] p-4 space-y-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Company Name</label>
                    <input
                      type="text"
                      value={clientCompany}
                      onChange={e => setClientCompany(e.target.value)}
                      placeholder="e.g. EBO MART PRIVATE LIMITED"
                      className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Contact Person Name</label>
                    <input
                      type="text"
                      value={clientContactPerson}
                      onChange={e => setClientContactPerson(e.target.value)}
                      placeholder="e.g. Rajesh Kumar"
                      className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Company Address</label>
                    <input
                      type="text"
                      value={clientAddress}
                      onChange={e => setClientAddress(e.target.value)}
                      placeholder="e.g. Ground, First Floor, 5-4-156, Secunderabad, Hyderabad, Telangana, 500003"
                      className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Mobile Number</label>
                    <input
                      type="text"
                      value={clientPhone}
                      onChange={e => setClientPhone(e.target.value)}
                      placeholder="e.g. 6300380539"
                      className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Quotation Date (Editable)</label>
                    <DateInput
                      value={quoteDate}
                      onChange={e => setQuoteDate(e.target.value)}
                      className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-1">Pricing Strategy</label>
                <div className="bg-blue-600 rounded-[1.5rem] p-5 text-white shadow-lg shadow-blue-200">
                  <p className="text-[10px] font-black uppercase tracking-widest opacity-60">Selected Category</p>
                  <p className="text-2xl font-black mt-1">{prospect?.clientType || 'Retail'}</p>
                  <p className="text-[11px] font-bold opacity-80 mt-2 flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" /> Price rules applied automatically
                  </p>
                </div>
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-4">
              <div className="flex justify-between items-center px-1">
                <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-900">Quotation Line Items</h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveItemIndex(null);
                      setIsCatalogueOpen(true);
                    }}
                    className="h-9 px-4 bg-indigo-600 text-white rounded-xl text-[11px] font-black flex items-center gap-2 hover:scale-105 active:scale-95 transition-all shadow"
                  >
                    <ShoppingBag className="h-4 w-4" /> Catalogue
                  </button>
                  <button onClick={addItem} className="btn-icon-sm h-9 px-4 bg-slate-900 text-white rounded-xl text-[11px] font-black flex items-center gap-2 hover:scale-105 active:scale-95 transition-all">
                    <Plus className="h-4 w-4" /> Add Item
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {items.map((item, i) => {
                  const prod = productList.find(p => p._id === item.productId);
                  const moq = prod ? (prod.minimumOrderQuantity || 1) : 1;
                  return (
                    <div key={i} className="flex flex-wrap md:flex-nowrap items-center gap-3 bg-white p-4 rounded-3xl border border-slate-200/80 shadow-sm transition-all hover:border-slate-300">
                      <div className="w-full md:w-48">
                        <label className="text-[9px] font-black uppercase tracking-wider text-slate-400 mb-2 block ml-1">Product</label>
                        <div className="flex gap-2">
                          <select
                            value={item.productId} onChange={(e) => updateItem(i, 'productId', e.target.value)}
                            className="w-full h-12 px-4 bg-slate-50 border-0 rounded-2xl text-xs font-black outline-none focus:ring-2 focus:ring-blue-500/20 transition-all"
                          >
                            <option value="">Select Product...</option>
                            {productList.map(p => <option key={p._id} value={p._id}>{p.productName || p.name}</option>)}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveItemIndex(i);
                              setIsCatalogueOpen(true);
                            }}
                            className="h-12 w-12 rounded-2xl bg-indigo-600 text-white transition-colors hover:bg-indigo-700 flex items-center justify-center shrink-0 shadow"
                            title="Select from Catalogue"
                          >
                            <ShoppingBag className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <div className="flex-1 min-w-[140px]">
                        <label className="text-[9px] font-black uppercase tracking-wider text-slate-400 mb-2 block ml-1">Variant / Size</label>
                        <select
                          value={item.variantId} onChange={(e) => updateItem(i, 'variantId', e.target.value)}
                          disabled={!item.productId}
                          className="w-full h-12 px-4 bg-slate-50 border-0 rounded-2xl text-xs font-black outline-none focus:ring-2 focus:ring-blue-500/20 transition-all disabled:opacity-50"
                        >
                          <option value="">Select Size...</option>
                          {variants[item.productId]?.map(v => <option key={v._id} value={v._id}>{v.name} ({v.unit})</option>)}
                        </select>
                      </div>
                      <div className="w-24">
                        <label className="text-[9px] font-black uppercase tracking-wider text-slate-400 mb-2 block ml-1">Qty (MOQ: {moq})</label>
                        <input
                          type="number" min={moq} value={item.qty}
                          onChange={(e) => updateItem(i, 'qty', e.target.value === '' ? '' : +e.target.value)}
                          onBlur={() => {
                            if (Number(item.qty) < moq) updateItem(i, 'qty', moq);
                          }}
                          className="w-full h-12 px-4 bg-slate-50 border-0 rounded-2xl text-xs font-black outline-none text-center"
                        />
                      </div>
                    <div className="w-40">
                      <label className="text-[9px] font-black uppercase tracking-wider text-slate-400 mb-2 block ml-1">Unit Price (₹)</label>
                      <div className="relative">
                        <input
                          type="number" value={item.unitPrice} onChange={(e) => updateItem(i, 'unitPrice', +e.target.value)}
                          className={`w-full h-12 px-4 bg-slate-50 border-0 rounded-2xl text-xs font-black outline-none transition-all ${item.customPrice ? 'text-amber-600 bg-amber-50' : 'text-slate-900'}`}
                        />
                        {item.customPrice && <AlertTriangle className="absolute right-4 top-1/2 -translate-y-1/2 h-4 w-4 text-amber-500" title="Manual Price Override" />}
                      </div>
                    </div>
                    {items.length > 1 && (
                      <button onClick={() => removeItem(i)} className="h-12 w-12 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center hover:bg-rose-100 transition-colors">
                        <Trash2 className="h-5 w-5" />
                      </button>
                    )}
                  </div>
                );
              })}
              </div>
            </div>

            {/* Tax & Discount Section */}
            <div className="bg-white rounded-[2.5rem] border border-slate-100 p-8 grid grid-cols-1 md:grid-cols-2 gap-10">
              <div className="space-y-4">
                <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Financial Adjustments</h4>
                <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600"><ShieldCheck className="h-5 w-5" /></div>
                    <div><p className="text-xs font-black">Apply GST (18%)</p><p className="text-[9px] font-bold text-slate-400">Standard for Advertisements</p></div>
                  </div>
                  <input type="checkbox" checked={taxEnabled} onChange={e => setTaxEnabled(e.target.checked)} className="h-5 w-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                </div>
                {taxEnabled && (
                  <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50/80 rounded-2xl border border-slate-100 animate-in slide-in-from-top-1 duration-150">
                    <div>
                      <label className="block text-[9px] font-black uppercase text-slate-400 mb-1">GST Number (GSTIN)</label>
                      <input
                        type="text"
                        value={clientGstNumber}
                        onChange={e => setClientGstNumber(e.target.value)}
                        placeholder="e.g. 36AAQFG7654Q1Z1"
                        className="w-full h-9 px-3 bg-white border border-slate-200 rounded-xl text-xs font-bold uppercase outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-black uppercase text-slate-400 mb-1">PAN Number</label>
                      <input
                        type="text"
                        value={clientPanNumber}
                        onChange={e => setClientPanNumber(e.target.value)}
                        placeholder="e.g. AAQFG7654Q"
                        className="w-full h-9 px-3 bg-white border border-slate-200 rounded-xl text-xs font-bold uppercase outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  <p className="text-[9px] font-black text-slate-400 ml-1">DISCOUNT VALUE</p>
                  <div className="flex gap-2">
                    <div className="flex bg-slate-100 p-1 rounded-xl">
                      {['PERCENT', 'FLAT'].map(t => (
                        <button key={t} onClick={() => setDiscountType(t)} className={`px-4 py-2 rounded-lg text-[10px] font-black transition-all ${discountType === t ? 'bg-white shadow-sm text-blue-600' : 'text-slate-400'}`}>{t === 'PERCENT' ? '%' : '₹'}</button>
                      ))}
                    </div>
                    <input type="number" value={discountValue} onChange={e => setDiscountValue(+e.target.value)} className="flex-1 h-12 px-4 bg-slate-50 border-0 rounded-xl text-xs font-black outline-none" placeholder="0" />
                  </div>
                </div>
              </div>
              <div className="bg-blue-50/30 p-6 rounded-3xl border border-blue-100/50 flex flex-col justify-center text-center space-y-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-blue-600">Dynamic Calculation Engine</p>
                <p className="text-xs text-slate-500 font-medium leading-relaxed italic">Prices are retrieved from the master product registry. Manual overrides are flagged for manager review in the final report.</p>
              </div>
            </div>
          </div>

          {/* Right: Live Preview */}
          <div className="w-[450px] bg-slate-100 overflow-y-auto p-8 border-l flex flex-col">
            <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 mb-6 text-center">Live Document Preview</h4>

            {/* Document Sheet */}
            <div className="bg-white shadow-2xl rounded-sm aspect-[1/1.414] w-full p-8 flex flex-col border border-slate-200 animate-in slide-in-from-bottom-4 duration-500">
              <div className="flex justify-between items-start mb-8">
                <div><h1 className="text-lg font-black text-slate-900 tracking-tighter">GMS ADS & MARKETING</h1><p className="text-[8px] font-bold text-slate-400 mt-1 uppercase tracking-widest">Advertising • Branding • Digital</p></div>
                <div className="text-right text-[8px] font-bold text-slate-500 uppercase"><p>Draft Quotation</p><p className="mt-1">{new Date().toLocaleDateString()}</p></div>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-8 border-y py-4 border-slate-100">
                <div><p className="text-[7px] font-black text-slate-400 uppercase tracking-widest">Client Details</p><p className="text-[10px] font-black text-slate-900 mt-1">{prospect?.name}</p><p className="text-[8px] font-bold text-slate-500">{prospect?.company}</p></div>
                <div className="text-right"><p className="text-[7px] font-black text-slate-400 uppercase tracking-widest">Contact</p><p className="text-[10px] font-black text-slate-900 mt-1">{prospect?.phone}</p></div>
              </div>

              <div className="flex-1">
                <table className="w-full text-[9px]">
                  <thead><tr className="border-b-2 border-slate-900"><th className="py-2 text-left">SERVICE</th><th className="py-2 text-center">QTY</th><th className="py-2 text-right">TOTAL</th></tr></thead>
                  <tbody className="divide-y divide-slate-50">
                    {items.map((it, idx) => (
                      <tr key={idx}><td className="py-2 font-black text-slate-700">{it.name || '---'}</td><td className="py-2 text-center text-slate-500">{it.qty}</td><td className="py-2 text-right font-bold text-slate-900">₹{(it.qty * it.unitPrice).toLocaleString()}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-8 pt-4 border-t-2 border-slate-100 space-y-2">
                <div className="flex justify-between text-[9px]"><span className="text-slate-400 font-bold uppercase">Subtotal</span><span className="font-black text-slate-900">₹{subtotal.toLocaleString()}</span></div>
                {discountAmount > 0 && <div className="flex justify-between text-[9px] text-rose-500"><span className="font-bold uppercase">Discount</span><span className="font-black">-₹{discountAmount.toLocaleString()}</span></div>}
                {taxEnabled && <div className="flex justify-between text-[9px] text-slate-500"><span className="font-bold uppercase">GST (18%)</span><span className="font-black">₹{gstAmount.toLocaleString()}</span></div>}
                <div className="flex justify-between items-center pt-4 border-t border-slate-900 mt-2">
                  <span className="text-xs font-black uppercase tracking-widest">Total Amount</span>
                  <span className="text-xl font-black text-blue-600">₹{Math.round(total).toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="mt-auto pt-6 space-y-3">
              {error && <p className="text-[10px] text-rose-500 font-black text-center animate-bounce">{error}</p>}
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setIsPreviewOpen(true)}
                  className="btn-icon-sm w-full h-14 bg-slate-900 text-white rounded-2xl font-black text-xs flex items-center justify-center gap-2 hover:bg-slate-800 transition-all shadow-md"
                >
                  <Eye className="h-4 w-4 text-blue-400" /> PREVIEW
                </button>
                <button
                  onClick={() => {
                    setIsPreviewOpen(true);
                    setTimeout(() => window.print(), 600);
                  }}
                  className="btn-icon-sm w-full h-14 bg-blue-600 text-white rounded-2xl font-black text-xs flex items-center justify-center gap-2 hover:bg-blue-700 transition-all shadow-md"
                >
                  <Printer className="h-4 w-4" /> DOWNLOAD
                </button>
              </div>
              <button
                onClick={handleSend} disabled={loading}
                className="btn-icon-sm w-full h-14 bg-emerald-500 text-white rounded-2xl font-black text-xs flex items-center justify-center gap-3 hover:bg-emerald-600 hover:scale-105 active:scale-95 transition-all shadow-xl shadow-emerald-200/50 disabled:opacity-50"
              >
                <MessageCircle className="h-5 w-5" /> {loading ? 'SENDING...' : 'SEND VIA WHATSAPP'}
              </button>
              <button onClick={onClose} className="w-full h-12 bg-white text-slate-400 rounded-2xl font-black text-[11px] hover:bg-slate-50 transition-all border border-slate-200">
                DISCARD & CANCEL
              </button>
            </div>
          </div>
        </div>
      </div>

      {isPreviewOpen && (
        <ViewQuotationModal
          quotation={{
            templateSnapshot: {},
            prospect: {
              ...(prospect || {}),
              company: clientCompany,
              companyName: clientCompany,
              contactPerson: clientContactPerson,
              contactPersonName: clientContactPerson,
              name: clientContactPerson || clientCompany,
              address: clientAddress,
              phone: clientPhone,
              gstin: clientGstNumber || prospect?.gstin || '',
              panNumber: clientPanNumber || prospect?.panNumber || ''
            },
            items: items.map(i => ({
              name: i.name || 'ITEM',
              description: i.name,
              quantity: Number(i.qty || 1),
              unitCost: Number(i.unitPrice || 0),
              taxAmount: taxEnabled ? (Number(i.qty || 1) * Number(i.unitPrice || 0) * 0.18) : 0,
              totalCost: Number(i.qty || 1) * Number(i.unitPrice || 0)
            })),
            subtotal: subtotal,
            discount: { amount: discountAmount, type: discountType, value: discountValue },
            tax: { enabled: taxEnabled, amount: gstAmount },
            totalAmount: total,
            quotationDate: quoteDate ? (quoteDate.includes('-') ? new Date(quoteDate).toLocaleDateString('en-GB') : quoteDate) : new Date().toLocaleDateString('en-GB')
          }}
          onClose={() => setIsPreviewOpen(false)}
          onSendWhatsApp={() => {
            setIsPreviewOpen(false);
            handleSend();
          }}
        />
      )}

      <ProductCatalogueModal
        isOpen={isCatalogueOpen}
        onClose={() => setIsCatalogueOpen(false)}
        mode="single"
        onSelectProduct={handleSelectFromCatalogue}
      />
    </div>
  );
};



// ─── Update Status Modal ────────────────────────────────────────────────────────
export const UpdateStatusModal = ({ prospect, newStatus, onClose, onSubmit }) => {
  const [formData, setFormData] = useState({
    status: newStatus || prospect?.status || 'In-progress',
    date: dayValue(prospect?.nextFollowUpDate),
    remark: prospect?.lastInteractionNote || '',
    reason: prospect?.cancelReason || '',
    orderId: ''
  });
  const [missing, setMissing] = useState('');
  const handleSubmit = () => {
    const need = formData.status === 'In-progress'
      ? (!formData.date ? 'Choose the next contact date.' : !formData.remark.trim() ? 'Write a short note.' : '')
      : formData.status === 'Canceled' ? (!formData.reason.trim() ? 'Write the reason.' : '')
      : !formData.orderId.trim() ? 'Enter the order number.' : '';
    setMissing(need);
    if (!need) onSubmit(formData);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 modal-backdrop">
      <div className="w-full max-w-md rounded-xl border bg-white shadow-2xl overflow-hidden flex flex-col relative animate-in fade-in zoom-in-95 duration-200">
        <div className="p-6">
          <button onClick={onClose} className="absolute top-4 right-4 text-muted-foreground hover:text-slate-900"><X className="h-5 w-5" /></button>
          <h2 className="text-xl font-bold mb-1 text-slate-900">{formData.status === 'In-progress' ? 'Schedule Next Follow-up' : formData.status === 'Canceled' ? 'Cancel Prospect' : 'Close Sale'}</h2>
          <div className="space-y-5 mt-4">
            {formData.status === 'In-progress' && (
              <>
                <div><label className="text-sm font-semibold text-slate-700 mb-1.5 block">Next Contact Date *</label><DateInput value={formData.date} onChange={(e) => setFormData({...formData, date: e.target.value})} className="h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-blue-600" /></div>
                <div><label className="text-sm font-semibold text-slate-700 mb-1.5 block">Interaction Note *</label><textarea value={formData.remark} onChange={(e) => setFormData({...formData, remark: e.target.value})} className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-600 min-h-[90px]" placeholder="Briefly describe the conversation..." /></div>
              </>
            )}
            {formData.status === 'Canceled' && (
              <div><label className="text-sm font-semibold text-slate-700 mb-1.5 block">Cancellation Reason *</label><textarea value={formData.reason} onChange={(e) => setFormData({...formData, reason: e.target.value})} className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm outline-none focus:border-red-600 min-h-[90px]" placeholder="e.g. Budget too low..." /></div>
            )}
            {['Sale Confirmed', 'Order Confirmed'].includes(formData.status) && (
              <div><label className="text-sm font-semibold text-slate-700 mb-1.5 block">Order ID Reference *</label><input type="text" value={formData.orderId} onChange={(e) => setFormData({...formData, orderId: e.target.value.toUpperCase()})} className="h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-emerald-600" placeholder="e.g. ORD-12345" /></div>
            )}
          </div>
        </div>
        {missing && <p role="alert" className="px-6 pb-4 text-sm font-semibold text-red-600">{missing}</p>}
        <div className="p-4 bg-slate-50 border-t flex justify-end gap-3"><button onClick={onClose} className="h-9 px-4 rounded text-slate-600 font-semibold text-sm border bg-white hover:bg-slate-50">Cancel</button><button onClick={handleSubmit} className="h-9 px-6 rounded text-white font-semibold text-sm transition-colors hover:opacity-90 bg-blue-600">Save Update</button></div>
      </div>
    </div>
  );
};

// Re-export exact PDF format modals
export { ViewQuotationModal, ViewInvoiceModal };

// ─── Order Details Modal ─────────────────────────────────────────────────────
export const OrderDetailsModal = ({ orderId, onClose, onPaymentUpload, onVerificationSuccess, onAssigned, hideVerification }) => {
  const { user } = useAuth();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showInvoicePreview, setShowInvoicePreview] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [deletingOrder, setDeletingOrder] = useState(null);
  const [correcting, setCorrecting] = useState(false);

  const fetchOrder = async () => {
    try {
      const res = await orderApi.get(orderId, user.token);
      if (res.success) setOrder(res.data);
    } catch (err) { console.error(err); } finally { setLoading(false); }
  };

  React.useEffect(() => {
    if (orderId) fetchOrder();
  }, [orderId, user.token]);

  if (loading) return <div className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop"><div className="bg-white p-8 rounded-2xl shadow-xl flex flex-col items-center gap-4"><div className="h-10 w-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /><p className="text-sm font-bold text-slate-600">Loading...</p></div></div>;
  if (!order) return null;

  const isVerifier = !hideVerification && (isTop(user) || ['SALES_MANAGER', 'SR_SALES_MANAGER', 'ACCOUNTS'].includes(user?.role));

  const hasPendingPayment = (order.paymentRecords || []).some(p => p.status === 'Pending');
  const prog = getOrderProgress(order);
  const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
  const company = order.clientSnapshot?.company;
  const contact = order.clientSnapshot?.name;
  const phone = order.clientSnapshot?.phone;
  const createdRaw = orderDay(order);
  const delivery = orderDelivery(order);
  const stageTone = { done: 'bg-go-400/20 text-go-100 ring-go-300/40', warn: 'bg-gold-400/20 text-gold-100 ring-gold-300/40', work: 'bg-white/10 text-white ring-white/25', due: 'bg-stop-400/25 text-stop-100 ring-stop-300/50', settled: 'bg-settle-400/30 text-settle-100 ring-settle-300/50' }[prog.tone];
  const itemStage = (label, raw, doneList) => {
    const v = raw && !/update pending|^pending$|^assigned$/i.test(raw) ? String(raw).replace(/_/g, ' ').replace(/^(Service|Production|Design) (?=Completed)/i, '') : 'Not started';
    const state = doneList.includes(raw) ? 'done' : v === 'Not started' ? 'todo' : 'work';
    return { label, v, state };
  };
  const handleVerify = async () => {
    if (!window.confirm(`Verify payments and confirm order ${order.orderNumber}?`)) return;
    try {
      const res = await orderApi.verify(order._id || order.id, user.token);
      if (res.success) {
        alert('Order verified.');
        const updated = await orderApi.get(order._id || order.id, user.token);
        if (updated.success) setOrder(updated.data);
        onVerificationSuccess?.();
        window.dispatchEvent(new Event('refreshSidebarStats'));
      }
    } catch (err) {
      alert(err.message || 'Verification failed');
    }
  };
  const handleGenerateInvoice = async () => {
    if (!window.confirm('Generate a formal statutory invoice for this order? This permanently allocates an invoice number.')) return;
    try {
      const { invoiceApi } = await import('../../../services/api');
      const res = await invoiceApi.generate(order._id || order.id, user.token);
      if (res.success) {
        alert(`Invoice ${res.data.invoiceNumber} generated.`);
        setShowInvoicePreview(true);
      }
    } catch (err) {
      alert(err.message || 'Failed to generate invoice');
    }
  };
  const canModify = canModifyOrder(order, user);
  const canEdit = canEditOrder(order, user);
  const canInvoice = ['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'ACCOUNTS'].includes(user?.role);
  const sectionTitle = 'text-sm font-bold text-paper-900';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:px-4 sm:py-6 modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Order ${order.orderNumber}`} className="w-full max-w-4xl rounded-t-3xl sm:rounded-2xl bg-paper-50 shadow-2xl overflow-hidden h-[94dvh] sm:h-auto sm:max-h-[90vh] flex flex-col animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
        {/* Header */}
        <header className="shrink-0 px-4 pt-3 pb-4 sm:px-6 sm:pt-5 text-white" style={{ background: 'linear-gradient(135deg, #393185, #2A2470)' }}>
          <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/30 sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${stageTone}`}>{prog.stageLabel}</span>
              {order.isPO && <span className="rounded-full bg-white/10 px-2 py-1 text-[11px] font-semibold ring-1 ring-inset ring-white/25">PO order</span>}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {canModify && (
                <>
                  {canEdit && <button type="button" onClick={() => setEditingOrder(order)} aria-label="Edit order" title="Edit order" className="flex h-9 w-9 items-center justify-center rounded-full text-ink-100 hover:bg-white/10"><Edit className="h-4 w-4" /></button>}
                  <button type="button" onClick={() => setDeletingOrder(order)} aria-label="Delete order" title="Delete order" className="flex h-9 w-9 items-center justify-center rounded-full text-stop-200 hover:bg-white/10"><Trash2 className="h-4 w-4" /></button>
                </>
              )}
              <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"><X className="h-5 w-5" /></button>
            </div>
          </div>
          <h2 className="mt-3 text-xl sm:text-2xl font-bold leading-tight break-words">{company || contact || 'Unknown client'}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-200">
            <span className="font-mono font-semibold text-white/90 break-all">{order.orderNumber}</span>
            {createdRaw && <span>Order date {new Date(createdRaw).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span>}
            {order.orderType && <span>{orderTypeName(order.orderType)}</span>}
          </div>
          <OrderPeople order={order} onAssigned={() => { fetchOrder(); onAssigned?.(); }} />
          {(contact || phone) && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-white/10 px-3 py-2 ring-1 ring-inset ring-white/15">
              <div className="min-w-0">
                {company && contact && <p className="truncate text-sm font-semibold">{contact}</p>}
                {phone && <p className="text-xs text-ink-200">{phone}</p>}
              </div>
              {phone && (
                <a href={`tel:${phone}`} onClick={dial} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-ink-800 hover:bg-ink-50">
                  <Phone className="h-3.5 w-3.5" /> Call
                </a>
              )}
            </div>
          )}
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-3 py-3 sm:p-6 space-y-3 sm:space-y-4">
          {prog.alerts.length > 0 && (
            <ul className="space-y-1.5">
              {prog.alerts.map((a) => (
                <li key={a} className="flex items-center gap-2 rounded-xl border border-gold-200 bg-gold-50 px-3 py-2 text-xs font-semibold text-gold-800">
                  <AlertTriangle className="h-4 w-4 shrink-0" /> {a}
                </li>
              ))}
            </ul>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-3 sm:gap-4">
            {/* Money */}
            <section className="lg:col-span-2 rounded-2xl border border-paper-200 bg-white p-4" aria-label="Payment">
              <h3 className={sectionTitle}>Payment</h3>
              <dl className="mt-3 grid grid-cols-3 gap-2">
                <div><dt className="text-[11px] text-paper-500">Order value</dt><dd className="text-base font-bold tabular-nums text-paper-900">{inr(prog.total)}</dd></div>
                <div><dt className="text-[11px] text-paper-500">Received</dt><dd className="text-base font-bold tabular-nums text-go-700">{inr(prog.paid)}</dd></div>
                <div className="text-right"><dt className="text-[11px] text-paper-500">To collect</dt><dd className={`text-base font-bold tabular-nums ${prog.due > 0 ? 'text-stop-600' : 'text-paper-400'}`}>{inr(prog.due)}</dd></div>
              </dl>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-paper-100" role="progressbar" aria-valuenow={prog.paidPct} aria-valuemin={0} aria-valuemax={100} aria-label="Payment collected">
                <div className="h-full rounded-full bg-go-500" style={{ width: `${prog.paidPct}%` }} />
              </div>
              <p className="mt-1.5 text-[11px] text-paper-500">{prog.paidPct}% collected{prog.settled > 0 && <span className="font-semibold text-settle-700">, {inr(prog.settled)} settled</span>}{hasPendingPayment ? ', more waiting for accounts to verify' : ''}</p>
              <dl className="mt-4 space-y-1.5 border-t border-paper-100 pt-3 text-xs">
                <div className="flex justify-between text-paper-600"><dt>Subtotal</dt><dd className="tabular-nums">{inr(order.subtotal)}</dd></div>
                <div className="flex justify-between text-paper-600"><dt>GST</dt><dd className="tabular-nums">{inr(order.totalGST)}</dd></div>
                <div className="flex justify-between pt-1 text-sm font-bold text-paper-900"><dt>Total</dt><dd className="tabular-nums">{inr(order.grandTotal)}</dd></div>
              </dl>
            </section>

            {/* Journey */}
            <section className="lg:col-span-3 rounded-2xl border border-paper-200 bg-white p-4" aria-label="Order progress">
              <div className="flex items-center justify-between gap-2">
                <h3 className={sectionTitle}>Progress</h3>
                {order.verificationStatus === 'Verified' && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-go-50 px-2 py-0.5 text-[11px] font-medium text-go-700">
                    <ShieldCheck className="h-3 w-3" /> Verified by {order.verifiedByName || 'manager'}
                  </span>
                )}
              </div>
              <ol className="mt-4 grid grid-cols-5 gap-1">
                {prog.steps.map((s) => (
                  <li key={s.key} className="flex flex-col items-center gap-1.5 text-center" aria-current={s.state === 'current' ? 'step' : undefined}>
                    <span className="relative flex w-full items-center">
                      <span className={`h-0.5 flex-1 ${s.first ? 'opacity-0' : s.state === 'todo' ? 'bg-paper-200' : 'bg-go-400'}`} />
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${s.state === 'done' ? 'bg-go-500 text-white' : s.state === 'current' ? 'bg-white ring-2 ring-ink-600' : 'bg-paper-100 ring-1 ring-paper-200'}`}>
                        {s.state === 'done' ? <CheckCircle className="h-4 w-4" /> : s.state === 'current' ? <span className="h-2 w-2 rounded-full bg-ink-600" /> : null}
                      </span>
                      <span className={`h-0.5 flex-1 ${s.last ? 'opacity-0' : s.state === 'done' ? 'bg-go-400' : 'bg-paper-200'}`} />
                    </span>
                    <span className={`text-[11px] leading-tight ${s.state === 'current' ? 'font-bold text-ink-700' : s.state === 'done' ? 'text-paper-700' : 'text-paper-400'}`}>{s.label}</span>
                  </li>
                ))}
              </ol>
              {delivery && (
                <div className={`mt-4 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${delivery.color}`}>
                  <Calendar className="h-4 w-4 shrink-0" />
                  Delivery {new Date(order.deliveryDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}: {delivery.label}
                </div>
              )}
            </section>
          </div>

          {/* Client */}
          {user?.role !== 'DESIGNER' && <section className="mt-4 rounded-2xl border border-paper-200 bg-white p-4" aria-label="Client details">
              <div className="flex items-center justify-between gap-3">
                <h3 className={sectionTitle}>Client details</h3>
                {canCorrectClient(order, user) && (
                  <button type="button" onClick={() => setCorrecting(true)} className="flex h-9 items-center gap-1.5 rounded-lg border border-ink-200 px-3 text-xs font-semibold text-ink-700 hover:bg-ink-50"><Edit className="h-3.5 w-3.5" /> Correct details</button>
                )}
              </div>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                {[['Billing address', customerAddress(order.clientSnapshot)], ['Delivery address', addressText(order.clientSnapshot?.shippingAddress)], ['GST number', realGst(order.clientSnapshot?.gstin)], ['Email', order.clientSnapshot?.email]].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs text-paper-600">{label}</dt>
                    <dd className="break-words font-medium text-paper-900">{value || 'Not given'}</dd>
                  </div>
                ))}
              </dl>
          </section>}

          {/* Items */}
          <section className="rounded-2xl border border-paper-200 bg-white" aria-label="Items">
            <div className="flex items-center justify-between px-4 pt-4">
              <h3 className={sectionTitle}>Items</h3>
              <span className="text-[11px] text-paper-500">{order.lineItems?.length || 0} {order.lineItems?.length === 1 ? 'item' : 'items'}</span>
            </div>
            <ul className="divide-y divide-paper-100">
              {(order.lineItems || []).map((item, i) => {
                const stages = [
                  itemStage('Design', item.designerWorkflow?.currentStatus || item.designerStatus, ['Completed', 'Client-Design Approved']),
                  itemStage('Printing', item.productionWorkflow?.status, ['Completed', 'Production Completed', 'Ready For Service']),
                  itemStage('Fitting', item.serviceWorkflow?.status || item.serviceStatus, ['Service Completed']),
                ];
                return (
                  <li key={item._id || i} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-paper-900">{item.description}</p>
                        <p className="mt-0.5 text-[11px] text-paper-500 tabular-nums">{item.quantity} × {inr(item.unitPrice)}</p>
                      </div>
                      <p className="shrink-0 text-sm font-bold tabular-nums text-paper-900">{inr(item.amount)}</p>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {stages.map((st) => (
                        <div key={st.label} className={`rounded-lg px-2 py-1.5 ${st.state === 'done' ? 'bg-go-50' : st.state === 'work' ? 'bg-ink-50' : 'bg-paper-50'}`}>
                          <p className="text-[10px] text-paper-500">{st.label}</p>
                          <p className={`truncate text-[11px] font-semibold ${st.state === 'done' ? 'text-go-700' : st.state === 'work' ? 'text-ink-700' : 'text-paper-400'}`} title={st.v}>{st.v}</p>
                        </div>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <ClientLinkCard orderId={order._id || order.id} token={user.token} />
          <PaymentLinkCard key={order.balanceDue} orderId={order._id || order.id} client={order.clientSnapshot} orderNumber={order.orderNumber} token={user.token}
            onPaid={() => orderApi.get(orderId, user.token).then((r) => { if (r?.data) setOrder(r.data); }, () => {})} />

          {/* Payments */}
          <section className="rounded-2xl border border-paper-200 bg-white" aria-label="Payments received">
            <div className="flex items-center justify-between px-4 pt-4">
              <h3 className={sectionTitle}>Payments</h3>
              <span className="text-[11px] text-paper-500">{order.paymentRecords?.length || 0} recorded</span>
            </div>
            {!order.paymentRecords?.length ? (
              <p className="px-4 py-4 text-sm text-paper-500">No payments recorded yet.</p>
            ) : (
              <ul className="divide-y divide-paper-100">
                {order.paymentRecords.map((pay, pIdx) => {
                  const tone = pay.status === 'Verified' ? 'bg-go-50 text-go-700' : pay.status === 'Rejected' ? 'bg-stop-50 text-stop-700' : 'bg-gold-50 text-gold-800';
                  const when = pay.receivedAt || pay.createdAt;
                  return (
                    <li key={pay._id || pIdx} className="flex items-start justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold tabular-nums text-paper-900">{inr(pay.amount)} <span className="font-medium text-paper-500">by {pay.method}</span></p>
                        <p className="mt-0.5 text-[11px] text-paper-500">
                          {when ? new Date(when).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : ''}
                          {pay.chequeNumber ? `, cheque ${pay.chequeNumber}` : ''}
                        </p>
                        {pay.notes && <p className="mt-0.5 text-[11px] text-ink-700">{pay.notes}</p>}
                        {pay.status === 'Rejected' && <p className="mt-0.5 text-[11px] text-stop-600">Rejected: {pay.rejectionNote || 'no reason given'}</p>}
                        {pay.status === 'Verified' && pay.verifiedAt && <p className="mt-0.5 text-[11px] text-paper-500">Verified {new Date(pay.verifiedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</p>}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{pay.status === 'Pending' ? 'Checking' : pay.status}</span>
                        {pay.proofUrl && <a href={getAbsoluteUrl(pay.proofUrl)} target="_blank" rel="noreferrer" className="text-[11px] font-semibold text-ink-700 underline-offset-2 hover:underline">Receipt</a>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <OrderTypeCard order={order} user={user} onChanged={() => { fetchOrder(); onAssigned?.(); }} />
          <SettlementCard order={order} user={user} due={prog.due} onChanged={() => { fetchOrder(); onAssigned?.(); }} />
        </div>

        {/* Actions */}
        <footer className="shrink-0 border-t border-paper-200 bg-white px-3 py-3 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {isVerifier && !prog.held && order.verificationStatus === 'Pending' && (
            <button type="button" onClick={handleVerify} className="mb-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-go-600 text-sm font-bold text-white hover:bg-go-700">
              <ShieldCheck className="h-4 w-4" /> Verify order
            </button>
          )}
          <div className="flex items-center gap-2">
            {onPaymentUpload && user?.role !== 'BRANCH_HEAD' && prog.due > 0 && (
              <button type="button" onClick={() => onPaymentUpload(order)} className="flex h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-ink-700 px-4 text-sm font-semibold text-white hover:bg-ink-800">
                <IndianRupee className="h-4 w-4" /> Add payment
              </button>
            )}
            <button type="button" onClick={() => setShowInvoicePreview(true)} className="flex h-11 flex-1 sm:flex-initial items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-paper-200 bg-white px-4 text-sm font-semibold text-paper-700 hover:bg-paper-50">
              <Printer className="h-4 w-4" /> Document
            </button>
            {canInvoice && (
              <button type="button" onClick={handleGenerateInvoice} className="flex h-11 flex-1 sm:flex-initial items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-ink-200 bg-ink-50 px-4 text-sm font-semibold text-ink-700 hover:bg-ink-100">
                <FileText className="h-4 w-4" /> Invoice
              </button>
            )}
            <button type="button" onClick={onClose} className="ml-auto hidden h-11 items-center rounded-xl px-5 text-sm font-semibold text-paper-600 hover:bg-paper-100 sm:flex">Close</button>
          </div>
        </footer>
      </div>
      {showInvoicePreview && order && (
        <ViewInvoiceModal order={order} onClose={() => setShowInvoicePreview(false)} />
      )}

      {editingOrder && (
        <EditOrderModal
          order={editingOrder}
          user={user}
          onClose={() => setEditingOrder(null)}
          onSuccess={() => {
            setEditingOrder(null);
            fetchOrder();
          }}
        />
      )}

      {correcting && <ClientDetailsModal order={order} user={user} onClose={() => setCorrecting(false)} onSaved={() => { setCorrecting(false); fetchOrder(); }} />}

      {deletingOrder && (
        <DeleteOrderModal
          order={deletingOrder}
          user={user}
          onClose={() => setDeletingOrder(null)}
          onSuccess={() => {
            setDeletingOrder(null);
            onClose(); // Close the details modal after deleting
          }}
        />
      )}
    </div>
  );
};

export const PaymentUploadModal = ({ order, onClose, onSubmit }) => {
  const [formData, setFormData] = useState({ amount: '', method: 'UPI', proofFile: null, proofUrl: '', reference: '', paymentType: 'Partial', notes: '' });
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [over, setOver] = useState(null); // the server's question when this is more than the order owes

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFormData({ ...formData, proofFile: file });
    if (file.type.startsWith('image/')) {
      setPreview(URL.createObjectURL(file));
    } else {
      setPreview('DOCUMENT');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.amount || (!formData.proofFile && !formData.proofUrl)) {
      return alert('Amount and Upload Proof file are required.');
    }
    setLoading(true);
    try {
      setOver(await onSubmit(over ? { ...formData, confirmExtra: true } : formData) || null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center px-4 py-6 modal-backdrop">
      <div className="w-full max-w-md max-h-[90vh] rounded-2xl border bg-white shadow-2xl overflow-hidden flex flex-col animate-in slide-in-from-bottom-4 duration-300">
        <div className="p-6 border-b bg-slate-50 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-xl font-black text-slate-900 tracking-tight">Record Payment</h2>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">Order: {order?.orderNumber}</p>
          </div>
          <button onClick={onClose} className="h-8 w-8 rounded-full hover:bg-slate-200 flex items-center justify-center">
            <X className="h-5 w-5 text-slate-500" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
          <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 mb-2">
            <div className="flex justify-between items-center text-[10px] font-black uppercase text-blue-400 mb-1">
              <span>Pending Payment</span>
              <span>Received Payment</span>
            </div>
            <div className="flex justify-between items-end">
              <span className="text-2xl font-black text-blue-700">₹{order?.balanceDue}</span>
              <span className="text-sm font-bold text-blue-900 opacity-60">₹{order?.totalPaid}</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="text-[10px] font-black uppercase text-slate-400 mb-1.5 block">Amount Collected (₹) *</label>
              <input type="number" required value={formData.amount} onChange={e => { setFormData({...formData, amount: e.target.value}); setOver(null); }} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold outline-none" />
            </div>
            <div>
              <label className="text-[10px] font-black uppercase text-slate-400 mb-1.5 block">Method *</label>
              <select value={formData.method} onChange={e => setFormData({...formData, method: e.target.value})} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold outline-none">
                <option value="UPI">UPI / PhonePe</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] font-black uppercase text-slate-400 mb-1.5 block">Type</label>
              <select value={formData.paymentType} onChange={e => setFormData({...formData, paymentType: e.target.value})} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold outline-none">
                <option value="Advance">Advance</option>
                <option value="Partial">Partial</option>
                <option value="Final">Final</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-[10px] font-black uppercase text-slate-400 mb-1.5 block">Upload Proof (Screenshot / Receipt / PDF) *</label>
            <div className={`border-2 border-dashed rounded-2xl p-4 transition-all relative ${formData.proofFile ? 'border-emerald-500 bg-emerald-50/40' : 'border-slate-300 bg-slate-50 hover:bg-slate-100 hover:border-slate-400'}`}>
              <input
                type="file"
                required={!formData.proofFile && !formData.proofUrl}
                accept="image/*,.pdf"
                onChange={handleFileChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
              />
              {formData.proofFile ? (
                <div className="flex flex-col items-center justify-center p-2 text-center relative z-20">
                  {preview && preview !== 'DOCUMENT' ? (
                    <img src={preview} alt="Proof preview" className="w-full h-32 object-contain rounded-xl shadow-sm mb-2 bg-white" />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mb-2 shadow-sm">
                      <FileText className="h-8 w-8" />
                    </div>
                  )}
                  <p className="text-xs font-bold text-slate-800 truncate max-w-[240px]">{formData.proofFile.name}</p>
                  <p className="text-[10px] font-semibold text-emerald-600 mt-0.5">{(formData.proofFile.size / 1024).toFixed(1)} KB · Ready to upload</p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFormData({ ...formData, proofFile: null });
                      setPreview(null);
                    }}
                    className="mt-2 text-[10px] font-bold text-red-600 hover:underline relative z-30"
                  >
                    Remove & pick another
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-4 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mb-2 shadow-sm transition-transform">
                    <Upload className="h-6 w-6" />
                  </div>
                  <p className="text-xs font-black text-slate-700">Click to upload or drag & drop</p>
                  <p className="text-[10px] font-bold text-slate-400 mt-0.5">Supports PNG, JPG, WEBP, or PDF (up to 10MB)</p>
                </div>
              )}
            </div>
          </div>
          </div>
          {over && (
            <div role="alert" className="flex shrink-0 items-start gap-2 border-t border-gold-200 bg-gold-50 px-6 py-3 text-sm text-gold-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{over} Correct the amount above, or record it if the client really paid this much.</p>
            </div>
          )}
          <div className="p-6 border-t flex gap-3 shrink-0 bg-slate-50">
            <button type="button" onClick={onClose} className="flex-1 h-12 rounded-xl border bg-white text-sm font-bold hover:bg-slate-100 transition-colors">Cancel</button>
            <button type="submit" disabled={loading} className="flex-[2] h-12 rounded-xl bg-slate-900 text-white font-bold text-sm hover:bg-slate-800 transition-colors">{loading ? 'Uploading & Submitting...' : over ? 'Yes, record the extra' : 'Submit Collection'}</button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ─── Assign Appointment Modal ────────────────────────────────────────────────
export const AssignAppointmentModal = ({ appointment, onClose, onAssigned }) => {
  const { user } = useAuth();
  const [employees, setEmployees] = useState([]);
  const [workloads, setWorkloads] = useState({});
  const [loading, setLoading] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [selectedId, setSelectedId] = useState('');

  React.useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [empRes, workRes] = await Promise.all([
          employeeApi.list({ status: 'ACTIVE' }, user.token),
          appointmentApi.workload(user.token).catch(() => ({ success: true, data: [] }))
        ]);

        const filtered = (empRes.employees || empRes.data || []).filter(e => ['FIELD_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'MD_CEO', 'ADMIN'].includes(e.role));
        setEmployees(filtered);

        if (workRes?.success && workRes.data) {
          const wlMap = {};
          workRes.data.forEach(w => { wlMap[w.execId] = w.stats; });
          setWorkloads(wlMap);
        }
      } catch (err) { console.error(err); } finally { setLoading(false); }
    };
    fetchData();
  }, [user.token]);

  const handleAssign = async () => {
    if (!selectedId) return alert('Please select a person');
    setAssigning(true);
    try {
      const res = await appointmentApi.assign(appointment._id, { assignedTo: selectedId }, user.token);
      if (res.success) { onAssigned?.(); onClose(); }
    } catch (err) { alert(err.message || 'Assignment failed'); } finally { setAssigning(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 modal-backdrop">
      <div className="w-full max-w-md rounded-2xl border bg-white shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="p-5 border-b bg-slate-900 text-white flex items-center justify-between"><div><h2 className="font-bold text-lg">Assign Personnel</h2><p className="text-slate-400 text-xs">{appointment.businessName}</p></div><button onClick={onClose}><X className="h-5 w-5 text-slate-400" /></button></div>
        <div className="p-6 space-y-6">
          <select value={selectedId} onChange={e => setSelectedId(e.target.value)} className="w-full h-12 rounded-xl border bg-white px-4 text-sm font-medium outline-none shadow-sm">
            <option value="">Select person...</option>
            {employees.map(e => {
              const roleName = e.role === 'MD_CEO' ? 'CEO' : e.role === 'FIELD_EXEC' ? 'Field Executive' : e.role === 'SALES_MANAGER' ? 'Sales Manager' : e.role === 'ADMIN' ? 'Admin' : e.role.replace('_', ' ');
              return <option key={e._id} value={e._id}>{e.name} ({roleName})</option>;
            })}
          </select>
          {selectedId && workloads[selectedId] && (
            <div className="bg-slate-50 border p-4 rounded-xl space-y-2">
              <h3 className="font-bold text-xs text-slate-500 uppercase">Current Workload</h3>
              <div className="grid grid-cols-2 gap-2 text-sm font-semibold">
                <div className="flex justify-between"><span>Today:</span> <span className="text-blue-600">{workloads[selectedId].today}</span></div>
                <div className="flex justify-between"><span>Pending:</span> <span className="text-orange-600">{workloads[selectedId].pending}</span></div>
                <div className="flex justify-between"><span>Follow-ups:</span> <span className="text-purple-600">{workloads[selectedId].followup}</span></div>
                <div className="flex justify-between"><span>Completed:</span> <span className="text-emerald-600">{workloads[selectedId].completed}</span></div>
              </div>
            </div>
          )}
          <div className="flex gap-3"><button onClick={onClose} className="h-12 flex-1 rounded-xl border text-sm font-bold">Cancel</button><button onClick={handleAssign} disabled={assigning || !selectedId} className="h-12 flex-1 rounded-xl bg-slate-900 text-white text-sm font-bold">{assigning ? 'Assigning...' : 'Confirm Assignment'}</button></div>
        </div>
      </div>
    </div>
  );
};

// ─── Update Appointment Remark Modal ──────────────────────────────────────────
export const UpdateAppointmentRemarkModal = ({ appointment, onClose, onSaved }) => {
  const { user } = useAuth();
  const [formData, setFormData] = useState({
    assigneeRemark: appointment.assigneeRemark || appointment.remark || '',
    status: appointment.status || 'IN_PROGRESS',
    nextFollowUpDate: (appointment.nextFollowUpDate && !isNaN(new Date(appointment.nextFollowUpDate).getTime())) ? new Date(appointment.nextFollowUpDate).toISOString().split('T')[0] : ''
  });
  const [loading, setLoading] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [gpsLocation, setGpsLocation] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const captureGps = () => {
    if (!navigator.geolocation) return alert('Geolocation is not supported by your browser.');
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsLoading(false);
      },
      (err) => {
        alert('Could not capture GPS: ' + err.message);
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
    );
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotos(prev => [...prev, reader.result]);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.assigneeRemark.trim()) return alert('Please enter an assignee remark');

    if ((formData.status === 'FOLLOWUP_REQUIRED' || formData.status === 'RESCHEDULED') && !formData.nextFollowUpDate) {
      return alert('Please select a next follow-up date');
    }

    setLoading(true);
    try {
      const payload = {
        assigneeRemark: formData.assigneeRemark,
        status: formData.status,
        nextFollowUpDate: formData.nextFollowUpDate,
        gpsLocation,
        photos
      };
      const res = await appointmentApi.updateRemark(
        appointment._id,
        payload,
        user.token
      );
      if (res.success) {
        onSaved?.();
        onClose();
      }
    } catch (err) {
      alert(err.message || 'Update failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 modal-backdrop">
      <div className="w-full max-w-md rounded-2xl border bg-white shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-5 border-b bg-emerald-600 text-white">
          <div>
            <h2 className="font-bold text-lg">Update Visit Outcome</h2>
            <p className="text-emerald-100 text-xs">Appt: {appointment.businessName}</p>
          </div>
          <button onClick={onClose}><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Assignee Remark / Notes</label>
            <textarea
              required
              rows={4}
              placeholder="Outcome of visit..."
              value={formData.assigneeRemark}
              onChange={e => setFormData({ ...formData, assigneeRemark: e.target.value })}
              className="w-full rounded-xl border bg-slate-50 p-4 text-sm outline-none focus:bg-white resize-none"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Update Status</label>
            <select
              value={formData.status}
              onChange={e => setFormData({ ...formData, status: e.target.value })}
              className="w-full h-12 rounded-xl border bg-white px-4 text-sm font-bold shadow-sm outline-none focus:border-emerald-500"
            >
              {user.role !== 'FIELD_EXEC' && <option value="PENDING">Pending</option>}
              {user.role !== 'FIELD_EXEC' && <option value="SCHEDULED">Scheduled</option>}
              {user.role !== 'FIELD_EXEC' && <option value="RESCHEDULED">Rescheduled</option>}
              {user.role !== 'FIELD_EXEC' && <option value="IN_PROGRESS">In Progress</option>}
              <option value="FOLLOWUP_REQUIRED">Follow-up Required</option>
              {user.role !== 'FIELD_EXEC' && <option value="CLIENT_NOT_AVAILABLE">Client Not Available</option>}
              <option value="CANCELLED">Cancelled</option>
              <option value="SALE_CONFIRMED">Sale Confirmed (Won)</option>
              {user.role !== 'FIELD_EXEC' && <option value="LOST">Lost / Rejected</option>}
            </select>
          </div>

          {(formData.status === 'FOLLOWUP_REQUIRED' || formData.status === 'RESCHEDULED') && (
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Next Follow-up Date *</label>
              <DateInput
                required
                min={new Date().toISOString().split('T')[0]}
                value={formData.nextFollowUpDate}
                onChange={e => setFormData({ ...formData, nextFollowUpDate: e.target.value })}
                className="w-full h-12 rounded-xl border bg-white px-4 text-sm font-medium shadow-sm outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {formData.status === 'CANCELLED' && (
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Cancellation Reason *</label>
              <p className="text-xs text-slate-400 -mt-1 mb-2">Please explain why this appointment is cancelled.</p>
            </div>
          )}

          {formData.status === 'SALE_CONFIRMED' && (
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Closing Remarks *</label>
              <p className="text-xs text-slate-400 -mt-1 mb-2">Record the details of the confirmed sale.</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 pt-2">
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase mb-2 block flex items-center justify-between">
                <span>GPS Location</span>
                <button type="button" onClick={captureGps} disabled={gpsLoading} className="text-[10px] text-emerald-600 bg-emerald-50 px-2 py-1 rounded hover:bg-emerald-100">
                  {gpsLoading ? 'Locating...' : 'Capture'}
                </button>
              </label>
              <div className="h-10 rounded-lg border border-dashed flex items-center justify-center text-xs text-slate-400 bg-slate-50">
                {gpsLocation ? `Lat: ${gpsLocation.lat.toFixed(4)}, Lng: ${gpsLocation.lng.toFixed(4)}` : 'No GPS captured'}
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Photo Evidence</label>
              <label className="h-10 w-full rounded-lg border border-dashed flex items-center justify-center text-xs text-slate-400 bg-slate-50 cursor-pointer hover:bg-slate-100">
                <span>Upload Photo</span>
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoUpload} />
              </label>
            </div>
          </div>

          {photos.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-2">
              {photos.map((p, i) => (
                <div key={i} className="h-16 w-16 rounded overflow-hidden shrink-0 border relative">
                  <img src={p} alt={`Photo ${i+1}`} className="w-full h-full object-cover" />
                  <button type="button" onClick={() => setPhotos(prev => prev.filter((_, idx) => idx !== i))} className="absolute top-0 right-0 bg-red-600 text-white rounded-bl p-0.5" title="Remove">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-3 pt-4">
            <button type="button" onClick={onClose} className="h-12 flex-1 rounded-xl border text-sm font-bold hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={loading} className="h-12 flex-1 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-70">
              {loading ? 'Updating...' : 'Save & Close Visit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const DeleteOrderModal = ({ order, user, onClose, onSuccess }) => {
  const [loading, setLoading] = useState(false);
  const handleDelete = async () => {
    setLoading(true);
    try {
      const res = await orderApi.delete(order._id || order.id, user.token);
      if (res.success) onSuccess?.();
    } catch (err) {
      alert(err.message || 'Failed to delete order');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center px-4 py-6 animate-in fade-in duration-200 modal-backdrop">
      <div className="w-full max-w-sm rounded-2xl border bg-white shadow-2xl p-6 flex flex-col items-center text-center animate-in zoom-in-95 duration-200">
        <div className="h-12 w-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mb-4">
          <Trash2 className="h-6 w-6" />
        </div>
        <h3 className="text-lg font-bold text-slate-900 mb-2">Delete Order?</h3>
        <p className="text-sm text-slate-500 mb-6">
          Are you sure you want to delete order #{order.orderNumber || order.id}? This action can be audited but will remove the order from active lists.
        </p>
        <div className="flex w-full gap-3">
          <button onClick={onClose} disabled={loading} className="flex-1 h-11 rounded-xl border text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors">Cancel</button>
          <button onClick={handleDelete} disabled={loading} className="flex-1 h-11 rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-700 transition-colors disabled:opacity-70">
            {loading ? 'Deleting...' : 'Yes, Delete'}
          </button>
        </div>
      </div>
    </div>
  );
};

const ClientDetailsModal = ({ order, user, onClose, onSaved }) => {
  const [form, setForm] = useState(() => customerFormValues(order.clientSnapshot));
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const bodyRef = useRef(null);
  const change = (field, value) => {
    setForm((prev) => (typeof field === 'object' ? { ...prev, ...field } : { ...prev, [field]: value }));
    setProblem('');
  };
  const save = async () => {
    const found = customerErrors(form);
    delete found.phone; // cannot be changed here
    setErrors(found);
    if (Object.keys(found).length) { showFirstProblem(bodyRef); return; }
    setSaving(true);
    try {
      const { name, company, email, alternateMobile, gstNumber, panNumber } = form;
      const res = await orderApi.updateClient(order._id || order.id, { name, company, email, alternateMobile, gstNumber, panNumber, ...customerAddresses(form) }, user.token);
      if (!res.success) throw new Error(res.message);
      onSaved();
    } catch (err) {
      setProblem(err.message || 'The details were not saved. Try again.');
      setSaving(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center modal-backdrop sm:items-center sm:px-4 sm:py-6">
      <div role="dialog" aria-modal="true" aria-label="Correct client details" className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-paper-200 px-4 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-bold text-paper-900">Correct client details</h2>
            <p className="mt-0.5 text-sm text-paper-600">Order {order.orderNumber}. Products, amounts, payments and the mobile number do not change.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-paper-600 hover:bg-paper-100"><X className="h-5 w-5" /></button>
        </div>
        <div ref={bodyRef} className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          <CustomerInformationForm data={form} errors={errors} lockPhone onChange={change} />
        </div>
        <div className="border-t border-paper-200 px-4 pb-4 pt-1 sm:px-6">
          <FormProblems errors={errors} />
          {problem && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{problem}</p>}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="h-11 rounded-xl border border-paper-200 px-5 text-sm font-semibold text-paper-700 hover:bg-paper-50">Cancel</button>
            <button type="button" onClick={save} disabled={saving} className="h-11 rounded-xl bg-ink-700 px-5 text-sm font-semibold text-white hover:bg-ink-800 disabled:opacity-50">{saving ? 'Saving...' : 'Save details'}</button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const EditOrderModal = ({ order, user, onClose, onSuccess }) => {
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (data) => {
    setLoading(true);
    try {
      const res = await orderApi.update(order._id || order.id, data, user.token);
      if (res.success) onSuccess?.();
      else alert(res.message || 'Failed to update order');
    } catch (err) {
      alert(err.message || 'Failed to update order');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <CreateOrderModal
        client={order.clientSnapshot}
        executiveName={order.salesExec?.name || order.salesExec || ''}
        onClose={onClose}
        onSubmit={handleSubmit}
        existingOrder={order}
      />
      {loading && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center modal-backdrop">
          <div className="bg-white p-6 rounded-2xl shadow-xl flex flex-col items-center gap-3">
            <RefreshCw className="h-8 w-8 animate-spin text-blue-600" />
            <span className="font-bold text-slate-700">Updating Order...</span>
          </div>
        </div>
      )}
    </>
  );
};
