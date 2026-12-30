import React, { useState, useEffect, useRef } from 'react';
import { dial } from '../../../modules/calls/openCall';
import { useSearchParams, Link } from 'react-router-dom';
import { RefreshCw, FileText, Clock, CheckSquare, Search, Download, Phone, MessageCircle, ChevronRight, CalendarClock, MessageSquarePlus } from 'lucide-react';
import { PeopleLines } from '../../../components/common/OrderPeople';
import { useAuth } from '../../../context/AuthContext';
import { designReportApi } from '../../../services/api';
import JobRemarks, { RemarkPreview } from '../JobRemarks';
import PeriodBar from '../reports/PeriodBar';
import useReport from '../reports/useReport';
import { DONE, dayPlus, shortDate, turnaround } from '../reports/designFormat';

const STAGE = { assigned: ['Assigned'], progress: ['In Progress'], waiting: ['Demo Shared'], revisions: ['Revision Requested', 'Client-Design Rejected'], completed: DONE };
const keyOf = (j) => `${j.orderId}-${j.itemIndex}`;

/** Finished work in the chosen period. The figures come from the same report as My performance. */
function FinishedSummary({ stats, all }) {
  const s = stats?.summary;
  const tiles = [
    ['Finished', s?.completed, `${all} in all`],
    ['On time', s?.onTimeRate == null ? '–' : `${s.onTimeRate}%`, s?.withDue ? `${s.onTime} of ${s.withDue} with a due date` : 'No due dates yet'],
    ['Right first time', s?.firstTimeRate == null ? '–' : `${s.firstTimeRate}%`, 'No changes asked'],
    ['Average time', turnaround(s?.avgTurnaroundHours), 'From start to finish'],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-paper-200 bg-paper-200 lg:grid-cols-4">
      {tiles.map(([label, value, hint]) => (
        <div key={label} className="bg-white p-4">
          <dt className="text-sm text-paper-600">{label}</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-ink-950">{s ? value : '…'}</dd>
          <dd className="mt-0.5 text-xs text-paper-500">{hint}</dd>
        </div>
      ))}
    </dl>
  );
}

const hasPhone = (p) => /\d{6,}/.test(String(p || '').replace(/\D/g, ''));
const formatSize = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

const MyWork = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'assigned';
  const [loading, setLoading] = useState(true);
  const [services, setServices] = useState([]);
  const [query, setQuery] = useState('');
  const isDesigner = user?.role === 'DESIGNER';
  const finished = activeTab === 'completed';
  const [period, setPeriod] = useState(() => ({ from: `${dayPlus(0).slice(0, 7)}-01`, to: dayPlus(0) }));
  const report = useReport(() => designReportApi.stats(isDesigner ? { ...period, designer: user._id } : period, user.token), `${period.from}|${period.to}|${services.length}|${services.filter((s) => DONE.includes(s.designerWorkflow?.currentStatus)).length}`);
  // On a phone the stage tabs scroll sideways: keep the open tab in view (e.g. when opened from the menu).
  const tabRow = useRef(null);
  useEffect(() => {
    const row = tabRow.current;
    const tab = row?.querySelector('[aria-selected="true"]');
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
    row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' });
  }, [activeTab]);
  const [remarkKey, setRemarkKey] = useState(null); // `${orderId}-${itemIndex}` of the job whose remarks are open
  const remarkJob = remarkKey ? services.find((s) => `${s.orderId}-${s.itemIndex}` === remarkKey) : null;

  const fetchServices = async () => {
    try {
      setLoading(true);
      const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');
      const res = await fetch(`${apiUrl}/api/design/services`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      const data = await res.json();
      if (data.success) {
        setServices(data.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchServices(); }, []);

  const [uploading, setUploading] = useState(null); // { key, pct }
  const [uploadRules, setUploadRules] = useState({ maxMB: 200, extensions: [] });
  useEffect(() => {
    const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');
    fetch(`${apiUrl}/api/design/upload-rules`, { headers: { Authorization: `Bearer ${user.token}` } })
      .then((r) => r.json())
      .then((d) => { if (d.success) setUploadRules(d.data); })
      .catch(() => {}); // keep the defaults; the server still checks every file
  }, [user.token]);

  const handleStatusChange = async (orderId, itemIndex, newStatus, srv) => {
    // Validation checks
    if (activeTab === 'waiting') {
      const hasApprovalProof = srv.serviceFiles?.some(f => f.type === 'APPROVAL_PROOF');
      if (!hasApprovalProof) {
        alert('Please upload Approval Pic first.');
        return;
      }
    }

    if (activeTab === 'revisions') {
      if (newStatus === 'Completed') {
        const hasFinal = srv.serviceFiles?.some(f => f.type === 'FINAL');
        if (!hasFinal) {
          alert('First upload Final design.');
          return;
        }
      } else if (newStatus === 'Demo Shared') {
        const hasApprovalProof = srv.serviceFiles?.some(f => f.type === 'APPROVAL_PROOF');
        if (!hasApprovalProof) {
          alert('Please upload Approval Pic first.');
          return;
        }
      }
    }

    if (newStatus === 'Completed') {
      if (srv.designerWorkflow?.workflowType !== 'CLIENT_UPLOADED') {
        const hasFinal = srv.serviceFiles?.some(f => f.type === 'FINAL');
        if (!hasFinal) {
          alert(`Please upload Final Design first before marking as ${newStatus}.`);
          return;
        }
      }
    }

    let note = '';
    let rejectionReason = '';
    
    if (newStatus === 'Client-Design Rejected') {
      rejectionReason = window.prompt('Please enter a reason for rejecting the client design:');
      if (rejectionReason === null) return; // user cancelled prompt
    }
    
    try {
      setLoading(true);
      const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');
      const res = await fetch(`${apiUrl}/api/design/services/${orderId}/${itemIndex}/status`, {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}` 
        },
        body: JSON.stringify({ status: newStatus, note, rejectionReason })
      });
      const data = await res.json();
      if (data.success) {
        fetchServices();
      } else {
        alert(data.message || 'Failed to update status');
        setLoading(false);
      }
    } catch (err) {
      console.error(err);
      alert('Failed to update status');
      setLoading(false);
    }
  };

  // Sends the file as-is (not as text), so big print files work and keep their type.
  const handleFileUpload = (orderId, itemIndex, type, e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;

    const ext = '.' + (file.name.split('.').pop() || '').toLowerCase();
    if (uploadRules.extensions.length && !uploadRules.extensions.includes(ext)) {
      alert(`${ext} files can't be uploaded.\nAllowed: ${uploadRules.extensions.join(', ')}`);
      return;
    }
    if (file.size > uploadRules.maxMB * 1024 * 1024) {
      alert(`${file.name} is ${formatSize(file.size)}. The limit is ${uploadRules.maxMB} MB.\nZip it or send a smaller copy.`);
      return;
    }

    const key = `${orderId}-${itemIndex}-${type}`;
    const form = new FormData();
    form.append('type', type);
    form.append('notes', `Uploaded ${type}`);
    form.append('designAsset', file);

    const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${apiUrl}/api/design/services/${orderId}/${itemIndex}/files`);
    xhr.setRequestHeader('Authorization', `Bearer ${user.token}`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) setUploading({ key, pct: Math.round((ev.loaded / ev.total) * 100) });
    };
    xhr.onload = async () => {
      setUploading(null);
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* not JSON, e.g. a proxy error page */ }
      if (xhr.status < 300 && data.success) return fetchServices();
      if (xhr.status === 413) return alert(data.message || `This file is too big. The limit is ${uploadRules.maxMB} MB.`);
      alert('Upload failed: ' + (data.message || `server replied ${xhr.status}`));
    };
    xhr.onerror = () => { setUploading(null); alert('Upload failed. Check your internet connection and try again.'); };
    setUploading({ key, pct: 0 });
    xhr.send(form);
  };

  // Shows upload progress in place of the button label while a file is on its way.
  const uploadLabel = (orderId, itemIndex, type, idle) =>
    uploading?.key === `${orderId}-${itemIndex}-${type}` ? `Uploading ${uploading.pct}%` : idle;

  const getFilteredServices = () => {
    const byKey = new Map(services.map((s) => [keyOf(s), s]));
    const list = finished
      ? (report.data?.completedList || []).map((d) => byKey.get(keyOf(d))).filter(Boolean)
      : services.filter((srv) => (STAGE[activeTab] || []).includes(srv.designerWorkflow?.currentStatus));
    return list.filter(srv => {
      const term = query.trim().toLowerCase();
      return !term || `${srv.clientName} ${srv.companyName} ${srv.description} ${srv.orderNumber}`.toLowerCase().includes(term);
    });
  };
  const countFor = (id) => services.filter((srv) => STAGE[id].includes(srv.designerWorkflow?.currentStatus)).length;

  const filtered = getFilteredServices();
  const showUploadColumns = !['assigned', 'progress'].includes(activeTab);
  const colSpanCount = showUploadColumns ? 10 : 8;
  const noJobs = query ? 'No jobs match your search.' : !finished ? 'Nothing at this stage.' : report.error ? 'Your finished jobs could not be loaded. Refresh the page.' : 'Nothing finished in these dates. Pick other dates to see earlier work.';
  const waiting = loading || (finished && !report.data && report.loading);

  const handleTabChange = (tab) => {
    setSearchParams({ tab });
  };

  const tabs = [
    { id: 'assigned', label: 'Assigned', icon: FileText },
    { id: 'progress', label: 'In Progress', icon: Clock },
    { id: 'waiting', label: 'Waiting Client', icon: Clock },
    { id: 'revisions', label: 'Revisions', icon: FileText },
    { id: 'completed', label: 'Completed', icon: CheckSquare }
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 sm:space-y-6 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-ink-950">My Work</h1>
          <p className="mt-1 text-sm text-paper-500">Your design jobs, by stage.</p>
        </div>
        <button onClick={fetchServices} aria-label="Refresh" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-paper-200 bg-white text-paper-600 hover:text-ink-950">
          <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div ref={tabRow} role="tablist" aria-label="Stage" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map(tab => {
          const on = activeTab === tab.id;
          const n = countFor(tab.id);
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={on}
              onClick={() => handleTabChange(tab.id)}
              className={`flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors ${on ? 'bg-ink-700 text-white' : 'bg-white text-paper-600 ring-1 ring-paper-200 hover:text-ink-950'}`}
            >
              <tab.icon className="h-4 w-4" aria-hidden="true" />
              {tab.label}
              <span className={`rounded-full px-1.5 text-xs tabular-nums ${on ? 'bg-white/20' : 'bg-paper-100 text-paper-600'}`}>{n}</span>
            </button>
          );
        })}
      </div>

      {finished && (
        <section aria-label="Finished work" className={`space-y-3 ${report.loading ? 'opacity-70' : ''}`}>
          <PeriodBar onChange={setPeriod} />
          <FinishedSummary stats={report.data} all={countFor('completed')} />
          <Link to="/design/reports/performance" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-ink-700 hover:underline">{isDesigner ? 'See my full performance' : 'See design performance'}<ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>
        </section>
      )}

      <label className="relative block sm:w-80">
        <span className="sr-only">Search jobs</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-400" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search client, job or order"
          className="h-11 w-full rounded-xl border border-paper-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500"
        />
      </label>

      {/* Phone: one card per job */}
      <ul className="space-y-3 sm:hidden">
        {waiting ? (
          <li className="rounded-2xl border border-paper-200 bg-white p-6 text-center text-sm text-paper-500">Loading your jobs…</li>
        ) : filtered.length === 0 ? (
          <li className="rounded-2xl border border-dashed border-paper-200 bg-white p-6 text-center text-sm text-paper-500">{noJobs}</li>
        ) : filtered.map((srv) => {
          const late = srv.deliveryDate && new Date(new Date(srv.deliveryDate).setHours(23, 59, 59)) < new Date() && activeTab !== 'completed';
          const company = srv.companyName && srv.companyName !== 'Unknown' ? srv.companyName : srv.clientName;
          return (
            <li key={`${srv.orderId}-${srv.itemIndex}`} className="rounded-2xl border border-paper-200 bg-white">
              <Link to={`/design/services/${srv.orderId}/${srv.itemIndex}`} className="flex items-start gap-3 p-4">
                <span className="min-w-0 flex-1">
                  {isDesigner && !srv.mine && <span className="mb-1 inline-block rounded bg-gold-50 px-1.5 py-0.5 text-xs font-medium text-gold-800">Free to pick up</span>}
                  <span className="block font-semibold leading-snug text-ink-950">{srv.description}</span>
                  <span className="mt-0.5 block truncate text-sm text-paper-500">{company}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    {finished && srv.designerWorkflow?.completedAt && <span className="flex items-center gap-1 font-medium text-go-700"><CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />Finished {shortDate(srv.designerWorkflow.completedAt)}</span>}
                    <span className={late ? 'flex items-center gap-1 font-semibold text-stop-600' : 'flex items-center gap-1 text-paper-500'}>
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                      {srv.deliveryDate ? new Date(srv.deliveryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'No due date'}{late ? ' (late)' : ''}
                    </span>
                    {srv.priority && srv.priority !== 'Normal' && <span className="font-semibold text-gold-700">{srv.priority}</span>}
                    <span className="text-paper-400">{srv.orderNumber}</span>
                    {srv.designerWorkflow?.workflowType === 'CLIENT_UPLOADED' && <span className="rounded bg-go-50 px-1.5 py-0.5 font-medium text-go-700">Client's design</span>}
                  </span>
                </span>
                <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-paper-300" aria-hidden="true" />
              </Link>
              {(srv.designerWorkflow?.remarks || []).length > 0 && (
                <div className="mx-4 mb-3 rounded-xl bg-paper-50 px-3 py-2">
                  <RemarkPreview compact remarks={srv.designerWorkflow.remarks} onOpen={() => setRemarkKey(`${srv.orderId}-${srv.itemIndex}`)} />
                </div>
              )}
              <div className="flex gap-2 border-t border-paper-100 p-3">
                <button type="button" onClick={() => setRemarkKey(`${srv.orderId}-${srv.itemIndex}`)} aria-label="Add a remark" className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-700 ring-1 ring-paper-200"><MessageSquarePlus className="h-4 w-4" /></button>
                {hasPhone(srv.clientPhone) && <a href={`tel:${srv.clientPhone}`} onClick={dial} aria-label="Call client" className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-700 ring-1 ring-paper-200"><Phone className="h-4 w-4" /></a>}
                {hasPhone(srv.clientPhone) && <a href={`https://wa.me/${(srv.clientPhone || '').replace(/\D/g, '')}`} target="_blank" rel="noreferrer" aria-label="WhatsApp client" className="flex h-10 w-10 items-center justify-center rounded-xl text-go-700 ring-1 ring-paper-200"><MessageCircle className="h-4 w-4" /></a>}
                <Link to={`/design/services/${srv.orderId}/${srv.itemIndex}`} className="flex h-10 flex-1 items-center justify-center rounded-xl bg-ink-700 text-sm font-semibold text-white">
                  {activeTab === 'assigned' ? 'Open and start' : 'Open job'}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="hidden overflow-hidden rounded-2xl border border-paper-200 bg-white sm:block">
        <div className="overflow-x-auto">
          <table data-keep-table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b">
              <tr>
                <th className="px-4 py-3">Sales person</th>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Design</th>
                <th className="px-4 py-3">{finished ? 'Finished' : 'Delivery date'}</th>
                {showUploadColumns && <th className="px-4 py-3">Approval Pic</th>}
                <th className="px-4 py-3">Status</th>
                {showUploadColumns && <th className="px-4 py-3">Final Design</th>}
                <th className="px-4 py-3 min-w-[12rem]">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {waiting ? (
                <tr>
                  <td colSpan={colSpanCount} className="px-4 py-10 text-center text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2" />
                    Loading services...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={colSpanCount} className="px-4 py-10 text-center text-slate-500">
                    {noJobs}
                  </td>
                </tr>
              ) : (
                filtered.map((srv) => (
                  <tr key={`${srv.orderId}-${srv.itemIndex}`} className="border-b hover:bg-slate-50/50 transition-colors">
                    <td className="px-4 py-4 min-w-[10rem] text-slate-700">{srv.people?.closer ? <PeopleLines order={srv} /> : srv.salesExecName}</td>
                    <td className="px-4 py-4 max-w-[8rem] break-all text-xs font-medium text-slate-900">{srv.orderNumber}</td>
                    <td className="px-4 py-4">
                      <p className="font-semibold text-slate-800">{srv.clientName}</p>
                      <p className="text-xs text-slate-500">{srv.companyName}</p>
                      {hasPhone(srv.clientPhone) && (
                        <div className="mt-1.5 flex gap-1.5">
                          <a href={`tel:${srv.clientPhone}`} onClick={dial} title="Call client" aria-label="Call client" className="flex h-7 w-7 items-center justify-center rounded-full bg-ink-50 text-ink-700 hover:bg-ink-100"><Phone className="h-3.5 w-3.5" /></a>
                          <a href={`https://wa.me/${(srv.clientPhone || '').replace(/\D/g, '')}`} target="_blank" rel="noreferrer" title="WhatsApp client" aria-label="WhatsApp client" className="flex h-7 w-7 items-center justify-center rounded-full bg-go-50 text-go-700 hover:bg-go-100"><MessageCircle className="h-3.5 w-3.5" /></a>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4 text-slate-700"><Link to={`/design/services/${srv.orderId}/${srv.itemIndex}`} className="font-semibold text-ink-700 hover:underline">{srv.description}</Link>{isDesigner && !srv.mine && <span className="mt-1 block w-fit rounded bg-gold-50 px-1.5 py-0.5 text-xs font-medium text-gold-800">Free to pick up</span>}</td>
                    <td className="px-4 py-4">
                      {srv.designerWorkflow?.workflowType === 'CLIENT_UPLOADED' ? (
                        <div className="flex flex-col items-start gap-1">
                          <span className="px-2 py-1 rounded text-xs font-medium bg-emerald-100 text-emerald-700">
                            Design Provided
                          </span>
                          {srv.serviceFiles?.filter(f => f.type === 'CLIENT_UPLOAD').map((file, i) => (
                            <a key={i} href={file.fileUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                              <Download className="w-3 h-3" /> Download
                            </a>
                          ))}
                        </div>
                      ) : (
                        <span className="px-2 py-1 rounded text-xs font-medium bg-amber-100 text-amber-700">
                          Need Design
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-slate-600">
                      {finished ? <><span className="block font-medium text-slate-800">{shortDate(srv.designerWorkflow?.completedAt)}</span><span className="block text-xs">{srv.deliveryDate ? `Due ${shortDate(srv.deliveryDate)}` : 'No due date'}</span></> : srv.deliveryDate ? new Date(srv.deliveryDate).toLocaleDateString('en-GB') : 'Not set'}
                    </td>
                    {showUploadColumns && (
                      <td className="px-4 py-4">
                        {srv.serviceFiles?.filter(f => f.type === 'APPROVAL_PROOF').map((file, i) => (
                          <a key={i} href={file.fileUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline flex items-center gap-1 mb-1">
                            <Download className="w-3 h-3" /> {file.fileName ? <span className="max-w-[9rem] truncate" title={file.fileName}>{file.fileName}</span> : 'View Pic'}
                          </a>
                        ))}
                        <label className="text-[10px] bg-indigo-50 text-indigo-600 px-2 py-1 rounded cursor-pointer hover:bg-indigo-100 transition-colors inline-block mt-1">
                          {uploadLabel(srv.orderId, srv.itemIndex, 'APPROVAL_PROOF', 'Upload Pic')}
                          <input type="file" accept="image/*" className="hidden" disabled={!!uploading} onChange={(e) => handleFileUpload(srv.orderId, srv.itemIndex, 'APPROVAL_PROOF', e)} />
                        </label>
                      </td>
                    )}
                    <td className="px-4 py-4">
                      <select
                        value={srv.designerWorkflow?.currentStatus}
                        onChange={(e) => handleStatusChange(srv.orderId, srv.itemIndex, e.target.value, srv)}
                        className="text-xs font-medium border rounded px-2 py-1.5 text-slate-700 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all cursor-pointer hover:bg-white"
                      >
                        <option value="Assigned">Assigned</option>
                        {srv.designerWorkflow?.workflowType === 'CLIENT_UPLOADED' ? (
                          <>
                            <option value="Client-Design Approved">Client-Design Approved</option>
                            <option value="Client-Design Rejected">Client-Design Rejected</option>
                          </>
                        ) : (
                          <>
                            <option value="In Progress">In Progress</option>
                            <option value="Demo Shared">Waiting for Client</option>
                            <option value="Revision Requested">Revision Requested</option>
                            <option value="Completed">Completed</option>
                          </>
                        )}
                      </select>
                    </td>
                    {showUploadColumns && (
                      <td className="px-4 py-4">
                        {srv.serviceFiles?.filter(f => f.type === 'FINAL').map((file, i) => (
                          <a key={i} href={file.fileUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline flex items-center gap-1 mb-1">
                            <Download className="w-3 h-3" /> {file.fileName ? <span className="max-w-[9rem] truncate" title={file.fileName}>{file.fileName}{file.fileSize ? ` (${formatSize(file.fileSize)})` : ''}</span> : 'View Final'}
                          </a>
                        ))}
                        <label className="text-[10px] bg-emerald-50 text-emerald-600 px-2 py-1 rounded cursor-pointer hover:bg-emerald-100 transition-colors inline-block mt-1">
                          {uploadLabel(srv.orderId, srv.itemIndex, 'FINAL', 'Upload Final')}
                          <input type="file" className="hidden" disabled={!!uploading} accept={uploadRules.extensions.join(',') || undefined} onChange={(e) => handleFileUpload(srv.orderId, srv.itemIndex, 'FINAL', e)} />
                        </label>
                      </td>
                    )}
                    <td className="px-4 py-4 align-top">
                      <RemarkPreview remarks={srv.designerWorkflow?.remarks} onOpen={() => setRemarkKey(`${srv.orderId}-${srv.itemIndex}`)} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {remarkJob && (
        <JobRemarks job={remarkJob} token={user.token} onClose={() => setRemarkKey(null)} onSaved={fetchServices} />
      )}
    </div>
  );
};

export default MyWork;
