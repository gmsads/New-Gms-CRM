import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CompanyProfileProvider } from './context/CompanyProfileContext';
import Layout from './components/layout/Layout';
import { isTeamLead } from './utils/positions';
// Lazy so the login page doesn't download the dashboard + recharts (~400 kB) up front
const PerformanceDashboard = React.lazy(() => import('./modules/performance/pages/PerformanceDashboard'));
const AttendanceBoard = React.lazy(() => import('./modules/attendance/pages/AttendanceBoard'));
const BranchesPage = React.lazy(() => import('./modules/attendance/pages/BranchesPage'));
const UnifiedDashboard = React.lazy(() => import('./pages/UnifiedDashboard'));
import Login, { ForcePasswordChange } from './pages/Login';
const HR = React.lazy(() => import('./pages/HR'));
const EmployeeLeaves = React.lazy(() => import('./pages/EmployeeLeaves'));
const NotificationsPage = React.lazy(() => import('./modules/support/pages/NotificationsPage'));
const RaiseIssue = React.lazy(() => import('./modules/support/pages/RaiseIssue'));
const IssueInbox = React.lazy(() => import('./modules/support/pages/IssueInbox'));

// Modular Page Direct Imports
const Client360Ledger = React.lazy(() => import('./modules/sales/pages/Client360Ledger'));
const Campaigns = React.lazy(() => import('./modules/operations/pages/CampaignManager'));
const Tasks = React.lazy(() => import('./modules/operations/pages/TaskTerminal'));
const DailyReports = React.lazy(() => import('./pages/DailyReports'));
const Field = React.lazy(() => import('./modules/operations/pages/OperationsDashboard'));
const DesignRoutes = React.lazy(() => import('./modules/design/DesignRoutes'));
const ProductionManagerDashboard = React.lazy(() => import('./modules/production/manager/ProductionManagerDashboard'));
const ProductionExecutiveDashboard = React.lazy(() => import('./modules/production/executive/ProductionExecutiveDashboard'));
const ServiceManagerRoutes = React.lazy(() => import('./modules/service/manager/ServiceManagerRoutes'));
const ServiceExecutiveDashboard = React.lazy(() => import('./modules/service/executive/ServiceExecutiveDashboard'));
const Analytics = React.lazy(() => import('./modules/admin/pages/BusinessIntelligence'));
const VendorManagement = React.lazy(() => import('./modules/vendors/VendorManagement'));
const VendorApprovals = React.lazy(() => import('./modules/vendors/VendorApprovals'));
const VendorLayout = React.lazy(() => import('./modules/operations/vendors/layouts/VendorLayout'));
const BankAccounts = React.lazy(() => import('./modules/finance/pages/BankAccounts'));
const PayrollPage = React.lazy(() => import('./modules/payroll/PayrollPage'));
const MyPay = React.lazy(() => import('./modules/payroll/MyPay'));
const CashBook = React.lazy(() => import('./modules/finance/pages/CashBook'));
const IT = React.lazy(() => import('./modules/it/pages/ITDashboard'));
const AdminHR = React.lazy(() => import('./modules/admin/pages/AdminHRControl'));
const ProductManagement = React.lazy(() => import('./modules/admin/pages/ProductManagement'));
const CostManagement = React.lazy(() => import('./modules/admin/pages/CostManagement'));
const AdvancePaymentApprovals = React.lazy(() => import('./modules/admin/pages/AdvancePaymentApprovals'));
const OrderVerification = React.lazy(() => import('./modules/admin/pages/OrderVerification'));
const TeamAssignment = React.lazy(() => import('./modules/admin/pages/TeamAssignment'));
const PaymentVerification = React.lazy(() => import('./modules/admin/pages/PaymentVerification'));
const SalesApprovals = React.lazy(() => import('./modules/sales/pages/ApprovalsTerminal'));
const QuotationManagementList = React.lazy(() => import('./modules/admin/pages/QuotationManagementList'));
const SettingsLayout = React.lazy(() => import('./modules/admin/pages/Settings/SettingsLayout'));
const Integrations = React.lazy(() => import('./modules/admin/pages/Settings/Integrations'));
const CommunicationChannel = React.lazy(() => import('./modules/communications/CommunicationChannel'));
// The client's view of a quotation or invoice, opened from a link (no login)
const PublicDocument = React.lazy(() => import('./pages/PublicDocument'));
const TrackOrder = React.lazy(() => import('./pages/TrackOrder'));
const Inbox = React.lazy(() => import('./modules/inbox/Inbox'));
const ClientUpdates = React.lazy(() => import('./modules/client-updates/ClientUpdates'));
const InvoiceManagementList = React.lazy(() => import('./modules/admin/pages/Invoices/InvoiceManagementList'));
const QuotationBrandingChanges = React.lazy(() => import('./modules/admin/pages/QuotationBrandingChanges'));
const InvoiceBrandingChanges = React.lazy(() => import('./modules/admin/pages/InvoiceBrandingChanges'));
const AuthorityAccess = React.lazy(() => import('./modules/admin/pages/AuthorityAccess'));
const TargetAssignment = React.lazy(() => import('./modules/admin/pages/TargetAssignment'));
const WorkforceTimelineDashboard = React.lazy(() => import('./modules/admin/pages/WorkforceTimelineDashboard'));
const EnterpriseDailyWork = React.lazy(() => import('./modules/admin/pages/EnterpriseDailyWork'));
const OwnerDailyReport = React.lazy(() => import('./modules/reports/pages/OwnerDailyReport'));
const SalesDailyReport = React.lazy(() => import('./modules/reports/pages/SalesDailyReport'));
const FieldVisits = React.lazy(() => import('./modules/field/FieldVisits'));
const VisitDetails = React.lazy(() => import('./modules/field/VisitDetails'));
const FieldTracking = React.lazy(() => import('./modules/reports/pages/FieldTracking'));
const ConversionAnalytics = React.lazy(() => import('./modules/reports/pages/ConversionAnalytics'));
import { ErrorBoundary } from './components/ErrorBoundary';
const TeamDataView = React.lazy(() => import('./modules/sales/pages/TeamDataView').then(m => ({ default: m.TeamDataView })));
const Transactions = React.lazy(() => import('./modules/review/Transactions'));
const Refunds = React.lazy(() => import('./modules/review/Refunds'));
const Settlements = React.lazy(() => import('./modules/review/Settlements'));
const ClientApprovals = React.lazy(() => import('./modules/review/ClientApprovals'));
const RevenueReport = React.lazy(() => import('./modules/review/OrderReports').then(m => ({ default: m.RevenueReport })));
const WorkflowReport = React.lazy(() => import('./modules/review/OrderReports').then(m => ({ default: m.WorkflowReport })));
const AuditScreen = React.lazy(() => import('./modules/review/AuditScreen'));
const HandoverPage = React.lazy(() => import('./modules/people/HandoverPage'));
const RoleRequests = React.lazy(() => import('./modules/people/RoleRequests'));
const TeamWork = React.lazy(() => import('./modules/people/TeamWork'));
const EmployeeDeletes = React.lazy(() => import('./modules/people/EmployeeDeletes'));
const InactiveEmployees = React.lazy(() => import('./modules/review/InactiveEmployees'));

// Tele CRM Pages
const LeadDashboard = React.lazy(() => import('./modules/leads/pages/LeadDashboard'));
const LeadPool = React.lazy(() => import('./modules/leads/pages/LeadPool'));
const LeadImport = React.lazy(() => import('./modules/leads/pages/LeadImport'));
const CampaignManagement = React.lazy(() => import('./modules/leads/pages/CampaignManagement'));
const MyLeads = React.lazy(() => import('./modules/leads/pages/MyLeads'));
const CallsPage = React.lazy(() => import('./modules/calls/CallsPage'));
const LeadReports = React.lazy(() => import('./modules/leads/pages/LeadReports'));
const MyReports = React.lazy(() => import('./modules/leads/pages/MyReports'));

// Sales Exec Sub-pages (imported from ExecDashboard)
const ExecDashboard = React.lazy(() => import('./modules/sales/pages/ExecDashboard'));
const SalesProspects = React.lazy(() => import('./modules/sales/pages/ExecDashboard').then(module => ({ default: module.SalesProspects })));
const SalesOrders = React.lazy(() => import('./modules/sales/pages/ExecDashboard').then(module => ({ default: module.SalesOrders })));
const SalesPayments = React.lazy(() => import('./modules/sales/pages/ExecDashboard').then(module => ({ default: module.SalesPayments })));
const SalesFollowups = React.lazy(() => import('./modules/sales/pages/ExecDashboard').then(module => ({ default: module.SalesFollowups })));
const SalesAppointments = React.lazy(() => import('./modules/sales/pages/ExecDashboard').then(module => ({ default: module.SalesAppointments })));
const SalesBrochures = React.lazy(() => import('./modules/sales/pages/ExecDashboard').then(module => ({ default: module.SalesBrochures })));
const SalesQuotations = React.lazy(() => import('./modules/sales/pages/ExecDashboard').then(module => ({ default: module.SalesQuotations })));

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex h-screen items-center justify-center bg-slate-900 text-white">Authenticating...</div>;
  if (!user) return <Navigate to="/login" replace />;
  // Temporary password: the server refuses everything else, so only the set-password form is shown.
  if (user.mustChangePassword) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4" style={{ background: 'linear-gradient(135deg, #19164A 0%, #304294 50%, #19164A 100%)' }}>
        <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
          <ForcePasswordChange onDone={() => {}} />
        </div>
      </div>
    );
  }
  return children;
};

// Route-level access control. Mirrors the Sidebar: ADMIN/MD_CEO see everything; other roles
// reach admin screens only via their role or a granted permission key. Previously any logged-in
// user could open these pages by typing the URL. (The API must still enforce its own checks.)
const RequireAccess = ({ roles = [], perms = [], children }) => {
  const { user } = useAuth();
  const keys = user?.permissions?.map(p => p.key) || [];
  const allowed = ['ADMIN', 'MD_CEO'].includes(user?.role)
    || roles.includes(user?.role)
    || (roles.includes('TEAM_LEAD') && isTeamLead(user))
    || perms.some(p => keys.includes(p));
  if (!allowed) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-2 text-center px-4">
        <h2 className="text-lg font-bold text-slate-800">Access restricted</h2>
        <p className="text-sm text-slate-500">You don't have permission to view this page.</p>
      </div>
    );
  }
  return children;
};
const guard = (el, roles, perms) => <RequireAccess roles={roles} perms={perms}>{el}</RequireAccess>;

const AuthRoleSwitch = ({ sales, admin }) => {
  const { user } = useAuth();
  if (['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'ACCOUNTS'].includes(user?.role)) return admin;
  return sales;
};

const AdminTeamViewSwitch = ({ viewType, salesElement }) => {
  const { user } = useAuth();
  if (['ADMIN', 'MD_CEO', 'CEO', 'COO'].includes(user?.role)) {
    return <TeamDataView viewType={viewType} />;
  }
  return salesElement;
};

// Clients & Leads: managers see their team's prospects, an agent sees their own.
const ClientsPage = () => {
  const { user } = useAuth();
  return user?.role === 'AGENT' ? <SalesProspects /> : <TeamDataView viewType="prospects" />;
};

const AppRoutes = () => {
  React.useEffect(() => {
    const handleGlobalModalClick = (e) => {
      const el = e.target;
      // Identify if the clicked element is strictly a modal backdrop wrapper
      if (
        el.tagName === 'DIV' && 
        typeof el.className === 'string' && 
        el.className.includes('fixed') && 
        el.className.includes('inset-0')
      ) {
        // Prevent closing if a form or action inside the modal is actively loading/submitting
        if (el.querySelector('.animate-spin')) return;

        // Try to find an enabled X (close) button or Cancel button inside this backdrop wrapper
        const buttons = Array.from(el.querySelectorAll('button'));
        let closeBtn = buttons.find(b => !b.disabled && (b.querySelector('svg.lucide-x') || b.querySelector('svg.lucide-close')));
        
        if (!closeBtn) {
          closeBtn = buttons.find(b => {
            if (b.disabled) return false;
            const txt = b.textContent.toLowerCase().trim();
            return txt === 'cancel' || txt === 'close';
          });
        }

        // Programmatically click the close button to close the modal
        if (closeBtn) {
          closeBtn.click();
        }
      }
    };

    window.addEventListener('mousedown', handleGlobalModalClick);
    return () => window.removeEventListener('mousedown', handleGlobalModalClick);
  }, []);

  return (
    <Router>
      <Routes>
        <Route path="/login" element={<Login />} />
          <Route path="/d/:token" element={<React.Suspense fallback={null}><PublicDocument /></React.Suspense>} />
        <Route path="/t/:token" element={<React.Suspense fallback={null}><TrackOrder /></React.Suspense>} />
        <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
          <Route index          element={<UnifiedDashboard />} />
          <Route path="clients"     element={guard(<ClientsPage />, ['CEO', 'COO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'AGENT'])} />
          <Route path="clients/:clientId" element={<Client360Ledger />} />
          <Route path="clients/mobile/:phone" element={<Client360Ledger />} />
          <Route path="campaigns"   element={<Campaigns />} />
          <Route path="tasks"       element={<Tasks />} />
          <Route path="leaves"      element={<EmployeeLeaves />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="issues" element={<RaiseIssue />} />
          <Route path="issues/inbox" element={<IssueInbox />} />
          <Route path="operations/authority" element={guard(<AuthorityAccess />)} />
          
          {/* Enterprise Lead Management & Tele Sales Routes */}
          <Route path="telecrm">
            <Route path="dashboard" element={<LeadDashboard />} />
            <Route path="pool" element={<LeadPool />} />
            <Route path="import" element={<LeadImport />} />
            <Route path="campaigns" element={<CampaignManagement />} />
            <Route path="my-leads" element={<MyLeads />} />
            <Route path="my-reports" element={<MyReports />} />
            <Route path="call-history" element={<Navigate to="/calls" replace />} />
            <Route path="reports" element={<LeadReports />} />
          </Route>

          <Route path="calls" element={<ErrorBoundary><CallsPage /></ErrorBoundary>} />
          <Route path="payroll"     element={guard(<ErrorBoundary><PayrollPage /></ErrorBoundary>, ['HR', 'ACCOUNTS', 'ADMIN', 'MD_CEO', 'CEO', 'MD'])} />
          <Route path="my-pay"      element={<ErrorBoundary><MyPay /></ErrorBoundary>} />
          <Route path="handover"    element={<ErrorBoundary><HandoverPage /></ErrorBoundary>} />
          <Route path="hr/payroll"  element={<Navigate to="/payroll" replace />} />
          <Route path="hr/*"        element={<HR />} />
          <Route path="field"       element={<Field />} />
          <Route path="visits/:id" element={<ErrorBoundary><VisitDetails /></ErrorBoundary>} />
          <Route path="daily-reports" element={<DailyReports />} />
          <Route path="workforce-timeline" element={guard(<ErrorBoundary><WorkforceTimelineDashboard /></ErrorBoundary>, ['COO','BRANCH_HEAD','BRANCH_MANAGER','OPERATION_MANAGER','HR'])} />
          <Route path="design/*"    element={<DesignRoutes />} />
          <Route path="production/manager/*" element={<ErrorBoundary><ProductionManagerDashboard /></ErrorBoundary>} />
          <Route path="production/executive/*" element={<ErrorBoundary><ProductionExecutiveDashboard /></ErrorBoundary>} />
          <Route path="service/manager/*" element={<ErrorBoundary><ServiceManagerRoutes /></ErrorBoundary>} />
          <Route path="service/executive/vendors" element={guard(<ErrorBoundary><VendorManagement tab="vendors" base="/service/executive" /></ErrorBoundary>, ['SERVICE_EXEC'])} />
          <Route path="service/executive/vehicles" element={guard(<ErrorBoundary><VendorManagement tab="vehicles" base="/service/executive" /></ErrorBoundary>, ['SERVICE_EXEC'])} />
          <Route path="service/executive/*" element={<ErrorBoundary><ServiceExecutiveDashboard /></ErrorBoundary>} />
          <Route path="analytics"   element={guard(<Analytics />, ['SALES_MANAGER','SR_SALES_MANAGER','OPERATION_MANAGER'], ['REPORTS_ACCESS'])} />
          <Route path="inbox" element={guard(<ErrorBoundary><Inbox /></ErrorBoundary>, ['CEO', 'MD', 'COO', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'SALES_EXEC', 'SR_SALES_EXEC', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER', 'TEAM_LEAD'])} />
          <Route path="client-updates" element={guard(<ErrorBoundary><ClientUpdates /></ErrorBoundary>, ['CEO', 'MD', 'COO', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER', 'TEAM_LEAD'])} />
          <Route path="promotions" element={guard(<ErrorBoundary><RoleRequests /></ErrorBoundary>, ['HR', 'CEO', 'MD', 'BRANCH_HEAD'])} />
          <Route path="work" element={guard(<ErrorBoundary><TeamWork /></ErrorBoundary>, ['IT', 'DIGITAL_MARKETING', 'VIDEOGRAPHER'])} />
          <Route path="employee-deletes" element={guard(<ErrorBoundary><EmployeeDeletes /></ErrorBoundary>, ['HR', 'CEO', 'MD', 'BRANCH_HEAD'])} />
          <Route path="vendor-approvals" element={guard(<ErrorBoundary><VendorApprovals /></ErrorBoundary>, ['CEO', 'MD', 'COO', 'BRANCH_HEAD'])} />
          <Route path="vendors/*"   element={<VendorLayout />} />
          <Route path="it"          element={guard(<IT />, ['IT'])} />
          <Route path="admin-hr"    element={guard(<AdminHR />)} />
          <Route path="product-management" element={guard(<ProductManagement />, ['SALES_MANAGER','SR_SALES_MANAGER'], ['INVENTORY_CATALOG'])} />
          <Route path="cost-management"    element={guard(<CostManagement />, ['SALES_MANAGER','SR_SALES_MANAGER'], ['INVENTORY_CATALOG'])} />
          <Route path="quotation-management/list" element={guard(<QuotationManagementList />, [], ['QUOTATION_MANAGEMENT'])} />
          <Route path="quotation-management/changes" element={guard(<QuotationBrandingChanges />, [], ['QUOTATION_MANAGEMENT'])} />
          <Route path="invoice-management/list" element={guard(<InvoiceManagementList />, ['ACCOUNTS'])} />
          <Route path="invoice-management/changes" element={guard(<InvoiceBrandingChanges />)} />
          <Route path="invoice-management" element={guard(<InvoiceManagementList />, ['ACCOUNTS'])} />
          
          <Route path="prospects"   element={<AdminTeamViewSwitch viewType="prospects" salesElement={<SalesProspects />} />} />
          <Route path="orders"      element={<AdminTeamViewSwitch viewType="orders" salesElement={<SalesOrders />} />} />
          <Route path="approvals/order-verification" element={guard(<OrderVerification />, [], ['ORDER_VERIFICATION'])} />
          <Route path="approvals/advance-payments" element={guard(<AdvancePaymentApprovals />, [], ['ADVANCE_APPROVAL'])} />
          <Route path="approvals/payment-verification" element={guard(<PaymentVerification />, ['ACCOUNTS'], ['PAYMENT_VERIFICATION'])} />
          <Route path="approvals"   element={<SalesApprovals />} />
          <Route path="payments"    element={<SalesPayments />} />
          <Route path="followups"   element={<SalesFollowups />} />
          <Route path="appointments" element={<AdminTeamViewSwitch viewType="appointments" salesElement={<SalesAppointments />} />} />
          <Route path="assigned-appointments" element={<SalesAppointments isAssignedView={true} />} />
          <Route path="brochures"   element={<SalesBrochures />} />
          <Route path="quotations"  element={<AdminTeamViewSwitch viewType="quotations" salesElement={<SalesQuotations />} />} />

          {/* Sales Manager Specific Routes */}
          <Route path="manager">
            <Route index element={<UnifiedDashboard />} />
            {/* My Work Aliases */}
            <Route path="my-followups" element={<SalesFollowups />} />
            <Route path="my-appointments" element={<SalesAppointments />} />
            <Route path="my-prospects" element={<SalesProspects />} />
            <Route path="my-orders" element={<SalesOrders />} />
            <Route path="my-approvals" element={<SalesApprovals />} />
            <Route path="my-brochures" element={<SalesBrochures />} />
            <Route path="my-quotations" element={<SalesQuotations />} />
            <Route path="my-payments" element={<SalesPayments />} />
            <Route path="my-tasks" element={<Tasks />} />
            <Route path="my-leaves" element={<EmployeeLeaves />} />
            
            {/* Team Data Views */}
            <Route path="team" element={<TeamDataView viewType="overview" />} />
            <Route path="team-prospects" element={<TeamDataView viewType="prospects" />} />
            <Route path="team-orders" element={<TeamDataView viewType="orders" />} />
            <Route path="team-followups" element={<TeamDataView viewType="followups" />} />
            <Route path="team-approvals" element={<TeamDataView viewType="approvals" />} />
            <Route path="team-appointments" element={<TeamDataView viewType="appointments" />} />
            <Route path="team-catalogue" element={<TeamDataView viewType="catalogue" />} />
            <Route path="team-quotations" element={<TeamDataView viewType="quotations" />} />
            <Route path="team-leaves" element={<TeamDataView viewType="leaves" />} />
            <Route path="team-performance" element={<TeamDataView viewType="performance" />} />
            <Route path="team-targets" element={<TeamDataView viewType="targets" />} />
            <Route path="escalations" element={<TeamDataView viewType="escalations" />} />
            <Route path="lead-allocation" element={<TeamDataView viewType="allocation" />} />
          </Route>
          
          {/* Performance Module */}
          <Route path="performance" element={<PerformanceDashboard />} />

          {/* Attendance: day board (HR, management, managers) and branch geofences (HR, management) */}
          <Route path="attendance" element={guard(<AttendanceBoard />, ['HR', 'CEO', 'COO', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER', 'TEAM_LEAD'])} />
          <Route path="attendance/branches" element={guard(<BranchesPage />, ['HR', 'CEO', 'COO'])} />

          {/* Reports: company-wide money and people, owners only (the API checks the same) */}
          <Route path="reports/owner-daily" element={guard(<ErrorBoundary><OwnerDailyReport /></ErrorBoundary>, ['CEO', 'MD', 'COO'])} />

          {/* Each salesperson's day: the API decides who sees whom (own, team, or everyone) */}
          <Route path="reports/sales-daily" element={<ErrorBoundary><SalesDailyReport /></ErrorBoundary>} />

          {/* Field tracking from phone locations: the API decides who sees whom */}
          <Route path="reports/field-visits" element={<ErrorBoundary><FieldVisits /></ErrorBoundary>} />
          <Route path="reports/field-tracking" element={<ErrorBoundary><FieldTracking /></ErrorBoundary>} />

          {/* Admin Placeholder Routes */}
          <Route path="enterprise-daily-work" element={guard(<ErrorBoundary><EnterpriseDailyWork /></ErrorBoundary>, ['COO'])} />
          <Route path="operations/targets" element={guard(<ErrorBoundary><TargetAssignment /></ErrorBoundary>, ['COO', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER'], ['TARGET_ASSIGNMENT'])} />
          <Route path="operations/teams" element={guard(<ErrorBoundary><TeamAssignment /></ErrorBoundary>)} />
          <Route path="finance/banks" element={guard(<ErrorBoundary><BankAccounts /></ErrorBoundary>, ['ACCOUNTS', 'ADMIN', 'MD_CEO', 'CEO', 'COO'])} />
          <Route path="finance/cash-book" element={guard(<ErrorBoundary><CashBook /></ErrorBoundary>, ['ACCOUNTS', 'ADMIN', 'MD_CEO', 'CEO', 'COO'])} />
          <Route path="finance/transactions" element={guard(<ErrorBoundary><Transactions /></ErrorBoundary>, ['ACCOUNTS', 'CEO', 'MD', 'COO'])} />
          <Route path="finance/refunds" element={guard(<ErrorBoundary><Refunds /></ErrorBoundary>, ['ACCOUNTS', 'CEO', 'MD', 'COO'])} />
          <Route path="client-approvals" element={guard(<ErrorBoundary><ClientApprovals /></ErrorBoundary>, ['ACCOUNTS', 'BRANCH_HEAD', 'CEO', 'MD', 'SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER'])} />
          <Route path="finance/settlements" element={guard(<ErrorBoundary><Settlements /></ErrorBoundary>, ['ACCOUNTS', 'CEO', 'MD'])} />
          <Route path="hr/inactive" element={guard(<ErrorBoundary><InactiveEmployees /></ErrorBoundary>, ['HR', 'CEO', 'MD'])} />
          <Route path="analytics/revenue" element={guard(<ErrorBoundary><RevenueReport /></ErrorBoundary>, ['ACCOUNTS', 'CEO', 'MD', 'COO'], ['REPORTS_ACCESS'])} />
          <Route path="analytics/workflow" element={guard(<ErrorBoundary><WorkflowReport /></ErrorBoundary>, ['ACCOUNTS', 'CEO', 'MD', 'COO'], ['REPORTS_ACCESS'])} />
          <Route path="analytics/conversion" element={<ErrorBoundary><ConversionAnalytics /></ErrorBoundary>} />
          <Route path="audit/activity" element={guard(<ErrorBoundary><AuditScreen key="activity" view="activity" /></ErrorBoundary>, ['CEO', 'MD'])} />
          <Route path="audit/changes" element={guard(<ErrorBoundary><AuditScreen key="changes" view="changes" /></ErrorBoundary>, ['CEO', 'MD'])} />
          <Route path="audit/logins" element={guard(<ErrorBoundary><AuditScreen key="logins" view="logins" /></ErrorBoundary>, ['CEO', 'MD'])} />
          <Route path="audit/approvals" element={guard(<ErrorBoundary><AuditScreen key="approvals" view="approvals" /></ErrorBoundary>, ['CEO', 'MD'])} />
          {/* Communication Center: channel setup, admin and MD/CEO only (the API checks the same) */}
          <Route path="communications" element={<Navigate to="/communications/whatsapp" replace />} />
          <Route path="communications/whatsapp" element={guard(<ErrorBoundary><CommunicationChannel channel="whatsapp" /></ErrorBoundary>)} />
          <Route path="communications/email" element={guard(<ErrorBoundary><CommunicationChannel channel="email" /></ErrorBoundary>)} />
          <Route path="communications/sms" element={guard(<ErrorBoundary><CommunicationChannel channel="sms" /></ErrorBoundary>)} />

          <Route path="settings"    element={guard(<SettingsLayout />)} />
          <Route path="settings/integrations" element={guard(<ErrorBoundary><Integrations /></ErrorBoundary>)} />
          <Route path="*"           element={<div className="p-6 text-muted-foreground">Page not found.</div>} />
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Router>
  );
};

function App() {
  
  
  return (
    <AuthProvider>
      <CompanyProfileProvider>
        <AppRoutes />
      </CompanyProfileProvider>
    </AuthProvider>
  );
}

export default App;
