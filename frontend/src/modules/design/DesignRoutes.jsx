import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import DesignerDashboard from './pages/DesignerDashboard';
import MyWork from './pages/MyWork';
import ServiceWorkflow from './pages/ServiceWorkflow';
import DesignAssets from './pages/DesignAssets';
import ServiceDetails from './pages/ServiceDetails';
import MyPerformance from './reports/MyPerformance';
import Productivity from './reports/Productivity';
import ClientInteractions from './reports/ClientInteractions';
import ApprovalProofs from './reports/ApprovalProofs';
import DesignTeam from './pages/DesignTeam';
import TransferWork from './pages/TransferWork';

const DesignRoutes = () => {
  return (
    <Routes>
      <Route path="/" element={<DesignerDashboard />} />
      <Route path="work" element={<MyWork />} />
      <Route path="assign" element={<DesignTeam />} />
        <Route path="team" element={<DesignTeam />} />
        <Route path="transfer" element={<TransferWork />} />
      <Route path="workflow" element={<ServiceWorkflow />} />
      <Route path="assets" element={<DesignAssets />} />
      <Route path="services/:orderId/:itemIndex" element={<ServiceDetails />} />
      
      {/* Communication placeholders */}
      <Route path="communications/client" element={<ClientInteractions />} />
      <Route path="communications/proofs" element={<ApprovalProofs />} />
      
      {/* Reports placeholders */}
      <Route path="reports/performance" element={<MyPerformance />} />
      <Route path="reports/productivity" element={<Productivity />} />
      
      {/* The app already has a full notifications page; send designers there. */}
      <Route path="notifications" element={<Navigate to="/notifications" replace />} />
      
      {/* Fallback */}
      <Route path="*" element={<Navigate to="/design" replace />} />
    </Routes>
  );
};

export default DesignRoutes;
