
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DelayedError,
  type Job,
} from "bullmq";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  deliveryAttemptCreate: vi.fn(),
  transaction: vi.fn(),
  sendSmtpEmail: vi.fn(),
  sendGmailApiEmail: vi.fn(),
  decryptSecret: vi.fn(),
  reserveSenderSlot: vi.fn(),
  notifySlackHourlyLimitReached: vi.fn(),
  moveToDelayed: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  prisma: {
    scheduledEmail: {
      findUnique: mocks.findUnique,
      updateMany: mocks.updateMany,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("../src/utils/encryption.js", () => ({
  decryptSecret: mocks.decryptSecret,
}));

vi.mock("../src/utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("../src/services/rate-limiter.service.js", () => ({
  reserveSenderSlot: mocks.reserveSenderSlot,
}));

vi.mock("../src/services/slack-api.service.js", () => ({
  notifySlackHourlyLimitReached: mocks.notifySlackHourlyLimitReached,
}));

vi.mock("../src/services/smtp.service.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/services/smtp.service.js")>();

  return {
    ...actual,
    sendSmtpEmail: mocks.sendSmtpEmail,
  };
});

vi.mock("../src/services/gmail-api.service.js", () => ({
  sendGmailApiEmail: mocks.sendGmailApiEmail,
  revokeGmailAccess: vi.fn(),
}));

import { processEmailDelivery } from "../src/services/email-delivery.service.js";
import { SmtpDeliveryError } from "../src/services/smtp.service.js";

const EMAIL_ID = "test-email-001";
const RECIPIENT = "recipient@example.com";
const LOCK_TOKEN = "test-bullmq-lock-token";

function createJob(): Job {
  return {
    data: {
      campaignId: "test-campaign-001",
      scheduledEmailId: EMAIL_ID,
    },
    opts: {
      attempts: 5,
    },
    attemptsMade: 0,
    moveToDelayed: mocks.moveToDelayed,
  } as unknown as Job;
}

function createEmailRecord() {
  return {
    id: EMAIL_ID,
    campaignId: "test-campaign-001",
    recipientEmail: RECIPIENT,
    subject: "Delivery test",
    body: "This is a mocked delivery test.",
    attemptCount: 0,
    status: "QUEUED",
    campaign: {
      sender: {
        id: "test-sender-001",
        name: "Test Sender",
        email: "sender@example.com",
        status: "ACTIVE",
        smtpHost: "smtp.example.com",
        smtpPort: 587,
        smtpUsername: "test-user",
        encryptedSmtpPassword: "encrypted-password",
        useTls: true,
        hourlyLimit: 100,
        minDelayMs: 1000,
      },
    },
  };
}

function getFinalStatus(): string | undefined {
  const calls = mocks.updateMany.mock.calls;

  return calls.length >= 2
    ? calls[1]?.[0]?.data?.status
    : undefined;
}

describe("Email delivery processor", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.findUnique.mockResolvedValue(createEmailRecord());

    mocks.updateMany.mockResolvedValue({ count: 1 });

    mocks.deliveryAttemptCreate.mockResolvedValue({});

    mocks.decryptSecret.mockReturnValue("decrypted-password");

    mocks.reserveSenderSlot.mockResolvedValue({
      allowed: true,
      nextAvailableAt: Date.now(),
      currentCount: 1,
      reason: "RESERVED",
    });

    mocks.moveToDelayed.mockResolvedValue(undefined);

    mocks.transaction.mockImplementation(
      async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          deliveryAttempt: {
            create: mocks.deliveryAttemptCreate,
          },
          scheduledEmail: {
            updateMany: mocks.updateMany,
          },
        }),
    );
  });

  it("moves temporary SMTP failures to RETRYING and throws for BullMQ retry", async () => {
    const error = new SmtpDeliveryError(
      "Temporary SMTP server failure",
      "RETRYABLE",
      { responseCode: 451, command: "DATA" },
    );

    mocks.sendSmtpEmail.mockRejectedValue(error);

    await expect(
      processEmailDelivery(createJob()),
    ).rejects.toThrow("Temporary SMTP server failure");

    expect(getFinalStatus()).toBe("RETRYING");

    expect(mocks.deliveryAttemptCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        scheduledEmailId: EMAIL_ID,
        attemptNumber: 1,
        status: "FAILED",
      }),
    });
  });

  it("moves permanent SMTP failures to FAILED without throwing for retry", async () => {
    const error = new SmtpDeliveryError(
      "Recipient mailbox unavailable",
      "PERMANENT",
      { responseCode: 550, command: "RCPT TO" },
    );

    mocks.sendSmtpEmail.mockRejectedValue(error);

    await expect(
      processEmailDelivery(createJob()),
    ).resolves.toBeUndefined();

    expect(getFinalStatus()).toBe("FAILED");
    expect(mocks.deliveryAttemptCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: "FAILED",
        errorMessage: "Recipient mailbox unavailable",
      }),
    });
  });

  it("moves ambiguous SMTP outcomes to DELIVERY_UNKNOWN without retry", async () => {
    const error = new SmtpDeliveryError(
      "Connection lost during SMTP DATA",
      "UNKNOWN",
      { code: "ECONNECTION", command: "DATA" },
    );

    mocks.sendSmtpEmail.mockRejectedValue(error);

    await expect(
      processEmailDelivery(createJob()),
    ).resolves.toBeUndefined();

    expect(getFinalStatus()).toBe("DELIVERY_UNKNOWN");

    expect(mocks.deliveryAttemptCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        scheduledEmailId: EMAIL_ID,
        attemptNumber: 1,
        status: "UNKNOWN",
      }),
    });
  });

  it("moves accepted SMTP deliveries to SENT", async () => {
    mocks.sendSmtpEmail.mockResolvedValue({
      messageId: "test-message-001",
      accepted: [RECIPIENT],
      rejected: [],
      previewUrl: null,
    });

    await expect(
      processEmailDelivery(createJob()),
    ).resolves.toBeUndefined();

    expect(getFinalStatus()).toBe("SENT");

    expect(mocks.deliveryAttemptCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        scheduledEmailId: EMAIL_ID,
        attemptNumber: 1,
        status: "SUCCESS",
        providerMessageId: "test-message-001",
      }),
    });
  });

  it("sends Gmail-linked senders through the Gmail HTTPS API", async () => {
    mocks.findUnique.mockResolvedValue({
      ...createEmailRecord(),
      campaign: {
        sender: {
          ...createEmailRecord().campaign.sender,
          deliveryProvider: "GMAIL",
          encryptedGoogleRefreshToken: "encrypted-refresh-token",
        },
      },
    });
    mocks.sendGmailApiEmail.mockResolvedValue({
      messageId: "gmail-message-001",
      accepted: [RECIPIENT],
      rejected: [],
      previewUrl: null,
    });

    await expect(processEmailDelivery(createJob())).resolves.toBeUndefined();

    expect(mocks.decryptSecret).toHaveBeenCalledWith("encrypted-refresh-token");
    expect(mocks.sendGmailApiEmail).toHaveBeenCalledWith(
      "test-sender-001",
      "decrypted-password",
      expect.objectContaining({ to: RECIPIENT }),
    );
    expect(mocks.sendSmtpEmail).not.toHaveBeenCalled();
    expect(getFinalStatus()).toBe("SENT");
    expect(mocks.deliveryAttemptCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ providerMessageId: "gmail-message-001" }),
    });
  });

  it("does not send an email already marked SENT", async () => {
    mocks.findUnique.mockResolvedValue({
      ...createEmailRecord(),
      status: "SENT",
    });

    await expect(
      processEmailDelivery(createJob()),
    ).resolves.toBeUndefined();

    expect(mocks.reserveSenderSlot).not.toHaveBeenCalled();
    expect(mocks.sendSmtpEmail).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("does not send an email marked DELIVERY_UNKNOWN", async () => {
    mocks.findUnique.mockResolvedValue({
      ...createEmailRecord(),
      status: "DELIVERY_UNKNOWN",
    });

    await expect(
      processEmailDelivery(createJob()),
    ).resolves.toBeUndefined();

    expect(mocks.reserveSenderSlot).not.toHaveBeenCalled();
    expect(mocks.sendSmtpEmail).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("does not send an email already being processed", async () => {
    mocks.findUnique.mockResolvedValue({
      ...createEmailRecord(),
      status: "PROCESSING",
    });

    await expect(
      processEmailDelivery(createJob()),
    ).resolves.toBeUndefined();

    expect(mocks.reserveSenderSlot).not.toHaveBeenCalled();
    expect(mocks.sendSmtpEmail).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("delays a rate-limited email without incrementing its attempt count", async () => {
    const nextAvailableAt = Date.now() + 60_000;

    mocks.reserveSenderSlot.mockResolvedValue({
      allowed: false,
      nextAvailableAt,
      currentCount: 100,
      reason: "RATE_LIMITED",
    });

    const job = createJob();

    await expect(
      processEmailDelivery(job, LOCK_TOKEN),
    ).rejects.toBeInstanceOf(DelayedError);

    expect(mocks.moveToDelayed).toHaveBeenCalledWith(
      nextAvailableAt,
      LOCK_TOKEN,
    );

    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.sendSmtpEmail).not.toHaveBeenCalled();
  });

  it("requires a lock token when a rate-limited job must be delayed", async () => {
    mocks.reserveSenderSlot.mockResolvedValue({
      allowed: false,
      nextAvailableAt: Date.now() + 60_000,
      currentCount: 100,
      reason: "RATE_LIMITED",
    });

    await expect(
      processEmailDelivery(createJob()),
    ).rejects.toThrow(
      "BullMQ job lock token is required to delay a rate-limited email",
    );

    expect(mocks.moveToDelayed).not.toHaveBeenCalled();
    expect(mocks.sendSmtpEmail).not.toHaveBeenCalled();
  });

  it("returns a RETRYING email to QUEUED before delaying it", async () => {
    const nextAvailableAt = Date.now() + 60_000;

    mocks.findUnique.mockResolvedValue({
      ...createEmailRecord(),
      status: "RETRYING",
    });

    mocks.reserveSenderSlot.mockResolvedValue({
      allowed: false,
      nextAvailableAt,
      currentCount: 100,
      reason: "RATE_LIMITED",
    });

    await expect(
      processEmailDelivery(createJob(), LOCK_TOKEN),
    ).rejects.toBeInstanceOf(DelayedError);

    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: {
        id: EMAIL_ID,
        status: "RETRYING",
        sentAt: null,
        processingToken: null,
      },
      data: {
        status: "QUEUED",
      },
    });

    expect(mocks.moveToDelayed).toHaveBeenCalledWith(
      nextAvailableAt,
      LOCK_TOKEN,
    );

    expect(mocks.sendSmtpEmail).not.toHaveBeenCalled();
  });

  it("does not resend when SMTP accepts but MySQL success persistence fails", async () => {
    mocks.sendSmtpEmail.mockResolvedValue({
      messageId: "accepted-before-db-failure",
      accepted: [RECIPIENT],
      rejected: [],
      previewUrl: null,
    });

    mocks.transaction.mockRejectedValue(
      new Error("Simulated MySQL transaction failure"),
    );

    await expect(
      processEmailDelivery(createJob()),
    ).rejects.toThrow("Simulated MySQL transaction failure");

    expect(mocks.sendSmtpEmail).toHaveBeenCalledTimes(1);

    // The initial claim must establish PROCESSING and its lease.
    expect(mocks.updateMany).toHaveBeenCalledTimes(1);

    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: EMAIL_ID,
        }),
        data: expect.objectContaining({
          status: "PROCESSING",
          processingToken: expect.any(String),
          processingStartedAt: expect.any(Date),
        }),
      }),
    );

    // Simulate the database record remaining PROCESSING.
    mocks.findUnique.mockResolvedValue({
      ...createEmailRecord(),
      status: "PROCESSING",
    });

    await expect(
      processEmailDelivery(createJob()),
    ).resolves.toBeUndefined();

    expect(mocks.sendSmtpEmail).toHaveBeenCalledTimes(1);
    expect(mocks.updateMany).toHaveBeenCalledTimes(1);
  });
});
