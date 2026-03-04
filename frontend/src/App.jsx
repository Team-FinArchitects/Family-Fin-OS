import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppProvider, useApp } from './context/AppContext'
import Layout from './components/Layout'
import AuthPage from './pages/AuthPage'
import DashboardPage from './pages/DashboardPage'
import PortfolioPage from './pages/PortfolioPage'
import TaxHarvestPage from './pages/TaxHarvestPage'
import InsurancePage from './pages/InsurancePage'
import NetWorthPage from './pages/NetWorthPage'
import MembersPage from './pages/MembersPage'
import IntegrationsPage from './pages/IntegrationsPage'
import ProfilePage from './pages/ProfilePage'
import Toast from './components/Toast'

function PrivateRoute({ children }) {
  const { user } = useApp()
  return user ? children : <Navigate to="/login" replace />
}

function AppRoutes() {
  const { user } = useApp()
  return (
    <>
      <Routes>
        <Route path="/login"    element={user ? <Navigate to="/" replace /> : <AuthPage mode="login" />} />
        <Route path="/register" element={user ? <Navigate to="/" replace /> : <AuthPage mode="register" />} />
        <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
          <Route index                 element={<DashboardPage />} />
          <Route path="networth"       element={<NetWorthPage />} />
          <Route path="portfolio"      element={<PortfolioPage />} />
          <Route path="taxharvest"     element={<TaxHarvestPage />} />
          <Route path="insurance"      element={<InsurancePage />} />
          <Route path="members"        element={<MembersPage />} />
          <Route path="integrations"   element={<IntegrationsPage />} />
          <Route path="profile"        element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toast />
    </>
  )
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  )
}
