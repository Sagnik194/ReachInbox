import { OAuth2Client } from "google-auth-library";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EmailDeliveryError } from "../src/services/smtp.service.js";
import { sendGmailApiEmail } from "../src/services/gmail-api.service.js";

const message = {
  fromName: "Reach Inbox",
  fromEmail: "sender@gmail.com",
  to: "recipient@example.com",
  subject: "A scheduled message",
  text: "Hello from ReachInbox",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Gmail API delivery", () => {
  it("sends a Gmail API message over HTTPS using the connected account", async () => {
    vi.spyOn(OAuth2Client.prototype, "getAccessToken")
      .mockResolvedValue({ token: "google-access-token", res: null });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "gmail-message-1" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      sendGmailApiEmail("sender-id", "refresh-token", message),
    ).resolves.toMatchObject({
      messageId: "gmail-message-1",
      accepted: [message.to],
      rejected: [],
      previewUrl: null,
    });

    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    );
    expect(request.method).toBe("POST");
    expect((request.headers as Record<string, string>).Authorization)
      .toBe("Bearer google-access-token");

    const raw = JSON.parse(String(request.body)).raw as string;
    const mime = Buffer.from(raw, "base64url").toString("utf8");
    expect(mime).toContain(`From: ${message.fromName} <${message.fromEmail}>`);
    expect(mime).toContain(`To: ${message.to}`);
    expect(mime).toContain(`Subject: ${message.subject}`);
    expect(mime).toContain(
      Buffer.from(message.text, "utf8").toString("base64"),
    );
  });

  it("treats Google quota errors as retryable and authorization errors as permanent", async () => {
    vi.spyOn(OAuth2Client.prototype, "getAccessToken")
      .mockResolvedValue({ token: "google-access-token", res: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Quota exceeded" } }), {
        status: 429,
      }),
    ));

    await expect(
      sendGmailApiEmail("sender-id", "refresh-token", message),
    ).rejects.toMatchObject({
      name: "EmailDeliveryError",
      outcome: "RETRYABLE",
    } satisfies Partial<EmailDeliveryError>);
  });

  it("fails permanently with reconnect guidance when Google rejects auth", async () => {
    vi.spyOn(OAuth2Client.prototype, "getAccessToken")
      .mockResolvedValue({ token: "google-access-token", res: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Invalid grant" } }), {
        status: 401,
      }),
    ));

    await expect(
      sendGmailApiEmail("sender-id", "refresh-token", message),
    ).rejects.toMatchObject({
      outcome: "PERMANENT",
      message: "Gmail authorization expired. Reconnect this Google account in Settings.",
    });
  });
});
