
import { randomUUID } from "node:crypto";
import { DelayedError, type Job } from "bullmq";
import { SenderProvider } from "@prisma/client";

import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { decryptSecret } from "../utils/encryption.js";
import { reserveSenderSlot } from "./rate-limiter.service.js";
import { notifySlackHourlyLimitReached } from "./slack-api.service.js";
import { syncEmailToSearch } from "./email-search-sync.service.js";
import {
  EmailDeliveryError,
  sendSmtpEmail,
} from "./smtp.service.js";
import { sendResendEmail } from "./resend.service.js";
import { sendGmailApiEmail } from "./gmail-api.service.js";
import type { EmailDeliveryJobData } from "../queues/email.queue.js";

export async function processEmailDelivery(
  job: Job<EmailDeliveryJobData>,
  token?: string,
): Promise<void> {
  const { scheduledEmailId: emailId } = job.data;

  const email = await prisma.scheduledEmail.findUnique({
    where: { id: emailId },
    include: {
      campaign: {
        include: {
          sender: true,
        },
      },
    },
  });

  if (!email) {
    logger.warn({ emailId }, "Scheduled email not found");
    return;
  }

  // Prevent duplicate delivery and uncertain automatic resending.
  if (
    email.status === "SENT" ||
    email.status === "DELIVERY_UNKNOWN" ||
    email.status === "PROCESSING"
  ) {
    logger.info(
      { emailId, status: email.status },
      "Skipping email because it is already handled",
    );
    return;
  }

  const sender = email.campaign.sender;

  // Do not send through an inactive sender.
  if (sender.status !== "ACTIVE") {
    const update = await prisma.scheduledEmail.updateMany({
      where: {
        id: emailId,
        status: {
          in: ["SCHEDULED", "QUEUED", "RETRYING"],
        },
      },
      data: {
        status: "FAILED",
        lastError: "Sender is not active",
      },
    });

    if (update.count === 1) {
      await syncEmailToSearch(emailId);
    }

    logger.warn(
      { emailId, senderId: sender.id },
      "Email skipped because sender is inactive",
    );

    return;
  }

  // Sender-specific Gmail OAuth connections take precedence over the hosted
  // provider. Older senders without a provider continue using the environment setting.
  const deliveryProvider = sender.deliveryProvider ??
    (env.EMAIL_DELIVERY_PROVIDER === "resend"
      ? SenderProvider.RESEND
      : SenderProvider.SMTP);

  // Decrypt SMTP credentials before claiming the email. Gmail refresh tokens
  // are decrypted only inside the delivery try block, so revocation is recorded.
  const smtpPassword =
    deliveryProvider === SenderProvider.SMTP
      ? decryptSecret(sender.encryptedSmtpPassword)
      : undefined;

  const attemptNumber = email.attemptCount + 1;
  const reservationId = `${emailId}:attempt:${attemptNumber}`;

  // Reserve a sender-specific hourly/minimum-delay slot.
  const reservation = await reserveSenderSlot({
    senderId: sender.id,
    emailId: reservationId,
    hourlyLimit: sender.hourlyLimit,
    minDelayMs: sender.minDelayMs,
  });

  // If the sender is rate-limited, notify Slack and delay the BullMQ job.
  if (!reservation.allowed) {
    await notifySlackHourlyLimitReached(
      sender.userId,
      sender.id,
      sender.email,
      sender.hourlyLimit,
      reservation.nextAvailableAt,
    );

    if (
      email.status === "SCHEDULED" ||
      email.status === "RETRYING"
    ) {
      const update = await prisma.scheduledEmail.updateMany({
        where: {
          id: emailId,
          processingToken: null,
          sentAt: null,
          status: email.status,
        },
        data: {
          status: "QUEUED",
        },
      });

      if (update.count === 1) {
        await syncEmailToSearch(emailId);
      }
    }

    if (!token) {
      throw new Error(
        "BullMQ job lock token is required to delay a rate-limited email",
      );
    }

    logger.info(
      {
        emailId,
        senderId: sender.id,
        nextAvailableAt: reservation.nextAvailableAt,
        currentCount: reservation.currentCount,
      },
      "Sender rate limit reached; delaying email",
    );

    await job.moveToDelayed(
      reservation.nextAvailableAt,
      token,
    );

    throw new DelayedError();
  }

  // Atomically claim the email for this worker.
  const processingToken = randomUUID();

  const claim = await prisma.scheduledEmail.updateMany({
    where: {
      id: emailId,
      status: {
        in: ["SCHEDULED", "QUEUED", "RETRYING"],
      },
    },
    data: {
      status: "PROCESSING",
      attemptCount: {
        increment: 1,
      },
      processingToken,
      processingStartedAt: new Date(),
      lastError: null,
    },
  });

  if (claim.count !== 1) {
    logger.warn(
      { emailId },
      "Email could not be claimed; another worker may have processed it",
    );
    return;
  }

  // Synchronize PROCESSING status without interrupting delivery.
  await syncEmailToSearch(emailId);

  logger.info(
    {
      emailId,
      senderId: sender.id,
      attemptNumber,
    },
    "Starting email delivery",
  );

  try {
    const message = {
      fromName: sender.name,
      fromEmail: sender.email,
      to: email.recipientEmail,
      subject: email.subject,
      text: email.body,
    };
    let result: Awaited<ReturnType<typeof sendSmtpEmail>>;
    if (deliveryProvider === SenderProvider.GMAIL) {
      if (!sender.encryptedGoogleRefreshToken) {
        throw new EmailDeliveryError(
          "Gmail sender is disconnected. Reconnect it in Settings.",
          "PERMANENT",
        );
      }

      result = await sendGmailApiEmail(
        sender.id,
        decryptSecret(sender.encryptedGoogleRefreshToken),
        message,
      );
    } else if (deliveryProvider === SenderProvider.RESEND) {
      result = await sendResendEmail(message);
    } else {
      result = await sendSmtpEmail(
        {
          host: sender.smtpHost,
          port: sender.smtpPort,
          username: sender.smtpUsername,
          password: smtpPassword!,
          useTls: sender.useTls,
        },
        message,
      );
    }

    // An unaccepted recipient has an uncertain delivery outcome.
    if (!result.accepted.includes(email.recipientEmail)) {
      throw new EmailDeliveryError(
        "Email provider did not confirm acceptance of the recipient",
        "UNKNOWN",
      );
    }

    // Record SMTP acceptance and update the email atomically.
    await prisma.$transaction(async (tx) => {
      await tx.deliveryAttempt.create({
        data: {
          scheduledEmailId: emailId,
          attemptNumber,
          status: "SUCCESS",
          providerMessageId: result.messageId,
        },
      });

      const update = await tx.scheduledEmail.updateMany({
        where: {
          id: emailId,
          status: "PROCESSING",
          processingToken,
        },
        data: {
          status: "SENT",
          sentAt: new Date(),
          lastError: null,
          processingToken: null,
          processingStartedAt: null,
        },
      });

      if (update.count !== 1) {
        throw new Error(
          "Email processing lease was lost before success could be recorded",
        );
      }
    });

    // Synchronize SENT status after the MySQL transaction commits.
    await syncEmailToSearch(emailId);

    logger.info(
      {
        emailId,
        recipient: email.recipientEmail,
        attemptNumber,
        messageId: result.messageId,
      },
      "Email accepted by SMTP and delivery recorded",
    );

    if (result.previewUrl) {
      logger.debug(
        {
          emailId,
          previewUrl: result.previewUrl,
        },
        "Ethereal email preview available",
      );
    }
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Unknown email delivery error";

    const outcome =
      error instanceof EmailDeliveryError
        ? error.outcome
        : "UNKNOWN";

    const finalStatus =
      outcome === "RETRYABLE"
        ? "RETRYING"
        : outcome === "PERMANENT"
          ? "FAILED"
          : "DELIVERY_UNKNOWN";

    try {
      await prisma.$transaction(async (tx) => {
        await tx.deliveryAttempt.create({
          data: {
            scheduledEmailId: emailId,
            attemptNumber,
            status:
              outcome === "UNKNOWN"
                ? "UNKNOWN"
                : "FAILED",
            errorMessage: message,
          },
        });

        const update = await tx.scheduledEmail.updateMany({
          where: {
            id: emailId,
            status: "PROCESSING",
            processingToken,
          },
          data: {
            status: finalStatus,
            lastError: message,
            processingToken: null,
            processingStartedAt: null,
          },
        });

        if (update.count !== 1) {
          throw new Error(
            "Email processing lease was lost while recording delivery failure",
          );
        }
      });
    } catch (databaseError: unknown) {
      logger.error(
        {
          emailId,
          err: databaseError,
          originalError: error,
        },
        "Could not persist email delivery outcome; processing lease retained for recovery",
      );

      throw databaseError;
    }

    // Synchronize the final failure/retry status.
    await syncEmailToSearch(emailId);

    logger.error(
      {
        emailId,
        attemptNumber,
        outcome,
        status: finalStatus,
        err: error,
      },
      "Email delivery failed",
    );

    // Retry only failures classified as safe to retry.
    if (outcome === "RETRYABLE") {
      throw error;
    }

    // Permanent and uncertain outcomes must not be resent automatically.
  }
}
