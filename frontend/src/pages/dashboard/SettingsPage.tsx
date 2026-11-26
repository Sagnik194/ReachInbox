import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertCircle,
  CheckCircle2,
  Check,
  Mail,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Unplug,
} from "lucide-react";
import {
  disconnectSlack,
  getSlackChannels,
  getSlackStatus,
  selectSlackChannel,
  sendSlackTestNotification,
  startSlackConnect,
} from "../../api/slack.api";
import {
  createSender,
  disconnectSender,
  startGoogleMailConnect,
} from "../../api/sender.api";
import { useSenders } from "../../hooks/useSenders";
import type { Sender } from "../../types/sender";

const emptySenderForm = {
  name: "",
  email: "",
  smtpHost: "",
  smtpPort: "465",
  smtpUsername: "",
  smtpPassword: "",
  useTls: true,
  hourlyLimit: "100",
  minDelayMs: "1000",
};

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedChannelId, setSelectedChannelId] = useState("");
  const [showSenderForm, setShowSenderForm] = useState(false);
  const [senderForm, setSenderForm] = useState(emptySenderForm);
  const sendersQuery = useSenders();
  useEffect(() => {
    const gmailStatus = searchParams.get("gmail");
    if (gmailStatus === "connected") {
      toast.success("Gmail connected. You can now send from this account.");
      void queryClient.invalidateQueries({ queryKey: ["senders"] });
      setSearchParams((params) => {
        params.delete("gmail");
        return params;
      }, { replace: true });
    }
  }, [queryClient, searchParams, setSearchParams]);
  const statusQuery = useQuery({
    queryKey: ["slack", "status"],
    queryFn: getSlackStatus,
  });
  const channelsQuery = useQuery({
    queryKey: ["slack", "channels"],
    queryFn: getSlackChannels,
    enabled: statusQuery.data?.connected === true,
    staleTime: 60_000,
  });

  const channelMutation = useMutation({
    mutationFn: selectSlackChannel,
    onSuccess: async () => {
      toast.success("Notification channel saved");
      setSelectedChannelId("");
      await queryClient.invalidateQueries({ queryKey: ["slack"] });
    },
    onError: () => toast.error("Could not save the Slack channel."),
  });

  const testMutation = useMutation({
    mutationFn: sendSlackTestNotification,
    onSuccess: () => toast.success("Test message sent to Slack"),
    onError: () => toast.error("Test message could not be sent."),
  });

  const disconnectMutation = useMutation({
    mutationFn: disconnectSlack,
    onSuccess: async () => {
      toast.success("Slack disconnected");
      setSelectedChannelId("");
      await queryClient.invalidateQueries({ queryKey: ["slack"] });
    },
    onError: () => toast.error("Slack could not be disconnected."),
  });

  const senderMutation = useMutation({
    mutationFn: createSender,
    onSuccess: async () => {
      toast.success("Email sender added");
      setSenderForm(emptySenderForm);
      setShowSenderForm(false);
      await queryClient.invalidateQueries({ queryKey: ["senders"] });
    },
    onError: () => toast.error("Could not add sender. Check the address and delivery settings."),
  });

  const senderDisconnectMutation = useMutation({
    mutationFn: disconnectSender,
    onSuccess: async () => {
      toast.success("Sender disconnected");
      await queryClient.invalidateQueries({ queryKey: ["senders"] });
    },
    onError: () => toast.error("Could not disconnect this sender."),
  });

  function handleAddSender(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const smtpFieldsEntered = Boolean(
      senderForm.smtpHost || senderForm.smtpUsername || senderForm.smtpPassword,
    );
    if (smtpFieldsEntered && (!senderForm.smtpHost || !senderForm.smtpUsername || !senderForm.smtpPassword)) {
      toast.error("Complete all SMTP fields or leave them all blank.");
      return;
    }

    senderMutation.mutate({
      name: senderForm.name.trim(),
      email: senderForm.email.trim(),
      ...(smtpFieldsEntered && {
        smtpHost: senderForm.smtpHost.trim(),
        smtpPort: Number(senderForm.smtpPort),
        smtpUsername: senderForm.smtpUsername.trim(),
        smtpPassword: senderForm.smtpPassword,
        useTls: senderForm.useTls,
      }),
      hourlyLimit: Number(senderForm.hourlyLimit),
      minDelayMs: Number(senderForm.minDelayMs),
    });
  }

  const status = statusQuery.data;
  const currentChannelId = selectedChannelId || status?.notificationChannel?.id || "";

  return (
    <section className="settings-page">
      <div className="settings-heading">
        <p className="eyebrow">Workspace setup</p>
        <h2>Settings</h2>
        <p className="muted-copy">Manage email senders and delivery notifications.</p>
      </div>

      <article className="integration-card sender-card">
        <div className="integration-card-heading">
          <div className="integration-icon sender-icon"><Mail size={20} /></div>
          <div>
            <h3>Email senders</h3>
            <p>Connect a verified sender address to compose and schedule emails.</p>
          </div>
          <div className="sender-header-actions">
            <button className="secondary-action" onClick={startGoogleMailConnect}>
              <Mail size={15} /> Connect Gmail
            </button>
            <button className="primary-action sender-add-button" onClick={() => setShowSenderForm((open) => !open)}>
              {showSenderForm ? "Close" : "Add sender"}
            </button>
          </div>
        </div>

        <div className="sender-section-body">
          <p className="sender-provider-note">
            Connect Gmail to send from your own Google account without a custom domain. Google will ask you to approve the send-only permission. Existing Resend and SMTP senders remain available.
          </p>

          {showSenderForm && (
            <form className="sender-form" onSubmit={handleAddSender}>
              <div className="sender-form-grid">
                <label>Sender name<input required minLength={2} maxLength={150} value={senderForm.name} onChange={(event) => setSenderForm({ ...senderForm, name: event.target.value })} placeholder="Oliver Brown" /></label>
                <label>Sender email<input required type="email" maxLength={254} value={senderForm.email} onChange={(event) => setSenderForm({ ...senderForm, email: event.target.value })} placeholder="you@yourdomain.com" /></label>
                <label>Hourly send limit<input required type="number" min={1} max={100000} value={senderForm.hourlyLimit} onChange={(event) => setSenderForm({ ...senderForm, hourlyLimit: event.target.value })} /></label>
                <label>Delay between emails (ms)<input required type="number" min={0} max={3600000} value={senderForm.minDelayMs} onChange={(event) => setSenderForm({ ...senderForm, minDelayMs: event.target.value })} /></label>
              </div>

              <details className="smtp-details">
                <summary>SMTP settings <span>Only required for SMTP delivery</span></summary>
                <div className="sender-form-grid smtp-form-grid">
                  <label>SMTP host<input autoComplete="url" value={senderForm.smtpHost} onChange={(event) => setSenderForm({ ...senderForm, smtpHost: event.target.value })} placeholder="smtp.example.com" /></label>
                  <label>Port<input type="number" min={1} max={65535} value={senderForm.smtpPort} onChange={(event) => setSenderForm({ ...senderForm, smtpPort: event.target.value })} /></label>
                  <label>SMTP username<input autoComplete="username" value={senderForm.smtpUsername} onChange={(event) => setSenderForm({ ...senderForm, smtpUsername: event.target.value })} /></label>
                  <label>SMTP password<input type="password" autoComplete="new-password" value={senderForm.smtpPassword} onChange={(event) => setSenderForm({ ...senderForm, smtpPassword: event.target.value })} /></label>
                  <label className="sender-tls-toggle"><input type="checkbox" checked={senderForm.useTls} onChange={(event) => setSenderForm({ ...senderForm, useTls: event.target.checked })} /> Use TLS</label>
                </div>
              </details>

              <div className="sender-form-actions">
                <button type="button" className="secondary-action" onClick={() => { setShowSenderForm(false); setSenderForm(emptySenderForm); }}>Cancel</button>
                <button type="submit" className="primary-action" disabled={senderMutation.isPending}>
                  {senderMutation.isPending ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />}
                  Add email sender
                </button>
              </div>
            </form>
          )}

          {sendersQuery.isLoading ? (
            <div className="settings-state"><RefreshCw size={17} className="animate-spin" /> Loading sender accounts…</div>
          ) : sendersQuery.isError ? (
            <div className="settings-error"><AlertCircle size={17} /><span>Could not load email senders.</span><button onClick={() => void sendersQuery.refetch()}>Try again</button></div>
          ) : sendersQuery.data?.length ? (
            <div className="sender-list">
              {sendersQuery.data.map((sender: Sender) => (
                <div className="sender-row" key={sender.id}>
                  <div className="sender-avatar"><Mail size={16} /></div>
                  <div className="sender-row-copy"><strong>{sender.name}</strong><span>{sender.email}</span></div>
                  <span className="sender-provider-badge">{sender.deliveryProvider === "GMAIL" ? "Gmail" : sender.deliveryProvider === "RESEND" ? "Resend" : "SMTP"}</span>
                  <span className={`sender-status ${sender.status.toLowerCase()}`}><CheckCircle2 size={13} />{sender.status === "ACTIVE" ? "Active" : sender.status === "PAUSED" ? "Paused" : "Disconnected"}</span>
                  {sender.status !== "DISCONNECTED" && <button className="disconnect-action" disabled={senderDisconnectMutation.isPending} onClick={() => senderDisconnectMutation.mutate(sender.id)}>Disconnect</button>}
                </div>
              ))}
            </div>
          ) : (
            <div className="sender-empty"><Mail size={18} /><span>No sender accounts yet. Add a verified address to start composing.</span></div>
          )}
        </div>
      </article>

      <article className="integration-card">
        <div className="integration-card-heading">
          <div className="integration-icon"><MessageSquareText size={20} /></div>
          <div>
            <h3>Slack notifications</h3>
            <p>Get a message when a sender reaches its hourly email limit.</p>
          </div>
          {status?.connected && <span className="connected-badge"><CheckCircle2 size={14} /> Connected</span>}
        </div>

        {statusQuery.isLoading ? (
          <div className="settings-state"><RefreshCw size={17} className="animate-spin" /> Checking Slack connection…</div>
        ) : statusQuery.isError ? (
          <div className="settings-error"><AlertCircle size={17} /><span>Could not load Slack settings.</span><button onClick={() => void statusQuery.refetch()}>Try again</button></div>
        ) : !status?.connected ? (
          <div className="integration-connect">
            <p>Connect a Slack workspace to choose a channel for rate-limit alerts.</p>
            <button className="primary-action" onClick={startSlackConnect}>Connect Slack</button>
          </div>
        ) : (
          <div className="integration-body">
            <div className="workspace-detail">
              <span className="detail-label">Workspace</span>
              <strong>{status.workspace?.name ?? "Connected workspace"}</strong>
            </div>

            {channelsQuery.isLoading ? (
              <div className="settings-state"><RefreshCw size={17} className="animate-spin" /> Loading available channels…</div>
            ) : channelsQuery.isError ? (
              <div className="settings-error"><AlertCircle size={17} /><span>Could not load channels. Check that ReachInbox is still a member of the channel.</span><button onClick={() => void channelsQuery.refetch()}>Reload channels</button></div>
            ) : channelsQuery.data?.length === 0 ? (
              <div className="settings-notice"><AlertCircle size={17} /><span>No channels are available. Invite the ReachInbox app to a Slack channel, then reload.</span></div>
            ) : (
              <div className="channel-picker">
                <label htmlFor="slack-channel">Notification channel</label>
                <div className="channel-picker-row">
                  <select id="slack-channel" value={currentChannelId} onChange={(event) => setSelectedChannelId(event.target.value)}>
                    <option value="" disabled>Select a channel</option>
                    {channelsQuery.data?.map((channel) => (
                      <option key={channel.id} value={channel.id}>#{channel.name}</option>
                    ))}
                  </select>
                  <button
                    className="secondary-action"
                    disabled={!selectedChannelId || selectedChannelId === status.notificationChannel?.id || channelMutation.isPending}
                    onClick={() => channelMutation.mutate(selectedChannelId)}
                  >
                    {channelMutation.isPending ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                    Save channel
                  </button>
                </div>
                <p className="field-hint">The bot must be a member of the selected channel.</p>
              </div>
            )}

            <div className="integration-actions">
              <button
                className="secondary-action"
                disabled={!status.notificationChannel || testMutation.isPending}
                onClick={() => testMutation.mutate()}
              >
                {testMutation.isPending ? <Loader2 size={15} className="animate-spin" /> : <MessageSquareText size={15} />}
                Send test message
              </button>
              <button
                className="disconnect-action"
                disabled={disconnectMutation.isPending}
                onClick={() => disconnectMutation.mutate()}
              >
                {disconnectMutation.isPending ? <Loader2 size={15} className="animate-spin" /> : <Unplug size={15} />}
                Disconnect
              </button>
            </div>
          </div>
        )}
      </article>
    </section>
  );
}
