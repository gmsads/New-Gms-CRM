import { useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, X } from 'lucide-react';
import { hasDash, readDash, withoutDash } from '../../utils/dashLink';

/** Note at the top of a list opened from a dashboard chart, with a button to clear it. */
export default function DashFilterNote({ count }) {
  const location = useLocation();
  const navigate = useNavigate();
  if (!hasDash(location.search)) return null;
  const dash = readDash(location.search);
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
      <LayoutDashboard className="h-4 w-4 shrink-0" />
      <span className="flex-1 min-w-0">
        From the dashboard: <strong className="font-semibold">{dash.label || 'filtered list'}</strong>
        {typeof count === 'number' && <span className="text-blue-700"> ({count})</span>}
      </span>
      <button
        type="button"
        onClick={() => navigate(`${location.pathname}${withoutDash(location.search)}`, { replace: true })}
        className="inline-flex items-center gap-1 rounded-lg px-2.5 min-h-[2.25rem] font-medium text-blue-700 hover:bg-blue-100"
      >
        <X className="h-4 w-4" /> Clear
      </button>
    </div>
  );
}
