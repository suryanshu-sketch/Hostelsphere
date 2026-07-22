import { Component } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { StoreProvider, useStore } from "./store.jsx";
import { Nav, Footer, Toast, Chatbot } from "./components.jsx";
import { Landing } from "./pages/landing.jsx";
import { Login } from "./pages/auth.jsx";
import { StudentDashboard, NewComplaint, ComplaintDetail } from "./pages/student.jsx";
import { StaffDashboard } from "./pages/staff.jsx";
import { AdminAnalytics, AdminComplaints, AdminStaff } from "./pages/admin.jsx";
import { ServicesHub } from "./pages/hub.jsx";
import { MessPage } from "./pages/mess.jsx";
import { LostFoundPage } from "./pages/lostfound.jsx";
import { EmergencyPage } from "./pages/emergency.jsx";
import { AnnouncementsPage } from "./pages/announcements.jsx";
import { CleaningPage } from "./pages/cleaning.jsx";
import { LaundryPage } from "./pages/laundry.jsx";
import { PollsPage } from "./pages/polls.jsx";
import { SupportPage } from "./pages/support.jsx";

/* Catches render-time crashes in a page so the rest of the app (nav, footer)
   stays usable instead of the whole SPA going blank. Keyed by route in
   RouteErrorBoundary below, so navigating away always recovers cleanly. */
class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error("Page crashed:", error, info); }
  render() {
    if (this.state.error) {
      return (
        <div className="wrap narrow" style={{ padding: "90px 0", textAlign: "center" }}>
          <h2 style={{ marginBottom: 10 }}>Something went wrong loading this page</h2>
          <p className="muted" style={{ marginBottom: 24 }}>Try reloading, or head back to your dashboard.</p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
            <button className="btn brand" onClick={() => window.location.reload()}>Reload page</button>
            <a href="/" className="btn ghost">Go home</a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
function RouteErrorBoundary({ children }) {
  const location = useLocation();
  return <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>;
}

function Guard({ role, children }) {
  const { user, authReady } = useStore();
  if (!authReady) return <div className="page-loading">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return children;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />

      <Route path="/student" element={<Guard role="student"><StudentDashboard /></Guard>} />
      <Route path="/student/new" element={<Guard role="student"><NewComplaint /></Guard>} />
      <Route path="/complaint/:id" element={<Guard><ComplaintDetail /></Guard>} />

      <Route path="/staff" element={<Guard role="staff"><StaffDashboard /></Guard>} />

      <Route path="/admin" element={<Guard role="admin"><AdminAnalytics /></Guard>} />
      <Route path="/admin/complaints" element={<Guard role="admin"><AdminComplaints /></Guard>} />
      <Route path="/admin/staff" element={<Guard role="admin"><AdminStaff /></Guard>} />

      <Route path="/hub" element={<Guard><ServicesHub /></Guard>} />
      <Route path="/mess" element={<Guard><MessPage /></Guard>} />
      <Route path="/lostfound" element={<Guard><LostFoundPage /></Guard>} />
      <Route path="/emergency" element={<Guard><EmergencyPage /></Guard>} />
      <Route path="/announcements" element={<Guard><AnnouncementsPage /></Guard>} />
      <Route path="/cleaning" element={<Guard><CleaningPage /></Guard>} />
      <Route path="/laundry" element={<Guard><LaundryPage /></Guard>} />
      <Route path="/polls" element={<Guard><PollsPage /></Guard>} />
      <Route path="/support" element={<Guard><SupportPage /></Guard>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <BrowserRouter>
        <Nav />
        <main className="view">
          <RouteErrorBoundary>
            <AppRoutes />
          </RouteErrorBoundary>
        </main>
        <Chatbot />
        <Footer />
        <Toast />
      </BrowserRouter>
    </StoreProvider>
  );
}
