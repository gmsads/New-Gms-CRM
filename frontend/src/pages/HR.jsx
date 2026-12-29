import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import useApi from '../hooks/useApi';

import { 
  HRDashboard, 
  HREmployees, 
  HRRecruitment,
  HRAttendance,
  HRCompensation,
  HRLeave,
  HRTraining,
  HRReports
} from '../modules/hr';

// HR's performance view is the shared performance report (HR sees everyone there).
// The old HRPerformance page called /api/hr-performance, which the backend never had.
const PerformanceDashboard = React.lazy(() => import('../modules/performance/pages/PerformanceDashboard'));

const EmployeePage = React.lazy(() => import('../modules/people/EmployeePage'));
const LettersPage = React.lazy(() => import('../modules/people/LettersPage'));
const ExitsPage = React.lazy(() => import('../modules/people/ExitsPage'));
const ExitPage = React.lazy(() => import('../modules/people/ExitPage'));
const AssetsPage = React.lazy(() => import('../modules/people/AssetsPage'));

const HR = () => {
  const { data, loading, error, refetch } = useApi('/employees');
  const employees = data?.employees || [];

  // Only the first load hides the page: a refresh keeps the open page and its message.
  if (loading && !data) return <div className="flex h-[calc(100vh-120px)] items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;
  if (error && !data) return <div className="flex h-[calc(100vh-120px)] items-center justify-center text-red-500 font-bold bg-red-50 rounded-[2rem] border border-red-100">Error: {error}</div>;

  return (
    <div className="w-full h-full pb-8">
      <React.Suspense fallback={null}>
      <Routes>
        <Route path="dashboard"   element={<HRDashboard employees={employees} />} />
        <Route path="employees"   element={<HREmployees employees={employees} onRefresh={refetch} />} />
        <Route path="employees/:id" element={<EmployeePage employees={employees} onRefresh={refetch} />} />
        <Route path="recruitment" element={<HRRecruitment />} />
        <Route path="documents"   element={<LettersPage />} />
        <Route path="compensation" element={<HRCompensation employees={employees} />} />
        <Route path="attendance"  element={<HRAttendance />} />
        <Route path="leave"       element={<HRLeave />} />
        <Route path="performance" element={<React.Suspense fallback={null}><PerformanceDashboard /></React.Suspense>} />
        <Route path="training"    element={<HRTraining />} />
        <Route path="exit"        element={<ExitsPage />} />
        <Route path="exit/:id"    element={<ExitPage />} />
        <Route path="assets"      element={<AssetsPage />} />
        <Route path="reports"     element={<HRReports />} />
        
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Routes>
      </React.Suspense>
    </div>
  );
};

export default HR;
