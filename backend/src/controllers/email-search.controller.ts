import type { Response, NextFunction } from "express";
import { z } from "zod";

import type { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { searchEmailDocuments } from "../services/email-search-query.service.js";
import { AppError } from "../utils/app-error.js";

const emailStatusSchema = z.enum([
  "SCHEDULED",
  "QUEUED",
  "PROCESSING",
  "SENT",
  "FAILED",
  "RETRYING",
  "CANCELLED",
  "DELIVERY_UNKNOWN",
]);

const emailSearchSchema = z.object({
  query: z.string().trim().max(200).optional(),
  senderId: z.string().min(1).max(30).optional(),
  senderEmail: z.string().email().max(254).optional(),
  recipientEmail: z.string().email().max(254).optional(),

  status: emailStatusSchema.optional(),
  statuses: z.string().transform((value) => value.split(",")).pipe(
    z.array(emailStatusSchema).min(1).max(8),
  ).optional(),

  fromDate: z.string().datetime({ offset: true }).optional(),
  toDate: z.string().datetime({ offset: true }).optional(),

  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export async function searchEmailsController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user?.id;

    if (!userId) {
      throw new AppError("Authentication required", 401);
    }

    const parsed = emailSearchSchema.parse(req.query);

    const result = await searchEmailDocuments({
      userId,
      ...parsed,
    });

    res.status(200).json({
      success: true,
      message: "Emails retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
