import { Outlet } from "react-router-dom";
import { LogOut, ChevronDown, Mail } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { toast } from "sonner";
import Sidebar from "./Sidebar";
export default function DashboardLayout() {
  const { user, logout } = useAuth();

  async function handleLogout() {
    try {
      await logout();
      toast.success("Logged out successfully");
    } catch {
      toast.error("Logout failed. Please try again.");
    }
  }

  return (
    <div className="app-shell">
      <Sidebar />

      <div className="workspace-main">
        <header className="workspace-header">
          <div className="mobile-brand">
            <span className="brand-mark"><Mail size={17} /></span>
            ReachInbox
          </div>
          <div className="header-context">
            <span>Workspace</span>
            <strong>Personal inbox</strong>
          </div>

          <div className="header-user-area">
            <div className="header-user">
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt="Profile"
                  className="user-avatar"
                />
              ) : (
                <div className="user-avatar user-initial">
                  {user?.name?.charAt(0).toUpperCase()}
                </div>
              )}

              <div className="user-copy">
                <p>{user?.name}</p>
                <p>{user?.email}</p>
              </div>
            </div>

            <button
              onClick={handleLogout}
              title="Logout"
              className="logout-button"
            >
              <LogOut size={18} />
              <span>Sign out</span>
            </button>
            <ChevronDown size={14} className="user-chevron" aria-hidden="true" />
          </div>
        </header>

        <main className="workspace-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
