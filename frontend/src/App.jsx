import React from 'react';
import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import AdminDashboard from './pages/admin/Dashboard';
import SAPImport from './pages/admin/SAPImport';
import Users from './pages/admin/Users';
import CFADashboard from './pages/cfa/Dashboard';
import DistributorDashboard from './pages/distributor/Dashboard';
import StockistDashboard from './pages/stockist/Dashboard';
import PharmacyDashboard from './pages/pharmacy/Dashboard';
import OrderTracking from './pages/orders/OrderTracking';
import OrderDetail from './pages/orders/OrderDetail';
import CreateOrder from './pages/orders/CreateOrder';
import ScanConfirm from './pages/scan/ScanConfirm';
import BatchTracking from './pages/batches/BatchTracking';
import Disputes from './pages/disputes/Disputes';
import Schemes from './pages/schemes/Schemes';
import Placeholder from './pages/Placeholder';
import Verify from './pages/public/Verify';
import TrackBatch from './pages/public/TrackBatch';
import { Toaster } from 'react-hot-toast';

function App() {
  return (
    <>
      <Toaster position="top-right" />
      <Routes>
        <Route path="/" element={<Login />} />
        
        {/* Admin Routes */}
        <Route path="/admin" element={<ProtectedRoute allowedRoles={['ADMIN']}><Layout><AdminDashboard /></Layout></ProtectedRoute>} />
        <Route path="/admin/sap-import" element={<ProtectedRoute allowedRoles={['ADMIN']}><Layout><SAPImport /></Layout></ProtectedRoute>} />
        <Route path="/admin/users" element={<ProtectedRoute allowedRoles={['ADMIN']}><Layout><Users /></Layout></ProtectedRoute>} />
        
        {/* Role Dashboards */}
        <Route path="/cfa" element={<ProtectedRoute allowedRoles={['CFA']}><Layout><CFADashboard /></Layout></ProtectedRoute>} />
        <Route path="/distributor" element={<ProtectedRoute allowedRoles={['DISTRIBUTOR']}><Layout><DistributorDashboard /></Layout></ProtectedRoute>} />
        <Route path="/stockist" element={<ProtectedRoute allowedRoles={['STOCKIST']}><Layout><StockistDashboard /></Layout></ProtectedRoute>} />
        <Route path="/pharmacy" element={<ProtectedRoute allowedRoles={['PHARMACY']}><Layout><PharmacyDashboard /></Layout></ProtectedRoute>} />
        
        {/* Operations */}
        <Route path="/orders" element={<ProtectedRoute><Layout><OrderTracking /></Layout></ProtectedRoute>} />
        <Route path="/orders/create" element={<ProtectedRoute allowedRoles={['ADMIN', 'CFA', 'DISTRIBUTOR', 'STOCKIST']}><Layout><CreateOrder /></Layout></ProtectedRoute>} />
        <Route path="/orders/:orderCode" element={<ProtectedRoute><Layout><OrderDetail /></Layout></ProtectedRoute>} />
        <Route path="/scan" element={<ProtectedRoute><Layout><ScanConfirm /></Layout></ProtectedRoute>} />
        <Route path="/batches" element={<ProtectedRoute><Layout><BatchTracking /></Layout></ProtectedRoute>} />
        
        {/* Phase 5: Disputes & Schemes */}
        <Route path="/disputes" element={<ProtectedRoute><Layout><Disputes /></Layout></ProtectedRoute>} />
        <Route path="/schemes" element={<ProtectedRoute><Layout><Schemes /></Layout></ProtectedRoute>} />
        <Route path="/analytics" element={<ProtectedRoute><Layout><Placeholder name="Analytics" desc="Platform analytics" phase="6" /></Layout></ProtectedRoute>} />
        
        {/* Public Routes */}
        <Route path="/verify" element={<Verify />} />
        <Route path="/verify/:orderCode" element={<Verify />} />
        <Route path="/track/:batchNumber" element={<TrackBatch />} />
      </Routes>
    </>
  );
}

export default App;