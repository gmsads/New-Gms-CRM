// Matches backend/src/utils/supportScope.js.
import { isIntern, isTeamLead } from '../../utils/positions';

export const NOTICE_FULL_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'HR', 'IT', 'BRANCH_HEAD'];
export const NOTICE_TEAM_ROLES = ['SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];
// Roles that receive issues (their own team's, or their department's).
export const ISSUE_HANDLER_ROLES = [...NOTICE_FULL_ROLES, ...NOTICE_TEAM_ROLES, 'ACCOUNTS'];

export const canSendNotices = (u) => !isIntern(u) && (isTeamLead(u) || NOTICE_FULL_ROLES.includes(u?.role) || NOTICE_TEAM_ROLES.includes(u?.role));
export const handlesIssues = (u) => !isIntern(u) && (isTeamLead(u) || ISSUE_HANDLER_ROLES.includes(u?.role));

export const STATUS_LOOK = {
  Open: 'bg-gold-50 text-gold-800 ring-gold-200',
  'In progress': 'bg-ink-50 text-ink-700 ring-ink-200',
  Resolved: 'bg-go-50 text-go-700 ring-go-200',
  Closed: 'bg-paper-100 text-paper-600 ring-paper-200',
};
export const PRIORITY_LOOK = {
  Urgent: 'bg-stop-50 text-stop-700 ring-stop-200',
  Normal: 'bg-paper-50 text-paper-600 ring-paper-200',
  Low: 'bg-paper-50 text-paper-500 ring-paper-200',
};

export const timeAgo = (d) => {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
export const roleName = (r) => (r || '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
