import { BrowserRouter, Outlet, Route, Routes } from 'react-router-dom';
import './App.css';
import Navbar from './components/Navbar';
import ProtectedRoute, { RoleProtectedRoute } from './components/ProtectedRoute';
import Sidebar from './components/Sidebar';
import MarketingLayout from './layouts/MarketingLayout';
import About from './pages/About';
import Contact from './pages/Contact';
import Contributions from './pages/Contributions';
import Dashboard from './pages/Dashboard';
import Features from './pages/Features';
import Home from './pages/Home';
import IdentityVerification from './pages/IdentityVerification';
import IdentityVerificationAdmin from './pages/IdentityVerificationAdmin';
import Login from './pages/Login';
import Members from './pages/Members';
import NotFound from './pages/NotFound';
import PaymentSchedules from './pages/PaymentSchedules';
import Payouts from './pages/Payouts';
import Receipt from './pages/Receipt';
import Register from './pages/Register';

const readStoredUser = () => {
  const savedUser = localStorage.getItem('susu_user');
  if (!savedUser) return {};

  try {
    return JSON.parse(savedUser);
  } catch (error) {
    console.error('Unable to read the saved user profile:', error);
    return {};
  }
};

const AppLayout = () => {
  const user = readStoredUser();

  return (
    <div className="app-layout">
      <Sidebar user={user} />
      <div className="app-main">
        <Navbar user={user} />
        <Outlet />
      </div>
    </div>
  );
};

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<MarketingLayout />}>
          <Route index element={<Home />} />
          <Route path="about" element={<About />} />
          <Route path="features" element={<Features />} />
          <Route path="contact" element={<Contact />} />
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route element={<RoleProtectedRoute allowedRoles={['collector', 'admin']} />}>
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="collector/dashboard" element={<Dashboard role="Collector" />} />
              <Route path="members" element={<Members />} />
              <Route path="contributions" element={<Contributions />} />
            </Route>
            <Route element={<RoleProtectedRoute allowedRoles={['customer']} />}>
              <Route path="customer/dashboard" element={<Dashboard role="Customer" />} />
              <Route path="identity-verification" element={<IdentityVerification />} />
            </Route>
            <Route element={<RoleProtectedRoute allowedRoles={['admin']} />}>
              <Route path="admin/dashboard" element={<Dashboard role="Admin" />} />
              <Route path="admin/identity-verification" element={<IdentityVerificationAdmin />} />
            </Route>
            <Route path="payment-schedules" element={<PaymentSchedules />} />
            <Route path="payouts" element={<Payouts />} />
            <Route path="payout-receipts/:id" element={<Receipt type="payout" />} />
            <Route path="contribution-receipts/:id" element={<Receipt />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
