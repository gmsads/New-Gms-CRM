import DateInput from '../../../components/ui/DateInput';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  FileText, FileBadge, Receipt, RefreshCw, Send, Download, Eye, Save, AlertCircle, 
  History, Mail, ChevronRight, Calculator, User, Calendar, Briefcase, ChevronLeft, FileCheck
} from 'lucide-react';

let JSPDF_CACHE = null;
const getJSPDF = async () => {
  if (!JSPDF_CACHE) {
    const { default: jsPDF } = await import('jspdf');
    await import('jspdf-autotable');
    JSPDF_CACHE = jsPDF;
  }
  return JSPDF_CACHE;
};

const DOCUMENT_TYPES = [
  { id: 'payslip', title: 'Payslips', icon: Receipt, desc: 'Made in Payroll from attendance and salary, once Admin approves the month', color: 'bg-blue-50 text-blue-600' },
  { id: 'offer', title: 'Offer Letter', icon: FileText, desc: 'Create and send new candidate offers', color: 'bg-indigo-50 text-indigo-600' },
  { id: 'appointment', title: 'Appointment Letter', icon: FileBadge, desc: 'Official joining and employment letters', color: 'bg-emerald-50 text-emerald-600' },
  { id: 'experience', title: 'Experience Letter', icon: History, desc: 'Employment certificates for exiting staff', color: 'bg-amber-50 text-amber-600' },
  { id: 'relieving', title: 'Relieving Letter', icon: Send, desc: 'Final exit clearance documentation', color: 'bg-rose-50 text-rose-600' },
  { id: 'salary_certificate', title: 'Salary Certificate', icon: FileText, desc: 'Official proof of income and employment', color: 'bg-teal-50 text-teal-600' },
  { id: 'promotion', title: 'Promotion Letter', icon: RefreshCw, desc: 'Role and compensation upgrade letters', color: 'bg-purple-50 text-purple-600' },
  { id: 'transfer', title: 'Transfer Letter', icon: RefreshCw, desc: 'Location or department change letters', color: 'bg-cyan-50 text-cyan-600' },
  { id: 'warning', title: 'Warning Letter', icon: AlertCircle, desc: 'Disciplinary action and warning notices', color: 'bg-red-50 text-red-600' },
];

const HRDocuments = () => {
  const navigate = useNavigate();
  const [activeDoc, setActiveDoc] = useState(null);
  
  // Generic document state
  const [genericDocData, setGenericDocData] = useState({
    employeeName: '',
    date: new Date().toISOString().split('T')[0],
    subject: '',
    content: ''
  });

  const handleGenericChange = (e) => {
    const { name, value } = e.target;
    setGenericDocData(prev => ({ ...prev, [name]: value }));
  };

  const generateGenericPDF = async (typeTitle) => {
    const jsPDF = await getJSPDF();
    const doc = new jsPDF();
    const data = genericDocData;
    
    // Header
    doc.setFontSize(22);
    doc.setTextColor(30, 58, 138); 
    doc.text('COMPANY NAME', 105, 20, { align: 'center' });
    
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text('123 Business Avenue, Tech Park, City - 100000', 105, 28, { align: 'center' });
    doc.line(14, 32, 196, 32);

    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`Date: ${data.date}`, 14, 45);
    
    doc.text(`To,`, 14, 55);
    doc.setFont(undefined, 'bold');
    doc.text(`${data.employeeName || 'Employee Name'}`, 14, 62);
    doc.setFont(undefined, 'normal');
    
    if (data.subject) {
      doc.setFont(undefined, 'bold');
      doc.text(`Subject: ${data.subject}`, 14, 75);
      doc.setFont(undefined, 'normal');
    }
    
    // Content body
    const splitText = doc.splitTextToSize(data.content || `This is an official ${typeTitle}.`, 180);
    doc.text(splitText, 14, 90);
    
    // Signatures
    const finalY = Math.max(90 + (splitText.length * 6) + 30, 200);
    
    doc.text('For Company Name,', 14, finalY);
    doc.text('__________________', 14, finalY + 20);
    doc.text('Authorized Signatory', 14, finalY + 25);
    
    doc.save(`${data.employeeName || 'Employee'}_${typeTitle.replace(/\s+/g, '_')}.pdf`);
  };

  const handleSimulateAction = (action) => {
    alert(`Simulated: ${action}`);
  };

  const renderGenericForm = (docType) => (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label className="text-sm font-medium text-slate-700 flex items-center gap-2"><User size={16}/> Employee Name</label>
          <input type="text" name="employeeName" value={genericDocData.employeeName} onChange={handleGenericChange} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all" placeholder="John Doe" />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium text-slate-700 flex items-center gap-2"><Calendar size={16}/> Date</label>
          <DateInput name="date" value={genericDocData.date} onChange={handleGenericChange} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all" />
        </div>
      </div>
      
      <div className="space-y-1">
        <label className="text-sm font-medium text-slate-700 flex items-center gap-2"><FileText size={16}/> Subject</label>
        <input type="text" name="subject" value={genericDocData.subject} onChange={handleGenericChange} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all" placeholder={`Regarding ${docType.title}`} />
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium text-slate-700 flex items-center gap-2"><FileCheck size={16}/> Document Content</label>
        <textarea name="content" value={genericDocData.content} onChange={handleGenericChange} rows={8} className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all resize-none" placeholder={`Type the content of the ${docType.title} here...`}></textarea>
      </div>

      <div className="flex gap-4 pt-4 border-t border-slate-100 flex-wrap">
        <button onClick={() => handleSimulateAction(`Store ${docType.title} in History`)} className="btn-icon-sm px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-medium transition-colors flex items-center gap-2">
          <Save size={18}/> Store in History
        </button>
        <div className="flex-1 hidden sm:block"></div>
        <button onClick={() => handleSimulateAction(`Email ${docType.title}`)} className="btn-icon-sm px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-medium transition-colors flex items-center gap-2">
          <Mail size={18}/> Email
        </button>
        <button onClick={() => generateGenericPDF(docType.title)} className="btn-icon-sm px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-medium transition-colors flex items-center gap-2 shadow-lg shadow-blue-600/20">
          <Download size={18}/> Generate PDF
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="py-6 border-b border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3">
            <FileBadge className="text-blue-600" size={32} />
            Document Management
          </h1>
          <p className="text-slate-500 font-medium mt-1">Centralized hub for generating and managing employee documents.</p>
        </div>
        {activeDoc && (
          <button onClick={() => setActiveDoc(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-medium transition-colors flex items-center gap-2">
            <ChevronLeft size={18}/> Back to Documents
          </button>
        )}
      </div>

      {!activeDoc ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {DOCUMENT_TYPES.map(doc => {
            const Icon = doc.icon;
            return (
              <div 
                key={doc.id} 
                onClick={() => (doc.id === 'payslip' ? navigate('/payroll') : setActiveDoc(doc))}
                className="group p-6 bg-white rounded-3xl border border-slate-200 shadow-sm hover:shadow-xl hover:border-blue-200 transition-all cursor-pointer flex flex-col items-start gap-4 relative overflow-hidden"
              >
                <div className={`p-4 rounded-2xl ${doc.color} group-hover:scale-110 transition-transform`}>
                  <Icon size={28} />
                </div>
                <div>
                  <h3 className="font-bold text-xl text-slate-900 group-hover:text-blue-700 transition-colors">{doc.title}</h3>
                  <p className="text-slate-500 mt-1 line-clamp-2">{doc.desc}</p>
                </div>
                <div className="mt-auto pt-4 flex items-center text-blue-600 font-semibold opacity-0 group-hover:opacity-100 transition-opacity">
                  Generate <ChevronRight size={18} className="ml-1" />
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col lg:flex-row">
          <div className="lg:w-1/3 bg-slate-50 p-8 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
            <div className={`w-16 h-16 rounded-2xl ${activeDoc.color} flex items-center justify-center mb-6`}>
              <activeDoc.icon size={32} />
            </div>
            <h2 className="text-2xl font-bold text-slate-900 mb-2">{activeDoc.title}</h2>
            <p className="text-slate-500 mb-8">{activeDoc.desc}</p>
            
            <div className="space-y-4 mt-auto">
              <div className="flex items-center gap-3 text-sm text-slate-600 bg-white p-4 rounded-xl border border-slate-200">
                <Eye size={18} className="text-blue-500"/> Real-time preview available
              </div>
              <div className="flex items-center gap-3 text-sm text-slate-600 bg-white p-4 rounded-xl border border-slate-200">
                <History size={18} className="text-emerald-500"/> Documents are versioned
              </div>
            </div>
          </div>
          
          <div className="lg:w-2/3 p-8">
            {renderGenericForm(activeDoc)}
          </div>
        </div>
      )}
    </div>
  );
};

export default HRDocuments;
