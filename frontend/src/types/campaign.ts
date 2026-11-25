import type { CampaignStatus } from "./campaign-status";

export interface RecipientParseResult {
  recipients: string[];
  totalFound: number;
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
}

export interface RecipientPreviewResponse {
  success: boolean;
  message: string;
  data: RecipientParseResult;
}

export interface CreateCampaignRequest {
  senderId: string;
  name: string;
  subject: string;
  body: string;
  recipients: string[];
  scheduledAt: string;
  minDelayMs: number;
}

export interface Campaign {
  id: string;
  name: string;
  subject: string;
  senderId: string;
  status: CampaignStatus;
  scheduledAt: string;
  totalRecipients: number;
  createdAt: string;
}

export interface CreateCampaignResponse {
  success: boolean;
  message: string;
  data: {
    campaign: Campaign;
  };
}