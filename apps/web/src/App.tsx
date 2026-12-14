import React from 'react';
import { BrowserRouter, HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Landing from './pages/Landing';
import InstantHelp from './pages/InstantHelp';
import DocumentCheck from './pages/DocumentCheck';
import PrivacyMethod from './pages/PrivacyMethod';

const Router = import.meta.env.BASE_URL !== '/' ? HashRouter : BrowserRouter;

function App() {
  return (
    <Router>
      <Layout>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/instant-help" element={<InstantHelp />} />
          <Route path="/document-check" element={<DocumentCheck />} />
          <Route path="/privacy-method" element={<PrivacyMethod />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </Router>
  );
}

export default App;
