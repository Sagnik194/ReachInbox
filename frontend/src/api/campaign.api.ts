
import apiClient from "./client";

import type {
  CreateCampaignRequest,
  CreateCampaignResponse,
  RecipientPreviewResponse,
  RecipientParseResult,
} from "../types/campaign";

// Upload CSV/TXT and validate recipients through the backend.
export async function previewRecipients(
  file: File,
): Promise<RecipientParseResult> {
  const formData = new FormData();

  formData.append("file", file);

  const response = await apiClient.post<RecipientPreviewResponse>(
    "/campaigns/preview-recipients",
    formData,
  );

  return response.data.data;
}

// Create a campaign and schedule its email jobs.
export async function createCampaign(
  payload: CreateCampaignRequest,
  idempotencyKey: string,
) {
  const response = await apiClient.post<CreateCampaignResponse>(
    "/campaigns",
    payload,
    {
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
    },
  );

  return response.data.data.campaign;
}
