
import { elasticsearchClient } from "../config/elasticsearch.js";
import { logger } from "../utils/logger.js";

export const EMAIL_SEARCH_INDEX = "reachinbox-emails";

export interface EmailSearchDocument {
  emailId: string;
  campaignId: string;
  userId: string;
  senderId: string;
  senderEmail: string;
  recipientEmail: string;
  subject: string;
  body: string;
  status:
    | "SCHEDULED"
    | "QUEUED"
    | "PROCESSING"
    | "SENT"
    | "FAILED"
    | "RETRYING"
    | "CANCELLED"
    | "DELIVERY_UNKNOWN";
  scheduledAt: string;
  sentAt: string | null;
  createdAt: string;
}

/**
 * Create the email search index if it does not exist.
 *
 * Elastic Cloud Serverless manages shard and replica settings.
 * Therefore, those settings are intentionally omitted.
 */
export async function ensureEmailSearchIndex(): Promise<void> {
  const exists = await elasticsearchClient.indices.exists({
    index: EMAIL_SEARCH_INDEX,
  });

  if (exists) {
    logger.info(
      { index: EMAIL_SEARCH_INDEX },
      "Email search index already exists",
    );
    return;
  }

  try {
    await elasticsearchClient.indices.create({
      index: EMAIL_SEARCH_INDEX,
      mappings: {
        dynamic: "strict",
        properties: {
          emailId: {
            type: "keyword",
          },
          campaignId: {
            type: "keyword",
          },
          userId: {
            type: "keyword",
          },
          senderId: {
            type: "keyword",
          },
          senderEmail: {
            type: "text",
            fields: {
              keyword: {
                type: "keyword",
              },
            },
          },
          recipientEmail: {
            type: "text",
            fields: {
              keyword: {
                type: "keyword",
              },
            },
          },
          subject: {
            type: "text",
            fields: {
              keyword: {
                type: "keyword",
              },
            },
          },
          body: {
            type: "text",
          },
          status: {
            type: "keyword",
          },
          scheduledAt: {
            type: "date",
          },
          sentAt: {
            type: "date",
          },
          createdAt: {
            type: "date",
          },
        },
      },
    });

    logger.info(
      { index: EMAIL_SEARCH_INDEX },
      "Email search index created successfully",
    );
  } catch (error: unknown) {
    // Another application instance may have created the index concurrently.
    const existsAfterError =
      await elasticsearchClient.indices.exists({
        index: EMAIL_SEARCH_INDEX,
      });

    if (existsAfterError) {
      logger.info(
        { index: EMAIL_SEARCH_INDEX },
        "Email search index was created by another instance",
      );
      return;
    }

    logger.error(
      {
        index: EMAIL_SEARCH_INDEX,
        err: error,
      },
      "Could not create email search index",
    );

    throw error;
  }
}

/**
 * Insert or update an email search document.
 *
 * The email ID is used as the Elasticsearch document ID,
 * preventing duplicate documents for the same email.
 */
export async function indexEmailDocument(
  document: EmailSearchDocument,
): Promise<void> {
  await ensureEmailSearchIndex();

  await elasticsearchClient.index({
    index: EMAIL_SEARCH_INDEX,
    id: document.emailId,
    document,
  });

  logger.debug(
    {
      emailId: document.emailId,
      userId: document.userId,
    },
    "Email indexed successfully",
  );
}

/**
 * Delete an email search document.
 */
export async function deleteEmailDocument(
  emailId: string,
): Promise<void> {
  try {
    await elasticsearchClient.delete({
      index: EMAIL_SEARCH_INDEX,
      id: emailId,
    });

    logger.debug(
      { emailId },
      "Email search document deleted",
    );
  } catch (error: unknown) {
    const statusCode =
      typeof error === "object" &&
      error !== null &&
      "meta" in error &&
      typeof error.meta === "object" &&
      error.meta !== null &&
      "statusCode" in error.meta
        ? error.meta.statusCode
        : undefined;

    if (statusCode === 404) {
      return;
    }

    logger.error(
      {
        emailId,
        err: error,
      },
      "Could not delete email search document",
    );

    throw error;
  }
}
