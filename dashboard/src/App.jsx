import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import './index.css';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import ExperimentPage from './pages/ExperimentPage';
import IntegrationPage from './pages/IntegrationPage';
import CreateExperimentPage from './pages/CreateExperimentPage';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import { UserProvider } from './contexts/UserContext';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <ProtectedRoute>
              <UserProvider>
                <Layout />
              </UserProvider>
            </ProtectedRoute>
          }
        >
          <Route path="workspace" element={<DashboardPage />} />
          <Route path="experiments/:id" element={<ExperimentPage />} />
          <Route path="integration" element={<IntegrationPage />} />
          <Route path="experiments/new" element={<CreateExperimentPage />} />
          <Route path="architecture" element={<Navigate to="/" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
