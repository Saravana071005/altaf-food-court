import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import { AvailabilityProvider } from './context/AvailabilityContext';
import AboutPage from './pages/AboutPage';
import HomePage from './pages/HomePage';
import MenuPage from './pages/MenuPage';
import ProductDetailPage from './pages/ProductDetailPage';
import VisitPage from './pages/VisitPage';

// Keeps the previous /availability URL working (and any query string it carries).
function LegacyAvailabilityRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/menu${search}`} replace />;
}

export default function App() {
  return (
    <AvailabilityProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="menu" element={<MenuPage />} />
            <Route path="menu/:id" element={<ProductDetailPage />} />
            <Route path="visit" element={<VisitPage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="availability" element={<LegacyAvailabilityRedirect />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AvailabilityProvider>
  );
}
