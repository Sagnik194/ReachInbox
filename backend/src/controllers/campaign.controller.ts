
import type { Response, NextFunction } from "express";
import { z } from "zod";

import type { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { createCampaign } from "../services/campaign.service.js";
import { parseRecipients } from "../services/recipient-parser.service.js";
import { AppError } from "../utils/app-error.js";

interface UploadedRecipientFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

type CampaignRequest = AuthenticatedRequest & {
  file?: UploadedRecipientFile;
};

const createCampaignSchema = z.object({
  senderId: z.string().min(1).max(30),
  name: z.string().trim().min(2).max(191),
  subject: z.string().trim().min(1).max(998),
  body: z.string().min(1).max(1_000_000),
  recipients: z.array(z.string().email().max(254)).min(1).max(10_000),
  scheduledAt: z.string().datetime({ offset: true }),
  minDelayMs: z.number().int().min(0).max(3_600_000).default(1000),
}).strict();

function getUserId(req: AuthenticatedRequest): string {
  if (!req.user?.id) {
    throw new AppError("Authentication required", 401);
  }

  return req.user.id;
}

export async function createCampaignController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = getUserId(req);
    const parsed = createCampaignSchema.parse(req.body);

    const idempotencyKey = req.header("Idempotency-Key");

    if (!idempotencyKey) {
      throw new AppError("Idempotency-Key header is required", 400);
    }

    const campaign = await createCampaign(
      userId,
      {
        ...parsed,
        scheduledAt: new Date(parsed.scheduledAt),
      },
      idempotencyKey,
    );

    res.status(201).json({
      success: true,
      message: "Campaign scheduled successfully",
      data: { campaign },
    });
  } catch (error) {
    next(error);
  }
}

export async function previewRecipientsController(
  req: CampaignRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    getUserId(req);

    const file = req.file;

    if (!file) {
      throw new AppError("A CSV or TXT file is required", 400);
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new AppError("File size cannot exceed 5 MB", 400);
    }

    const result = parseRecipients(
      file.buffer.toString("utf8"),
      file.originalname,
    );

    res.status(200).json({
      success: true,
      message: "Recipient file processed successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
