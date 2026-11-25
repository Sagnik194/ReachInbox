import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CalendarClock,
  Clock3,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
} from "lucide-react";
import { useScheduledEmails } from "../../hooks/useScheduledEmails";
import { useSentEmails } from "../../hooks/useSentEmails";
import { useSearchEmails } from "../../hooks/useSearchEmails";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import type { EmailListItem, EmailStatus } from "../../types/email";

const EMPTY_EMAILS: EmailListItem[] = [];
const SEARCH_STATUSES: Record<"scheduled" | "sent", EmailStatus[]> = {
  scheduled: ["SCHEDULED", "QUEUED", "PROCESSING", "RETRYING"],
  sent: ["SENT", "FAILED", "DELIVERY_UNKNOWN"],
};

type InboxRow = EmailListItem & { bodyPreview?: string };

function formatDate(date: string | null): string {
  if (!date) return "—";
  return new Date(date).toLocaleString("en-IN", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"scheduled" | "sent">("scheduled");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const scheduledQuery = useScheduledEmails(1, 20);
  const sentQuery = useSentEmails(1, 20);
  const listQuery = activeTab === "scheduled" ? scheduledQuery : sentQuery;
  const searchQuery = useSearchEmails(debouncedSearch, SEARCH_STATUSES[activeTab]);
  const searching = debouncedSearch.length > 0;
  const activeQuery = searching ? searchQuery : listQuery;

  const emails: InboxRow[] = searching
    ? (searchQuery.data?.emails ?? []).map((email) => ({
        id: email.emailId,
        recipientEmail: email.recipientEmail,
        subject: email.subject,
        status: email.status,
        scheduledAt: email.scheduledAt,
        sentAt: email.sentAt,
        attemptCount: 0,
        lastError: null,
        campaign: { id: email.campaignId, name: "Email" },
        sender: { id: email.senderId, name: email.senderEmail, email: email.senderEmail },
        bodyPreview: email.body,
      }))
    : listQuery.data?.emails ?? EMPTY_EMAILS;
  const total = searching
    ? searchQuery.data?.pagination.total ?? 0
    : listQuery.data?.pagination.total ?? 0;

  const refresh = () => {
    void scheduledQuery.refetch();
    void sentQuery.refetch();
    if (searching) void searchQuery.refetch();
  };

  return (
    <section className="inbox-page">
      <div className="inbox-heading">
        <div>
          <p className="eyebrow">Your workspace</p>
          <h2>Inbox</h2>
          <p className="muted-copy">Keep an eye on every message, from scheduled to delivered.</p>
        </div>
        <button className="primary-action" onClick={() => navigate("/dashboard/compose")}>
          <Plus size={17} /> Compose email
        </button>
      </div>

      <div className="inbox-toolbar">
        <div className="inbox-tabs" role="tablist" aria-label="Email status">
          <button
            role="tab"
            aria-selected={activeTab === "scheduled"}
            className={activeTab === "scheduled" ? "is-active" : ""}
            onClick={() => setActiveTab("scheduled")}
          >
            <Clock3 size={15} /> Scheduled <span>{scheduledQuery.data?.pagination.total ?? "—"}</span>
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "sent"}
            className={activeTab === "sent" ? "is-active" : ""}
            onClick={() => setActiveTab("sent")}
          >
            <Send size={15} /> Sent <span>{sentQuery.data?.pagination.total ?? "—"}</span>
          </button>
        </div>
        <div className="inbox-tools">
          <label className="search-field">
            <Search size={16} />
            <input
              aria-label="Search emails"
              placeholder="Search recipients, subject, or message"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <button
            className="icon-action"
            onClick={refresh}
            disabled={activeQuery.isFetching}
            aria-label="Refresh emails"
            title="Refresh"
          >
            <RefreshCw size={16} className={activeQuery.isFetching ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      <div className="inbox-list" role="tabpanel">
        {activeQuery.isLoading ? (
          <div className="list-state"><RefreshCw size={19} className="animate-spin" /> Searching emails…</div>
        ) : activeQuery.isError ? (
          <div className="list-state list-error">
            <AlertCircle size={20} />
            <span>{searching ? "Email search is unavailable right now." : "Couldn’t load emails. Check your connection and try again."}</span>
            <button onClick={() => void activeQuery.refetch()}>Try again</button>
          </div>
        ) : emails.length === 0 ? (
          <div className="list-state empty-state">
            <div className="empty-icon"><Mail size={22} /></div>
            <strong>{searching ? "No matching emails" : `No ${activeTab} emails yet`}</strong>
            <span>{searching ? "Try a different search." : "Your email activity will appear here once you get started."}</span>
            {!searching && (
              <button className="text-action" onClick={() => navigate("/dashboard/compose")}>
                Compose your first email <Plus size={15} />
              </button>
            )}
          </div>
        ) : (
          <>
            {emails.map((email) => {
              const date = activeTab === "sent" ? email.sentAt ?? email.scheduledAt : email.scheduledAt;
              const preview = email.bodyPreview?.trim() || (activeTab === "scheduled"
                ? `Scheduled · ${email.campaign.name}`
                : `From ${email.sender.email} · ${email.campaign.name}`);
              return (
                <button
                  key={email.id}
                  className="email-row"
                  onClick={() => navigate(activeTab === "sent" ? "/dashboard/sent" : "/dashboard/scheduled")}
                >
                  <span className="email-avatar">{email.recipientEmail.charAt(0).toUpperCase()}</span>
                  <span className="email-row-main">
                    <span className="email-row-top">
                      <strong>{email.recipientEmail}</strong>
                      <span className={`status-pill status-${email.status.toLowerCase()}`}>
                        {email.status.toLowerCase().replaceAll("_", " ")}
                      </span>
                      <time>{formatDate(date)}</time>
                    </span>
                    <span className="email-row-subject">{email.subject || "(No subject)"}</span>
                    <span className="email-row-preview">{preview}</span>
                  </span>
                  <CalendarClock className="email-row-icon" size={16} />
                </button>
              );
            })}
            <div className="list-footer">
              {searching ? `Showing ${emails.length} of ${total} matching emails` : `Showing ${emails.length} of ${total} ${activeTab} emails`}
              {!searching && (
                <button className="text-action" onClick={() => navigate(`/dashboard/${activeTab}`)}>
                  View all <span aria-hidden="true">→</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
