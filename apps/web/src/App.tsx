import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Landing from './pages/Landing';
import InstantHelp from './pages/InstantHelp';
import DocumentCheck from './pages/DocumentCheck';

function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/instant-help" element={<InstantHelp />} />
          <Route path="/document-check" element={<DocumentCheck />} />
          <Route path="/history" element={<div className="p-8 font-serif text-2xl">Coming Soon: Case History</div>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}

export default App;
