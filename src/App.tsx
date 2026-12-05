import { Routes, Route, Link, useMatch } from 'react-router-dom'
import AuthProvider from './context/AuthProvider'
import { CartProvider } from './context/CartProvider'
import ConnectionPage from './pages/public/ConnectionPage'
import CustomerAccountPage, { CustomerRegistrationPage } from './pages/public/CustomerAccountPage'
import CustomerOrdersPage from './pages/public/CustomerOrdersPage'
import CustomerLoyaltyPage from './pages/public/CustomerLoyaltyPage'
import AdminLoginPage from './pages/admin/AdminLoginPage'
import AdminDashboardPage from './pages/admin/AdminDashboardPage'
import ProtectedRoute from './routes/ProtectedRoute'
import { demoProfileEnabled } from './services/demoProfile'

function App() {
  const adminRoute = useMatch('/admin/*')
  const demo = demoProfileEnabled && !adminRoute

  return (
    <CartProvider>
      <AuthProvider key={demo ? 'demo' : 'remote'} demo={demo}>
        <Routes>
          <Route path="/" element={<ConnectionPage />} />
          <Route path="/perfil" element={<CustomerAccountPage />} />
          <Route path="/registro" element={<CustomerRegistrationPage />} />
          <Route path="/perfil/pedidos" element={<CustomerOrdersPage />} />
          <Route path="/perfil/lealtad" element={<CustomerLoyaltyPage />} />
          <Route path="/perfil/pedidos/:orderId" element={<CustomerOrdersPage />} />
          <Route path="/recuperar-contrasena" element={<CustomerAccountPage recovery />} />
          <Route path="/admin" element={<AdminLoginPage />} />
          <Route
            path="/admin/dashboard"
            element={
              <ProtectedRoute>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="*"
            element={
              <div className="connection-page">
                <div className="panel" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
                  <span className="eyebrow">Error 404</span>
                  <h2>Página no encontrada</h2>
                  <p className="muted">La dirección que intentas consultar no existe en el menú digital.</p>
                  <Link to="/" className="btn-primary">Volver al menú principal</Link>
                </div>
              </div>
            }
          />
        </Routes>
      </AuthProvider>
    </CartProvider>
  )
}

export default App
