import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import { SECTION_IDS } from './config/site';
import { AvailabilityProvider } from './context/AvailabilityContext';
import HomePage from './pages/HomePage';
import ProductDetailPage from './pages/ProductDetailPage';

function PreserveQueryNavigate({ hash = '' }) {
  const { search } = useLocation();
  const hashSuffix = hash ? `#${hash}` : '';
  return <Navigate to={`/${search || ''}${hashSuffix}`} replace />;
}

export default function App() {
  return (
    <AvailabilityProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="menu/:id" element={<ProductDetailPage />} />
            <Route
              path="menu"
              element={<PreserveQueryNavigate hash={SECTION_IDS.AVAILABILITY} />}
            />
            <Route
              path="availability"
              element={<PreserveQueryNavigate hash={SECTION_IDS.AVAILABILITY} />}
            />
            <Route
              path="order"
              element={<PreserveQueryNavigate hash={SECTION_IDS.AVAILABILITY} />}
            />
            <Route
              path="about"
              element={<Navigate to={`/#${SECTION_IDS.REVIEWS}`} replace />}
            />
            <Route
              path="visit"
              element={<Navigate to={`/#${SECTION_IDS.CONTACT}`} replace />}
            />
            <Route
              path="contact"
              element={<Navigate to={`/#${SECTION_IDS.CONTACT}`} replace />}
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AvailabilityProvider>
  );
}
