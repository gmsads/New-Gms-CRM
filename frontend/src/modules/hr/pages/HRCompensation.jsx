import { monthName } from '../../payroll/payFormat';
import DateInput from '../../../components/ui/DateInput';
import { useState } from 'react';
import { CheckCircle, Clock, XCircle, FileText, ChevronRight, Plus } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { useAuth } from '../../../context/AuthContext';
import EmptyState from '../../../components/ui/EmptyState';
import Modal from '../../../components/ui/Modal';

// Tab name -> the type the backend stores (compensation.model.js).
const TYPE_OF_TAB = {
  Incentives: 'INCENTIVE', Commissions: 'COMMISSION', Bonus: 'BONUS',
  Deductions: 'DEDUCTION', Reimbursements: 'REIMBURSEMENT',
};
const STATUS_LABEL = {
  SUBMITTED: 'Submitted', MANAGER_APPROVED: 'Manager approved', HR_APPROVED: 'HR approved',
  COMPLETED: 'Paid', REJECTED: 'Rejected',
};

// Mirrors REVIEW_STEPS in hrCompensation.controller.js (the server enforces it; this only picks buttons).
const NEXT_STEP = {
  SUBMITTED:        { label: 'Approve as manager', roles: ['ADMIN', 'MD_CEO'], waiting: 'Waiting for Admin or MD/CEO to approve.' },
  MANAGER_APPROVED: { label: 'Approve as HR',      roles: ['HR', 'ADMIN', 'MD_CEO'], waiting: 'Waiting for HR to approve.' },
  HR_APPROVED:      { label: 'Mark as paid',       roles: ['HR', 'ADMIN', 'MD_CEO'], waiting: 'Approved. Waiting to be paid.' },
};

const ReviewModal = ({ record, onClose, onDone }) => {
  const { request } = useApi();
  const { user } = useAuth();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const step = NEXT_STEP[record.status];
  const canAct = step && step.roles.includes(user?.role);

  const act = async (action) => {
    if (action === 'reject' && !note.trim()) { setMsg('Please write why you are rejecting.'); return; }
    setBusy(true); setMsg('');
    try {
      await request('PATCH', `/hr-compensation/compensations/${record._id}/review`, { action, note: note.trim() || undefined });
      onDone();
      onClose();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const row = (label, value) => (
    <div className="flex justify-between gap-4 py-1.5 text-sm"><span className="text-slate-500">{label}</span><span className="font-semibold text-slate-800 text-right">{value}</span></div>
  );

  return (
    <Modal open={true} onClose={onClose} title="Review compensation" size="md">
      <div className="p-6 space-y-5 bg-slate-50">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          {row('Employee', record.employee?.name || 'Former employee')}
          {row('Type', Object.keys(TYPE_OF_TAB).find((t) => TYPE_OF_TAB[t] === record.type) || record.type)}
          {row('Amount', `₹${Number(record.amount || 0).toLocaleString('en-IN')}`)}
          {row('Date', record.date ? new Date(record.date).toLocaleDateString('en-IN') : '-')}
          {record.reason && row('Reason', record.reason)}
          <div className="pt-2"><StatusBadge status={record.status} /></div>
        </div>

        {(record.reviewLog || []).length > 0 && (
          <div>
            <h4 className="text-xs font-bold text-slate-500 mb-2 uppercase">History</h4>
            <ul className="space-y-1.5">
              {record.reviewLog.map((l, i) => (
                <li key={i} className="text-sm text-slate-700">
                  <span className="font-semibold">{STATUS_LABEL[l.action] || l.action}</span> by {l.by?.name || 'someone'}, {new Date(l.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                  {l.note && <span className="text-slate-500">: {l.note}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {!step ? (
          <p className="text-sm font-medium text-slate-600">{record.status === 'REJECTED' ? `Rejected: ${record.rejectionReason || 'no reason given'}` : 'This entry is paid and closed.'}</p>
        ) : record.payrollMonth ? (
          <p className="text-sm font-medium text-slate-600">This is in the {monthName(record.payrollMonth)} salary. It is marked paid when that salary is paid.</p>
        ) : !canAct ? (
          <p className="text-sm font-medium text-slate-600">{step.waiting}</p>
        ) : (
          <>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Note (needed to reject)</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" />
            </div>
            {record.status === 'HR_APPROVED' && <p className="text-sm text-slate-600">It is added to the next salary by itself. Mark it as paid here only if you paid it separately.</p>}
            {msg && <p role="alert" className="text-sm font-medium text-rose-600">{msg}</p>}
            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
              <button type="button" disabled={busy} onClick={() => act('reject')} className="px-5 py-2.5 rounded-lg border border-rose-300 text-sm font-bold text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-50">Reject</button>
              <button type="button" disabled={busy} onClick={() => act('approve')} className="px-5 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 transition-colors disabled:opacity-50">{busy ? 'Saving...' : step.label}</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

const AddCompensationModal = ({ employees = [], onClose, onRefresh }) => {
  const { request } = useApi();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    employee: '', type: 'Incentives', amount: '', date: '', reason: ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await request('POST', '/hr-compensation/compensations', {
        employee: form.employee,
        type: TYPE_OF_TAB[form.type],
        amount: Number(form.amount),
        date: form.date || undefined,
        reason: form.reason || undefined,
      });
      onRefresh();
      onClose();
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={true} onClose={onClose} title="Add Compensation Entry" size="md">
      <form onSubmit={handleSubmit} className="p-6 space-y-4 bg-slate-50">
        <div>
          <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Employee</label>
          <select required value={form.employee} onChange={e => setForm({...form, employee: e.target.value})} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none bg-white">
            <option value="">Choose an employee</option>
            {employees.map((emp) => <option key={emp._id} value={emp._id}>{emp.name}{emp.role ? ` (${emp.role.replace(/_/g, ' ')})` : ''}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Compensation Type</label>
          <select required value={form.type} onChange={e => setForm({...form, type: e.target.value})} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none bg-white">
            <option value="Incentives">Incentives</option>
            <option value="Commissions">Commissions</option>
            <option value="Bonus">Bonus</option>
            <option value="Deductions">Deductions</option>
            <option value="Reimbursements">Reimbursements</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Amount (₹)</label>
            <input type="number" required value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Date</label>
            <DateInput required value={form.date} onChange={e => setForm({...form, date: e.target.value})} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Reason</label>
          <input value={form.reason} onChange={e => setForm({...form, reason: e.target.value})} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" />
        </div>
        <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
          <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-bold text-slate-600 hover:bg-white transition-colors">Cancel</button>
          <button type="submit" disabled={loading} className="px-5 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 transition-colors disabled:opacity-50">
            {loading ? 'Saving...' : 'Save Entry'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const StatusBadge = ({ status }) => {
  const getStyle = () => {
    switch (status) {
      case 'COMPLETED': return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'MANAGER_APPROVED': return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'HR_APPROVED': return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'REJECTED': return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'SUBMITTED': return 'bg-slate-100 text-slate-700 border-slate-200';
      default: return 'bg-gray-50 text-gray-700 border-gray-200';
    }
  };
  const Icon = status === 'COMPLETED' ? CheckCircle : status === 'REJECTED' ? XCircle : Clock;

  return (
    <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${getStyle()} flex items-center gap-1.5 w-max`}>
      <Icon className="w-3.5 h-3.5" />
      {STATUS_LABEL[status] || status}
    </span>
  );
};

const HRCompensation = ({ employees = [] }) => {
  const [activeTab, setActiveTab] = useState('Incentives');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [reviewing, setReviewing] = useState(null);
  const tabs = Object.keys(TYPE_OF_TAB);

  const { data: response, loading, error, refetch } = useApi('/hr-compensation/compensations');
  // The backend returns one flat list; group it by tab.
  const compensationData = {};
  for (const tab of tabs) compensationData[tab] = (Array.isArray(response) ? response : []).filter((r) => r.type === TYPE_OF_TAB[tab]);

  return (
    <div className="space-y-8 animate-in fade-in duration-700 p-6 md:p-8">
      <div className="pb-6 flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b border-slate-100">
        <div>
          <h1 className="text-4xl font-black text-slate-900 tracking-tight">Compensation Management</h1>
          <p className="text-slate-500 font-medium mt-2">Manage employee incentives, bonuses, deductions, and reimbursements.</p>
        </div>
        <button onClick={() => setIsModalOpen(true)} className="btn-icon-sm bg-gradient-to-br from-slate-800 to-slate-900 text-white px-6 py-3 rounded-xl font-bold hover:from-slate-700 hover:to-slate-800 transition-colors shadow-lg flex items-center gap-2">
          <Plus className="w-5 h-5" /> New Entry
        </button>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
        {tabs.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-6 py-3 rounded-2xl font-black text-sm transition-all whitespace-nowrap ${
              activeTab === tab
                ? 'bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-lg shadow-blue-200'
                : 'bg-white text-slate-500 hover:bg-slate-50 border border-slate-100 hover:border-slate-200 shadow-sm'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden min-h-[400px]">
        <div className="p-8 border-b border-slate-100 flex justify-between items-center">
          <h2 className="text-2xl font-black text-slate-900">{activeTab} Records</h2>
        </div>
        
        {loading ? (
          <div className="p-12 text-center text-slate-500 font-medium">Loading {activeTab.toLowerCase()} records...</div>
        ) : error ? (
          <div className="p-12 text-center text-rose-600 font-medium">Could not load records: {error}</div>
        ) : compensationData[activeTab].length === 0 ? (
          <div className="py-12">
             <EmptyState 
                icon={FileText} 
                title={`No ${activeTab} Records`} 
                description={`There are no ${activeTab.toLowerCase()} records found for your organization.`} 
             />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50">
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Employee</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Amount</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Date</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Status Workflow</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {compensationData[activeTab].map((record) => (
                  <tr key={record._id} className="hover:bg-slate-50/80 transition-colors group">
                    <td className="px-8 py-5">
                      <div className="font-bold text-slate-900">{record.employee?.name || 'Former employee'}</div>
                      <div className="text-[10px] font-black text-indigo-500 tracking-widest uppercase mt-0.5">{(record.employee?.role || '').replace(/_/g, ' ')}</div>
                      {record.reason && <div className="text-xs text-slate-500 mt-1">{record.reason}</div>}
                    </td>
                    <td className="px-8 py-5 font-black text-slate-800 text-lg">
                      ₹{Number(record.amount || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="px-8 py-5 text-sm font-medium text-slate-600">
                      {new Date(record.date).toLocaleDateString()}
                    </td>
                    <td className="px-8 py-5">
                      <StatusBadge status={record.status} />
                      <div className="mt-2 flex items-center gap-1 text-[10px] font-black text-slate-300 uppercase tracking-widest">
                        <span className="text-slate-400">Sub</span> <ChevronRight className="w-3 h-3" /> 
                        <span className={['SUBMITTED', 'REJECTED'].includes(record.status) ? 'text-slate-300' : 'text-amber-500'}>Mgr</span> <ChevronRight className="w-3 h-3" />
                        <span className={['HR_APPROVED', 'COMPLETED'].includes(record.status) ? 'text-blue-500' : 'text-slate-300'}>HR</span> <ChevronRight className="w-3 h-3" />
                        <span className={record.status === 'COMPLETED' ? 'text-emerald-500' : 'text-slate-300'}>Paid</span>
                      </div>
                    </td>
                    <td className="px-8 py-5 text-right">
                      <button onClick={() => setReviewing(record)} className="px-5 py-2 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-slate-600 rounded-xl font-bold text-xs transition-colors border border-slate-200 hover:border-indigo-200 shadow-sm">
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {reviewing && <ReviewModal record={reviewing} onClose={() => setReviewing(null)} onDone={refetch} />}
      {isModalOpen && <AddCompensationModal employees={employees} onClose={() => setIsModalOpen(false)} onRefresh={refetch} />}
    </div>
  );
};

export default HRCompensation;
