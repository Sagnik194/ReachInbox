import { env } from "../config/env.js";
import {
  EmailDeliveryError,
  type SmtpSendResult,
} from "./smtp.service.js";

interface ResendResponse {
  id?: unknown;
  message?: unknown;
  name?: unknown;
}

export interface ResendEmailMessage {
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  text: string;
}

export async function sendResendEmail(
  message: ResendEmailMessage,
): Promise<SmtpSendResult> {
  const apiKey = env.RESEND_API_KEY;

  if (!apiKey) {
    throw new EmailDeliveryError(
      "Resend email delivery is not configured",
      "PERMANENT",
    );
  }

  let response: Response;

  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${message.fromName.replace(/[<>]/g, "")} <${message.fromEmail}>`,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : "Unknown network error while contacting Resend";

    // A timeout or connection reset could happen after provider acceptance.
    throw new EmailDeliveryError(errorMessage, "UNKNOWN");
  }

  let payload: ResendResponse = {};
  try {
    payload = (await response.json()) as ResendResponse;
  } catch {
    // A malformed provider response cannot safely be treated as delivered.
  }

  if (!response.ok) {
    const details =
      typeof payload.message === "string"
        ? payload.message
        : typeof payload.name === "string"
          ? payload.name
          : `Resend request failed with status ${response.status}`;
    const outcome =
      response.status === 429 || response.status >= 500
        ? "RETRYABLE"
        : "PERMANENT";

    throw new EmailDeliveryError(details, outcome);
  }

  if (typeof payload.id !== "string" || !payload.id) {
    throw new EmailDeliveryError(
      "Resend accepted the request but returned no message ID",
      "UNKNOWN",
    );
  }

  return {
    messageId: payload.id,
    accepted: [message.to],
    rejected: [],
    previewUrl: null,
  };
}
