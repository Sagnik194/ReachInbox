export type SenderStatus = "ACTIVE" | "PAUSED" | "DISCONNECTED";
export type SenderProvider = "SMTP" | "RESEND" | "GMAIL";

export interface Sender {
  id: string;
  name: string;
  email: string;
  status: SenderStatus;
  deliveryProvider: SenderProvider;
  smtpHost: string;
  smtpPort: number;
  smtpUsername: string;
  useTls: boolean;
  minDelayMs: number;
  hourlyLimit: number;
  createdAt: string;
  updatedAt: string;
}

export interface SenderListResponse {
  success: boolean;
  data: {
    senders: Sender[];
  };
}

export interface SenderResponse {
  success: boolean;
  message?: string;
  data: {
    sender: Sender;
  };
}
