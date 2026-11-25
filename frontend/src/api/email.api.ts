import apiClient from "./client";
import type { EmailListResponse } from "../types/email";

export interface EmailListParams {
  page?: number;
  limit?: number;
}

export async function getScheduledEmails(
  params: EmailListParams = {},
): Promise<EmailListResponse["data"]> {
  const response = await apiClient.get<EmailListResponse>(
    "/emails/scheduled",
    { params },
  );

  return response.data.data;
}

export async function getSentEmails(
  params: EmailListParams = {},
): Promise<EmailListResponse["data"]> {
  const response = await apiClient.get<EmailListResponse>(
    "/emails/sent",
    { params },
  );

  return response.data.data;
}