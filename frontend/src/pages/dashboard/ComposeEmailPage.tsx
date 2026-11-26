
import { useState } from "react";
import {
  ArrowLeft,
  CalendarClock,
  FileSpreadsheet,
  Mail,
  Upload,
  Clock,
  Users,
  Server,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { useSenders } from "../../hooks/useSenders";
import { useRecipientPreview } from "../../hooks/useRecipientPreview";
import { useCreateCampaign } from "../../hooks/useCreateCampaign";
import type { RecipientParseResult } from "../../types/campaign";

function getCampaignErrorMessage(error: unknown): string {
  if (typeof error !== "object" || error === null || !("response" in error)) {
    return "Campaign scheduling failed. Please retry.";
  }

  const response = error.response;
  if (typeof response !== "object" || response === null || !("data" in response)) {
    return "Campaign scheduling failed. Please retry.";
  }

  const data = response.data;
  if (typeof data !== "object" || data === null) {
    return "Campaign scheduling failed. Please retry.";
  }

  if (!("message" in data) || typeof data.message !== "string") {
    return "Campaign scheduling failed. Please retry.";
  }

  if ("details" in data && Array.isArray(data.details)) {
    const detail = data.details.find(
      (item): item is { field: string; message: string } =>
        typeof item === "object" &&
        item !== null &&
        "field" in item &&
        typeof item.field === "string" &&
        "message" in item &&
        typeof item.message === "string",
    );

    if (detail) {
      return `${data.message}: ${detail.field || "request"} — ${detail.message}`;
    }
  }

  return data.message;
}

export default function ComposeEmailPage() {
  const navigate = useNavigate();

  const {
    data: senders = [],
    isLoading: sendersLoading,
    isError: sendersError,
    refetch: refetchSenders,
  } = useSenders();

  const activeSenders = senders.filter(
    (sender) => sender.status === "ACTIVE"
  );

  const recipientPreview = useRecipientPreview();
  const campaignMutation = useCreateCampaign();

  const [selectedSenderId, setSelectedSenderId] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [startAt, setStartAt] = useState("");
  const [delay, setDelay] = useState("");
  const [hourlyLimit, setHourlyLimit] = useState("");
  const [fileName, setFileName] = useState("");
  const [recipientData, setRecipientData] =
    useState<RecipientParseResult | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(
    null
  );

  const resolvedSenderId = selectedSenderId || activeSenders[0]?.id || "";
  const selectedSender = activeSenders.find(
    (sender) => sender.id === resolvedSenderId
  );
  const delayValue = delay || String(selectedSender?.minDelayMs ?? 1000);
  const hourlyLimitValue = hourlyLimit || String(selectedSender?.hourlyLimit ?? 100);

  function handleSenderChange(senderId: string) {
    setSelectedSenderId(senderId);

    const sender = activeSenders.find(
      (item) => item.id === senderId
    );

    if (sender) {
      setDelay(String(sender.minDelayMs));
      setHourlyLimit(String(sender.hourlyLimit));
    }
  }

  async function handleFileChange(file?: File) {
    if (!file) return;

    const extension = file.name.toLowerCase().split(".").pop();

    if (extension !== "csv" && extension !== "txt") {
      toast.error("Only CSV and TXT files are supported.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("File size cannot exceed 5 MB.");
      return;
    }

    setFileName(file.name);
    setRecipientData(null);
    setIdempotencyKey(null);
    recipientPreview.reset();

    try {
      const result = await recipientPreview.mutateAsync(file);
      setRecipientData(result);
      toast.success("Recipient file processed successfully.");
    } catch (error: unknown) {
      setFileName("");
      setRecipientData(null);

      const message =
        typeof error === "object" &&
        error !== null &&
        "response" in error &&
        typeof error.response === "object" &&
        error.response !== null &&
        "data" in error.response &&
        typeof error.response.data === "object" &&
        error.response.data !== null &&
        "message" in error.response.data &&
        typeof error.response.data.message === "string"
          ? error.response.data.message
          : error instanceof Error
            ? error.message
            : "Unknown upload error";

      console.error("Recipient upload error:", error);
      toast.error(message);
    }
  }

  async function handleScheduleCampaign() {
    if (!resolvedSenderId) {
      toast.error("Please select an active sender.");
      return;
    }

    if (campaignName.trim().length < 2) {
      toast.error("Campaign name must contain at least 2 characters.");
      return;
    }

    if (!subject.trim()) {
      toast.error("Please enter an email subject.");
      return;
    }

    if (!body.trim()) {
      toast.error("Please enter the email body.");
      return;
    }

    if (!recipientData || recipientData.recipients.length === 0) {
      toast.error("Upload a file containing valid email addresses.");
      return;
    }

    if (!startAt) {
      toast.error("Please select a scheduling date and time.");
      return;
    }

    const scheduledDate = new Date(startAt);

    if (
      Number.isNaN(scheduledDate.getTime()) ||
      scheduledDate.getTime() <= Date.now()
    ) {
      toast.error("Scheduling time must be in the future.");
      return;
    }

    const delayMilliseconds = Number(delayValue);

    if (
      !Number.isInteger(delayMilliseconds) ||
      delayMilliseconds < 0 ||
      delayMilliseconds > 3600000
    ) {
      toast.error("Delay must be between 0 and 3600000 milliseconds.");
      return;
    }

    const requestKey = idempotencyKey ?? crypto.randomUUID();

    setIdempotencyKey(requestKey);

    try {
      const campaign = await campaignMutation.mutateAsync({
        idempotencyKey: requestKey,
        payload: {
          senderId: resolvedSenderId,
          name: campaignName.trim(),
          subject: subject.trim(),
          body,
          recipients: recipientData.recipients,
          scheduledAt: scheduledDate.toISOString(),
          minDelayMs: delayMilliseconds,
        },
      });

      toast.success(
        `Campaign scheduled successfully for ${campaign.totalRecipients} recipients.`
      );

      setIdempotencyKey(null);

      navigate("/dashboard/scheduled");
    } catch (error: unknown) {
      toast.error(getCampaignErrorMessage(error));
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <button
        onClick={() => navigate("/dashboard")}
        className="flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-indigo-600"
      >
        <ArrowLeft size={17} />
        Back to Dashboard
      </button>

      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          Compose Email Campaign
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Prepare your message and configure its delivery schedule.
        </p>
      </div>

      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

        {/* Sender selection */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <Server size={19} className="text-indigo-600" />
            <h3 className="font-semibold text-slate-900">
              Email Sender
            </h3>
          </div>

          {sendersLoading ? (
            <p className="text-sm text-slate-500">
              Loading sender accounts...
            </p>
          ) : sendersError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="text-sm text-red-700">
                Unable to load sender accounts.
              </p>
              <button
                onClick={() => void refetchSenders()}
                className="mt-2 text-sm font-semibold text-red-700 underline"
              >
                Try again
              </button>
            </div>
          ) : activeSenders.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-medium text-amber-900">
                No active sender accounts found.
              </p>
            </div>
          ) : (
            <>
              <select
                value={resolvedSenderId}
                onChange={(event) =>
                  handleSenderChange(event.target.value)
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500"
              >
                {activeSenders.map((sender) => (
                  <option key={sender.id} value={sender.id}>
                    {sender.name} — {sender.email}
                  </option>
                ))}
              </select>

              {selectedSender && (
                <div className="mt-3 rounded-xl bg-green-50 p-4">
                  <p className="text-sm font-semibold text-green-800">
                    {selectedSender.email}
                  </p>
                  <p className="mt-1 text-xs text-green-700">
                    Active sender · {selectedSender.deliveryProvider === "GMAIL"
                      ? "Connected with Gmail"
                      : selectedSender.deliveryProvider === "RESEND"
                        ? "Resend API"
                        : selectedSender.smtpHost}
                  </p>
                </div>
              )}
            </>
          )}
        </section>

        <div className="border-t border-slate-100" />

        {/* Campaign name */}
        <section>
          <label className="mb-2 block text-sm font-medium text-slate-700">
            Campaign Name
          </label>
          <input
            value={campaignName}
            onChange={(event) => setCampaignName(event.target.value)}
            placeholder="Example: November Outreach Campaign"
            maxLength={191}
            className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
          />
        </section>

        {/* Email content */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <Mail size={19} className="text-indigo-600" />
            <h3 className="font-semibold text-slate-900">
              Email Content
            </h3>
          </div>

          <label className="mb-2 block text-sm font-medium text-slate-700">
            Subject
          </label>
          <input
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            placeholder="Enter your email subject"
            maxLength={998}
            className="mb-5 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
          />

          <label className="mb-2 block text-sm font-medium text-slate-700">
            Email Body
          </label>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={7}
            maxLength={1000000}
            placeholder="Write your email message..."
            className="w-full resize-y rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
          />
        </section>

        <div className="border-t border-slate-100" />

        {/* Recipients */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <Users size={19} className="text-indigo-600" />
            <h3 className="font-semibold text-slate-900">
              Recipients
            </h3>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50/40">
            <Upload size={26} className="text-indigo-600" />
            <span className="mt-3 text-sm font-semibold text-slate-700">
              Upload CSV or TXT file
            </span>
            <span className="mt-1 text-xs text-slate-500">
              Maximum file size: 5 MB
            </span>

            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="hidden"
              disabled={recipientPreview.isPending}
              onChange={(event) => {
                void handleFileChange(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>

          {fileName && (
            <div className="mt-4 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center gap-3">
                <FileSpreadsheet className="text-green-600" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">
                    {fileName}
                  </p>
                  <p className="text-xs text-slate-500">
                    Backend recipient validation
                  </p>
                </div>
                {recipientPreview.isPending && (
                  <Loader2 className="animate-spin text-indigo-600" />
                )}
                {recipientData && (
                  <CheckCircle2 className="text-green-600" />
                )}
              </div>
            </div>
          )}

          {recipientPreview.isPending && (
            <p className="mt-3 text-sm text-indigo-600">
              Validating recipients...
            </p>
          )}

          {recipientData && (
            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  {
                    label: "Total Found",
                    value: recipientData.totalFound,
                    style: "bg-slate-50 text-slate-900",
                  },
                  {
                    label: "Valid",
                    value: recipientData.validCount,
                    style: "bg-green-50 text-green-800",
                  },
                  {
                    label: "Duplicates",
                    value: recipientData.duplicateCount,
                    style: "bg-amber-50 text-amber-800",
                  },
                  {
                    label: "Invalid",
                    value: recipientData.invalidCount,
                    style: "bg-red-50 text-red-800",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`rounded-xl p-4 ${item.style}`}
                  >
                    <p className="text-xs">{item.label}</p>
                    <p className="mt-1 text-2xl font-bold">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <h4 className="mb-3 text-sm font-semibold text-slate-800">
                  Valid Recipient Preview
                </h4>

                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {recipientData.recipients.slice(0, 20).map((email) => (
                    <div
                      key={email}
                      className="flex items-center gap-2 text-sm text-slate-600"
                    >
                      <CheckCircle2
                        size={15}
                        className="shrink-0 text-green-600"
                      />
                      {email}
                    </div>
                  ))}

                  {recipientData.recipients.length > 20 && (
                    <p className="text-xs text-slate-400">
                      And {recipientData.recipients.length - 20} more...
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        <div className="border-t border-slate-100" />

        {/* Scheduling */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <CalendarClock size={19} className="text-indigo-600" />
            <h3 className="font-semibold text-slate-900">
              Scheduling Configuration
            </h3>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Start Date and Time
              </label>
              <input
                type="datetime-local"
                value={startAt}
                onChange={(event) => setStartAt(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700">
                <Clock size={15} />
                Delay Between Emails (ms)
              </label>
              <input
                type="number"
                min="0"
                max="3600000"
                value={delayValue}
                onChange={(event) => setDelay(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Hourly Email Limit
              </label>
              <input
                type="number"
                value={hourlyLimitValue}
                readOnly
                className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500"
              />
              <p className="mt-1 text-xs text-slate-400">
                Controlled by the selected sender's backend configuration.
              </p>
            </div>
          </div>
        </section>

        {/* Campaign summary */}
        <section className="rounded-xl bg-indigo-50 p-4">
          <p className="text-sm font-semibold text-indigo-900">
            Campaign Summary
          </p>

          <div className="mt-3 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-indigo-600">Recipients</p>
              <p className="mt-1 text-xl font-bold text-indigo-950">
                {recipientData?.validCount ?? 0}
              </p>
            </div>
            <div>
              <p className="text-indigo-600">Hourly Limit</p>
              <p className="mt-1 text-xl font-bold text-indigo-950">
                {hourlyLimitValue || "0"}
              </p>
            </div>
          </div>
        </section>

        {/* Submit */}
        <button
          type="button"
          onClick={() => void handleScheduleCampaign()}
          disabled={
            campaignMutation.isPending ||
            recipientPreview.isPending ||
            sendersLoading ||
            activeSenders.length === 0
          }
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {campaignMutation.isPending ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              Scheduling Campaign...
            </>
          ) : (
            <>
              <CalendarClock size={18} />
              Schedule Campaign
            </>
          )}
        </button>
      </div>
    </div>
  );
}
