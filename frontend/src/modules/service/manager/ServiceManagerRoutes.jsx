import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ServiceManagerDashboard from './ServiceManagerDashboard';
import LabourManagement from './pages/LabourManagement';
import VendorManagement from '../../vendors/VendorManagement';
import SiteVisits from './pages/SiteVisits';
import ServiceProofs from './pages/ServiceProofs';
import ClientConfirmations from './pages/ClientConfirmations';
import ServiceReports from './pages/ServiceReports';

const ServiceManagerRoutes = () => {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="overview" replace />} />
      <Route path="overview" element={<ServiceManagerDashboard initialTab="overview" />} />
      <Route path="due-today" element={<ServiceManagerDashboard initialTab="due-today" />} />
      <Route path="overdue" element={<ServiceManagerDashboard initialTab="overdue" />} />
      <Route path="risks" element={<ServiceManagerDashboard initialTab="risks" />} />

      <Route path="management" element={<Navigate to="../queue" replace />} />
      <Route path="upcoming" element={<ServiceManagerDashboard initialTab="upcoming" />} />
      <Route path="signoff" element={<ServiceManagerDashboard initialTab="signoff" />} />
      <Route path="queue" element={<ServiceManagerDashboard initialTab="queue" />} />
      <Route path="scheduled" element={<ServiceManagerDashboard initialTab="scheduled" />} />
      <Route path="active" element={<ServiceManagerDashboard initialTab="active" />} />
      <Route path="delayed" element={<ServiceManagerDashboard initialTab="delayed" />} />
      <Route path="completed" element={<ServiceManagerDashboard initialTab="completed" />} />

      <Route path="labour" element={<LabourManagement />} />
      <Route path="vendors" element={<VendorManagement tab="vendors" base="/service/manager" />} />
      <Route path="vehicles" element={<VendorManagement tab="vehicles" base="/service/manager" />} />

      <Route path="site-visits" element={<SiteVisits />} />
      <Route path="tracking" element={<ServiceManagerDashboard initialTab="active" />} />
      <Route path="confirmations" element={<ClientConfirmations />} />
      <Route path="proofs" element={<ServiceProofs />} />

      <Route path="reports/*" element={<ServiceReports />} />
      
      <Route path="notifications" element={<Navigate to="/notifications" replace />} />
      <Route path="alerts" element={<Navigate to="/service/manager/risks" replace />} />
      <Route path="escalations" element={<Navigate to="/service/manager/overdue" replace />} />

      <Route path="*" element={<ServiceManagerDashboard initialTab="queue" />} />
    </Routes>
  );
};

export default ServiceManagerRoutes;
