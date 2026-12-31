import { downloadCsv } from '../design/reports/designFormat';
import DateInput from '../../components/ui/DateInput';
import { useEffect, useState } from 'react';
import { Search, Plus, KeyRound, CheckCircle, FileText, Trash2, Settings, RefreshCw } from 'lucide-react';
import useApi from '../../hooks/useApi';
import Badge from '../../components/ui/Badge';
import EmptyState from '../../components/ui/EmptyState';
import Modal from '../../components/ui/Modal';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Field } from '../finance/components/money';
import { inputCls } from '../finance/components/moneyUtils';
import { FormDialog, Notice } from '../people/peopleParts';
import LeaveForm, { BackForm } from '../people/LeaveForm';
import DeletePerson from '../people/DeletePerson';
import { isAdmin } from '../people/peopleUtils';
import { LEVELS, titleOf, usesLevel } from '../../utils/positions';

const ROLES_ALLOWED = ['CEO','COO','BRANCH_HEAD','SALES_EXEC','SR_SALES_EXEC','SALES_MANAGER','SR_SALES_MANAGER','FIELD_EXEC','OPERATION_EXEC','OPERATION_MANAGER','PRODUCTION_MANAGER','PRODUCTION_EXEC','DESIGNER','SERVICE_MANAGER','SERVICE_EXEC','IT','DIGITAL_MARKETING','VIDEOGRAPHER','ACCOUNTS','AGENT','VENDOR','HR'];
const DEPTS = ['Sales','Operations','Design & Creative','Field','IT','Digital Marketing','Video Production','Accounts','Human Resources','Vendor Management','Management'];

const BLANK = { name:'', email:'', phone:'', role:'', department:'', employmentType:'FULL_TIME' };

const getBaseUrl = () => {
  let url = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  if (url === '/api') url = 'http://localhost:5000/api';
  if (url.startsWith('/')) url = window.location.origin + url;
  return url.replace(/\/api$/, '');
};
const BASE_URL = getBaseUrl();

const ResetPasswordModal = ({ emp, onClose }) => {
  const { request } = useApi();
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const handleReset = async () => {
    setLoading(true);
    try {
      const res = await request('POST', `/employees/${emp._id}/reset-password`, {});
      setResult(res);
      setDone(true);
    } catch (e) { alert(e.message); }
    finally { setLoading(false); }
  };

  return (
    <Modal open onClose={onClose} title="Reset Password" size="sm">
      <div className="p-6">
        {done ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-green-200 bg-green-50 p-4">
              <p className="font-semibold text-green-800">✅ Reset successful</p>
              <div className="mt-2 font-mono text-sm space-y-1">
                <p>Employee ID: <strong>{result?.employeeId}</strong></p>
                <p>Temp Password: <strong>{result?.tempPassword}</strong></p>
              </div>
            </div>
            <button onClick={onClose} className="w-full rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">Done</button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm">Reset password for <strong>{emp.name}</strong>? A new temporary password will be shown once.</p>
            <div className="flex gap-3">
              <button onClick={handleReset} disabled={loading} className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">
                {loading ? 'Wait...' : 'Reset'}
              </button>
              <button onClick={onClose} className="flex-1 rounded-lg border px-4 py-2 text-sm">Cancel</button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

const SettingsModal = ({ open, onClose, type }) => {
  const { data, loading, refetch, request } = useApi('/settings');
  const [newVal, setNewVal] = useState('');
  const [adding, setAdding] = useState(false);

  const isRole = type === 'role';
  const items = isRole ? data?.roles || [] : data?.departments || [];
  const endpointBase = isRole ? '/settings/roles' : '/settings/departments';

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newVal.trim()) return;
    setAdding(true);
    try {
      const payload = isRole ? { role: newVal } : { department: newVal };
      await request('PUT', `${endpointBase}/add`, payload);
      setNewVal('');
      refetch();
    } catch (err) {
      alert(err.message);
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (val) => {
    if (!window.confirm(`Remove ${val}?`)) return;
    try {
      const payload = isRole ? { role: val } : { department: val };
      await request('PUT', `${endpointBase}/remove`, payload);
      refetch();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Manage ${isRole ? 'Roles' : 'Departments'}`} size="md">
      <div className="p-6 space-y-6">
        <form onSubmit={handleAdd} className="flex gap-2">
          <input 
            type="text" 
            placeholder={`New ${isRole ? 'Role (e.g. DATA_SCIENTIST)' : 'Department'}...`}
            value={newVal}
            onChange={(e) => setNewVal(e.target.value)}
            className="flex-1 h-11 px-4 rounded-xl border border-slate-200 focus:border-indigo-500 outline-none uppercase text-sm font-semibold"
          />
          <button type="submit" disabled={adding} className="h-11 px-5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors shadow-sm font-bold flex items-center gap-2">
            <Plus className="w-4 h-4" /> {adding ? 'Adding...' : 'Add'}
          </button>
        </form>

        <div className="bg-slate-50 border border-slate-100 rounded-2xl overflow-hidden max-h-96 overflow-y-auto">
          {loading ? (
            <div className="p-8 flex justify-center"><RefreshCw className="w-6 h-6 animate-spin text-indigo-500" /></div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm font-semibold">No entries found.</div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map(item => (
                <li key={item} className="flex items-center justify-between p-4 bg-white hover:bg-slate-50 transition-colors group">
                  <span className="text-sm font-bold text-slate-700 tracking-wider uppercase">{item.replace(/_/g, ' ')}</span>
                  <button onClick={() => handleRemove(item)} className="p-2 text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
};

const CustomSelect = ({ label, options, value, onChange, required, heightClass = 'h-11' }) => {
  return (
    <div>
      <label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">
        {label} {required && '*'}
      </label>
      <select required={required} value={value} onChange={(e) => onChange(e.target.value)} className={`${heightClass} w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors`}>
        <option value="">Select...</option>
        {options.map(opt => (
          <option key={opt} value={opt}>{opt.replace(/_/g, ' ')}</option>
        ))}
      </select>
    </div>
  );
};

/** Vendor logins have no work to hand over, so they are only switched off. */
const VendorOffForm = ({ emp, onClose, onSubmit }) => {
  const [note, setNote] = useState('');
  return (
    <FormDialog title={`Switch off ${emp.name}'s login`} action="Switch off login" danger onClose={onClose} save={() => onSubmit({ status: 'INACTIVE', inactiveReason: 'OTHER', inactiveRemark: note })}>
      <Field label="Why?"><input required maxLength={300} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </FormDialog>
  );
};

const AddEmployeeForm = ({ onCreated, onCancel, uniqueRoles, uniqueDepts }) => {
  const { request } = useApi();
  const [form, setForm] = useState({ ...BLANK, alternatePhone: '', parentGuardianName: '', parentGuardianContact: '', panNumber: '', aadhaarNumber: '', dateOfJoining: '', experience: '' });
  const [files, setFiles] = useState([]);
  const [profilePic, setProfilePic] = useState(null);
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState(null);

  const set = (k, v) => {
    let val = v;
    if (k === 'name') val = v.replace(/[^\p{L}\p{M}\s.'-]/gu, '');
    if (k === 'phone' || k === 'alternatePhone' || k === 'parentGuardianContact') val = v.replace(/\D/g, '').slice(0, 10);
    setForm(f => ({ ...f, [k]: val }));
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files) {
      setFiles(prev => [...prev, ...Array.from(e.dataTransfer.files)]);
    }
  };

  const handleFileSelect = (e) => {
    if (e.target.files) {
      setFiles(prev => [...prev, ...Array.from(e.target.files)]);
    }
  };

  const removeFile = (idx) => {
    setFiles(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.phone && form.phone.length !== 10) return alert('Phone number must be exactly 10 digits');
    setLoading(true);
    try {
      const formData = new FormData();
      Object.entries(form).forEach(([key, val]) => {
        if (val && key !== 'reportingManager') formData.append(key, val);
      });
      // Always send it, so choosing "No one" clears it.
      formData.append('reportingManager', form.reportingManager || 'none');
      files.forEach(file => {
        formData.append('documents', file);
      });
      if (profilePic) {
        formData.append('profileImage', profilePic);
      }

      const res = await request('POST', '/employees', formData);
      setCreated(res);
      if (onCreated) onCreated();
    } catch (err) { alert(err.message); }
    finally { setLoading(false); }
  };

  if (created) return (
    <div className="p-8 rounded-2xl border border-emerald-200 bg-emerald-50/50 max-w-2xl mx-auto mt-10 shadow-sm">
      <div className="flex items-center gap-3 mb-4">
        <CheckCircle className="w-8 h-8 text-emerald-600" />
        <h3 className="text-2xl font-black text-emerald-900 tracking-tight">Employee Onboarded</h3>
      </div>
      <p className="text-emerald-700 mb-6 font-medium">Share these credentials with the new employee. They will be prompted to change their password on first login.</p>
      <div className="bg-white rounded-xl p-6 font-mono text-sm border border-emerald-100 shadow-inner space-y-3">
        <p className="text-slate-500 uppercase tracking-wider text-xs font-bold">Employee ID</p>
        <p className="text-xl font-bold text-slate-800">{created.loginCredentials?.employeeId}</p>
        <div className="h-px bg-slate-100 my-2" />
        <p className="text-slate-500 uppercase tracking-wider text-xs font-bold">Temporary Password</p>
        <p className="text-xl font-bold text-slate-800">{created.loginCredentials?.password}</p>
      </div>
      <div className="mt-8 flex justify-end">
        <button onClick={onCancel} className="bg-emerald-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-emerald-700 transition-colors shadow-sm">Done</button>
      </div>
    </div>
  );

  return (
    <div className="max-w-4xl mx-auto mt-6 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden animate-in fade-in zoom-in-95 duration-300">
      <div className="bg-slate-900 px-8 py-6 flex items-center justify-between">
        <div>
          <h3 className="text-2xl font-black text-white tracking-tight">New Employee Onboarding</h3>
          <p className="text-slate-400 mt-1 font-medium">Complete the form below to register a new team member.</p>
        </div>
        <button onClick={onCancel} className="text-slate-400 hover:text-white transition-colors bg-white/10 px-4 py-2 rounded-lg text-sm font-bold">Cancel</button>
      </div>
      
      <form onSubmit={handleSubmit} className="p-8 space-y-8">
        {/* Basic Identity */}
        <div>
          <h4 className="text-sm font-bold text-indigo-600 uppercase tracking-wider mb-4 border-b border-indigo-100 pb-2">Basic Identity</h4>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Full Name *</label><input required value={form.name} onChange={e=>set('name',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors" /></div>
            <div><label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Email Address *</label><input type="email" required value={form.email} onChange={e=>set('email',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors" /></div>
            <div><label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Primary Phone *</label><input type="tel" required value={form.phone} onChange={e=>set('phone',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors" /></div>
            <div><label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Alternative Phone</label><input type="tel" value={form.alternatePhone} onChange={e=>set('alternatePhone',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors" /></div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Profile Picture</label>
              <input type="file" accept="image/*" onChange={e => setProfilePic(e.target.files[0])} className="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-bold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer" />
            </div>
          </div>
        </div>

        {/* Personal & Compliance */}
        <div>
          <h4 className="text-sm font-bold text-indigo-600 uppercase tracking-wider mb-4 border-b border-indigo-100 pb-2">Personal & Compliance</h4>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Parent/Guardian Name</label><input value={form.parentGuardianName} onChange={e=>set('parentGuardianName',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors" /></div>
            <div><label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Parent/Guardian Contact</label><input type="tel" value={form.parentGuardianContact} onChange={e=>set('parentGuardianContact',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors" /></div>
            <div><label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Aadhar Card Number</label><input type="text" pattern="[2-9][0-9]{11}" maxlength="12" placeholder="234567890123" oninput="this.value = this.value.replace(/[^0-9]/g, '')" value={form.aadhaarNumber} onChange={e=>set('aadhaarNumber',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors uppercase" /></div>
            <div><label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">PAN Card Number</label><input type="text" pattern="[A-Z]{5}[0-9]{4}[A-Z]" maxlength="10" placeholder="ABCDE1234F" oninput="this.value = this.value.toUpperCase()" value={form.panNumber} onChange={e=>set('panNumber',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors uppercase" /></div>
          </div>
        </div>

        {/* Employment Details */}
        <div>
          <h4 className="text-sm font-bold text-indigo-600 uppercase tracking-wider mb-4 border-b border-indigo-100 pb-2">Employment Details</h4>
          <div className="grid gap-5 sm:grid-cols-2">
            <CustomSelect required label="Role" options={uniqueRoles} value={form.role} onChange={v=>setForm(f=>({...f, role:v, position:''}))} heightClass="h-11" />
            {usesLevel(form.role) && <div><label htmlFor="emp-level" className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Level *</label><select id="emp-level" required value={form.position || ''} onChange={e=>set('position',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors"><option value="">Choose the level</option>{LEVELS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></div>}
            <CustomSelect required label="Department" options={uniqueDepts} value={form.department} onChange={v=>set('department',v)} heightClass="h-11" />
            <div><label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Date of Joining</label><DateInput value={form.dateOfJoining} onChange={e=>set('dateOfJoining',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors" /></div>
            <div><label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">Past Experience (Years)</label><input type="number" step="0.5" value={form.experience} onChange={e=>set('experience',e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm focus:border-indigo-500 focus:bg-white outline-none transition-colors" /></div>
          </div>
        </div>

        {/* Document Uploads */}
        <div>
          <h4 className="text-sm font-bold text-indigo-600 uppercase tracking-wider mb-4 border-b border-indigo-100 pb-2">Upload Documents</h4>
          <div 
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleFileDrop}
            className="border-2 border-dashed border-slate-300 bg-slate-50 rounded-2xl p-8 text-center hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors"
          >
            <div className="flex justify-center mb-3">
              <FileText className="w-10 h-10 text-slate-400" />
            </div>
            <p className="text-sm font-medium text-slate-700">Drag & drop files here, or</p>
            <label className="mt-2 inline-block cursor-pointer bg-white border border-slate-200 text-slate-700 px-4 py-2 rounded-lg text-xs font-bold shadow-sm hover:bg-slate-50">
              Browse Files
              <input type="file" multiple className="hidden" onChange={handleFileSelect} />
            </label>
            <p className="text-xs text-slate-400 mt-3">Upload Aadhar, PAN, Resume, Certificates (PDF, JPG, PNG)</p>
          </div>
          
          {files.length > 0 && (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {files.map((f, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 bg-white border border-slate-200 rounded-xl shadow-sm">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="text-xs font-semibold text-slate-700 truncate">{f.name}</span>
                  </div>
                  <button type="button" onClick={() => removeFile(idx)} className="text-rose-500 hover:text-rose-700 text-xs font-bold bg-rose-50 px-2 py-1 rounded">Remove</button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-6 flex justify-end gap-3 border-t border-slate-100">
          <button type="button" onClick={onCancel} className="px-6 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-sm hover:bg-slate-50 transition-colors">
            Cancel
          </button>
          <button type="submit" disabled={loading} className="bg-slate-900 text-white px-8 py-3 rounded-xl text-sm font-bold hover:bg-indigo-600 transition-colors disabled:opacity-50 shadow-sm flex items-center gap-2">
            {loading ? 'Processing...' : 'Complete Onboarding'}
          </button>
        </div>
      </form>
    </div>
  );
};

const WORK_TYPES = [['FULL_TIME', 'Full time'], ['PART_TIME', 'Part time'], ['CONTRACT', 'Contract'], ['INTERN', 'Intern']];

export const EditEmployeeModal = ({ emp, employees = [], onClose, onRefresh, onRole, uniqueDepts = DEPTS }) => {
  const { request } = useApi();
  const [form, setForm] = useState({
    name: emp.name || '',
    email: emp.email || '',
    phone: emp.phone || '',
    alternatePhone: emp.alternatePhone || '',
    parentGuardianName: emp.parentGuardianName || '',
    parentGuardianContact: emp.parentGuardianContact || '',
    aadhaarNumber: emp.aadhaarNumber || '',
    panNumber: emp.panNumber || '',
    dateOfJoining: emp.dateOfJoining ? new Date(emp.dateOfJoining).toLocaleDateString('en-CA') : '',
    experience: emp.experience || '',
    role: emp.role || '',
    department: emp.department || '',
    status: emp.status || 'ACTIVE',
    employmentType: emp.employmentType || 'FULL_TIME',
    homeBranch: emp.homeBranch?._id || emp.homeBranch || '',
    reportingManager: emp.reportingManager?._id || emp.reportingManager || ''
  });
  const [branches, setBranches] = useState(null); // null until the list has arrived
  const [files, setFiles] = useState([]);
  const [profilePic, setProfilePic] = useState(null);
  const [loading, setLoading] = useState(false);
  const [savedIds, setSavedIds] = useState({}); // only the last 4 characters are ever sent back
  useEffect(() => {
    let live = true;
    request('GET', `/employees/${emp._id}`).then((r) => { if (live) setSavedIds(r?.savedIds || {}); }).catch(() => {});
    // Closed branches come too, so a person still in one keeps it until somebody picks another.
    request('GET', '/branches?all=1').then((r) => { if (live) setBranches(r?.data || []); }).catch(() => {});
    return () => { live = false; };
  }, [emp._id]); // eslint-disable-line react-hooks/exhaustive-deps
  const branchChoices = (branches || []).filter((b) => b.isActive !== false || b._id === form.homeBranch);
  const idHint = (last4) => (last4 ? `Saved, ends in ${last4}` : 'Not added yet');

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleFileDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files) setFiles(prev => [...prev, ...Array.from(e.dataTransfer.files)]);
  };

  const handleFileSelect = (e) => {
    if (e.target.files) setFiles(prev => [...prev, ...Array.from(e.target.files)]);
  };

  const removeFile = (idx) => setFiles(prev => prev.filter((_, i) => i !== idx));

  const handleSave = async () => {
    const empty = [['name', 'Name'], ['email', 'Email'], ['phone', 'Phone']].find(([k]) => emp[k] && !String(form[k]).trim());
    if (empty) { alert(`${empty[1]} cannot be empty.`); return; }
    setLoading(true);
    try {
      const formData = new FormData();
      Object.entries(form).forEach(([key, val]) => {
        // An emptied box is sent too, so clearing a detail is saved. The must-have ones are never blanked, and
        // Aadhaar and PAN arrive hidden, so an empty box there means "not changed".
        const needed = ['name', 'email', 'phone', 'role', 'department', 'status'].includes(key);
        if (!['reportingManager', 'homeBranch', 'profileImage'].includes(key) && (val || (emp[key] && !needed))) formData.append(key, val);
      });
      // Always send it, so choosing "No one" clears it.
      formData.append('reportingManager', form.reportingManager || 'none');
      if (branches) formData.append('homeBranch', form.homeBranch || 'none');
      files.forEach(f => formData.append('documents', f));
      if (profilePic) formData.append('profileImage', profilePic);

      const res = await request('PUT', `/employees/${emp._id}`, formData);
      if (res && res.message) {
        alert(res.message);
      }
      onRefresh();
      onClose();
    } catch (e) { alert(e.message); }
    finally { setLoading(false); }
  };

  const getDocName = (url) => {
    const parts = url.split('/');
    return parts[parts.length - 1];
  };

  return (
    <Modal open onClose={onClose} title="Employee Profile" size="4xl" className="max-w-6xl">
      <div className="p-4 sm:p-8 max-h-[85vh] overflow-y-auto bg-slate-50/50">
        
        {/* Profile Header */}
        <div className="flex flex-col sm:flex-row items-start gap-4 sm:gap-8 mb-8 pb-8 border-b border-slate-200">
          <div className="w-32 h-32 rounded-full shadow-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white text-4xl font-bold border-4 border-white shrink-0 overflow-hidden relative group">
            {form.profileImage || emp.profileImage ? (
              <img src={form.profileImage || `${BASE_URL}${emp.profileImage}`} alt={emp.name} className="w-full h-full object-cover" onError={(e) => e.target.style.display = 'none'} />
            ) : (
              emp.name.charAt(0)
            )}
            <label className="absolute inset-0 bg-black/50 text-white flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity text-xs font-bold">
              Update
              <input type="file" accept="image/*" className="hidden" onChange={e => {
                const file = e.target.files[0];
                if (file) {
                  setProfilePic(file);
                  const reader = new FileReader();
                  reader.onload = (event) => set('profileImage', event.target.result);
                  reader.readAsDataURL(file);
                }
              }} />
            </label>
          </div>
          <div className="flex-1">
            <h2 className="text-3xl font-black text-slate-800 tracking-tight">{emp.name}</h2>
            <div className="flex flex-wrap items-center gap-3 mt-2 mb-4">
              <Badge variant={form.status === 'ACTIVE' ? 'success' : 'secondary'}>{form.status}</Badge>
              <span className="text-sm font-semibold text-slate-500 bg-slate-100 px-3 py-1 rounded-full">ID: {emp.username || emp._id.toString().slice(-6)}</span>
              <span className="text-sm font-semibold text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full">{titleOf(emp)}</span>
            </div>
            
            <div className="flex items-center gap-4">
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          {/* Left Column */}
          <div className="space-y-10">
            {/* Contact Details */}
            <section>
              <h3 className="text-lg font-black text-slate-800 mb-4 flex items-center gap-2"><div className="w-2 h-6 bg-indigo-500 rounded-full" /> Contact Details</h3>
              <div className="space-y-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2"><label htmlFor="emp-name" className="block text-xs font-bold text-slate-500 mb-1 uppercase">Name</label><input id="emp-name" value={form.name} onChange={e=>set('name',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" /></div>
                  <div><label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Email</label><input value={form.email} onChange={e=>set('email',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" /></div>
                  <div><label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Primary Phone</label><input value={form.phone} onChange={e=>set('phone',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" /></div>
                  <div><label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Alternative Phone</label><input value={form.alternatePhone} onChange={e=>set('alternatePhone',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" /></div>
                </div>
              </div>
            </section>

            {/* Employment Info */}
            <section>
              <h3 className="text-lg font-black text-slate-800 mb-4 flex items-center gap-2"><div className="w-2 h-6 bg-blue-500 rounded-full" /> Employment Info</h3>
              <div className="space-y-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <span className="block text-xs font-bold text-slate-500 mb-1 uppercase">Role</span>
                    <p className="text-sm font-semibold text-slate-800">{titleOf(emp)}</p>
                    {onRole && <button type="button" onClick={onRole} className="min-h-10 text-left text-sm font-semibold text-indigo-600 underline">Promote or change role</button>}
                  </div>
                  <CustomSelect label="Department" options={uniqueDepts} value={form.department} onChange={v=>set('department',v)} heightClass="h-10" />
                  <div><label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Date of Joining</label><DateInput value={form.dateOfJoining} onChange={e=>set('dateOfJoining',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" /></div>
                  <div>
                    <label htmlFor="emp-work-type" className="block text-xs font-bold text-slate-500 mb-1 uppercase">Work type</label>
                    <select id="emp-work-type" value={form.employmentType} onChange={e=>set('employmentType',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:border-indigo-500 outline-none">
                      {WORK_TYPES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="emp-branch" className="block text-xs font-bold text-slate-500 mb-1 uppercase">Branch</label>
                    <select id="emp-branch" value={form.homeBranch} disabled={!branches} onChange={e=>set('homeBranch',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:border-indigo-500 outline-none">
                      <option value="">{branches ? 'No branch' : 'Loading branches'}</option>
                      {branchChoices.map(b => <option key={b._id} value={b._id}>{b.name}{b.isActive === false ? ' (closed)' : ''}</option>)}
                    </select>
                    <p className="mt-1 text-xs text-slate-500">
                      {branches && !branchChoices.length
                        ? <>No branches yet. <Link to="/attendance/branches" className="font-semibold text-indigo-600 underline">Add a branch</Link></>
                        : 'Decides where they check in, their start time and which branch head sees them.'}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="emp-reports-to" className="block text-xs font-bold text-slate-500 mb-1 uppercase">Reports to</label>
                    <select id="emp-reports-to" value={form.reportingManager} onChange={e=>set('reportingManager',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:border-indigo-500 outline-none">
                      <option value="">No one</option>
                      {employees
                        .filter(x => x._id !== emp._id && (x.status === 'ACTIVE' || x._id === form.reportingManager))
                        .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                        .map(x => <option key={x._id} value={x._id}>{x.name} ({(x.role || '').replace(/_/g, ' ').toLowerCase()})</option>)}
                    </select>
                    <p className="mt-1 text-xs text-slate-500">This manager sees their visits and targets, and can set targets for them.</p>
                  </div>
                  <div><label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Experience (Yrs)</label><input type="number" step="0.5" value={form.experience} onChange={e=>set('experience',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" /></div>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column */}
          <div className="space-y-10">
            {/* Personal & Compliance */}
            <section>
              <h3 className="text-lg font-black text-slate-800 mb-4 flex items-center gap-2"><div className="w-2 h-6 bg-amber-500 rounded-full" /> Personal & Compliance</h3>
              <div className="space-y-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div><label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Guardian Name</label><input value={form.parentGuardianName} onChange={e=>set('parentGuardianName',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" /></div>
                  <div><label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Guardian Phone</label><input value={form.parentGuardianContact} onChange={e=>set('parentGuardianContact',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none" /></div>
                  <div><label className="block text-xs font-bold text-slate-500 mb-1 uppercase">Aadhar Number</label><input placeholder={idHint(savedIds.aadhaar)} value={form.aadhaarNumber} onChange={e=>set('aadhaarNumber',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm uppercase focus:border-indigo-500 outline-none" /></div>
                  <div><label className="block text-xs font-bold text-slate-500 mb-1 uppercase">PAN Number</label><input placeholder={idHint(savedIds.pan)} value={form.panNumber} onChange={e=>set('panNumber',e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm uppercase focus:border-indigo-500 outline-none" /></div>
                </div>
              </div>
            </section>

            {/* Documents Showcase */}
            <section>
              <h3 className="text-lg font-black text-slate-800 mb-4 flex items-center gap-2"><div className="w-2 h-6 bg-emerald-500 rounded-full" /> Documents</h3>
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                
                {emp.documents && emp.documents.length > 0 && (
                  <div className="mb-6 grid grid-cols-2 gap-3">
                    {emp.documents.map((doc, idx) => (
                      <a key={idx} href={BASE_URL + doc} target="_blank" rel="noreferrer" className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:border-indigo-400 hover:shadow-md transition-all group bg-slate-50">
                        <div className="w-10 h-10 rounded-lg bg-indigo-100 flex items-center justify-center text-indigo-600 shrink-0 group-hover:scale-110 transition-transform">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-slate-700 truncate">{getDocName(doc)}</p>
                          <p className="text-[10px] text-slate-400 font-semibold uppercase mt-0.5">Click to view</p>
                        </div>
                      </a>
                    ))}
                  </div>
                )}

                <div 
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleFileDrop}
                  className="border-2 border-dashed border-slate-200 bg-slate-50 rounded-xl p-6 text-center hover:border-indigo-400 hover:bg-indigo-50/50 transition-colors"
                >
                  <p className="text-sm font-bold text-slate-600">Upload additional documents</p>
                  <label className="mt-3 inline-block cursor-pointer bg-white border border-slate-200 text-slate-700 px-4 py-2 rounded-lg text-xs font-bold shadow-sm hover:bg-slate-50">
                    Browse Files
                    <input type="file" multiple className="hidden" onChange={handleFileSelect} />
                  </label>
                </div>

                {files.length > 0 && (
                  <div className="mt-4 space-y-2">
                    {files.map((f, idx) => (
                      <div key={idx} className="flex items-center justify-between p-2 bg-indigo-50 border border-indigo-100 rounded-lg">
                        <span className="text-xs font-semibold text-indigo-800 truncate">{f.name}</span>
                        <button type="button" onClick={() => removeFile(idx)} className="text-rose-500 hover:text-rose-700 text-xs font-bold px-2">Remove</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>

      </div>

      {/* Footer */}
      <div className="p-4 sm:p-6 border-t border-slate-200 bg-white flex items-center justify-between gap-3 rounded-b-2xl">
        <button onClick={onClose} className="px-6 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-sm hover:bg-slate-50 transition-colors">
          Cancel
        </button>
        <button onClick={handleSave} disabled={loading} className="px-8 py-3 rounded-xl bg-indigo-600 text-white font-bold text-sm hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-200 flex items-center gap-2">
          {loading ? 'Saving Changes...' : 'Save Profile Changes'}
        </button>
      </div>
    </Modal>
  );
};
// Same rule as the HR dashboard: people on probation are working staff,
// and vendor and agent logins are not employees. (Payroll also keeps suspended staff and recent leavers.)
const isWorking = (e) => e.status === 'ACTIVE' || e.status === 'PROBATION';
const isStaff = (e) => !['VENDOR', 'AGENT'].includes(e.role);
const IN_TAB = {
  Active: (e) => isStaff(e) && isWorking(e),
  Inactive: (e) => isStaff(e) && !isWorking(e),
  Vendors: (e) => !isStaff(e),
  All: () => true,
};
const TABS = [['Active', 'Active'], ['Inactive', 'Inactive'], ['Vendors', 'Vendors and agents'], ['All', 'All']];

const RoleCard = ({ role, employees, onResetPass, onToggleStatus, onEditEmp, onDelete, mayDelete, waiting }) => {
  const [expanded, setExpanded] = useState(false);
  const displayEmps = expanded ? employees : employees.slice(0, 4);
  const hasMore = employees.length > 4;

  const getAvatarColor = (name) => {
    const colors = ['bg-blue-600', 'bg-emerald-600', 'bg-purple-600', 'bg-amber-500', 'bg-rose-600', 'bg-indigo-600'];
    const idx = name.charCodeAt(0) % colors.length;
    return colors[idx];
  };

  return (
    <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col h-max">
      <div className="border-b-2 border-slate-800 pb-3 mb-4">
        <h3 className="text-lg font-bold text-slate-800 tracking-tight">{(role || 'Unassigned').replace(/_/g, ' ')}</h3>
      </div>
      <div className="space-y-1">
        {displayEmps.map(emp => (
          <div key={emp._id} className="flex items-center justify-between py-3 border-b border-slate-50 last:border-0 group">
            <button
              type="button"
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
              onClick={() => onEditEmp(emp)}
            >
              <div className={`h-10 w-10 shrink-0 rounded-full flex items-center justify-center text-white font-bold text-sm shadow-sm overflow-hidden ${getAvatarColor(emp.name)}`}>
                {emp.profileImage ? (
                  <img src={`${BASE_URL}${emp.profileImage}`} alt={emp.name} className="w-full h-full object-cover" onError={(e) => e.target.style.display = 'none'} />
                ) : (
                  emp.name.split(' ').map(n=>n[0]).join('').slice(0,2)
                )}
              </div>
              <div className="min-w-0">
                <p className="break-words text-sm font-bold text-slate-700">{emp.name}</p>
                <p className="text-[11px] font-mono font-semibold text-slate-400 mt-0.5">#{emp.username || emp._id.toString().slice(-6)}</p>
                {waiting.has(String(emp._id)) && <p className="text-xs font-semibold text-gold-800">Delete: waiting for approval</p>}
                {emp.noticeUntil && isWorking(emp) && <p className="text-xs font-semibold text-gold-800">Last day {new Date(emp.noticeUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}</p>}
              </div>
            </button>
            <div className="flex shrink-0 items-center gap-3 pl-2">
              <button 
                onClick={() => onResetPass(emp)} 
                className="text-slate-300 hover:text-indigo-600 transition-colors" 
                title="Reset Password"
              >
                <KeyRound className="w-4 h-4" />
              </button>
              <button 
                type="button" role="switch" aria-checked={isWorking(emp)} aria-label={`Login of ${emp.name}`}
                onClick={() => onToggleStatus(emp)}
                className={`w-11 h-6 rounded-full p-1 cursor-pointer transition-colors flex items-center ${isWorking(emp) ? 'bg-emerald-500' : 'bg-slate-200'}`}
              >
                <div className={`w-4 h-4 bg-white rounded-full transition-transform shadow-sm ${isWorking(emp) ? 'translate-x-5' : 'translate-x-0'}`} />
              </button>
              {mayDelete(emp) && (
                <button type="button" onClick={() => onDelete(emp)} aria-label={`Delete ${emp.name}`} title="Delete" className="-m-2 grid h-9 w-9 place-items-center rounded-full text-slate-400 transition-colors hover:bg-stop-50 hover:text-stop-700">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {hasMore && (
        <button 
          onClick={() => setExpanded(!expanded)} 
          className="mt-4 text-xs font-bold text-blue-500 hover:text-blue-700 self-start italic"
        >
          {expanded ? '- less' : `+ ${employees.length - 4} more`}
        </button>
      )}
    </div>
  );
};

const HREmployees = ({ employees = [], onRefresh }) => {
  const { request } = useApi();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [said, setSaid] = useState('');
  const [view, setView] = useState('list'); // 'list' | 'add'
  const [search, setSearch] = useState('');
  const [resetEmp, setResetEmp] = useState(null);
  const [editEmp, setEditEmp] = useState(null);
  const [filterType, setFilterType] = useState('All'); // a key of IN_TAB
  const [settingsModal, setSettingsModal] = useState(null);

  const [statusChangeEmp, setStatusChangeEmp] = useState(null);
  const [deleteEmp, setDeleteEmp] = useState(null);
  const requests = useApi('/employee-removals');
  const waiting = new Set((requests.data?.data?.waiting || []).map((r) => String(r.person.id)));
  // HR cannot delete Admin, CEO or MD logins, and nobody deletes themselves.
  const mayDelete = (emp) => String(emp._id) !== String(user?._id) && !waiting.has(String(emp._id)) && (isAdmin(user) || !['ADMIN', 'MD_CEO', 'CEO', 'MD'].includes(emp.role));

  const { data: settingsData } = useApi('/settings');
  const uniqueRoles = settingsData?.roles || ROLES_ALLOWED;
  const uniqueDepts = settingsData?.departments || DEPTS;

  const isVendor = (emp) => emp.role === 'VENDOR';
  const statusDone = (text) => { setSaid(text); setStatusChangeEmp(null); onRefresh(); };
  // Someone on notice already has an exit: their last day is finished there.
  const handleToggleClick = (emp) => (emp.noticeUntil && isWorking(emp) ? navigate(`/hr/exit/${emp._id}`) : setStatusChangeEmp(emp));
  const switchVendorOff = async (payload) => {
    await request('PUT', `/employees/${statusChangeEmp._id}/status`, payload);
    statusDone(`${statusChangeEmp.name}'s login is off.`);
  };
  const openPerson = (emp) => (isVendor(emp) ? setEditEmp(emp) : navigate(`/hr/employees/${emp._id}`));

  if (view === 'add') {
    return <AddEmployeeForm onCancel={() => setView('list')} onCreated={() => { onRefresh(); }} uniqueRoles={uniqueRoles} uniqueDepts={uniqueDepts} />;
  }

  const filtered = employees.filter(e => {
    const matchesSearch = e.name.toLowerCase().includes(search.toLowerCase()) || (e.username||'').toLowerCase().includes(search.toLowerCase());
    return matchesSearch && IN_TAB[filterType](e);
  });

  // The people on screen, with contact and job details only: no ID numbers, salary or bank details.
  const downloadList = () => downloadCsv(`employees-${filterType.toLowerCase()}.csv`,
    ['Name', 'Login ID', 'Role', 'Department', 'Status', 'Phone', 'Email', 'Date of joining'],
    filtered.map((e) => [e.name, e.username, titleOf(e), e.department, e.status, e.phone, e.email, e.dateOfJoining ? new Date(e.dateOfJoining).toLocaleDateString('en-IN') : '']));

  const groupedEmployees = filtered.reduce((acc, emp) => {
    const role = emp.role || 'Unassigned';
    if (!acc[role]) acc[role] = [];
    acc[role].push(emp);
    return acc;
  }, {});

  // Sort roles to maintain consistent order
  const sortedRoles = Object.keys(groupedEmployees).sort();

  return (
    <div className="space-y-8 h-full flex flex-col animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 shrink-0">
        <div>
          <h1 className="text-4xl font-black text-slate-900 tracking-tight" style={{ fontFamily: 'Georgia, serif' }}>Employee Directory</h1>
          <p className="text-slate-500 font-medium mt-2">Manage employee records, roles, and system access.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex flex-wrap items-center bg-slate-100 rounded-3xl p-1 shadow-inner">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filterType === key}
                onClick={() => setFilterType(key)}
                className={`px-4 py-1.5 rounded-full text-xs font-bold transition-colors ${filterType === key ? 'bg-slate-800 text-white shadow' : 'text-slate-500 hover:text-slate-700'}`}
              >
                {label} <span className={`ml-1 text-[10px] px-1.5 py-0.5 rounded-full ${filterType === key ? 'bg-slate-600' : 'bg-slate-200'}`}>{employees.filter(IN_TAB[key]).length}</span>
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <button onClick={() => setSettingsModal('role')} className="btn-icon-sm bg-white text-indigo-600 border border-indigo-100 px-4 py-2 rounded-md font-bold text-sm hover:bg-indigo-50 transition-colors shadow-sm flex items-center gap-2">
              <Settings className="w-4 h-4" /> Roles
            </button>
            <button onClick={() => setSettingsModal('department')} className="btn-icon-sm bg-white text-indigo-600 border border-indigo-100 px-4 py-2 rounded-md font-bold text-sm hover:bg-indigo-50 transition-colors shadow-sm flex items-center gap-2">
              <Settings className="w-4 h-4" /> Departments
            </button>
          </div>

          <button type="button" onClick={downloadList} disabled={!filtered.length} className="bg-emerald-500 text-white px-5 py-2 rounded-md font-bold text-sm hover:bg-emerald-600 transition-colors shadow-sm disabled:opacity-50">
            Download Data
          </button>
          <button onClick={() => setView('add')} className="btn-icon-sm bg-blue-600 text-white px-5 py-2 rounded-md font-bold text-sm hover:bg-blue-700 transition-colors shadow-sm flex items-center gap-2">
            <Plus className="w-4 h-4" /> Add Employee
          </button>
        </div>
      </div>

      <Notice>{said}</Notice>
      <div className="flex-1 overflow-y-auto pb-8 custom-scrollbar">
        {filtered.length === 0 ? (
          <EmptyState icon={Search} title="No employees found" description="Try adjusting your search criteria or filters." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-start">
            {sortedRoles.map(role => (
              <RoleCard 
                key={role} 
                role={role} 
                employees={groupedEmployees[role]} 
                onResetPass={setResetEmp}
                onToggleStatus={handleToggleClick}
                onEditEmp={openPerson}
                onDelete={setDeleteEmp}
                mayDelete={mayDelete}
                waiting={waiting}
              />
            ))}
          </div>
        )}
      </div>

      {resetEmp && <ResetPasswordModal emp={resetEmp} onClose={() => setResetEmp(null)} />}
      {editEmp && <EditEmployeeModal emp={editEmp} employees={employees} onClose={() => setEditEmp(null)} onRefresh={onRefresh} uniqueDepts={uniqueDepts} />}
      {statusChangeEmp && !isWorking(statusChangeEmp) && <BackForm token={user?.token} person={statusChangeEmp} onClose={() => setStatusChangeEmp(null)} onDone={statusDone} />}
      {statusChangeEmp && isWorking(statusChangeEmp) && (isVendor(statusChangeEmp)
        ? <VendorOffForm emp={statusChangeEmp} onClose={() => setStatusChangeEmp(null)} onSubmit={switchVendorOff} />
        : <LeaveForm token={user?.token} person={statusChangeEmp} way="now" onClose={() => setStatusChangeEmp(null)} onDone={statusDone} />)}
      {deleteEmp && <DeletePerson user={user} person={deleteEmp} onClose={() => setDeleteEmp(null)} onDone={(text) => { setSaid(text); setDeleteEmp(null); requests.refetch(); onRefresh(); }} />}
      {settingsModal && <SettingsModal open={true} onClose={() => setSettingsModal(null)} type={settingsModal} />}
    </div>
  );
};

export default HREmployees;
