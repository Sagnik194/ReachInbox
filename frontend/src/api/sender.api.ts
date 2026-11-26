import apiClient from "./client";
import type {
  Sender,
  SenderListResponse,
  SenderResponse,
} from "../types/sender";

export async function getSenders(): Promise<Sender[]> {
  const response = await apiClient.get<SenderListResponse>("/senders");

  return response.data.data.senders;
}

export async function getSender(senderId: string): Promise<Sender> {
  const response = await apiClient.get<SenderResponse>(
    `/senders/${senderId}`
  );

  return response.data.data.sender;
}

export interface CreateSenderInput {
  name: string;
  email: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUsername?: string;
  smtpPassword?: string;
  useTls?: boolean;
  minDelayMs?: number;
  hourlyLimit?: number;
}

export async function createSender(input: CreateSenderInput): Promise<Sender> {
  const response = await apiClient.post<SenderResponse>("/senders", input);
  return response.data.data.sender;
}

export async function disconnectSender(senderId: string): Promise<Sender> {
  const response = await apiClient.delete<SenderResponse>(`/senders/${senderId}`);
  return response.data.data.sender;
}

export function startGoogleMailConnect(): void {
  const baseUrl = import.meta.env.VITE_API_BASE_URL;
  window.location.assign(`${baseUrl}/auth/google/gmail/connect`);
}
