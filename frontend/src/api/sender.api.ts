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