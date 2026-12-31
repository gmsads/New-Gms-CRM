import React, { useState, useEffect } from 'react';
import { 
  Building2, Landmark, FileText, CheckCircle, Save, 
  RefreshCw, Settings as SettingsIcon, Calculator, Hash
} from 'lucide-react';
import { quotationApi } from '../../../../services/api';
import { useAuth } from '../../../../context/AuthContext';
import { useCompanyProfile } from '../../../../context/CompanyProfileContext';

// Tabs
import CompanyProfileTab from './tabs/CompanyProfileTab';
import BankAccountsTab from './tabs/BankAccountsTab';
import DocumentSettingsTab from './tabs/DocumentSettingsTab';
import NumberingTab from './tabs/NumberingTab';
import TaxSettingsTab from './tabs/TaxSettingsTab';

const SettingsLayout = () => {
  const { user } = useAuth();
  const { updateProfile } = useCompanyProfile();
  
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  
  const [activeTab, setActiveTab] = useState('company');
  const [saved, setSaved] = useState({}); // what the server holds, to mark pictures that are not saved yet

  // Complete Enterprise Settings State
  const [formData, setFormData] = useState({
    // Company Profile fields
    companyName: '',
    address: '',
    city: '',
    state: '',
    country: 'India',
    pincode: '',
    contactEmail: '',
    contactPhone: '',
    alternateMobile: '',
    website: '',
    gstin: '',
    panNumber: '',
    regNumber: '',
    cin: '',
    msme: '',
    logoUrl: '',
    authorizedSignatureUrl: '',
    sealUrl: '',
    watermarkUrl: '',
    footerLogoUrl: '',
    hiddenImages: [],
    
    // Legacy Fallbacks
    bankDetails: {},
    
    // Arrays and Nested Objects
    bankAccounts: [],
    
    documentNumbering: {
      quotation: { prefix: 'QT-', startNumber: 1000 },
      invoice: { prefix: 'INV-', startNumber: 1000 },
      order: { prefix: 'ORD-', startNumber: 1000 },
      receipt: { prefix: 'REC-', startNumber: 1000 },
      purchaseOrder: { prefix: 'PO-', startNumber: 1000 },
      deliveryChallan: { prefix: 'DC-', startNumber: 1000 }
    },

    taxSettings: {
      enableGst: true,
      defaultGstRate: 18,
      hsnCode: '',
      sacCode: '',
      stateCode: '',
      gstSlabs: []
    },
    
    // Document Configs
    termsAndConditions: [],
    footerNotes: '',
    defaultValidityDays: 15,
    qrCode: { enabled: false, upiId: '' }
  });

  const fetchConfig = async () => {
    if (!user?.token) return;
    setLoading(true);
    try {
      const res = await quotationApi.getTemplate(user.token);
      if (res.success && res.data) {
        setSaved(res.data);
        // Deep merge data to ensure missing objects don't break UI
        setFormData(prev => ({
          ...prev,
          ...res.data,
          bankAccounts: res.data.bankAccounts || prev.bankAccounts,
          documentNumbering: { ...prev.documentNumbering, ...(res.data.documentNumbering || {}) },
          taxSettings: { ...prev.taxSettings, ...(res.data.taxSettings || {}) },
          termsAndConditions: res.data.termsAndConditions?.length ? res.data.termsAndConditions : [''],
        }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, [user]);

  const handleSave = async () => {
    setSaving(true);
    try {
      // Saves to the server and updates the logo and details across the CRM.
      setSaved(await updateProfile(formData, user?.token));
      setToast('Settings saved');
      setTimeout(() => setToast(null), 3000);
    } catch (err) {
      console.error(err);
      alert('Failed to save settings: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const TABS = [
    { id: 'company', label: 'Company Profile', icon: Building2 },
    { id: 'banks', label: 'Bank Accounts', icon: Landmark },
    { id: 'documents', label: 'Document Settings', icon: FileText },
    { id: 'numbering', label: 'Document Numbering', icon: Hash },
    { id: 'tax', label: 'Tax & GST', icon: Calculator }
  ];

  if (loading) {
    return (
      <div className="flex justify-center items-center h-[80vh]">
        <RefreshCw className="h-8 w-8 text-indigo-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-[1600px] mx-auto flex flex-col lg:h-[calc(100vh-8rem)]">
      {toast && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto z-[100] bg-emerald-600 text-white px-5 py-3 rounded-xl font-semibold shadow-xl flex items-center gap-3" role="status">
          <CheckCircle className="h-5 w-5" /> {toast}
        </div>
      )}
      
      {/* Header */}
      <div className="flex justify-between items-start gap-3 border-b pb-5 shrink-0">
        <div>
          <h1 className="text-[26px] sm:text-[32px] leading-tight text-slate-900">Organization settings</h1>
          <p className="text-sm text-slate-500 mt-1 max-w-prose">Company details, bank accounts, tax and the numbering used on quotations and invoices.</p>
        </div>
        <button 
          onClick={handleSave} 
          disabled={saving}
          className="btn-icon-sm h-11 px-5 bg-indigo-600 text-white rounded-xl font-semibold text-sm flex items-center gap-2 hover:bg-indigo-700 transition-colors shrink-0 disabled:opacity-70"
        >
          {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? 'Saving...' : 'Save settings'}
        </button>
      </div>

      {/* Main Content Area */}
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-8 flex-1 mt-5 lg:mt-8 min-h-0">
        {/* Vertical Sidebar */}
        <nav aria-label="Settings sections" className="lg:w-64 flex lg:flex-col gap-1.5 lg:gap-2 shrink-0 overflow-x-auto -mx-4 px-4 lg:mx-0 lg:px-0 pb-1 lg:pb-0">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2.5 lg:gap-3 px-3.5 lg:px-4 py-2.5 lg:py-3.5 rounded-xl font-semibold text-sm transition-colors text-left whitespace-nowrap shrink-0 ${
                activeTab === tab.id 
                  ? 'bg-indigo-600 text-white' 
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <tab.icon className={`h-5 w-5 ${activeTab === tab.id ? 'text-indigo-200' : 'text-slate-400'}`} />
              {tab.label}
            </button>
          ))}
          </nav>

        {/* Tab Content */}
        <div className="flex-1 bg-white rounded-2xl border p-4 sm:p-6 lg:overflow-y-auto min-w-0">
          {activeTab === 'company' && <CompanyProfileTab formData={formData} setFormData={setFormData} saved={saved} onSave={handleSave} saving={saving} />}
          {activeTab === 'banks' && <BankAccountsTab formData={formData} setFormData={setFormData} />}
          {activeTab === 'documents' && <DocumentSettingsTab formData={formData} setFormData={setFormData} />}
          {activeTab === 'numbering' && <NumberingTab formData={formData} setFormData={setFormData} />}
          {activeTab === 'tax' && <TaxSettingsTab formData={formData} setFormData={setFormData} />}
        </div>
      </div>
    </div>
  );
};

export default SettingsLayout;
