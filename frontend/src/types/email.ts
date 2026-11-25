export type EmailStatus =
  | "SCHEDULED"
  | "QUEUED"
  | "PROCESSING"
  | "SENT"
  | "FAILED"
  | "RETRYING"
  | "CANCELLED"
  | "DELIVERY_UNKNOWN";

export interface EmailSender {
  id: string;
  name: string;
  email: string;
}

export interface EmailCampaign {
  id: string;
  name: string;
}

export interface EmailListItem {
  id: string;
  recipientEmail: string;
  subject: string;
  status: EmailStatus;
  scheduledAt: string;
  sentAt: string | null;
  attemptCount: number;
  lastError: string | null;
  campaign: EmailCampaign;
  sender: EmailSender;
}

export interface EmailPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface EmailListResponse {
  success: boolean;
  message: string;
  data: {
    emails: EmailListItem[];
    pagination: EmailPagination;
  };
}