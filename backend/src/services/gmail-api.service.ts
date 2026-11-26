import { OAuth2Client } from "google-auth-library";

import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import {
  EmailDeliveryError,
  type SmtpEmailMessage,
  type SmtpSendResult,
} from "./smtp.service.js";

interface GmailSendResponse {
  id?: unknown;
}

const clients = new Map<string, { refreshToken: string; client: OAuth2Client }>();

export async function revokeGmailAccess(
  senderId: string,
  refreshToken: string,
): Promise<void> {
  clients.delete(senderId);

  try {
    const response = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      logger.warn({ senderId, statusCode: response.status }, "Google token revocation was not confirmed");
    }
  } catch (error) {
    logger.warn({ senderId, err: error }, "Could not revoke Google token during sender disconnect");
  }
}

function getOAuthClient(senderId: string, refreshToken: string): OAuth2Client {
  const cached = clients.get(senderId);
  if (cached?.refreshToken === refreshToken) return cached.client;

  const client = new OAuth2Client({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
  });
  client.setCredentials({ refresh_token: refreshToken });
  clients.set(senderId, { refreshToken, client });
  return client;
}

function encodeHeader(value: string): string {
  const safe = value.replace(/[\r\n]/g, " ").trim();
  if (/^[\x20-\x7E]*$/.test(safe)) return safe;
  return `=?UTF-8?B?${Buffer.from(safe, "utf8").toString("base64")}?=`;
}

function buildRawMessage(message: SmtpEmailMessage): string {
  const fromName = encodeHeader(message.fromName.replace(/[<>]/g, " "));
  const subject = encodeHeader(message.subject);
  const encodedBody = Buffer.from(message.text, "utf8").toString("base64");

  const mimeMessage = [
    `From: ${fromName} <${message.fromEmail}>`,
    `To: ${message.to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encodedBody,
  ].join("\r\n");

  return Buffer.from(mimeMessage, "utf8").toString("base64url");
}

export async function sendGmailApiEmail(
  senderId: string,
  refreshToken: string,
  message: SmtpEmailMessage,
): Promise<SmtpSendResult> {
  const client = getOAuthClient(senderId, refreshToken);
  let accessToken: string | null;

  try {
    const tokenResult = await client.getAccessToken();
    accessToken = tokenResult.token ?? null;
  } catch {
    throw new EmailDeliveryError(
      "Gmail access expired. Reconnect this Google account in Settings.",
      "PERMANENT",
    );
  }

  if (!accessToken) {
    throw new EmailDeliveryError(
      "Gmail did not provide an access token. Reconnect this Google account in Settings.",
      "PERMANENT",
    );
  }

  let response: Response;
  try {
    response = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw: buildRawMessage(message) }),
        signal: AbortSignal.timeout(20_000),
      },
    );
  } catch {
    throw new EmailDeliveryError(
      "Network error while contacting the Gmail API; delivery outcome is unknown",
      "UNKNOWN",
    );
  }

  const payload = (await response.json().catch(() => ({}))) as GmailSendResponse;
  if (!response.ok) {
    const outcome = response.status === 429 || response.status >= 500
      ? "RETRYABLE"
      : "PERMANENT";
    const messageText = response.status === 401
      ? "Gmail authorization expired. Reconnect this Google account in Settings."
      : `Gmail API rejected the message (HTTP ${response.status}). Check the connected account's sending limits and permissions.`;
    throw new EmailDeliveryError(messageText, outcome);
  }

  if (typeof payload.id !== "string" || !payload.id) {
    throw new EmailDeliveryError(
      "Gmail accepted the request without returning a message ID",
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
