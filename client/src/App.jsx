import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppLayout from './components/AppLayout';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import OrdersListPage from './pages/OrdersListPage';
import OrderDetailPage from './pages/OrderDetailPage';
import OrderTrackingPage from './pages/OrderTrackingPage';
import M01OrderCreatePage from './pages/M01OrderCreatePage';
import M02OrderApprovalPage from './pages/M02OrderApprovalPage';
import M03AdvancePaymentPage from './pages/M03AdvancePaymentPage';
import M04JobGeneratePage from './pages/M04JobGeneratePage';
import M05InventoryPage from './pages/M05InventoryPage';
import M06ReadinessPage from './pages/M06ReadinessPage';
import M07ProjectReviewPage from './pages/M07ProjectReviewPage';
import M08ProductionPage from './pages/M08ProductionPage';
import M09QcPage from './pages/M09QcPage';
import M10FinalPaymentPage from './pages/M10FinalPaymentPage';
import M11DispatchApprovalPage from './pages/M11DispatchApprovalPage';
import M12DeliveryCoordinationPage from './pages/M12DeliveryCoordinationPage';
import M13DeliveryPage from './pages/M13DeliveryPage';
import JobDetailPage from './pages/JobDetailPage';
import ReportsPage from './pages/ReportsPage';

function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-center text-sm text-slate-500">Loading WoodCraft...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
        <h2 className="text-base font-extrabold text-rose-800">Access Restricted</h2>
        <p className="mt-1 text-xs text-rose-700">
          Your role ({user.roleLabel || user.role}) does not have permission to view this module.
        </p>
      </div>
    );
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/app/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="orders" element={<OrdersListPage />} />
            <Route path="tracking" element={<OrderTrackingPage />} />
            <Route path="orders/new" element={<M01OrderCreatePage />} />
            <Route path="orders/:id" element={<OrderDetailPage />} />
            <Route path="orders/:id/edit" element={<M01OrderCreatePage />} />
            <Route
              path="approvals"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <M02OrderApprovalPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="payments/advance"
              element={
                <ProtectedRoute allowedRoles={['accounts']}>
                  <M03AdvancePaymentPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="jobs/generate"
              element={
                <ProtectedRoute allowedRoles={['po_team']}>
                  <M04JobGeneratePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="inventory"
              element={
                <ProtectedRoute allowedRoles={['inventory']}>
                  <M05InventoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="readiness"
              element={
                <ProtectedRoute allowedRoles={['po_team']}>
                  <M06ReadinessPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="project-review"
              element={
                <ProtectedRoute allowedRoles={['sales_manager']}>
                  <M07ProjectReviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="production"
              element={
                <ProtectedRoute allowedRoles={['team_leader', 'worker']}>
                  <M08ProductionPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="qc"
              element={
                <ProtectedRoute allowedRoles={['sales_manager']}>
                  <M09QcPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="payments/final"
              element={
                <ProtectedRoute allowedRoles={['accounts']}>
                  <M10FinalPaymentPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="dispatch-approval"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <M11DispatchApprovalPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="delivery-coordination"
              element={
                <ProtectedRoute allowedRoles={['sales_executive']}>
                  <M12DeliveryCoordinationPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="delivery"
              element={
                <ProtectedRoute allowedRoles={['delivery_team']}>
                  <M13DeliveryPage />
                </ProtectedRoute>
              }
            />
            <Route path="jobs/:id" element={<JobDetailPage />} />
            <Route path="reports" element={<ReportsPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
