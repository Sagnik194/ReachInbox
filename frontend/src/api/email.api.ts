import apiClient from "./client";
import type { EmailListResponse, EmailSearchResponse, EmailStatus } from "../types/email";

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

export async function searchEmails(params: {
  query: string;
  statuses: EmailStatus[];
  page?: number;
  limit?: number;
}): Promise<EmailSearchResponse["data"]> {
  const response = await apiClient.get<EmailSearchResponse>(
    "/emails/search",
    { params: { ...params, statuses: params.statuses.join(",") } },
  );

  return response.data.data;
}
