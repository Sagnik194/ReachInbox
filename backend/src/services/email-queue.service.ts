
import { EmailStatus } from "@prisma/client";
import type { Job } from "bullmq";

import { emailQueue } from "../queues/email.queue.js";
import type { EmailDeliveryJobData } from "../queues/email.queue.js";
import { prisma } from "../config/database.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";

const RECOVERABLE_STATUSES: EmailStatus[] = [
  EmailStatus.SCHEDULED,
  EmailStatus.QUEUED,
];

type ExistingJobState =
  | "completed"
  | "failed"
  | "active"
  | "waiting"
  | "waiting-children"
  | "delayed"
  | "paused"
  | "prioritized"
  | "unknown";

async function markDeliveryUnknown(
  emailId: string,
  reason: string,
): Promise<void> {
  await prisma.scheduledEmail.updateMany({
    where: {
      id: emailId,
      status: { in: RECOVERABLE_STATUSES },
      sentAt: null,
    },
    data: {
      status: EmailStatus.DELIVERY_UNKNOWN,
      lastError: reason,
    },
  });

  logger.error(
    { emailId, reason },
    "Email marked as delivery unknown; automatic resend prevented",
  );
}

async function markFailed(
  emailId: string,
  reason: string,
): Promise<void> {
  await prisma.scheduledEmail.updateMany({
    where: {
      id: emailId,
      status: { in: RECOVERABLE_STATUSES },
      sentAt: null,
    },
    data: {
      status: EmailStatus.FAILED,
      lastError: reason,
    },
  });
}

async function syncExistingJob(
  job: Job<EmailDeliveryJobData>,
  email: {
    id: string;
    campaignId: string;
    attemptCount: number;
  },
): Promise<string> {
  if (
    job.data.scheduledEmailId !== email.id ||
    job.data.campaignId !== email.campaignId
  ) {
    await markDeliveryUnknown(
      email.id,
      "Existing BullMQ job data does not match the database record.",
    );

    throw new AppError("Queue job data mismatch", 409);
  }

  const state = (await job.getState()) as ExistingJobState;

  if (state === "completed") {
    await markDeliveryUnknown(
      email.id,
      "BullMQ reports completed, but MySQL has no confirmed sent timestamp.",
    );

    throw new AppError(
      "Completed queue job has no confirmed database delivery record",
      409,
    );
  }

  if (state === "failed") {
    const reason =
      job.failedReason || "BullMQ job reached its failed state.";

    await markFailed(email.id, reason);

    throw new AppError(
      "Existing queue job has failed; manual review is required",
      409,
    );
  }

  if (state === "unknown") {
    throw new AppError(
      "Existing BullMQ job has an unknown state",
      409,
    );
  }

  await prisma.scheduledEmail.updateMany({
    where: {
      id: email.id,
      status: { in: RECOVERABLE_STATUSES },
      sentAt: null,
    },
    data: {
      status: EmailStatus.QUEUED,
      queueJobId: String(job.id),
    },
  });

  return String(job.id);
}

export async function enqueueScheduledEmail(
  scheduledEmailId: string,
): Promise<string> {
  const email = await prisma.scheduledEmail.findUnique({
    where: { id: scheduledEmailId },
    select: {
      id: true,
      campaignId: true,
      scheduledAt: true,
      sentAt: true,
      status: true,
      attemptCount: true,
    },
  });

  if (!email) {
    throw new AppError("Scheduled email not found", 404);
  }

  if (email.sentAt || email.status === EmailStatus.SENT) {
    throw new AppError("Email has already been sent", 409);
  }

  if (!RECOVERABLE_STATUSES.includes(email.status)) {
    throw new AppError(
      `Email cannot be queued from status ${email.status}`,
      409,
    );
  }

  const existingJob = await emailQueue.getJob(email.id);

  if (existingJob) {
    return syncExistingJob(existingJob, email);
  }

  // A previous worker attempt may have sent the email before Redis
  // lost the job. Never automatically resend an ambiguous delivery.
  if (email.attemptCount > 0) {
    await markDeliveryUnknown(
      email.id,
      "Redis job is missing, but the database records a previous delivery attempt.",
    );

    throw new AppError(
      "Previous delivery outcome is uncertain; automatic resend prevented",
      409,
    );
  }

  // Persist the queued state first. If Redis insertion fails,
  // recovery can find this record and try again.
  const updateResult = await prisma.scheduledEmail.updateMany({
    where: {
      id: email.id,
      status: { in: RECOVERABLE_STATUSES },
      sentAt: null,
      attemptCount: 0,
    },
    data: {
      status: EmailStatus.QUEUED,
      queueJobId: email.id,
      lastError: null,
    },
  });

  if (updateResult.count !== 1) {
    throw new AppError(
      "Email state changed while attempting to queue it",
      409,
    );
  }

  const delay = Math.max(
    0,
    email.scheduledAt.getTime() - Date.now(),
  );

  try {
    const job = await emailQueue.add(
      "deliver-email",
      {
        campaignId: email.campaignId,
        scheduledEmailId: email.id,
      },
      {
        jobId: email.id,
        delay,
      },
    );

    logger.info(
      {
        emailId: email.id,
        jobId: job.id,
        delay,
      },
      "Scheduled email added to BullMQ",
    );

    return String(job.id);
  } catch (error) {
    // Keep the database row QUEUED. Recovery can retry the Redis
    // insertion because no delivery attempt has started.
    logger.error(
      { emailId: email.id, err: error },
      "Failed to add scheduled email to BullMQ",
    );

    throw error;
  }
}

export async function enqueueCampaignEmails(
  campaignId: string,
): Promise<number> {
  const campaign = await prisma.emailCampaign.findUnique({
    where: { id: campaignId },
    select: { id: true },
  });

  if (!campaign) {
    throw new AppError("Campaign not found", 404);
  }

  const emails = await prisma.scheduledEmail.findMany({
    where: {
      campaignId,
      status: {
        in: [
          EmailStatus.SCHEDULED,
          EmailStatus.QUEUED,
        ],
      },
      sentAt: null,
    },
    select: { id: true },
    orderBy: [
      { scheduledAt: "asc" },
      { id: "asc" },
    ],
  });

  let enqueuedCount = 0;
  const batchSize = 25;

  for (let offset = 0; offset < emails.length; offset += batchSize) {
    const batch = emails.slice(offset, offset + batchSize);

    const results = await Promise.allSettled(
      batch.map((email) => enqueueScheduledEmail(email.id)),
    );

    for (const result of results) {
      if (result.status === "fulfilled") {
        enqueuedCount++;
      } else {
        logger.error(
          { campaignId, err: result.reason },
          "Campaign email enqueue failed",
        );
      }
    }
  }

  return enqueuedCount;
}
