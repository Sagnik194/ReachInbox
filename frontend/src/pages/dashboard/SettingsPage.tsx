import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertCircle,
  Check,
  CheckCircle2,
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

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [selectedChannelId, setSelectedChannelId] = useState("");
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

  const status = statusQuery.data;
  const currentChannelId = selectedChannelId || status?.notificationChannel?.id || "";

  return (
    <section className="settings-page">
      <div className="settings-heading">
        <p className="eyebrow">Workspace preferences</p>
        <h2>Settings</h2>
        <p className="muted-copy">Manage where ReachInbox sends delivery notifications.</p>
      </div>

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
