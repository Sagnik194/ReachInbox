
import { prisma } from "../config/database.js";
import { elasticsearchClient } from "../config/elasticsearch.js";
import { logger } from "../utils/logger.js";
import {
  EMAIL_SEARCH_INDEX,
  ensureEmailSearchIndex,
  indexEmailDocument,
  type EmailSearchDocument,
} from "./email-search.service.js";

const BULK_BATCH_SIZE = 500;

/**
 * Converts a MySQL scheduled email record into an Elasticsearch document.
 */
function toSearchDocument(email: {
  id: string;
  campaignId: string;
  recipientEmail: string;
  subject: string;
  body: string;
  status: EmailSearchDocument["status"];
  scheduledAt: Date;
  sentAt: Date | null;
  createdAt: Date;
  campaign: {
    userId: string;
    senderId: string;
    sender: {
      email: string;
    };
  };
}): EmailSearchDocument {
  return {
    emailId: email.id,
    campaignId: email.campaignId,
    userId: email.campaign.userId,
    senderId: email.campaign.senderId,
    senderEmail: email.campaign.sender.email,
    recipientEmail: email.recipientEmail,
    subject: email.subject,
    body: email.body,
    status: email.status,
    scheduledAt: email.scheduledAt.toISOString(),
    sentAt: email.sentAt?.toISOString() ?? null,
    createdAt: email.createdAt.toISOString(),
  };
}

/**
 * Synchronizes one email document.
 * Failures never interrupt scheduling or SMTP delivery.
 */
export async function syncEmailToSearch(
  emailId: string,
): Promise<void> {
  try {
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
      logger.warn(
        { emailId },
        "Email not found during Elasticsearch synchronization",
      );
      return;
    }

    await indexEmailDocument(toSearchDocument(email));
  } catch (error: unknown) {
    logger.error(
      { emailId, err: error },
      "Email Elasticsearch synchronization failed",
    );
  }
}

/**
 * Synchronizes every recipient belonging to a campaign.
 * Uses Elasticsearch bulk indexing in batches.
 */
export async function syncCampaignEmailsToSearch(
  campaignId: string,
): Promise<void> {
  try {
    const emails = await prisma.scheduledEmail.findMany({
      where: { campaignId },
      include: {
        campaign: {
          include: {
            sender: true,
          },
        },
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    if (emails.length === 0) {
      logger.info(
        { campaignId },
        "No campaign emails found for Elasticsearch indexing",
      );
      return;
    }

    await ensureEmailSearchIndex();

    let indexedCount = 0;
    let failedCount = 0;

    for (
      let start = 0;
      start < emails.length;
      start += BULK_BATCH_SIZE
    ) {
      const batch = emails.slice(
        start,
        start + BULK_BATCH_SIZE,
      );

      const operations = batch.flatMap((email) => {
        const document = toSearchDocument(email);

        return [
          {
            index: {
              _index: EMAIL_SEARCH_INDEX,
              _id: document.emailId,
            },
          },
          document,
        ];
      });

      const result = await elasticsearchClient.bulk({
        operations,
      });

      if (!result.errors) {
        indexedCount += batch.length;
        continue;
      }

      for (const item of result.items) {
        const operation = item.index;

        if (operation?.error) {
          failedCount++;

          logger.error(
            {
              campaignId,
              emailId: operation._id,
              error: operation.error,
            },
            "Individual email indexing failed",
          );
        } else {
          indexedCount++;
        }
      }
    }

    logger.info(
      {
        campaignId,
        total: emails.length,
        indexedCount,
        failedCount,
      },
      "Campaign Elasticsearch synchronization completed",
    );
  } catch (error: unknown) {
    logger.error(
      { campaignId, err: error },
      "Campaign Elasticsearch synchronization failed",
    );
  }
}
