
import type { Response, NextFunction } from "express";
import { z } from "zod";

import type { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import { env } from "../config/env.js";

import {
  createSender,
  listSenders,
  getSender,
  updateSender,
  disconnectSender,
} from "../services/sender.service.js";

const createSenderSchema = z.object({
  name: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(254),
  smtpHost: z.string().trim().min(1).max(255).optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpUsername: z.string().trim().min(1).max(254).optional(),
  smtpPassword: z.string().min(1).optional(),
  useTls: z.boolean().default(true),
  minDelayMs: z.number().int().min(0).max(3600000).default(1000),
  hourlyLimit: z.number().int().min(1).max(100000).default(100),
}).superRefine((data, context) => {
  if (env.EMAIL_DELIVERY_PROVIDER !== "smtp") return;

  const requiredFields = ["smtpHost", "smtpPort", "smtpUsername", "smtpPassword"] as const;
  for (const field of requiredFields) {
    if (data[field] === undefined || data[field] === "") {
      context.addIssue({
        code: "custom",
        path: [field],
        message: "This SMTP setting is required when SMTP delivery is enabled",
      });
    }
  }
});

const updateSenderSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  email: z.string().trim().email().max(254).optional(),
  smtpHost: z.string().trim().min(1).max(255).optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpUsername: z.string().trim().min(1).max(254).optional(),
  smtpPassword: z.string().min(1).optional(),
  useTls: z.boolean().optional(),
  minDelayMs: z.number().int().min(0).max(3600000).optional(),
  hourlyLimit: z.number().int().min(1).max(100000).optional(),
}).strict().refine(
  (data) => Object.keys(data).length > 0,
  { message: "At least one field must be provided" },
);

function getUserId(req: AuthenticatedRequest): string {
  if (!req.user?.id) {
    throw new AppError("Authentication required", 401);
  }

  return req.user.id;
}

function getSenderId(req: AuthenticatedRequest): string {
  const senderId = req.params.id;

  if (typeof senderId !== "string" || !senderId.trim()) {
    throw new AppError("Invalid sender ID", 400);
  }

  return senderId;
}

export async function createSenderController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = getUserId(req);
    const input = createSenderSchema.parse(req.body);

    const sender = await createSender(userId, input);

    res.status(201).json({
      success: true,
      message: "Sender connected successfully",
      data: { sender },
    });
  } catch (error) {
    next(error);
  }
}

export async function listSendersController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = getUserId(req);

    const senders = await listSenders(userId);

    res.status(200).json({
      success: true,
      data: { senders },
    });
  } catch (error) {
    next(error);
  }
}

export async function getSenderController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = getUserId(req);
    const senderId = getSenderId(req);

    const sender = await getSender(userId, senderId);

    res.status(200).json({
      success: true,
      data: { sender },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateSenderController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = getUserId(req);
    const senderId = getSenderId(req);
    const input = updateSenderSchema.parse(req.body);

    const sender = await updateSender(userId, senderId, input);

    res.status(200).json({
      success: true,
      message: "Sender updated successfully",
      data: { sender },
    });
  } catch (error) {
    next(error);
  }
}

export async function disconnectSenderController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = getUserId(req);
    const senderId = getSenderId(req);

    const sender = await disconnectSender(userId, senderId);

    res.status(200).json({
      success: true,
      message: "Sender disconnected successfully",
      data: { sender },
    });
  } catch (error) {
    next(error);
  }
}
