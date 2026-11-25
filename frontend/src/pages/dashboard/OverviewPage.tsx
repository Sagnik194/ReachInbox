import { useMemo } from "react";
import {
  CalendarClock,
  Send,
  Mail,
  TrendingUp,
  Plus,
  ArrowUpRight,
  RefreshCw,
  Clock,
  AlertCircle,
  Inbox,
  CheckCircle2,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useScheduledEmails } from "../../hooks/useScheduledEmails";
import { useSentEmails } from "../../hooks/useSentEmails";
import type { EmailListItem } from "../../types/email";

const EMPTY_EMAILS: EmailListItem[] = [];

function formatDate(date: string | null): string {
  if (!date) return "—";

  return new Date(date).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DashboardPage() {
  const navigate = useNavigate();

  // Fetch live email data from the backend.
  const scheduledQuery = useScheduledEmails(1, 20);
  const sentQuery = useSentEmails(1, 20);

  const scheduledEmails = scheduledQuery.data?.emails ?? EMPTY_EMAILS;
  const sentEmails = sentQuery.data?.emails ?? EMPTY_EMAILS;

  const scheduledTotal = scheduledQuery.data?.pagination.total ?? 0;
  const sentTotal = sentQuery.data?.pagination.total ?? 0;

  const totalEmails = scheduledTotal + sentTotal;

  // This is the sent share, not a delivery success rate.
  const sentShare =
    totalEmails > 0
      ? `${Math.round((sentTotal / totalEmails) * 100)}%`
      : "—";

  // Combine both lists and display the latest six activities.
  const recentEmails = useMemo(() => {
    const combined = [
      ...scheduledEmails.map((email) => ({
        ...email,
        activityDate: email.scheduledAt,
      })),
      ...sentEmails.map((email) => ({
        ...email,
        activityDate: email.sentAt ?? email.scheduledAt,
      })),
    ];

    return combined
      .sort(
        (a, b) =>
          new Date(b.activityDate).getTime() -
          new Date(a.activityDate).getTime(),
      )
      .slice(0, 6);
  }, [scheduledEmails, sentEmails]);

  const isLoading =
    scheduledQuery.isLoading || sentQuery.isLoading;

  const isError =
    scheduledQuery.isError || sentQuery.isError;

  const isFetching =
    scheduledQuery.isFetching || sentQuery.isFetching;

  function refreshDashboard() {
    void scheduledQuery.refetch();
    void sentQuery.refetch();
  }

  const stats = [
    {
      title: "Total Emails",
      value: isLoading ? "—" : totalEmails.toString(),
      description: "Sent and upcoming emails",
      icon: Mail,
      action: () => navigate("/dashboard/sent"),
    },
    {
      title: "Scheduled Emails",
      value: isLoading ? "—" : scheduledTotal.toString(),
      description: "Waiting to be delivered",
      icon: CalendarClock,
      action: () => navigate("/dashboard/scheduled"),
    },
    {
      title: "Sent Emails",
      value: isLoading ? "—" : sentTotal.toString(),
      description: "Successfully sent",
      icon: Send,
      action: () => navigate("/dashboard/sent"),
    },
    {
      title: "Sent Share",
      value: isLoading ? "—" : sentShare,
      description: "Sent out of sent and scheduled",
      icon: TrendingUp,
      action: () => navigate("/dashboard/sent"),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      {/* Dashboard heading */}
      <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Dashboard Overview
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Monitor and manage your email campaigns from one place.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={refreshDashboard}
            disabled={isFetching}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={isFetching ? "animate-spin" : ""}
            />
            Refresh
          </button>

          <button
            onClick={() => navigate("/dashboard/compose")}
            className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Plus size={18} />
            Compose Email
          </button>
        </div>
      </section>

      {/* API error notification */}
      {isError && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={19} />
          Unable to refresh all dashboard statistics. Please try again.
        </div>
      )}

      {/* Statistics */}
      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <button
              key={stat.title}
              onClick={stat.action}
              className="rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-indigo-50 p-3 text-indigo-600">
                  <Icon size={21} />
                </div>

                <ArrowUpRight
                  size={18}
                  className="text-slate-300"
                />
              </div>

              <p className="mt-5 text-sm font-medium text-slate-500">
                {stat.title}
              </p>

              <h3 className="mt-1 text-3xl font-bold text-slate-900">
                {stat.value}
              </h3>

              <p className="mt-2 text-xs text-slate-400">
                {stat.description}
              </p>
            </button>
          );
        })}
      </section>

      {/* Recent email activity */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Recent Email Activity
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Your latest sent and scheduled emails.
            </p>
          </div>

          <Mail className="text-indigo-500" size={24} />
        </div>

        {isLoading ? (
          <div className="flex min-h-56 items-center justify-center gap-3 text-sm text-slate-500">
            <RefreshCw size={18} className="animate-spin" />
            Loading email activity...
          </div>
        ) : isError ? (
          <div className="flex min-h-56 flex-col items-center justify-center text-center">
            <AlertCircle size={30} className="text-red-500" />

            <p className="mt-3 font-semibold text-slate-800">
              Unable to load email activity
            </p>

            <button
              onClick={refreshDashboard}
              className="mt-3 text-sm font-semibold text-indigo-600"
            >
              Try again
            </button>
          </div>
        ) : recentEmails.length === 0 ? (
          <div className="flex min-h-56 flex-col items-center justify-center px-6 text-center">
            <div className="rounded-2xl bg-slate-100 p-4 text-slate-400">
              <Inbox size={30} />
            </div>

            <h4 className="mt-4 font-semibold text-slate-800">
              No email activity yet
            </h4>

            <p className="mt-1 max-w-sm text-sm text-slate-500">
              Create your first email campaign to start managing your outreach.
            </p>

            <button
              onClick={() => navigate("/dashboard/compose")}
              className="mt-5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Create your first campaign →
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[750px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-4 font-semibold">
                    Recipient
                  </th>

                  <th className="px-6 py-4 font-semibold">
                    Subject
                  </th>

                  <th className="px-6 py-4 font-semibold">
                    Activity time
                  </th>

                  <th className="px-6 py-4 font-semibold">
                    Status
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {recentEmails.map((email) => (
                  <tr
                    key={email.id}
                    className="transition hover:bg-slate-50"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <Mail
                          size={16}
                          className="text-slate-400"
                        />

                        <span className="font-medium text-slate-800">
                          {email.recipientEmail}
                        </span>
                      </div>
                    </td>

                    <td className="max-w-64 truncate px-6 py-4 text-slate-600">
                      {email.subject}
                    </td>

                    <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                      <div className="flex items-center gap-2">
                        <Clock
                          size={15}
                          className="text-slate-400"
                        />

                        {formatDate(email.activityDate)}
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      {email.status === "SENT" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                          <CheckCircle2 size={13} />
                          SENT
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                          {email.status.replaceAll("_", " ")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex flex-wrap justify-between gap-3 border-t border-slate-100 px-6 py-4">
              <p className="text-sm text-slate-500">
                Showing {recentEmails.length} recent emails
              </p>

              <div className="flex gap-4">
                <button
                  onClick={() => navigate("/dashboard/scheduled")}
                  className="text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Scheduled Emails
                </button>

                <button
                  onClick={() => navigate("/dashboard/sent")}
                  className="text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Sent Emails
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
