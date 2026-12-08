import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AdminLayout from './components/AdminLayout';
import ToastContainer from './components/ToastContainer';
import { AdminProvider, useAdmin } from './context/AdminContext';

import LoginPage from './pages/LoginPage';
import ChefLoginPage from './pages/ChefLoginPage';
import DashboardPage from './pages/DashboardPage';
import MenuManagementPage from './pages/MenuManagementPage';
import CategoriesPage from './pages/CategoriesPage';
import FoodAvailabilityPage from './pages/FoodAvailabilityPage';
import PriceManagementPage from './pages/PriceManagementPage';
import ImageManagementPage from './pages/ImageManagementPage';
import LiveOrdersPage from './pages/LiveOrdersPage';
import KitchenDashboardPage from './pages/KitchenDashboardPage';
import TableManagementPage from './pages/TableManagementPage';
import QrCodesPage from './pages/QrCodesPage';
import BillingPage from './pages/BillingPage';
import OrderHistoryPage from './pages/OrderHistoryPage';
import CustomersPage from './pages/CustomersPage';
import SettingsPage from './pages/SettingsPage';

function RequireRole({ allowedRoles, children }) {
  const { user, authChecking } = useAdmin();

  if (authChecking) return null;
  if (!user) {
    const loginPath = allowedRoles.includes('CHEF') && !allowedRoles.includes('ADMIN')
      ? '/chef/login'
      : '/login';
    return <Navigate to={loginPath} replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    const fallback = user.role === 'CHEF' ? '/kitchen' : '/dashboard';
    return <Navigate to={fallback} replace />;
  }

  return children;
}

function RoleDefaultRedirect() {
  const { user } = useAdmin();
  if (user?.role === 'CHEF') {
    return <Navigate to="/kitchen" replace />;
  }
  return <Navigate to="/dashboard" replace />;
}

function AdminRoutesShell() {
  const { toasts, dismissToast } = useAdmin();

  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/chef/login" element={<ChefLoginPage />} />

        <Route path="/" element={<AdminLayout />}>
          <Route index element={<RoleDefaultRedirect />} />

          <Route
            path="dashboard"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <DashboardPage />
              </RequireRole>
            }
          />
          <Route
            path="menu"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <MenuManagementPage headingNote="Master Control Center: Create, edit, toggle availability (AVAILABLE / LIMITED / UNAVAILABLE), manage visibility, prices, and Cloudinary images — changes sync immediately to Customer Ordering and Public Availability." />
              </RequireRole>
            }
          />
          <Route
            path="products"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <MenuManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="categories"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <CategoriesPage />
              </RequireRole>
            }
          />
          <Route
            path="food-availability"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <FoodAvailabilityPage />
              </RequireRole>
            }
          />
          <Route
            path="prices"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <PriceManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="images"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <ImageManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="orders"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <LiveOrdersPage />
              </RequireRole>
            }
          />
          <Route
            path="kitchen"
            element={
              <RequireRole allowedRoles={['ADMIN', 'CHEF']}>
                <KitchenDashboardPage />
              </RequireRole>
            }
          />
          <Route
            path="tables"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <TableManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="qr-codes"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <QrCodesPage />
              </RequireRole>
            }
          />
          <Route
            path="billing"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <BillingPage />
              </RequireRole>
            }
          />
          <Route
            path="history"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <OrderHistoryPage />
              </RequireRole>
            }
          />
          <Route
            path="customers"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <CustomersPage />
              </RequireRole>
            }
          />
          <Route
            path="settings"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <SettingsPage />
              </RequireRole>
            }
          />

          <Route path="*" element={<RoleDefaultRedirect />} />
        </Route>
      </Routes>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <AdminProvider>
      <BrowserRouter>
        <AdminRoutesShell />
      </BrowserRouter>
    </AdminProvider>
  );
}
