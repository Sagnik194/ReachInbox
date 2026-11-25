
import { elasticsearchClient } from "../config/elasticsearch.js";
import { logger } from "../utils/logger.js";
import { AppError } from "../utils/app-error.js";
import {
  EMAIL_SEARCH_INDEX,
  ensureEmailSearchIndex,
  type EmailSearchDocument,
} from "./email-search.service.js";

export interface EmailSearchInput {
  userId: string;
  query?: string;
  senderId?: string;
  senderEmail?: string;
  recipientEmail?: string;
  status?: EmailSearchDocument["status"];
  statuses?: EmailSearchDocument["status"][];
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
}

export interface EmailSearchResult {
  emails: EmailSearchDocument[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const MAX_PAGE_SIZE = 100;
const MAX_QUERY_LENGTH = 200;

export async function searchEmailDocuments(
  input: EmailSearchInput,
): Promise<EmailSearchResult> {
  if (!input.userId) {
    throw new AppError("Authentication required", 401);
  }

  const page = input.page ?? 1;
  const limit = input.limit ?? 20;

  if (!Number.isInteger(page) || page < 1) {
    throw new AppError(
      "Page must be a positive integer",
      400,
    );
  }

  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_PAGE_SIZE
  ) {
    throw new AppError(
      `Limit must be between 1 and ${MAX_PAGE_SIZE}`,
      400,
    );
  }

  const query = input.query?.trim();

  if (query && query.length > MAX_QUERY_LENGTH) {
    throw new AppError(
      `Search query cannot exceed ${MAX_QUERY_LENGTH} characters`,
      400,
    );
  }

  const fromDate = input.fromDate
    ? new Date(input.fromDate)
    : undefined;

  const toDate = input.toDate
    ? new Date(input.toDate)
    : undefined;

  if (fromDate && Number.isNaN(fromDate.getTime())) {
    throw new AppError("Invalid fromDate value", 400);
  }

  if (toDate && Number.isNaN(toDate.getTime())) {
    throw new AppError("Invalid toDate value", 400);
  }

  if (
    fromDate &&
    toDate &&
    fromDate.getTime() > toDate.getTime()
  ) {
    throw new AppError(
      "fromDate cannot be later than toDate",
      400,
    );
  }

  // Every search is restricted to the authenticated user.
  const filters: Record<string, unknown>[] = [
    {
      term: {
        userId: input.userId,
      },
    },
  ];

  if (input.senderId) {
    filters.push({
      term: {
        senderId: input.senderId,
      },
    });
  }

  if (input.senderEmail) {
    filters.push({
      term: {
        "senderEmail.keyword":
          input.senderEmail.trim().toLowerCase(),
      },
    });
  }

  if (input.recipientEmail) {
    filters.push({
      term: {
        "recipientEmail.keyword":
          input.recipientEmail.trim().toLowerCase(),
      },
    });
  }

  if (input.status) {
    filters.push({
      term: {
        status: input.status,
      },
    });
  }

  if (input.statuses?.length) {
    filters.push({
      terms: {
        status: input.statuses,
      },
    });
  }

  if (fromDate || toDate) {
    const range: Record<string, string> = {};

    if (fromDate) {
      range.gte = fromDate.toISOString();
    }

    if (toDate) {
      range.lte = toDate.toISOString();
    }

    filters.push({
      range: {
        scheduledAt: range,
      },
    });
  }

  // Preserve Elasticsearch's required literal types.
  const must = query
    ? [
        {
          multi_match: {
            query,
            fields: [
              "subject^3",
              "body",
              "senderEmail",
              "recipientEmail",
            ],
            type: "best_fields" as const,
            operator: "and" as const,
          },
        },
      ]
    : [];

  try {
    await ensureEmailSearchIndex();

    const response =
      await elasticsearchClient.search<EmailSearchDocument>({
        index: EMAIL_SEARCH_INDEX,
        from: (page - 1) * limit,
        size: limit,
        track_total_hits: true,
        query: {
          bool: {
            filter: filters,
            must,
          },
        },
        sort: [
          {
            scheduledAt: {
              order: "desc",
            },
          },
        ],
      });

    const total =
      typeof response.hits.total === "number"
        ? response.hits.total
        : response.hits.total?.value ?? 0;

    const emails = response.hits.hits
      .map((hit) => hit._source)
      .filter(
        (document): document is EmailSearchDocument =>
          document !== undefined,
      );

    return {
      emails,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  } catch (error: unknown) {
    logger.error(
      {
        userId: input.userId,
        err: error,
      },
      "Elasticsearch email search failed",
    );

    throw new AppError(
      "Email search is temporarily unavailable",
      503,
    );
  }
}
