import { useState, useEffect, useRef, Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Navbar from './Navbar';
import Sidebar from './Sidebar';
import useTableCards from './useTableCards';
import ClientLedgerHost from '../clientLedger/ClientLedgerHost';
import CallHost from '../../modules/calls/CallHost';
import CallDock from '../../modules/calls/CallDock';
import CheckInBar from './CheckInBar';
import MyTargets from '../dashboard/MyTargets';

// Home pages of the job roles. The shared dashboard places the targets itself.
const JOB_HOMES = ['/design', '/production/manager', '/production/executive', '/service/manager/overview', '/service/executive', '/hr/dashboard', '/it'];

const PageLoader = () => (
  <div className="flex-1 flex flex-col items-center justify-center min-h-[400px]">
    <div className="h-8 w-8 rounded-full border-4 border-slate-200 border-t-blue-600 animate-spin mb-4" />
    <span className="text-slate-500 font-bold text-sm tracking-wide">Loading module...</span>
  </div>
);

const Layout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { refreshProfile, user } = useAuth();
  const mainRef = useRef(null);
  const { pathname } = useLocation();
  const staff = !['AGENT', 'VENDOR', 'CLIENT'].includes(user?.role);
  useTableCards(mainRef);

  useEffect(() => {
    refreshProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-slate-50 text-slate-900 selection:bg-indigo-100 selection:text-indigo-900">
      <Sidebar isOpen={sidebarOpen} setOpen={setSidebarOpen} />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative w-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <Navbar onMenuClick={() => setSidebarOpen(true)} />
        
        {/* Global Content Scrollable Area */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden relative scroll-smooth overscroll-y-none">
          {/* Universal Page Container */}
          <main ref={mainRef} className="w-full max-w-[1600px] mx-auto p-4 sm:p-6 lg:p-8 min-h-full block min-w-0">
            <Suspense fallback={<PageLoader />}>
              {/* Marks today's attendance from the person's location when they log in */}
              <CheckInBar />
              {JOB_HOMES.includes(pathname.replace(/\/+$/, '')) && <MyTargets className="mx-auto mb-5 max-w-7xl" />}
              <div className="page-slot w-full min-w-0 block">
                <Outlet />
              </div>
            </Suspense>
          </main>
        </div>
        {staff && <CallDock />}
      </div>
      {/* Client ledger pop-up, opened from any list via openClientLedger() */}
      <ClientLedgerHost />
      {/* Every Call button in the CRM, the dialpad, and what is asked after a call */}
      {staff && <CallHost />}
    </div>
  );
};

export default Layout;
