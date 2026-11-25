import {
  LayoutDashboard,
  CalendarClock,
  Send,
  Settings,
  Mail,
  Inbox,
} from "lucide-react";
import { NavLink } from "react-router-dom";

const navigation = [
  {
    label: "Inbox",
    path: "/dashboard",
    icon: LayoutDashboard,
    end: true,
  },
  {
    label: "Overview",
    path: "/dashboard/overview",
    icon: Inbox,
  },
  {
    label: "Scheduled Emails",
    path: "/dashboard/scheduled",
    icon: CalendarClock,
  },
  {
    label: "Sent Emails",
    path: "/dashboard/sent",
    icon: Send,
  },
];

export default function Sidebar() {
  return (
    <aside className="workspace-sidebar">
      <div className="brand-lockup">
        <div className="brand-mark"><Mail size={19} /></div>
        <span>ReachInbox</span>
      </div>

      <div className="sidebar-compose-wrap">
        <NavLink to="/dashboard/compose" className="sidebar-compose"><Mail size={16} /> Compose</NavLink>
      </div>

      <div className="px-4 py-6">
        <p className="sidebar-label">
          Mail
        </p>

        <nav className="space-y-1">
          {navigation.map((item) => {
            const Icon = item.icon;

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                className={({ isActive }) =>
                    `sidebar-link ${
                    isActive
                      ? "active"
                      : ""
                  }`
                }
              >
                <Icon size={19} />
                {item.label}
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="sidebar-bottom">
        <NavLink to="/dashboard/settings" className={({ isActive }) => `settings-link ${isActive ? "active" : ""}`}>
          <Settings size={18} />
          <span>Settings</span>
        </NavLink>
      </div>
    </aside>
  );
}
