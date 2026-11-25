import { afterEach, describe, expect, it, vi } from "vitest";

import { EmailDeliveryError } from "../src/services/smtp.service.js";
import { sendResendEmail } from "../src/services/resend.service.js";

const message = {
  fromName: "Reach Inbox",
  fromEmail: "sender@example.com",
  to: "recipient@example.com",
  subject: "A scheduled message",
  text: "Hello",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Resend email delivery", () => {
  it("sends the selected sender and recipient over the HTTPS API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "resend-message-1" }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendResendEmail(message)).resolves.toMatchObject({
      messageId: "resend-message-1",
      accepted: [message.to],
      rejected: [],
      previewUrl: null,
    });

    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(request.method).toBe("POST");
    expect((request.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-resend-key",
    );
    expect(JSON.parse(String(request.body))).toMatchObject({
      from: "Reach Inbox <sender@example.com>",
      to: [message.to],
      subject: message.subject,
      text: message.text,
    });
  });

  it("marks rate limits and provider errors as retryable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: "Rate limited" }), {
          status: 429,
        }),
      ),
    );

    await expect(sendResendEmail(message)).rejects.toMatchObject({
      name: "EmailDeliveryError",
      outcome: "RETRYABLE",
    } satisfies Partial<EmailDeliveryError>);
  });

  it("does not retry provider validation errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: "Sender is not verified" }), {
          status: 403,
        }),
      ),
    );

    await expect(sendResendEmail(message)).rejects.toMatchObject({
      outcome: "PERMANENT",
      message: "Sender is not verified",
    });
  });
});
