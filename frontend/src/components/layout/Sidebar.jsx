import React, { useState, useEffect, useRef } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, Megaphone, CheckSquare, Settings,
  PieChart, Sunrise, ClipboardList, Navigation, Briefcase, FileText, Palette, Truck, Server, X, ShieldCheck, ShieldAlert,
  Clock, ShoppingCart, Calendar, IndianRupee, Handshake, BarChart2, Search, AlertCircle, CheckCircle,
  ChevronDown, ChevronRight, UserPlus, UserMinus, Quote, Package, Target, Bell, Eye, LifeBuoy, Inbox,
  Image as ImageIcon, ArrowRightLeft, Crown, MapPin, Activity, PhoneCall, Zap, Link2, Building2, Landmark, Printer, Wrench, BookOpen,
  MessageCircle, Wallet, Laptop, DoorOpen, TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCompanyProfile } from '../../context/CompanyProfileContext';
import useDesignRole from '../../modules/design/useDesignRole';
import api, { orderApi, appointmentApi, approvalApi, paymentApi, analyticsApi, vendorApprovalApi, employeeDeleteApi, clientApprovalApi, promotionApi, clientUpdatesApi, inboxApi } from '../../services/api';
import { isTeamLead, titleOf } from '../../utils/positions';
import { canSendNotices, handlesIssues } from '../../modules/support/supportRoles';

export const getRoleDashboardPath = (role) => {
  if (!role) return '/';
  switch (role) {
    case 'SALES_MANAGER':
    case 'SR_SALES_MANAGER':
      return '/manager';
    case 'PRODUCTION_MANAGER':
      return '/production/manager';
    case 'PRODUCTION_EXEC':
      return '/production/executive';
    case 'SERVICE_MANAGER':
      return '/service/manager';
    case 'SERVICE_EXEC':
      return '/service/executive';
    case 'DESIGNER':
    case 'OPERATION_EXEC':
      return '/design';
    case 'HR':
      return '/hr/dashboard';
    case 'IT':
      return '/it';
    case 'DIGITAL_MARKETING':
    case 'VIDEOGRAPHER':
      return '/work';
    case 'VENDOR':
      return '/vendors';
    default:
      return '/';
  }
};

const menuConfig = [
  { title: 'Dashboard',        icon: LayoutDashboard, path: '/',          roles: ['ALL'] },
  { title: 'My Work',          icon: CheckSquare,     path: '/work',      roles: ['IT'] },
  { 
    title: 'Tele Sales & Leads', 
    icon: PhoneCall, 
    path: '/telecrm/my-reports', 
    roles: ['ADMIN','MD_CEO','COO','BRANCH_HEAD','BRANCH_MANAGER','SALES_MANAGER','SR_SALES_MANAGER','SALES_EXEC','SR_SALES_EXEC','AGENT'],
    subItems: [
      { title: 'Reports', path: '/telecrm/my-reports', icon: BarChart2 },
      { title: 'Lead Pool Master', path: '/telecrm/pool', icon: Users },
      { title: 'Campaign Engine', path: '/telecrm/campaigns', icon: Megaphone },
      { title: 'Bulk Import', path: '/telecrm/import', icon: FileText },
      { title: 'Calls', path: '/calls', icon: PhoneCall },
      { title: 'KPI Dashboard', path: '/telecrm/dashboard', icon: LayoutDashboard },
      { title: 'Reports Deck', path: '/telecrm/reports', icon: PieChart }
    ]
  },
  { title: 'Clients & Leads',  icon: Users,           path: '/clients',   roles: ['ADMIN','SALES_MANAGER','SR_SALES_MANAGER','AGENT'] },
  { title: 'Campaigns',        icon: Megaphone,       path: '/campaigns', roles: ['ADMIN','SALES_MANAGER','OPERATION_MANAGER','AGENT'] },
  { title: 'Field Operations', icon: Truck,           path: '/field',     roles: ['ADMIN','FIELD_EXEC','SALES_MANAGER','SR_SALES_MANAGER','OPERATION_MANAGER'] },
  { title: 'Team Attendance',  icon: Clock,           path: '/attendance', roles: ['COO','BRANCH_HEAD','OPERATION_MANAGER','TEAM_LEAD'] },
  { title: 'Work Handover',    icon: ArrowRightLeft,  path: '/handover',  roles: ['COO','BRANCH_HEAD','OPERATION_MANAGER','TEAM_LEAD'] },
  { title: 'Handed to Me',     icon: ArrowRightLeft,  path: '/handover',  roles: ['OPERATION_EXEC','IT','DIGITAL_MARKETING','VIDEOGRAPHER'] },
  { title: 'Assign Targets',   icon: Target,          path: '/operations/targets', roles: ['COO','BRANCH_HEAD'] },
  { title: 'Field Visits',     icon: MapPin,          path: '/reports/field-visits', roles: ['CEO','COO','BRANCH_HEAD','BRANCH_MANAGER','OPERATION_MANAGER'] },
  { title: 'Daily Visit Reports', icon: Clock,        path: '/daily-reports', roles: ['ADMIN','MD_CEO','COO','BRANCH_HEAD','BRANCH_MANAGER','SALES_MANAGER','SR_SALES_MANAGER','OPERATION_MANAGER'] },
  { title: 'Workforce Intelligence', icon: Activity,  path: '/workforce-timeline', roles: ['ADMIN','MD_CEO','COO','BRANCH_HEAD','BRANCH_MANAGER','OPERATION_MANAGER','HR'] },
  { title: 'Design Assets',    icon: Palette,         path: '/design',    roles: ['ADMIN','DESIGNER','OPERATION_EXEC'] },
  { title: 'Design Team',      icon: Users,           path: '/design/assign', roles: ['CEO','COO','BRANCH_HEAD','OPERATION_MANAGER'] },
  { title: 'Vendor Approvals', icon: ShieldCheck,     path: '/vendor-approvals', roles: ['CEO','COO','BRANCH_HEAD'] },
  { title: 'Client Approvals', icon: ShieldAlert,     path: '/client-approvals', roles: ['BRANCH_HEAD'] },
  { title: 'Employee Deletes', icon: UserMinus,       path: '/employee-deletes', roles: ['BRANCH_HEAD'] },
  { title: 'Promotions',       icon: TrendingUp,      path: '/promotions', roles: ['BRANCH_HEAD'] },
  { title: 'Tasks',            icon: CheckSquare,     path: '/tasks',     roles: ['ALL'] },
  { title: 'My Leaves',        icon: Calendar,        path: '/leaves',    roles: ['ALL'] },
  { 
    title: 'HR & Team',        
    icon: Briefcase,        
    path: '/hr',        
    roles: ['ADMIN','MD_CEO','HR'],
    subItems: [
      { title: 'Dashboard',   path: '/hr/dashboard',   icon: LayoutDashboard },
      { title: 'Employees',   path: '/hr/employees',   icon: Users },
      { title: 'Inactive Employees', path: '/hr/inactive', icon: Users },
      { title: 'Promotions', path: '/promotions', icon: TrendingUp },
      { title: 'Employee Deletes', path: '/employee-deletes', icon: UserMinus },
      { title: 'Recruitment', path: '/hr/recruitment', icon: UserPlus },
      { title: 'Letters',     path: '/hr/documents',   icon: FileText },
      { title: 'Company Items', path: '/hr/assets',    icon: Laptop },
      { title: 'Payroll',     path: '/payroll',        icon: Wallet },
      { title: 'Compensation',path: '/hr/compensation',icon: IndianRupee },
      { title: 'Attendance', path: '/attendance', icon: Clock },
      { title: 'Branches', path: '/attendance/branches', icon: MapPin },
      { title: 'Leave',       path: '/hr/leave',       icon: Calendar },
      { title: 'Performance', path: '/hr/performance', icon: BarChart2 },
      { title: 'Training',    path: '/hr/training',    icon: CheckSquare },
      { title: 'People Leaving', path: '/hr/exit',     icon: DoorOpen },
      { title: 'Work Handover', path: '/handover',     icon: ArrowRightLeft },
      { title: 'Reports',     path: '/hr/reports',     icon: PieChart }
    ]
  },
  { title: 'View Orders',           icon: ShoppingCart,    path: '/orders',    roles: ['ADMIN','MD_CEO','BRANCH_HEAD','SALES_MANAGER','SR_SALES_MANAGER','ACCOUNTS'] },
  { title: 'Approvals',        icon: ShieldCheck,     path: '/approvals', roles: ['ADMIN','MD_CEO','SALES_MANAGER','SR_SALES_MANAGER','ACCOUNTS'] },
  { title: 'Appointments',     icon: Calendar,        path: '/appointments', roles: ['ADMIN','MD_CEO','SALES_MANAGER','SR_SALES_MANAGER'] },
  { title: 'Assigned Appointments', icon: Calendar,   path: '/assigned-appointments', roles: ['ADMIN','MD_CEO','SALES_MANAGER','SR_SALES_MANAGER','FIELD_EXEC'] },
  { 
    title: 'Product Management',   
    icon: Package,         
    path: '/product-management', 
    roles: ['ADMIN','SALES_MANAGER','SR_SALES_MANAGER','MD_CEO'],
    subItems: [
      { title: 'Product Catalog', path: '/product-management', icon: Package },
      { title: 'Cost Master',    path: '/cost-management',    icon: IndianRupee },
    ]
  },
  { 
    title: 'Invoice Management',   
    icon: FileText,         
    path: '/invoice-management', 
    roles: ['ADMIN','MD_CEO','ACCOUNTS'],
    subItems: [
      { title: 'Invoices & Billing', path: '/invoice-management/list', icon: FileText },
      { title: 'Invoice Branding', path: '/invoice-management/changes', icon: Settings },
    ]
  },
  { title: 'Catalog',          icon: FileText,        path: '/brochures',   roles: ['ADMIN','MD_CEO','SALES_MANAGER','SR_SALES_MANAGER','SALES_EXEC','SR_SALES_EXEC'] },
  { title: 'Quotations',       icon: Quote,           path: '/quotations',  roles: ['ADMIN','MD_CEO','SALES_MANAGER','SR_SALES_MANAGER','FIELD_EXEC','AGENT'] },
  { title: 'HR Control Panel', icon: ShieldCheck,     path: '/admin-hr',  roles: ['ADMIN','MD_CEO'] },
  { title: 'Vendor Portal',    icon: FileText,        path: '/vendors',   roles: ['ADMIN','VENDOR','OPERATION_MANAGER'] },
  { title: 'Analytics',        icon: PieChart,        path: '/analytics', roles: ['ADMIN','SALES_MANAGER','SR_SALES_MANAGER','OPERATION_MANAGER'] },
  { title: 'IT & Systems',     icon: Server,          path: '/it',        roles: ['ADMIN','IT'] },
  { 
    title: 'Settings',         
    icon: Settings,        
    path: '/settings',  
    roles: ['ADMIN', 'MD_CEO'],
    subItems: [
      { title: 'Organization Settings', path: '/settings', icon: Building2 },
      { title: 'Quotation Management', path: '/quotation-management/changes', icon: Quote },
      { title: 'Invoice Management', path: '/invoice-management/changes', icon: FileText }
    ]
  },
  { title: 'Integrations',     icon: Settings,        path: '/settings/integrations', roles: ['ADMIN', 'MD_CEO'] },
];

// Admin and MD/CEO menu, one group per department. Every page has exactly one home here.
// `section` adds a small heading above the first item of each section.
// Sub-item titles double as permission keys (see permissionMapping), so keep them stable.
const adminMenuConfig = [
  { section: 'Overview', title: 'Dashboard', icon: LayoutDashboard, path: '/' },
  {
    section: 'Overview',
    title: 'Reports',
    icon: PieChart,
    path: '/reports',
    subItems: [
      { title: "Owner's Daily Report", path: '/reports/owner-daily', icon: Sunrise },
      { title: 'Team Performance', path: '/hr/performance', icon: Target },
      { title: 'Daily Sales Report', path: '/reports/sales-daily', icon: ClipboardList },
      { title: 'Settlements', path: '/finance/settlements', icon: Handshake },
      { title: 'Field Visits', path: '/reports/field-visits', icon: MapPin },
      { title: 'Field Tracking', path: '/reports/field-tracking', icon: Navigation },
      { title: 'Conversion Analytics', path: '/analytics/conversion', icon: BarChart2 },
      { title: 'HR Reports', path: '/hr/reports', icon: Users },
    ]
  },
  {
    section: 'Departments',
    title: 'Sales',
    icon: Users,
    path: '/sales-management',
    subItems: [
      { title: 'Prospects', path: '/clients', icon: Users },
      { title: 'Appointments', path: '/appointments', icon: Calendar },
      { title: 'Assigned Appointments', path: '/assigned-appointments', icon: Calendar },
      { title: 'Quotations', path: '/quotation-management/list', icon: Quote },
      { title: 'View Orders', path: '/orders', icon: ShoppingCart },
      { title: 'Order Verification', path: '/approvals/order-verification', icon: ShieldCheck },
      { title: 'Product Catalog', path: '/product-management', icon: Package },
      { title: 'Cost Master', path: '/cost-management', icon: IndianRupee },
      { title: 'Catalogs', path: '/brochures', icon: FileText },
      { title: 'Sales Reports', path: '/analytics', icon: PieChart }
    ]
  },
  {
    section: 'Departments',
    title: 'Tele Sales & Leads',
    icon: PhoneCall,
    path: '/telecrm',
    subItems: [
      { title: 'Lead Pool Master', path: '/telecrm/pool', icon: Users },
      { title: 'Campaign Engine', path: '/telecrm/campaigns', icon: Megaphone },
      { title: 'Bulk Import', path: '/telecrm/import', icon: FileText },
      { title: 'Calls', path: '/calls', icon: PhoneCall },
      { title: 'KPI Dashboard', path: '/telecrm/dashboard', icon: LayoutDashboard },
      { title: 'Reports', path: '/telecrm/my-reports', icon: BarChart2 },
      { title: 'Reports Deck', path: '/telecrm/reports', icon: PieChart }
    ]
  },
  {
    section: 'Departments',
    title: 'Design',
    icon: Palette,
    path: '/design',
    subItems: [
      { title: 'Design Work', path: '/design', icon: Palette },
      { title: 'Design Team', path: '/design/assign', icon: Users },
      { title: 'Design Assets', path: '/design/assets', icon: ImageIcon }
    ]
  },
  {
    section: 'Departments',
    title: 'Production',
    icon: Printer,
    path: '/production/manager',
    subItems: [
      { title: 'Production Overview', path: '/production/manager', icon: LayoutDashboard },
      { title: 'Production Board', path: '/production/manager/queue', icon: Target },
      { title: 'Print Files', path: '/production/manager/files', icon: FileText },
      { title: 'Handover', path: '/production/manager/handover', icon: Truck },
      { title: 'Production Reports', path: '/production/manager/reports', icon: BarChart2 }
    ]
  },
  {
    section: 'Departments',
    title: 'Services & Installation',
    icon: Wrench,
    path: '/service/manager',
    subItems: [
      { title: 'Service Overview', path: '/service/manager/overview', icon: LayoutDashboard },
      { title: 'Service Queue', path: '/service/manager/queue', icon: Target },
      { title: 'Scheduled Services', path: '/service/manager/scheduled', icon: Calendar },
      { title: 'Active Services', path: '/service/manager/active', icon: Clock },
      { title: 'Labour', path: '/service/manager/labour', icon: Users },
      { title: 'Vehicles', path: '/service/manager/vehicles', icon: Truck },
      { title: 'Vendor Management', path: '/vendors', icon: Truck },
      { title: 'Vendor Approvals', path: '/vendor-approvals', icon: ShieldCheck },
      { title: 'Service Reports', path: '/service/manager/reports/service', icon: BarChart2 }
    ]
  },
  {
    section: 'Departments',
    title: 'Accounts & Finance',
    icon: IndianRupee,
    path: '/finance',
    subItems: [
      { title: 'Payment Verification', path: '/approvals/payment-verification', icon: ShieldCheck },
      { title: 'Client Approvals', path: '/client-approvals', icon: ShieldAlert },
      { title: 'Advance Payment Approvals', path: '/approvals/advance-payments', icon: ShieldCheck },
      { title: 'Invoices', path: '/invoice-management/list', icon: FileText },
      { title: 'Transactions', path: '/finance/transactions', icon: IndianRupee },
      { title: 'Refunds', path: '/finance/refunds', icon: IndianRupee },
      { title: 'Settlements', path: '/finance/settlements', icon: Handshake },
      { title: 'Bank Accounts', path: '/finance/banks', icon: Landmark },
      { title: 'Cash Book', path: '/finance/cash-book', icon: BookOpen },
      { title: 'Vendor Payments', path: '/vendors/payments', icon: Truck },
      { title: 'Revenue Reports', path: '/analytics/revenue', icon: BarChart2 }
    ]
  },
  {
    section: 'Departments',
    title: 'HR & Employees',
    icon: Briefcase,
    path: '/hr',
    subItems: [
      { title: 'Employees', path: '/hr/employees', icon: Users },
      { title: 'Inactive Employees', path: '/hr/inactive', icon: Users },
      { title: 'Promotions', path: '/promotions', icon: TrendingUp },
      { title: 'Employee Deletes', path: '/employee-deletes', icon: UserMinus },
      { title: 'Recruitment', path: '/hr/recruitment', icon: UserPlus },
      { title: 'Attendance', path: '/attendance', icon: Clock },
      { title: 'Branches', path: '/attendance/branches', icon: MapPin },
      { title: 'Leave Management', path: '/hr/leave', icon: Calendar },
      { title: 'Training', path: '/hr/training', icon: CheckSquare },
      { title: 'Letters', path: '/hr/documents', icon: FileText },
      { title: 'Company Items', path: '/hr/assets', icon: Laptop },
      { title: 'Payroll', path: '/payroll', icon: Wallet },
      { title: 'Compensation', path: '/hr/compensation', icon: IndianRupee },
      { title: 'People Leaving', path: '/hr/exit', icon: DoorOpen },
      { title: 'Work Handover', path: '/handover', icon: ArrowRightLeft }
    ]
  },
  {
    section: 'Company',
    title: 'Management',
    icon: Crown,
    path: '/operations',
    subItems: [
      { title: 'Target Assignment', path: '/operations/targets', icon: Target },
      { title: 'Team Assignment', path: '/operations/teams', icon: Users },
      { title: 'Authority Access', path: '/operations/authority', icon: ShieldCheck },
      { title: 'Task Assignments', path: '/tasks', icon: CheckSquare },
      { title: 'Workforce Intelligence', path: '/workforce-timeline', icon: Activity },
      { title: 'Employee Daily Reports', path: '/enterprise-daily-work', icon: Briefcase },
      { title: 'Daily Visit Reports', path: '/daily-reports', icon: Clock },
      { title: 'Workflow Reports', path: '/analytics/workflow', icon: CheckSquare },
      {
        title: 'Audit & Logs',
        path: '/audit',
        icon: FileText,
        subItems: [
          { title: 'Activity Logs', path: '/audit/activity', icon: Clock },
          { title: 'Change History', path: '/audit/changes', icon: Settings },
          { title: 'Login History', path: '/audit/logins', icon: UserPlus },
          { title: 'Approval History', path: '/audit/approvals', icon: ShieldCheck }
        ]
      }
    ]
  },
  {
    section: 'Company',
    title: 'Communication Center',
    icon: Megaphone,
    path: '/communications',
    subItems: [
      { title: 'WhatsApp', path: '/communications/whatsapp', icon: Megaphone },
      { title: 'Email', path: '/communications/email', icon: FileText },
      { title: 'SMS', path: '/communications/sms', icon: Megaphone }
    ]
  },
  {
    section: 'Company',
    title: 'Settings',
    icon: Settings,
    path: '/settings',
    subItems: [
      { title: 'Organization Settings', path: '/settings', icon: Building2 },
      { title: 'Quotation Management', path: '/quotation-management/changes', icon: Quote },
      { title: 'Invoice Branding', path: '/invoice-management/changes', icon: FileText },
      { title: 'Integrations', path: '/settings/integrations', icon: Link2 }
    ]
  }
];
// ── Menu search ─────────────────────────────────────────────────────────────
// Every word typed must appear in the item's name or its parent's name. A parent that
// matches keeps all its sub-items; otherwise only the matching sub-items stay, and the
// parent opens so they are visible.
const wordsOf = (q) => q.toLowerCase().split(/\s+/).filter(Boolean);
const hits = (text, words) => words.every((w) => text.toLowerCase().includes(w));
const filterMenu = (items, query, parent = '') => {
  const words = wordsOf(query);
  if (!words.length) return items;
  return items.flatMap((item) => {
    const name = `${parent} ${item.title}`;
    if (!item.subItems?.length) return hits(name, words) ? [item] : [];
    if (hits(item.title, words)) return [{ ...item, forceOpen: true }];
    const subs = filterMenu(item.subItems, query, name);
    return subs.length ? [{ ...item, subItems: subs, forceOpen: true }] : [];
  });
};
const firstLink = (items) => {
  const item = items[0];
  if (!item) return null;
  return item.subItems?.length ? firstLink(item.subItems) : item.path;
};

/** True when one of these items (at any depth) links to the given page. */
const holdsPath = (items, pathname) => items.some((s) => s.path.split('?')[0] === pathname || (s.subItems?.length && holdsPath(s.subItems, pathname)));

// Count badges: a group shows the total of the badges inside it.
const badgeTotal = (item) => (item.subItems?.length
  ? item.subItems.reduce((s, sub) => s + badgeTotal(sub), 0)
  : Number(item.badge) || 0);
const withGroupBadges = (items) => items.map((item) => {
  if (!item.subItems?.length) return item;
  const subItems = withGroupBadges(item.subItems);
  const total = badgeTotal({ subItems });
  return { ...item, subItems, badge: total > 0 ? String(total) : null };
});
/** Shows the menu name with the searched words in bold. */
const Highlight = ({ text, query }) => {
  const words = wordsOf(query || '');
  if (!words.length) return text;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i} className="bg-transparent text-primary font-bold">{part}</mark> : part));
};

const NavItem = ({ item, setOpen, level = 0, query = '' }) => {
  const location = useLocation();
  const hasSubItems = item.subItems && item.subItems.length > 0;
  
  const currentPathWithSearch = location.pathname + (location.search || '');
  let isExactPathActive = currentPathWithSearch === item.path;
  
  // Special case: /followups defaults to prospects tab
  if (item.path === '/followups?tab=prospects' && currentPathWithSearch === '/followups') {
    isExactPathActive = true;
  }

  // A group counts as active (and opens) when the page shown is inside it.
  const isPathActive = isExactPathActive || location.pathname === item.path
    || (hasSubItems && (location.pathname.startsWith(item.path.split('?')[0]) || holdsPath(item.subItems, location.pathname)));
  const [ownExpanded, setExpanded] = useState(isPathActive);
  // While searching, a parent with matching sub-items stays open.
  const expanded = item.forceOpen || ownExpanded;

  const handleClick = (e) => {
    if (hasSubItems) {
      e.preventDefault();
      setExpanded(!ownExpanded);
    } else {
      setOpen(false);
    }
  };

  return (
    <div className="mb-1">
      <NavLink
        to={item.path}
        end={item.path === '/'}
        onClick={handleClick}
        className={() => `
          flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200
          ${(!hasSubItems && isExactPathActive) || (hasSubItems && isPathActive) ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}
        `}
        style={{ paddingLeft: `${12 + level * 16}px` }}
      >
        <item.icon className="h-4 w-4 shrink-0" />
        <span className="flex-1"><Highlight text={item.title} query={query} /></span>
        
        {item.badge && (
          <span className="bg-red-500 text-white text-[10px] font-bold rounded-full px-1.5 py-0.5 leading-none">
            {item.badge}
          </span>
        )}
        
        {hasSubItems && (
          expanded ? <ChevronDown className="h-4 w-4 opacity-50" /> : <ChevronRight className="h-4 w-4 opacity-50" />
        )}
      </NavLink>

      {hasSubItems && expanded && (
        <div className="mt-1 space-y-1 overflow-hidden animate-in slide-in-from-top-2 duration-200">
          {item.subItems.map(sub => (
            <NavItem key={sub.path} item={sub} setOpen={setOpen} level={level + 1} query={query} />
          ))}
        </div>
      )}
    </div>
  );
};

const Sidebar = ({ isOpen, setOpen }) => {
  const { user } = useAuth();
  const { profile } = useCompanyProfile();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);
  // Opening a menu item (or closing the drawer) also clears the search.
  const pick = (v) => { setOpen(v); if (v === false) setQuery(''); };
  
  // Design leads (designers trusted to assign work) get the Design Team page too.
  const designRole = useDesignRole(0, user?.role === 'DESIGNER');
  const [prospectCount, setProspectCount] = useState(0);
  const [orderCount, setOrderCount] = useState(0);
  const [appointmentCount, setAppointmentCount] = useState(0);
  const [teamAppointmentCount, setTeamAppointmentCount] = useState(0);
  const [appointmentFollowupCount, setAppointmentFollowupCount] = useState(0);
  const [approvalCount, setApprovalCount] = useState(0);            // orders + leaves waiting
  const [advanceApprovalCount, setAdvanceApprovalCount] = useState(0); // orders only (advance payment)
  const [vendorApprovalCount, setVendorApprovalCount] = useState(0);   // vendors + vehicles added by the service team
  const [clientApprovalCount, setClientApprovalCount] = useState(0); // clients with old dues, big settlements
  const [deleteCount, setDeleteCount] = useState(0);   // HR's requests to delete an employee
  const [promoteCount, setPromoteCount] = useState(0); // HR's requests to promote or change a role
  const [issueCount, setIssueCount] = useState(0);
  useEffect(() => {
    if (!user?.token || !handlesIssues(user)) return undefined;
    let live = true;
    api.get('/issues/inbox/count', user.token).then((r) => { if (live) setIssueCount(r.data?.open || 0); }).catch(() => {});
    return () => { live = false; };
  }, [user?.token, user?.role, user?.position]); // eslint-disable-line react-hooks/exhaustive-deps
  // Late orders waiting for a manager to decide what the client hears
  const decidesDelays = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'].includes(user?.role);
  const [lateCount, setLateCount] = useState(0);
  useEffect(() => {
    if (!user?.token || !decidesDelays) return undefined;
    let live = true;
    const load = () => clientUpdatesApi.delays(user.token).then((r) => { if (live) setLateCount(r.data?.length || 0); }).catch(() => {});
    load();
    window.addEventListener('refreshSidebarStats', load);
    return () => { live = false; window.removeEventListener('refreshSidebarStats', load); };
  }, [user?.token, decidesDelays]);
  // WhatsApp chats waiting for a person to reply
  const seesChats = ['ADMIN', 'MD_CEO', 'MD', 'CEO', 'COO', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'SALES_EXEC', 'SR_SALES_EXEC', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'].includes(user?.role);
  const [chatCount, setChatCount] = useState(0);
  useEffect(() => {
    if (!user?.token || !seesChats) return undefined;
    let live = true;
    const load = () => { if (!document.hidden) inboxApi.count(user.token).then((r) => { if (live) setChatCount(r.data?.needsReply || 0); }).catch(() => {}); };
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener('refreshSidebarStats', load);
    return () => { live = false; clearInterval(timer); window.removeEventListener('refreshSidebarStats', load); };
  }, [user?.token, seesChats]);
  const [paymentPendingCount, setPaymentPendingCount] = useState(0);
  const [orderVerificationCount, setOrderVerificationCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    const token = user.token;

    const fetchStats = () => {
      // ── Approvals (Combined Orders + Payments)
      if (['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'SALES_EXEC', 'SR_SALES_EXEC'].includes(user.role)) {
        approvalApi.stats(token).then(res => {
          if (res.success) {
            setApprovalCount(res.pendingCount);
            setAdvanceApprovalCount(res.details?.orders ?? 0);
          }
        }).catch(console.error);
      }

      if (['ADMIN', 'MD_CEO', 'ACCOUNTS', 'BRANCH_HEAD', 'SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER'].includes(user.role)) {
        clientApprovalApi.count(token).then(res => setClientApprovalCount(res.data || 0)).catch(console.error);
      }

      // ── Vendors and vehicles waiting for approval
      if (['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD'].includes(user.role)) {
        vendorApprovalApi.count(token).then(res => setVendorApprovalCount(res.data?.total || 0)).catch(console.error);
      }

      if (['ADMIN', 'MD_CEO', 'BRANCH_HEAD'].includes(user.role)) {
        promotionApi.count(token).then(res => setPromoteCount(res.data || 0)).catch(console.error);
        employeeDeleteApi.count(token).then(res => setDeleteCount(res.data || 0)).catch(console.error);
      }

      // ── Pending Payments (Accountant dashboard badge)
      if (['ACCOUNTS', 'ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER'].includes(user.role)) {
        paymentApi.pending(token).then(res => {
          if (res.success) setPaymentPendingCount(res.count || res.data?.length || 0);
        }).catch(console.error);
      }

      // ── Order Verifications
      if (['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER'].includes(user.role)) {
        orderApi.list({ verificationStatus: 'Pending', countOnly: 'true' }, token).then(res => {
          if (res.success) setOrderVerificationCount(res.totalCount ?? res.count ?? res.data?.length ?? 0);
        }).catch(console.error);
      }

      // ── Appointments
      if (['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'FIELD_EXEC', 'SALES_EXEC', 'SR_SALES_EXEC', 'AGENT'].includes(user.role)) {
        if (['ADMIN', 'MD_CEO'].includes(user.role)) {
          appointmentApi.stats(token).then(res => {
            if (res.success) setAppointmentCount(res.pendingCount);
          }).catch(console.error);
        }
        // Sales managers: their own appointments on 'Appointments', the team's on 'Team Appointments'.
        if (['SALES_MANAGER', 'SR_SALES_MANAGER'].includes(user.role)) {
          appointmentApi.stats({ scope: 'mine' }, token).then(res => {
            if (res.success) setAppointmentCount(res.pendingCount);
          }).catch(console.error);
          appointmentApi.stats({ scope: 'team' }, token).then(res => {
            if (res.success) setTeamAppointmentCount(res.pendingCount);
          }).catch(console.error);
        }
      }

      // ── Exec badges: counted on the server. These used to re-download the full
      // prospect and appointment lists every 30 s just to count them in the browser.
      const isExecBadgeRole = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC'].includes(user.role);
      if (isExecBadgeRole || user.role === 'AGENT') {
        analyticsApi.sidebarBadges(token).then(res => {
          if (!res.success) return;
          // Appointments menu is strictly for 'createdBy: me' across all roles
          setAppointmentCount(res.data.myAppointmentsNoRemark);
          if (isExecBadgeRole) {
            setProspectCount(res.data.followUpsDue);
            setAppointmentFollowupCount(res.data.activeAppointments);
          }
        }).catch(console.error);
      }

      if (isExecBadgeRole) {
        orderApi.list({ countOnly: 'true', hideCompleted: 'true' }, token).then(res => {
          if (res.success) setOrderCount(res.totalCount ?? res.count ?? res.data?.length ?? 0);
        }).catch(console.error);
      }
    };

    fetchStats();

    // Listen for custom event to refresh stats after verification
    const handleRefresh = () => fetchStats();
    window.addEventListener('refreshSidebarStats', handleRefresh);
    
    const interval = setInterval(fetchStats, 30000); // refresh every 30s
    return () => {
      clearInterval(interval);
      window.removeEventListener('refreshSidebarStats', handleRefresh);
    };
  }, [user]);

  

  const isSalesOrFieldExec = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'AGENT'].includes(user.role);
  const isAccountant = user.role === 'ACCOUNTS';

  const dynamicExecMenu = [
    { title: 'Dashboard',     icon: LayoutDashboard, path: '/',            badge: null },
    ...(user.role !== 'FIELD_EXEC' ? [{ 
      title: 'Tele Sales & Leads', 
      icon: PhoneCall, 
      path: '/telecrm/my-leads', 
      subItems: [
        { title: 'My Leads Desk', path: '/telecrm/my-leads', icon: Zap },
        { title: 'My Calls', path: '/calls', icon: PhoneCall },
        { title: 'My Reports', path: '/telecrm/my-reports', icon: BarChart2 }
      ]
    }] : []),
    ...(user.role === 'FIELD_EXEC' ? [
      { title: 'Field Visits', icon: Truck, path: '/field', badge: null },
      { title: 'My Route', icon: Navigation, path: '/reports/field-tracking', badge: null }
    ] : []),
    { title: 'Prospects',     icon: Users,           path: '/prospects',   badge: null },
    { 
      title: 'Follow-ups',    
      icon: Clock,           
      path: '/followups',   
      badge: prospectCount + orderCount + appointmentFollowupCount > 0 ? (prospectCount + orderCount + appointmentFollowupCount).toString() : null,
      subItems: [
        { title: 'Prospect Follow-ups', path: '/followups?tab=prospects', icon: Users, badge: prospectCount || null },
        { title: 'Order Follow-ups', path: '/followups?tab=orders', icon: ShoppingCart, badge: orderCount || null },
        { title: 'Appointment Follow-ups', path: '/followups?tab=appointments', icon: Calendar, badge: appointmentFollowupCount || null }
      ]
    },
    ...(user.role !== 'FIELD_EXEC' ? [{ title: 'Appointments',  icon: Calendar,        path: '/appointments',badge: appointmentCount > 0 ? appointmentCount.toString() : null }] : []),
    ...(user.role === 'FIELD_EXEC' ? [{ title: 'Assigned Appointments', icon: Calendar, path: '/assigned-appointments', badge: null }] : []),
    { title: 'View Orders',        icon: ShoppingCart,    path: '/orders',      badge: null },
    { title: 'Approvals',     icon: ShieldCheck,     path: '/approvals',   badge: approvalCount > 0 ? approvalCount.toString() : null },
    { title: 'Client Approvals', icon: ShieldAlert,  path: '/client-approvals', badge: clientApprovalCount > 0 ? String(clientApprovalCount) : null },
    { title: 'Catalog',       icon: FileText,        path: '/brochures',   badge: null },
    { title: 'Quotations',    icon: Quote,           path: '/quotations',  badge: null },
    { title: 'Leaves',        icon: Calendar,        path: '/leaves',    badge: null },
    { title: 'Handed to Me', icon: ArrowRightLeft, path: '/handover' },
    { title: 'Performance',   icon: BarChart2,       path: '/performance', badge: null },
    { title: 'My Day',        icon: ClipboardList,   path: '/reports/sales-daily', badge: null },
//     { title: 'Settings',      icon: Settings,        path: '/settings',    badge: null },
  ];

  const dynamicAccountantMenu = [
    { title: 'Dashboard',     icon: LayoutDashboard, path: '/',           badge: null },
    { title: 'View Orders',        icon: ShoppingCart,    path: '/orders',     badge: null },
    { title: 'Payments',      icon: IndianRupee,     path: '/approvals',  badge: paymentPendingCount > 0 ? paymentPendingCount.toString() : null },
    { title: 'Vendor Payments', icon: Truck,       path: '/vendors/payments', badge: null },
    { title: 'Bank Accounts', icon: Landmark,      path: '/finance/banks', badge: null },
    { title: 'Cash Book',     icon: BookOpen,      path: '/finance/cash-book', badge: null },
    { title: 'Transactions',  icon: IndianRupee,   path: '/finance/transactions', badge: null },
    { title: 'Refunds',       icon: IndianRupee,   path: '/finance/refunds', badge: null },
    { title: 'Client Approvals', icon: ShieldAlert, path: '/client-approvals', badge: clientApprovalCount > 0 ? String(clientApprovalCount) : null },
    { title: 'Settlements',   icon: Handshake,     path: '/finance/settlements', badge: null },
    { title: 'Revenue Reports', icon: BarChart2,   path: '/analytics/revenue', badge: null },
    { title: 'Salaries',      icon: Wallet,        path: '/payroll', badge: null },
    { title: 'Tasks',         icon: CheckSquare,     path: '/tasks',      badge: null },
    { title: 'Performance',   icon: BarChart2,       path: '/performance', badge: null },
//     { title: 'Settings',      icon: Settings,        path: '/settings',   badge: null },
  ];

  const dynamicDesignerMenu = [
    { title: 'Dashboard', icon: LayoutDashboard, path: '/design' },
    { 
      title: 'My Work', 
      icon: CheckSquare, 
      path: '/design/work',
      subItems: [
        { title: 'Assigned Services', path: '/design/work?tab=assigned', icon: FileText },
        { title: 'In Progress', path: '/design/work?tab=progress', icon: Clock },
        { title: 'Waiting Client Response', path: '/design/work?tab=waiting', icon: Clock },
        { title: 'Revisions', path: '/design/work?tab=revisions', icon: FileText },
        { title: 'Completed Services', path: '/design/work?tab=completed', icon: CheckSquare }
      ]
    },
    { 
      title: 'Service Workflow', 
      icon: Target, 
      path: '/design/workflow'
    },
    { title: 'Transfer Work', icon: ArrowRightLeft, path: '/design/transfer' },
    { title: 'Leave Request', icon: Calendar, path: '/leaves' },
    { title: 'Handed to Me', icon: ArrowRightLeft, path: '/handover' },
    ...(designRole.data?.canManage ? [{ title: 'Design Team', icon: Crown, path: '/design/assign' }] : []),
    { 
      title: 'Design Assets', 
      icon: Palette, 
      path: '/design/assets',
      subItems: [
        { title: 'Logos', path: '/design/assets?category=Logos', icon: ImageIcon },
        { title: 'Templates', path: '/design/assets?category=Templates', icon: FileText },
        { title: 'Fonts', path: '/design/assets?category=Fonts', icon: FileText },
        { title: 'Brand Kits', path: '/design/assets?category=Brand+Kits', icon: Palette },
        { title: 'Approved Designs Archive', path: '/design/work?tab=completed', icon: Package }
      ]
    },
    { 
      title: 'Communication', 
      icon: Megaphone, 
      path: '/design/communications',
      subItems: [
        { title: 'Client Interactions', path: '/design/communications/client', icon: Users },
        { title: 'Approval Proofs', path: '/design/communications/proofs', icon: ShieldCheck }
      ]
    },
    { 
      title: 'Reports', 
      icon: BarChart2, 
      path: '/design/reports',
      subItems: [
        { title: 'My Performance', path: '/design/reports/performance', icon: Target },
        { title: 'Productivity', path: '/design/reports/productivity', icon: BarChart2 }
      ]
    },
//     { title: 'Profile', icon: Settings, path: '/settings' }
  ];

  const dynamicProductionManagerMenu = [
    { title: 'Overview', icon: LayoutDashboard, path: '/production/manager' },
    {
      title: 'Production Board',
      icon: Target,
      path: '/production/manager/queue',
      subItems: [
        { title: 'Coming Up', path: '/production/manager/upcoming', icon: Clock },
        { title: 'In Queue', path: '/production/manager/queue', icon: Target },
        { title: 'Printing', path: '/production/manager/printing', icon: Clock },
        { title: 'Quality Check', path: '/production/manager/qc', icon: ShieldCheck },
        { title: 'Delayed', path: '/production/manager/issues', icon: AlertCircle }
      ]
    },
    { title: 'Handover', icon: Truck, path: '/production/manager/handover' },
    { title: 'Print Files', icon: FileText, path: '/production/manager/files' },
    { title: 'Reports', icon: BarChart2, path: '/production/manager/reports' },
    { title: 'Leave Request', icon: Calendar, path: '/leaves' },
    { title: 'Work Handover', icon: ArrowRightLeft, path: '/handover' },
    { title: 'Design Team', icon: Users, path: '/design/assign' },
//     { title: 'Profile', icon: Settings, path: '/settings' }
  ];

  const dynamicProductionExecMenu = [
    { title: 'My Jobs', icon: LayoutDashboard, path: '/production/executive' },
    { title: 'Print Files', icon: FileText, path: '/production/executive/files' },
    { title: 'Finished', icon: CheckSquare, path: '/production/executive/done' },
    { title: 'Leave Request', icon: Calendar, path: '/leaves' },
    { title: 'Handed to Me', icon: ArrowRightLeft, path: '/handover' },
//     { title: 'Profile', icon: Settings, path: '/settings' }
  ];

  const dynamicServiceManagerMenu = [
    { 
      title: 'Dashboard', 
      icon: LayoutDashboard, 
      path: '/service/manager',
      subItems: [
        { title: 'Service Overview', path: '/service/manager/overview', icon: LayoutDashboard },
        { title: 'Due Today', path: '/service/manager/due-today', icon: Clock },
        { title: 'Overdue Services', path: '/service/manager/overdue', icon: AlertCircle },
        { title: 'Delivery Risk Alerts', path: '/service/manager/risks', icon: ShieldCheck }
      ]
    },
    { 
      title: 'Service Management', 
      icon: Target, 
      path: '/service/manager/management',
      subItems: [
        { title: 'Coming Up', path: '/service/manager/upcoming', icon: Clock },
        { title: 'Service Queue', path: '/service/manager/queue', icon: Target },
        { title: 'Scheduled Services', path: '/service/manager/scheduled', icon: Calendar },
        { title: 'Active Services', path: '/service/manager/active', icon: Clock },
        { title: 'Delayed Services', path: '/service/manager/delayed', icon: AlertCircle },
        { title: 'Completed Services', path: '/service/manager/completed', icon: CheckSquare }
      ]
    },
    { 
      title: 'Resource Management', 
      icon: Users, 
      path: '/service/manager/resources',
      subItems: [
        { title: 'Labour Management', path: '/service/manager/labour', icon: Users },
        { title: 'Vendor Management', path: '/service/manager/vendors', icon: Truck },
        { title: 'Vehicle Management', path: '/service/manager/vehicles', icon: Truck }
      ]
    },
    { 
      title: 'Field Operations', 
      icon: MapPin, 
      path: '/service/manager/field',
      subItems: [
        { title: 'Site Visits', path: '/service/manager/site-visits', icon: MapPin },
        { title: 'Installation Tracking', path: '/service/manager/tracking', icon: Activity || FileText },
        { title: 'Client Confirmations', path: '/service/manager/confirmations', icon: CheckCircle },
        { title: 'Service Proofs', path: '/service/manager/proofs', icon: ImageIcon }
      ]
    },
    { 
      title: 'Reports & Analytics', 
      icon: BarChart2, 
      path: '/service/manager/reports',
      subItems: [
        { title: 'Service Performance', path: '/service/manager/reports/service', icon: BarChart2 },
        { title: 'Labour Performance', path: '/service/manager/reports/labour', icon: Users },
        { title: 'Vendor Performance', path: '/service/manager/reports/vendor', icon: Truck },
        { title: 'Delivery Compliance', path: '/service/manager/reports/compliance', icon: CheckCircle },
        { title: 'Delay Analysis', path: '/service/manager/reports/delays', icon: AlertCircle }
      ]
    },
    { title: 'Work Handover', icon: ArrowRightLeft, path: '/handover' },
  ];

  const dynamicServiceExecMenu = [
    { title: 'Dashboard', icon: LayoutDashboard, path: '/service/executive' },
    { title: 'My Tasks', icon: CheckSquare, path: '/service/executive/tasks' },
    { title: 'Active Services', icon: Clock, path: '/service/executive/active' },
    { title: 'Completed Services', icon: CheckCircle, path: '/service/executive/completed' },
    { title: 'Upload Proofs', icon: ImageIcon, path: '/service/executive/proofs' },
    { title: 'Client Confirmation', icon: CheckCircle, path: '/service/executive/confirmation' },
    { title: 'Vendor Management', icon: Truck, path: '/service/executive/vendors',
      subItems: [
        { title: 'Vendors', path: '/service/executive/vendors', icon: Building2 },
        { title: 'Vehicles', path: '/service/executive/vehicles', icon: Truck }
      ]
    },
    { title: 'Handed to Me', icon: ArrowRightLeft, path: '/handover' },
//     { title: 'Profile', icon: Settings, path: '/settings' }
  ];

  const dynamicHRMenu = [
    { title: 'Dashboard', path: '/hr/dashboard', icon: LayoutDashboard },
    { title: 'Employees', path: '/hr/employees', icon: Users },
    { title: 'Inactive Employees', path: '/hr/inactive', icon: Users },
    { title: 'Promotions', path: '/promotions', icon: TrendingUp },
    { title: 'Employee Deletes', path: '/employee-deletes', icon: UserMinus },
    { title: 'Recruitment', path: '/hr/recruitment', icon: UserPlus },
    { title: 'Letters', path: '/hr/documents', icon: FileText },
    { title: 'Company Items', path: '/hr/assets', icon: Laptop },
    { title: 'Payroll', path: '/payroll', icon: Wallet },
    { title: 'Compensation', path: '/hr/compensation', icon: IndianRupee },
    { title: 'Attendance', path: '/attendance', icon: Clock },
      { title: 'Branches', path: '/attendance/branches', icon: MapPin },
    { title: 'Leave Management', path: '/hr/leave', icon: Calendar },
    { title: 'Performance', path: '/hr/performance', icon: BarChart2 },
    { title: 'Training', path: '/hr/training', icon: CheckSquare },
    { title: 'People Leaving', path: '/hr/exit', icon: DoorOpen },
    { title: 'Work Handover', icon: ArrowRightLeft, path: '/handover' },
    { title: 'Reports', path: '/hr/reports', icon: PieChart },
//     { title: 'Settings', icon: Settings, path: '/settings' }
  ];

  const isSalesManager = user.role === 'SALES_MANAGER' || user.role === 'SR_SALES_MANAGER';
  const isAdminOrCeo = user.role === 'ADMIN' || user.role === 'MD_CEO';

  const smMyWorkMenu = [
    { title: 'Dashboard',     icon: LayoutDashboard, path: '/manager',            badge: null },
    { 
      title: 'Tele Sales & Leads', 
      icon: PhoneCall, 
      path: '/telecrm/my-leads', 
      subItems: [
        { title: 'My Leads Desk', path: '/telecrm/my-leads', icon: Zap },
        { title: 'Lead Pool Master', path: '/telecrm/pool', icon: Users },
        { title: 'Campaign Engine', path: '/telecrm/campaigns', icon: Megaphone },
        { title: 'Bulk Import', path: '/telecrm/import', icon: FileText },
        { title: 'Calls', path: '/calls', icon: PhoneCall },
        { title: 'KPI Dashboard', path: '/telecrm/dashboard', icon: LayoutDashboard },
        { title: 'Reports Deck', path: '/telecrm/reports', icon: PieChart }
      ]
    },
    { title: 'Prospects',     icon: Users,           path: '/prospects',   badge: null },
    { 
      title: 'Follow-ups',    
      icon: Clock,           
      path: '/followups',   
      badge: prospectCount + orderCount + appointmentFollowupCount > 0 ? (prospectCount + orderCount + appointmentFollowupCount).toString() : null,
      subItems: [
        { title: 'Prospect Follow-ups', path: '/followups?tab=prospects', icon: Users, badge: prospectCount || null },
        { title: 'Order Follow-ups', path: '/followups?tab=orders', icon: ShoppingCart, badge: orderCount || null },
        { title: 'Appointment Follow-ups', path: '/followups?tab=appointments', icon: Calendar, badge: appointmentFollowupCount || null }
      ]
    },
    { title: 'Appointments',  icon: Calendar,        path: '/appointments',badge: appointmentCount > 0 ? appointmentCount.toString() : null },
    { title: 'Assigned Appointments', icon: Calendar, path: '/assigned-appointments', badge: null },
    { title: 'Field Visits', icon: Truck, path: '/field', badge: null },
    { title: 'View Orders',        icon: ShoppingCart,    path: '/orders',      badge: null },
    { title: 'Approvals',     icon: ShieldCheck,     path: '/manager/my-approvals',   badge: approvalCount > 0 ? approvalCount.toString() : null },
    { title: 'Client Approvals', icon: ShieldAlert,  path: '/client-approvals', badge: clientApprovalCount > 0 ? String(clientApprovalCount) : null },
    { title: 'Catalog',       icon: FileText,        path: '/brochures',   badge: null },
    { title: 'Quotations',    icon: Quote,           path: '/quotations',  badge: null },
    { title: 'Leaves',        icon: Calendar,        path: '/leaves',    badge: null },
    { title: 'Performance',   icon: BarChart2,       path: '/performance', badge: null },
    { title: 'Team Attendance', icon: Clock,         path: '/attendance',  badge: null }
  ];

  const smTeamMenu = [
    { 
      title: 'Team Follow-ups', 
      icon: Clock,         
      path: '/manager/team-followups',
      subItems: [
        { title: 'Team Prospect Follow-ups', path: '/manager/team-followups?tab=prospects', icon: Users },
        { title: 'Team Order Follow-ups', path: '/manager/team-followups?tab=orders', icon: ShoppingCart },
        { title: 'Team Appointment Follow-ups', path: '/manager/team-followups?tab=appointments', icon: Calendar }
      ]
    },
    { title: 'Team Approvals',  icon: ShieldCheck,   path: '/manager/team-approvals' },
    { title: 'Team Appointments', icon: Calendar,    path: '/manager/team-appointments', badge: teamAppointmentCount > 0 ? teamAppointmentCount.toString() : null },
    { title: 'Team Day Report', icon: ClipboardList, path: '/reports/sales-daily' },
    { title: 'Team Field Visits', icon: MapPin, path: '/reports/field-visits' },
    { title: 'Team Field Tracking', icon: Navigation, path: '/reports/field-tracking' },
    { title: 'Team Daily Visit Reports', icon: Clock, path: '/daily-reports' },
    { title: 'Team Prospects',  icon: Users,         path: '/manager/team-prospects' },
    { title: 'Team Orders',     icon: ShoppingCart,  path: '/manager/team-orders' },
    { title: 'Team Catalogue Usage', icon: FileText, path: '/manager/team-catalogue' },
    { title: 'Team Quotations', icon: Quote,         path: '/manager/team-quotations' },
    { title: 'Work Handover', icon: ArrowRightLeft, path: '/handover' },
    { title: 'Team Leaves',     icon: Calendar,      path: '/manager/team-leaves' },
    { title: 'Team Performance',icon: BarChart2,     path: '/manager/team-performance' },
    { title: 'Team Targets',    icon: Target,        path: '/manager/team-targets' },
    { title: 'Assign Targets',  icon: Target,        path: '/operations/targets' },
    { title: 'Escalations',     icon: Eye,           path: '/manager/escalations' },
    { title: 'Team Calls', icon: PhoneCall, path: '/calls' },
    { title: 'Lead Allocation', icon: UserPlus,      path: '/manager/lead-allocation' },
  ];

  const permissionMapping = {
    'Target Assignment': 'TARGET_ASSIGNMENT',
    'Order Verification': 'ORDER_VERIFICATION',
    'Task Assignments': 'TASK_ASSIGNMENT',
    'Vendor Management': 'VENDOR_MANAGEMENT',
    'Quotation Management': 'QUOTATION_MANAGEMENT',
    'Payment Verification': 'PAYMENT_VERIFICATION',
    'Advance Payment Approvals': 'ADVANCE_APPROVAL',
    'Sales Reports': 'REPORTS_ACCESS',
    'Revenue Reports': 'REPORTS_ACCESS',
    'Product Catalog': 'INVENTORY_CATALOG',
    'Cost Master': 'INVENTORY_CATALOG',
    'Catalogs': 'INVENTORY_CATALOG',
    'Team Performance': 'REPORTS_ACCESS',
    'Workflow Reports': 'REPORTS_ACCESS',
    'Conversion Analytics': 'REPORTS_ACCESS',
    'My Leads Desk': 'TELESALES_LEADS',
    'Lead Pool Master': 'TELESALES_LEADS',
    'Campaign Engine': 'TELESALES_LEADS',
    'Bulk Import': 'TELESALES_LEADS',
    'Call Logs QA': 'TELESALES_LEADS',
    'KPI Dashboard': 'TELESALES_LEADS',
    'Reports Deck': 'TELESALES_LEADS',
  };

  const userPermKeys = user?.permissions?.map(p => p.key) || [];
  let dynamicPermissionsModules = [];

  if (!isAdminOrCeo && userPermKeys.length > 0) {
    adminMenuConfig.forEach(adminModule => {
      if (adminModule.subItems) {
        const permittedSubItems = adminModule.subItems.filter(sub => {
           let requiredPerm = permissionMapping[sub.title];
           if (sub.title === 'Reports' && adminModule.title === 'Tele Sales & Leads') {
             requiredPerm = 'TELESALES_LEADS';
           }
           return requiredPerm && userPermKeys.includes(requiredPerm);
        });
        
        if (permittedSubItems.length > 0) {
          // Avoid duplicating badge injection logic by reusing it here if needed,
          // but mostly these are simple links.
          dynamicPermissionsModules.push({
            ...adminModule,
            subItems: permittedSubItems
          });
        }
      }
    });
  }

  // Help & notices: everyone can raise an issue; managers also see issues raised to them
  // and can send notices.
  const helpMenu = [
    ...(['VENDOR', 'AGENT'].includes(user.role) ? [] : [{ title: 'My payslips', icon: Wallet, path: '/my-pay' }]),
    { title: 'Notifications', icon: Bell, path: '/notifications' },
    ...(canSendNotices(user) ? [{ title: 'Send notice', icon: Megaphone, path: '/notifications?tab=send' }] : []),
    ...(seesChats ? [{ title: 'WhatsApp chats', icon: MessageCircle, path: '/inbox', badge: chatCount > 0 ? String(chatCount) : null }] : []),
    ...(decidesDelays ? [{ title: 'Late orders', icon: AlertCircle, path: '/client-updates', badge: lateCount > 0 ? String(lateCount) : null }] : []),
    { title: 'Raise an issue', icon: LifeBuoy, path: '/issues' },
    ...(handlesIssues(user) ? [{ title: 'Issues to me', icon: Inbox, path: '/issues/inbox', badge: issueCount > 0 ? String(issueCount) : null }] : []),
  ];
  const shownHelp = filterMenu(helpMenu, query);
  const helpSection = shownHelp.length > 0 && (
    <>
      <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-muted-foreground px-3 mb-3 mt-4 border-t pt-6">
        Help &amp; notices
      </p>
      {shownHelp.map((item) => (
        <NavItem key={'help_' + item.path} item={item} setOpen={pick} query={query} />
      ))}
    </>
  );

  const filteredMenu = isAdminOrCeo 
    ? (() => {
        // Waiting-work counts on the pages that clear them; groups then show their total.
        const counts = {
          'Approvals': approvalCount,
          'Payment Verification': paymentPendingCount,
          'Advance Payment Approvals': advanceApprovalCount,
          'Order Verification': orderVerificationCount,
          'Vendor Approvals': vendorApprovalCount,
          'Client Approvals': clientApprovalCount,
          'Employee Deletes': deleteCount,
          'Promotions': promoteCount,
        };
        const put = (items) => items.map((it) => (it.subItems?.length
          ? { ...it, subItems: put(it.subItems) }
          : counts[it.title] > 0 ? { ...it, badge: String(counts[it.title]) } : it));
        return withGroupBadges(put(adminMenuConfig));
      })()
    : isSalesOrFieldExec
    ? dynamicExecMenu
    : isAccountant
    ? dynamicAccountantMenu
    : user.role === 'DESIGNER'
    ? dynamicDesignerMenu
    : user.role === 'PRODUCTION_MANAGER'
    ? dynamicProductionManagerMenu
    : user.role === 'PRODUCTION_EXEC'
    ? dynamicProductionExecMenu
    : user.role === 'SERVICE_MANAGER'
    ? dynamicServiceManagerMenu
    : user.role === 'SERVICE_EXEC'
    ? dynamicServiceExecMenu
    : user.role === 'HR'
    ? dynamicHRMenu
    : menuConfig
        .filter(item => item.roles.includes('ALL') || item.roles.includes(user.role) || (item.roles.includes('TEAM_LEAD') && isTeamLead(user)))
        // A team lead's Work Handover page also shows what was handed to them.
        .filter(item => item.title !== 'Handed to Me' || !isTeamLead(user))
        // Their Dashboard already is their task list.
        .filter(item => item.title !== 'Tasks' || !['DIGITAL_MARKETING', 'VIDEOGRAPHER'].includes(user.role))
        .map(item => {
          // Inject badges into main menuConfig items for Managers
          if (item.title === 'Approvals') return { ...item, badge: approvalCount > 0 ? approvalCount.toString() : null };
          if (item.title === 'Appointments') return { ...item, badge: appointmentCount > 0 ? appointmentCount.toString() : null };
          if (item.title === 'Vendor Approvals') return { ...item, badge: vendorApprovalCount > 0 ? String(vendorApprovalCount) : null };
          if (item.title === 'Client Approvals') return { ...item, badge: clientApprovalCount > 0 ? String(clientApprovalCount) : null };
          if (item.title === 'Promotions') return { ...item, badge: promoteCount > 0 ? String(promoteCount) : null };
          if (item.title === 'Employee Deletes') return { ...item, badge: deleteCount > 0 ? String(deleteCount) : null };
          return item;
        });

  // Menus narrowed to what was typed in the sidebar search.
  const shownMain = filterMenu(filteredMenu, query);
  const shownMyWork = filterMenu(smMyWorkMenu, query);
  const shownTeam = filterMenu(smTeamMenu, query);
  const shownPerms = filterMenu(dynamicPermissionsModules, query);
  const searching = wordsOf(query).length > 0;
  const noMatch = searching && !(isSalesManager ? shownMyWork.length + shownTeam.length : shownMain.length) && !shownHelp.length && !shownPerms.length;
  const openFirst = () => {
    const lists = isSalesManager ? [shownMyWork, shownTeam, shownHelp, shownPerms] : [shownMain, shownHelp, shownPerms];
    const to = lists.map(firstLink).find(Boolean);
    if (!to) return;
    navigate(to);
    setQuery('');
    setOpen(false);
  };

  // Ctrl+K (or Cmd+K) jumps to the menu search from anywhere.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.innerWidth < 1280) setOpen(true); // the drawer only exists below xl
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  // Add ESC key support for closing sidebar
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape' && isOpen) setOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, setOpen]);

  // Body scroll lock
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  return (
    <>
      {isOpen && (
        <div className="fixed inset-0 z-40 xl:hidden modal-backdrop" onClick={() => setOpen(false)} />
      )}

      <aside
        className={`w-64 min-w-[256px] flex flex-col h-full border-r bg-card z-50 transition-transform duration-300 fixed xl:relative inset-y-0 left-0 xl:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex items-center justify-center w-full h-16 border-b shrink-0 relative">
          <Link to={getRoleDashboardPath(user?.role)} onClick={() => setOpen(false)} className="flex items-center justify-center cursor-pointer hover:opacity-90 transition-opacity">
            <img src={profile?.logoUrl || '/logo.png'} alt={profile?.companyName || 'CRM Logo'} className="h-12 w-auto max-w-[140px] xl:max-w-[208px] object-contain" />
          </Link>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="xl:hidden absolute right-2 flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-paper-100 hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-3 pt-3 pb-1 shrink-0">
          <form role="search" onSubmit={(e) => { e.preventDefault(); openFirst(); }} className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery(''); } }}
              placeholder="Search menu"
              aria-label="Search menu"
              className="h-10 w-full rounded-xl border border-border bg-muted/50 pl-9 pr-12 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
            />
            {!query && <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 hidden xl:block rounded-md border border-border bg-card px-1.5 text-[10px] font-medium text-muted-foreground">Ctrl K</kbd>}
          </form>
        </div>

        <nav aria-label="Main menu" className="flex-1 overflow-y-auto py-3 px-3 space-y-1 custom-scrollbar">
          {noMatch && (
            <div className="px-3 py-6 text-center">
              <p className="text-sm font-medium text-foreground">No menu called “{query.trim()}”</p>
              <button type="button" onClick={() => setQuery('')} className="mt-2 text-xs font-semibold text-primary hover:underline">Clear search</button>
            </div>
          )}
          {isSalesManager ? (
            <>
              {shownMyWork.length > 0 && (
                <>
                  <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-muted-foreground px-3 mb-3 mt-2">
                    My Work
                  </p>
                  {shownMyWork.map((item) => (
                    <NavItem key={item.title} item={item} setOpen={pick} query={query} />
                  ))}
                </>
              )}
              {shownTeam.length > 0 && (
                <>
                  <div className="h-4"></div>
                  <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-muted-foreground px-3 mb-3 mt-4 border-t pt-6">
                    Team Data
                  </p>
                  {shownTeam.map((item) => (
                    <NavItem key={item.title} item={item} setOpen={pick} query={query} />
                  ))}
                </>
              )}
              {!searching && (
                <>
                  <div className="h-4"></div>
                  <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-muted-foreground px-3 mb-3 mt-4 border-t pt-6">
                    System
                  </p>
                </>
              )}
              {helpSection}
              {shownPerms.length > 0 && (
                <>
                  <div className="h-4"></div>
                  <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-indigo-500 px-3 mb-3 mt-4 border-t pt-6">
                    Authorized Access
                  </p>
                  {shownPerms.map((item) => (
                    <NavItem key={'auth_'+(item.path || item.title)} item={item} setOpen={pick} query={query} />
                  ))}
                </>
              )}
            </>
          ) : (
            <>
              {shownMain.length > 0 && (
                <>
                  {!isAdminOrCeo && (
                    <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-muted-foreground px-3 mb-3">
                      {isSalesOrFieldExec ? 'Execution' : isAccountant ? 'Accounts & Finance' : 'Menu'}
                    </p>
                  )}
                  {shownMain.map((item, i) => (
                    <React.Fragment key={item.path || item.title}>
                      {/* Admin menu: a heading where a new section (Overview, Departments, Company) starts */}
                      {item.section && item.section !== shownMain[i - 1]?.section && (
                        <p className={`text-[11px] font-bold tracking-[0.08em] uppercase text-muted-foreground px-3 mb-2 ${i ? 'mt-5 pt-4 border-t' : ''}`}>
                          {item.section}
                        </p>
                      )}
                      <NavItem item={item} setOpen={pick} query={query} />
                    </React.Fragment>
                  ))}
                </>
              )}
              {helpSection}
              {shownPerms.length > 0 && (
                <>
                  <div className="h-4"></div>
                  <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-indigo-500 px-3 mb-3 mt-4 border-t pt-6">
                    Authorized Access
                  </p>
                  {shownPerms.map((item) => (
                    <NavItem key={'auth_'+(item.path || item.title)} item={item} setOpen={pick} query={query} />
                  ))}
                </>
              )}
            </>
          )}
        </nav>

        <div className="p-4 border-t shrink-0">
          <div className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground border">
            Signed in as <strong className="text-foreground">{titleOf(user)}</strong>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
