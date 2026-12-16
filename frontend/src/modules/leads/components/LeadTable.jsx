import { Phone, MessageCircle, MessageSquare, Calendar, Eye } from 'lucide-react';

/**
 * LeadTable — the My Leads Desk list, laid out like the Prospects table:
 * one row per lead, client details first, action buttons on the right.
 * On phones the shared table-cards layout turns each row into a card.
 */

const PRIORITY = {
  Urgent: 'bg-stop-50 text-stop-700 border-stop-200',
  High: 'bg-gold-50 text-gold-700 border-gold-200',
  Medium: 'bg-ink-50 text-ink-700 border-ink-200',
  Low: 'bg-paper-100 text-paper-600 border-paper-200',
};

const STATUS = {
  New: 'bg-go-50 text-go-700',
  Interested: 'bg-ink-50 text-ink-700',
  Qualified: 'bg-ink-50 text-ink-700',
  Connected: 'bg-go-50 text-go-700',
  Converted: 'bg-go-600 text-white',
  Busy: 'bg-gold-50 text-gold-700',
  'Not Reachable': 'bg-gold-50 text-gold-700',
  Lost: 'bg-stop-50 text-stop-700',
};

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');

const ActionButton = ({ label, onClick, className, children }) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    onClick={(e) => { e.stopPropagation(); onClick(); }}
    className={`h-8 w-8 shrink-0 rounded-full grid place-items-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500/40 ${className}`}
  >
    {children}
  </button>
);

export default function LeadTable({ leads, onCall, onWhatsApp, onRemark, onFollowup, onDetails }) {
  return (
    <div className="bg-white rounded-2xl border border-paper-200 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm md:min-w-[1080px] md:[&_td]:whitespace-nowrap">
          <thead className="bg-paper-50 border-b border-paper-200 text-xs font-semibold text-paper-500">
            <tr>
              <th className="px-4 py-3.5 bg-paper-50 md:sticky md:left-0 md:z-10 md:w-[17rem] md:min-w-[17rem] md:shadow-[6px_0_8px_-6px_rgba(15,23,42,0.18)]">Client</th>
              <th className="px-3 py-3.5 whitespace-nowrap">Added</th>
              <th className="px-3 py-3.5">Status</th>
              <th className="px-3 py-3.5">Priority</th>
              <th className="px-3 py-3.5">Source</th>
              <th className="px-3 py-3.5">City</th>
              <th className="px-3 py-3.5 whitespace-nowrap">Last follow-up</th>
              <th className="px-4 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-paper-100">
            {leads.map((ld) => {
              const name = ld.contactPerson || ld.companyName || ld.phone || 'Lead';
              const initial = (name.trim()[0] || 'L').toUpperCase();
              return (
                <tr key={ld._id} onClick={() => onDetails(ld)} className="group cursor-pointer hover:bg-paper-50 transition-colors">
                  <td className="px-4 py-3.5 bg-white group-hover:bg-paper-50 transition-colors md:sticky md:left-0 md:z-10 md:w-[17rem] md:min-w-[17rem] md:shadow-[6px_0_8px_-6px_rgba(15,23,42,0.18)]">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 shrink-0 rounded-full bg-paper-900 text-white grid place-items-center text-sm font-semibold" aria-hidden="true">{initial}</span>
                      <div className="min-w-0 max-w-[12.5rem]">
                        <div className="font-semibold text-paper-900 truncate">{name}</div>
                        {ld.companyName && ld.contactPerson && <div className="text-xs text-paper-500 truncate">{ld.companyName}</div>}
                        <div className="text-xs text-paper-500 tabular-nums">{ld.phone}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3.5 whitespace-nowrap text-paper-600 tabular-nums">{fmt(ld.assignedDate || ld.createdAt)}</td>
                  <td className="px-3 py-3.5">
                    <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS[ld.currentStatus] || 'bg-paper-100 text-paper-700'}`}>{ld.currentStatus || 'New'}</span>
                  </td>
                  <td className="px-3 py-3.5">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${PRIORITY[ld.priority] || PRIORITY.Medium}`}>{ld.priority || 'Medium'}</span>
                  </td>
                  <td className="px-3 py-3.5">
                    {ld.source ? <span className="inline-block max-w-[9rem] truncate align-middle rounded-md bg-paper-100 px-2 py-0.5 text-xs text-paper-700" title={ld.source}>{ld.source}</span> : '-'}
                  </td>
                  <td className="px-3 py-3.5 text-paper-600">{ld.city || ld.state || '-'}</td>
                  <td className="px-3 py-3.5 text-paper-600">
                    <div className="whitespace-nowrap tabular-nums">{fmt(ld.lastFollowUpDate)}</div>
                    {ld.lastRemark && <div className="text-xs text-paper-500 max-w-[14rem] truncate" title={ld.lastRemark}>{ld.lastRemark}</div>}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center justify-end gap-1">
                      <ActionButton label={`Call ${name}`} onClick={() => onCall(ld)} className="bg-go-50 text-go-700 hover:bg-go-600 hover:text-white"><Phone className="h-4 w-4" /></ActionButton>
                      <ActionButton label={`WhatsApp ${name}`} onClick={() => onWhatsApp(ld)} className="bg-go-50 text-go-700 hover:bg-go-600 hover:text-white"><MessageCircle className="h-4 w-4" /></ActionButton>
                      <ActionButton label="Add remark" onClick={() => onRemark(ld)} className="bg-paper-100 text-paper-600 hover:bg-paper-200"><MessageSquare className="h-4 w-4" /></ActionButton>
                      <ActionButton label="Schedule follow-up" onClick={() => onFollowup(ld)} className="bg-paper-100 text-paper-600 hover:bg-paper-200"><Calendar className="h-4 w-4" /></ActionButton>
                      <ActionButton label="View details" onClick={() => onDetails(ld)} className="bg-ink-50 text-ink-700 hover:bg-ink-600 hover:text-white"><Eye className="h-4 w-4" /></ActionButton>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
