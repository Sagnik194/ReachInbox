import type { Response, NextFunction } from "express";
import { z } from "zod";

import type { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import {
  listScheduledEmails,
  listSentEmails,
} from "../services/email-list.service.js";
import { AppError } from "../utils/app-error.js";

// Validate pagination parameters.
// Unknown query parameters are ignored by Zod.
const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

async function getEmailList(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
  listType: "scheduled" | "sent",
): Promise<void> {
  try {
    const userId = req.user?.id;

    if (!userId) {
      throw new AppError("Authentication required", 401);
    }

    const { page, limit } = paginationSchema.parse(req.query);

    const result =
      listType === "scheduled"
        ? await listScheduledEmails({ userId, page, limit })
        : await listSentEmails({ userId, page, limit });

    res.status(200).json({
      success: true,
      message:
        listType === "scheduled"
          ? "Scheduled emails retrieved successfully"
          : "Sent emails retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export function getScheduledEmailsController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  return getEmailList(req, res, next, "scheduled");
}

export function getSentEmailsController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  return getEmailList(req, res, next, "sent");
}