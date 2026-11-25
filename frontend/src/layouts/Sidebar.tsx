import {
  LayoutDashboard,
  CalendarClock,
  Send,
  Settings,
  Mail,
} from "lucide-react";
import { NavLink } from "react-router-dom";

const navigation = [
  {
    label: "Overview",
    path: "/dashboard",
    icon: LayoutDashboard,
    end: true,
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
    <aside className="flex min-h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex h-20 items-center gap-3 border-b border-slate-100 px-6">
        <div className="rounded-xl bg-indigo-600 p-2 text-white">
          <Mail size={22} />
        </div>
        <span className="text-xl font-bold tracking-tight text-slate-900">
          ReachInbox
        </span>
      </div>

      <div className="px-4 py-6">
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Workspace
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
                  `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${
                    isActive
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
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

      <div className="mt-auto border-t border-slate-100 p-4">
        <div className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-500">
          <Settings size={18} />
          <span>Settings</span>
          <span className="ml-auto text-xs">Soon</span>
        </div>
      </div>
    </aside>
  );
}