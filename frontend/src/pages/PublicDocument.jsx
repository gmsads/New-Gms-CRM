// The page a client opens from the link in a quotation or invoice message. No login:
// the signed token in the address lets them see that one document and save it as a PDF.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2, FileX2 } from 'lucide-react';
import { CompanyProfileOverride } from '../context/CompanyProfileContext';
import { ViewQuotationModal, ViewInvoiceModal } from '../components/common/DocumentPreviews';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function PublicDocument() {
  const { token } = useParams();
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    let live = true;
    fetch(`${API}/public/documents/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok || !body.success) setState({ error: body.message || 'This link could not be opened.' });
        else setState({ data: body.data });
      })
      .catch(() => live && setState({ error: 'Could not reach the server. Check your internet and try again.' }));
    return () => { live = false; };
  }, [token]);

  useEffect(() => {
    const d = state.data;
    if (!d) return;
    const num = d.type === 'quotation' ? (d.document.quotationId || d.document.quotationNumber) : d.document.invoiceNumber;
    document.title = `${d.type === 'quotation' ? 'Quotation' : 'Invoice'} ${num || ''} · ${d.profile?.companyName || ''}`.trim();
  }, [state.data]);

  if (state.loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500"><Loader2 className="h-5 w-5 animate-spin mr-2" />Opening document…</div>;
  }
  if (state.error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-6 text-center bg-slate-50">
        <FileX2 className="h-10 w-10 text-slate-400" />
        <h1 className="text-lg font-bold text-slate-900">Document not available</h1>
        <p className="text-sm text-slate-600 max-w-sm">{state.error}</p>
      </div>
    );
  }
  const { type, document: doc, profile } = state.data;
  return (
    <CompanyProfileOverride profile={profile}>
      <div className="min-h-screen bg-slate-100">
        {type === 'quotation'
          ? <ViewQuotationModal quotation={doc} clientView />
          : <ViewInvoiceModal order={doc} clientView />}
      </div>
    </CompanyProfileOverride>
  );
}
