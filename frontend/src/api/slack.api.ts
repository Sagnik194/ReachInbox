import apiClient from "./client";

export interface SlackStatus {
  connected: boolean;
  workspace: { id: string; name: string; connectedAt: string } | null;
  notificationChannel: { id: string; name: string } | null;
}

export interface SlackChannel {
  id: string;
  name: string;
}

interface SlackStatusResponse {
  success: boolean;
  data: SlackStatus;
}

interface SlackChannelsResponse {
  success: boolean;
  data: { channels: SlackChannel[]; count: number };
}

export async function getSlackStatus(): Promise<SlackStatus> {
  const response = await apiClient.get<SlackStatusResponse>("/slack/status");
  return response.data.data;
}

export async function getSlackChannels(): Promise<SlackChannel[]> {
  const response = await apiClient.get<SlackChannelsResponse>("/slack/channels");
  return response.data.data.channels;
}

export async function selectSlackChannel(channelId: string): Promise<void> {
  await apiClient.patch("/slack/channel", { channelId });
}

export async function sendSlackTestNotification(): Promise<void> {
  await apiClient.post("/slack/test");
}

export async function disconnectSlack(): Promise<void> {
  await apiClient.delete("/slack/disconnect");
}

export function startSlackConnect(): void {
  const baseUrl = import.meta.env.VITE_API_BASE_URL;
  window.location.assign(`${baseUrl}/slack/connect`);
}
