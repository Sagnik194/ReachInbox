
import type { Request, Response, NextFunction } from "express";
import { z } from "zod";

import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { decryptSecret } from "../utils/encryption.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";

import type { AuthenticatedRequest } from "../middlewares/auth.middleware.js";

import {
  createSlackAuthorizationUrl,
  completeSlackOAuth,
} from "../services/slack-oauth.service.js";

import {
  listAvailableSlackChannels,
  selectSlackNotificationChannel,
  sendSlackTestNotification,
} from "../services/slack-api.service.js";

const FRONTEND_DASHBOARD_URL = `${env.FRONTEND_URL}/dashboard`;

const selectChannelSchema = z.object({
  channelId: z.string().min(1).max(100),
}).strict();

// ============================================================
// CONNECT SLACK
// ============================================================

export async function connectSlack(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }

    const authorizationUrl = await createSlackAuthorizationUrl(
      req.user.id,
    );

    res.redirect(authorizationUrl);
  } catch (error) {
    next(error);
  }
}

// ============================================================
// SLACK OAUTH CALLBACK
// ============================================================

export async function slackCallback(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const code =
      typeof req.query.code === "string" ? req.query.code : "";

    const state =
      typeof req.query.state === "string" ? req.query.state : "";

    const slackError =
      typeof req.query.error === "string" ? req.query.error : "";

    if (slackError) {
      logger.warn(
        { slackError },
        "User declined Slack authorization",
      );

      res.redirect(
        `${FRONTEND_DASHBOARD_URL}?slack=authorization_denied`,
      );
      return;
    }

    if (!code || !state) {
      throw new AppError(
        "Slack callback is missing authorization parameters",
        400,
      );
    }

    const connection = await completeSlackOAuth(code, state);

    res.redirect(
      `${FRONTEND_DASHBOARD_URL}?slack=connected&workspace=${encodeURIComponent(connection.teamName)}`,
    );
  } catch (error) {
    logger.error(
      { err: error },
      "Slack OAuth callback failed",
    );

    res.redirect(
      `${FRONTEND_DASHBOARD_URL}?slack=connection_failed`,
    );
  }
}

// ============================================================
// CONNECTION STATUS
// ============================================================

export async function getSlackStatus(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }

    const connection = await prisma.slackConnection.findUnique({
      where: {
        userId: req.user.id,
      },
      select: {
        teamId: true,
        teamName: true,
        channelId: true,
        channelName: true,
        connectedAt: true,
        disconnectedAt: true,
      },
    });

    const connected = Boolean(
      connection && connection.disconnectedAt === null,
    );

    res.status(200).json({
      success: true,
      data: {
        connected,
        workspace: connected
          ? {
              id: connection?.teamId,
              name: connection?.teamName,
              connectedAt: connection?.connectedAt,
            }
          : null,
        notificationChannel: connected && connection?.channelId
          ? {
              id: connection.channelId,
              name: connection.channelName,
            }
          : null,
      },
    });
  } catch (error) {
    next(error);
  }
}

// ============================================================
// DISCONNECT SLACK
// ============================================================

export async function disconnectSlack(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }

    const connection = await prisma.slackConnection.findUnique({
      where: {
        userId: req.user.id,
      },
    });

    if (!connection) {
      res.status(200).json({
        success: true,
        message: "Slack is already disconnected",
      });
      return;
    }

    const accessToken = decryptSecret(
      connection.encryptedAccessToken,
    );

    let revoked = false;

    try {
      const response = await fetch(
        "https://slack.com/api/auth.revoke",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          signal: AbortSignal.timeout(10000),
        },
      );

      const result = (await response.json()) as {
        ok: boolean;
        error?: string;
      };

      revoked = response.ok && result.ok;

      if (!revoked) {
        logger.warn(
          { slackError: result.error },
          "Slack token revocation was not confirmed",
        );
      }
    } catch (error) {
      logger.error(
        { err: error },
        "Slack token revocation request failed",
      );
    }

    await prisma.slackConnection.delete({
      where: {
        userId: req.user.id,
      },
    });

    logger.info(
      {
        userId: req.user.id,
        tokenRevoked: revoked,
      },
      "Slack connection removed locally",
    );

    res.status(200).json({
      success: true,
      message: "Slack disconnected successfully",
      tokenRevoked: revoked,
    });
  } catch (error) {
    next(error);
  }
}

// ============================================================
// LIST AVAILABLE SLACK CHANNELS
// ============================================================

export async function getSlackChannels(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }

    const channels = await listAvailableSlackChannels(req.user.id);

    res.status(200).json({
      success: true,
      data: {
        channels,
        count: channels.length,
      },
    });
  } catch (error) {
    next(error);
  }
}

// ============================================================
// SELECT NOTIFICATION CHANNEL
// ============================================================

export async function updateSlackChannel(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }

    const parsed = selectChannelSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid channel selection",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const channel = await selectSlackNotificationChannel(
      req.user.id,
      parsed.data.channelId,
    );

    res.status(200).json({
      success: true,
      message: "Slack notification channel selected",
      data: {
        channel,
      },
    });
  } catch (error) {
    next(error);
  }
}

// ============================================================
// SEND TEST NOTIFICATION
// ============================================================

export async function sendSlackTest(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }

    await sendSlackTestNotification(req.user.id);

    res.status(200).json({
      success: true,
      message: "Test notification sent successfully",
    });
  } catch (error) {
    next(error);
  }
}
