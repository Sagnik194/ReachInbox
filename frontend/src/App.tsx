
import { Navigate, Route, Routes } from "react-router-dom";

import ProtectedRoute from "./routes/ProtectedRoute";
import PublicRoute from "./routes/PublicRoute";

import LoginPage from "./pages/auth/LoginPage";

import DashboardPage from "./pages/dashboard/DashboardPage";
import OverviewPage from "./pages/dashboard/OverviewPage";
import ScheduledEmailsPage from "./pages/dashboard/ScheduledEmailsPage";
import SentEmailsPage from "./pages/dashboard/SentEmailsPage";
import ComposeEmailPage from "./pages/dashboard/ComposeEmailPage";
import SettingsPage from "./pages/dashboard/SettingsPage";

import DashboardLayout from "./layouts/DashboardLayout";

export default function App() {
  return (
    <Routes>
      {/* Public routes */}
      <Route element={<PublicRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>

      {/* Protected dashboard routes */}
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="overview" element={<OverviewPage />} />

          <Route
            path="scheduled"
            element={<ScheduledEmailsPage />}
          />

          <Route
            path="sent"
            element={<SentEmailsPage />}
          />

          <Route
            path="compose"
            element={<ComposeEmailPage />}
          />

          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>

      {/* Default routes */}
      <Route
        path="/"
        element={<Navigate to="/dashboard" replace />}
      />

      <Route
        path="*"
        element={<Navigate to="/dashboard" replace />}
      />
    </Routes>
  );
}
