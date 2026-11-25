
import { createHash } from "node:crypto";
import {
  CampaignStatus,
  EmailStatus,
  Prisma,
  SenderStatus,
} from "@prisma/client";

import { prisma } from "../config/database.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";
import { enqueueCampaignEmails } from "./email-queue.service.js";
import {
  syncCampaignEmailsToSearch,
} from "./email-search-sync.service.js";

export interface CreateCampaignInput {
  senderId: string;
  name: string;
  subject: string;
  body: string;
  recipients: string[];
  scheduledAt: Date;
  minDelayMs: number;
}

export interface CampaignResponse {
  id: string;
  name: string;
  subject: string;
  senderId: string;
  status: CampaignStatus;
  scheduledAt: Date;
  totalRecipients: number;
  createdAt: Date;
}

function hashRequest(input: CreateCampaignInput): string {
  const canonicalInput = JSON.stringify({
    senderId: input.senderId,
    name: input.name,
    subject: input.subject,
    body: input.body,
    recipients: [...input.recipients].sort(),
    scheduledAt: input.scheduledAt.toISOString(),
    minDelayMs: input.minDelayMs,
  });

  return createHash("sha256")
    .update(canonicalInput)
    .digest("hex");
}

function calculateRecipientSchedule(
  startTime: Date,
  delayMs: number,
  index: number,
): Date {
  return new Date(startTime.getTime() + delayMs * index);
}

async function reconcileCampaignQueue(
  campaignId: string,
): Promise<void> {
  try {
    const queuedCount = await enqueueCampaignEmails(campaignId);

    logger.info(
      { campaignId, queuedCount },
      "Campaign queue reconciliation completed",
    );
  } catch (error) {
    logger.error(
      { campaignId, err: error },
      "Campaign was saved, but queue reconciliation failed; recovery will retry",
    );
  }
}

export async function createCampaign(
  userId: string,
  input: CreateCampaignInput,
  idempotencyKey: string,
): Promise<CampaignResponse> {
  if (!userId) {
    throw new AppError("Authentication required", 401);
  }

  if (
    !idempotencyKey ||
    idempotencyKey.length > 191 ||
    !/^[\x21-\x7E]+$/.test(idempotencyKey)
  ) {
    throw new AppError(
      "A valid Idempotency-Key header is required",
      400,
    );
  }

  if (input.recipients.length === 0) {
    throw new AppError("At least one recipient is required", 400);
  }

  if (input.recipients.length > 10_000) {
    throw new AppError(
      "Maximum 10,000 recipients are allowed",
      400,
    );
  }

  if (
    Number.isNaN(input.scheduledAt.getTime()) ||
    input.scheduledAt.getTime() <= Date.now()
  ) {
    throw new AppError(
      "Scheduled time must be in the future",
      400,
    );
  }

  if (
    !Number.isInteger(input.minDelayMs) ||
    input.minDelayMs < 0 ||
    input.minDelayMs > 3_600_000
  ) {
    throw new AppError("Invalid minimum delay", 400);
  }

  const normalizedRecipients = [
    ...new Set(
      input.recipients.map((email) =>
        email.trim().toLowerCase(),
      ),
    ),
  ];

  if (normalizedRecipients.length !== input.recipients.length) {
    throw new AppError(
      "Recipient list contains duplicates. Remove duplicates before scheduling.",
      400,
    );
  }

  const requestHash = hashRequest(input);

  let campaignResponse: CampaignResponse;

  try {
    campaignResponse = await prisma.$transaction(
      async (tx) => {
        const existingKey = await tx.idempotencyKey.findUnique({
          where: {
            userId_key: {
              userId,
              key: idempotencyKey,
            },
          },
        });

        if (existingKey) {
          if (existingKey.requestHash !== requestHash) {
            throw new AppError(
              "Idempotency key was already used for a different request",
              409,
            );
          }

          if (!existingKey.resourceId) {
            throw new AppError(
              "An identical request is currently being processed",
              409,
            );
          }

          const existingCampaign =
            await tx.emailCampaign.findFirst({
              where: {
                id: existingKey.resourceId,
                userId,
              },
              include: {
                _count: {
                  select: { recipients: true },
                },
              },
            });

          if (!existingCampaign) {
            throw new AppError(
              "Previously scheduled campaign could not be found",
              409,
            );
          }

          return {
            id: existingCampaign.id,
            name: existingCampaign.name,
            subject: existingCampaign.subject,
            senderId: existingCampaign.senderId,
            status: existingCampaign.status,
            scheduledAt: existingCampaign.scheduledAt!,
            totalRecipients:
              existingCampaign._count.recipients,
            createdAt: existingCampaign.createdAt,
          };
        }

        const sender = await tx.sender.findFirst({
          where: {
            id: input.senderId,
            userId,
            status: SenderStatus.ACTIVE,
          },
        });

        if (!sender) {
          throw new AppError(
            "Active sender account not found",
            404,
          );
        }

        const idempotencyRecord =
          await tx.idempotencyKey.create({
            data: {
              userId,
              key: idempotencyKey,
              requestHash,
            },
          });

        const campaign = await tx.emailCampaign.create({
          data: {
            userId,
            senderId: sender.id,
            name: input.name,
            subject: input.subject,
            body: input.body,
            status: CampaignStatus.SCHEDULED,
            scheduledAt: input.scheduledAt,
          },
        });

        await tx.scheduledEmail.createMany({
          data: normalizedRecipients.map(
            (recipientEmail, index) => ({
              campaignId: campaign.id,
              recipientEmail,
              subject: input.subject,
              body: input.body,
              scheduledAt: calculateRecipientSchedule(
                input.scheduledAt,
                input.minDelayMs,
                index,
              ),
              status: EmailStatus.SCHEDULED,
              idempotencyKey: createHash("sha256")
                .update(`${campaign.id}:${recipientEmail}`)
                .digest("hex"),
            }),
          ),
        });

        await tx.idempotencyKey.update({
          where: {
            id: idempotencyRecord.id,
          },
          data: {
            resourceId: campaign.id,
          },
        });

        return {
          id: campaign.id,
          name: campaign.name,
          subject: campaign.subject,
          senderId: campaign.senderId,
          status: campaign.status,
          scheduledAt: campaign.scheduledAt!,
          totalRecipients: normalizedRecipients.length,
          createdAt: campaign.createdAt,
        };
      },
      {
        maxWait: 10_000,
        timeout: 30_000,
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError(
        "A campaign request with this idempotency key already exists. Retry using the same key.",
        409,
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      throw new AppError(
        "A concurrent scheduling operation occurred. Please retry the request.",
        409,
      );
    }

    throw error;
  }

  // Queue insertion happens only after the MySQL transaction commits.
  await reconcileCampaignQueue(campaignResponse.id);

  // Index all campaign recipient emails in Elasticsearch.
  // Indexing failures are logged and never interrupt scheduling.
  await syncCampaignEmailsToSearch(campaignResponse.id);

  return campaignResponse;
}
