import { useState } from "react";

import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  Mail,
  RefreshCw,
  AlertCircle,
  Inbox,
} from "lucide-react";

import { useScheduledEmails } from "../../hooks/useScheduledEmails";
import type { EmailStatus } from "../../types/email";

function formatDate(date: string): string {
  return new Date(date).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusStyle(status: EmailStatus): string {
  const styles: Record<EmailStatus, string> = {
    SCHEDULED: "bg-blue-50 text-blue-700",
    QUEUED: "bg-amber-50 text-amber-700",
    PROCESSING: "bg-indigo-50 text-indigo-700",
    RETRYING: "bg-orange-50 text-orange-700",
    SENT: "bg-green-50 text-green-700",
    FAILED: "bg-red-50 text-red-700",
    CANCELLED: "bg-slate-100 text-slate-600",
    DELIVERY_UNKNOWN: "bg-purple-50 text-purple-700",
  };

  return styles[status];
}

export default function ScheduledEmailsPage() {
  const [page, setPage] = useState(1);
  const limit = 20;

  const {
    data,
    isLoading,
    isError,
    error,
    isFetching,
    refetch,
  } = useScheduledEmails(page, limit);

  const emails = data?.emails ?? [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Scheduled Emails
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            View and manage your upcoming email deliveries.
          </p>
        </div>

        <button
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw
            size={16}
            className={isFetching ? "animate-spin" : ""}
          />
          Refresh
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">Total scheduled</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {pagination?.total ?? "—"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">Current page</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {pagination?.page ?? "—"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">Emails per page</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {pagination?.limit ?? limit}
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <h3 className="font-semibold text-slate-900">
              Upcoming deliveries
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Scheduled, queued and processing emails.
            </p>
          </div>

          <CalendarClock className="text-indigo-600" size={22} />
        </div>

        {isLoading ? (
          <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-slate-500">
            <RefreshCw className="animate-spin" size={18} />
            Loading scheduled emails...
          </div>
        ) : isError ? (
          <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
            <AlertCircle className="text-red-500" size={32} />
            <h3 className="mt-3 font-semibold text-slate-800">
              Unable to load scheduled emails
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              {error instanceof Error
                ? error.message
                : "Something went wrong. Please try again."}
            </p>
            <button
              onClick={() => void refetch()}
              className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Try again
            </button>
          </div>
        ) : emails.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
            <div className="rounded-2xl bg-indigo-50 p-4 text-indigo-600">
              <Inbox size={30} />
            </div>
            <h3 className="mt-4 font-semibold text-slate-800">
              No scheduled emails
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              Your upcoming email deliveries will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-6 py-4 font-semibold">Recipient</th>
                    <th className="px-6 py-4 font-semibold">Subject</th>
                    <th className="px-6 py-4 font-semibold">Campaign</th>
                    <th className="px-6 py-4 font-semibold">Sender</th>
                    <th className="px-6 py-4 font-semibold">Scheduled time</th>
                    <th className="px-6 py-4 font-semibold">Status</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {emails.map((email) => (
                    <tr
                      key={email.id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <Mail size={16} className="text-slate-400" />
                          <span className="font-medium text-slate-800">
                            {email.recipientEmail}
                          </span>
                        </div>
                      </td>

                      <td className="max-w-56 truncate px-6 py-4 text-slate-600">
                        {email.subject}
                      </td>

                      <td className="max-w-48 truncate px-6 py-4 text-slate-600">
                        {email.campaign.name}
                      </td>

                      <td className="px-6 py-4 text-slate-600">
                        <div>{email.sender.name}</div>
                        <div className="text-xs text-slate-400">
                          {email.sender.email}
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        <div className="flex items-center gap-2">
                          <Clock size={15} className="text-slate-400" />
                          {formatDate(email.scheduledAt)}
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${getStatusStyle(email.status)}`}
                        >
                          {email.status.replaceAll("_", " ")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-4">
              <p className="text-sm text-slate-500">
                Showing {emails.length} of {pagination?.total ?? 0} emails
              </p>

              <div className="flex items-center gap-3">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((current) => current - 1)}
                  className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={18} />
                </button>

                <span className="text-sm text-slate-600">
                  Page {pagination?.page ?? page} of{" "}
                  {pagination?.totalPages ?? 0}
                </span>

                <button
                  disabled={!pagination || page >= pagination.totalPages}
                  onClick={() => setPage((current) => current + 1)}
                  className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Next page"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}