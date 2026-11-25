
import { prisma } from "../config/database.js";
import { decryptSecret } from "../utils/encryption.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";
import { redisConnection } from "../config/redis.js";
const SLACK_API_BASE = "https://slack.com/api";

interface SlackApiResponse {
  ok: boolean;
  error?: string;
}

interface SlackChannel {
  id: string;
  name: string;
  is_member: boolean;
  is_archived: boolean;
}

interface SlackChannelListResponse extends SlackApiResponse {
  channels?: SlackChannel[];
  response_metadata?: {
    next_cursor?: string;
  };
}

interface SlackMessageResponse extends SlackApiResponse {
  channel?: string;
  ts?: string;
}

export interface AvailableSlackChannel {
  id: string;
  name: string;
}

/**
 * Retrieve and decrypt the authenticated user's Slack bot token.
 */
async function getSlackAccessToken(userId: string): Promise<string> {
  const connection = await prisma.slackConnection.findUnique({
    where: { userId },
  });

  if (!connection || connection.disconnectedAt !== null) {
    throw new AppError("Slack is not connected", 409);
  }

  return decryptSecret(connection.encryptedAccessToken);
}

/**
 * Make an authenticated Slack Web API request.
 */
async function slackApiRequest<T extends SlackApiResponse>(
  method: string,
  accessToken: string,
  params?: Record<string, string>,
): Promise<T> {
  const url = new URL(`${SLACK_API_BASE}/${method}`);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params ?? {}).toString(),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new AppError(
      `Slack API request failed with HTTP ${response.status}`,
      502,
    );
  }

  const result = (await response.json()) as T;

  if (!result.ok) {
    logger.warn(
      { method, slackError: result.error },
      "Slack API rejected a request",
    );

    if (result.error === "token_revoked" || result.error === "invalid_auth") {
      throw new AppError(
        "Slack authorization is no longer valid. Reconnect Slack.",
        409,
      );
    }

    throw new AppError(
      `Slack API request failed: ${result.error ?? "unknown error"}`,
      502,
    );
  }

  return result;
}

/**
 * List Slack channels where the connected bot is already a member.
 * The bot must be invited to a channel before it can post there.
 */
export async function listAvailableSlackChannels(
  userId: string,
): Promise<AvailableSlackChannel[]> {
  const accessToken = await getSlackAccessToken(userId);

  const availableChannels: AvailableSlackChannel[] = [];
  let cursor = "";

  do {
    const params: Record<string, string> = {
      types: "public_channel,private_channel",
      exclude_archived: "true",
      limit: "200",
    };

    if (cursor) {
      params.cursor = cursor;
    }

    const result = await slackApiRequest<SlackChannelListResponse>(
      "conversations.list",
      accessToken,
      params,
    );

    for (const channel of result.channels ?? []) {
      if (channel.is_member && !channel.is_archived) {
        availableChannels.push({
          id: channel.id,
          name: channel.name,
        });
      }
    }

    cursor = result.response_metadata?.next_cursor ?? "";
  } while (cursor);

  return availableChannels.sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

/**
 * Save a selected notification channel.
 * The channel must be visible to the connected bot.
 */
export async function selectSlackNotificationChannel(
  userId: string,
  channelId: string,
): Promise<AvailableSlackChannel> {
  const channels = await listAvailableSlackChannels(userId);

  const selectedChannel = channels.find(
    (channel) => channel.id === channelId,
  );

  if (!selectedChannel) {
    throw new AppError(
      "Channel not found or the ReachInbox bot is not a member of it",
      400,
    );
  }

  await prisma.slackConnection.update({
    where: { userId },
    data: {
      channelId: selectedChannel.id,
      channelName: selectedChannel.name,
    },
  });

  logger.info(
    {
      userId,
      channelId: selectedChannel.id,
      channelName: selectedChannel.name,
    },
    "Slack notification channel selected",
  );

  return selectedChannel;
}

/**
 * Send a test notification to the selected Slack channel.
 */
export async function sendSlackTestNotification(
  userId: string,
): Promise<void> {
  const connection = await prisma.slackConnection.findUnique({
    where: { userId },
  });

  if (!connection || connection.disconnectedAt !== null) {
    throw new AppError("Slack is not connected", 409);
  }

  if (!connection.channelId || !connection.channelName) {
    throw new AppError(
      "Select a Slack notification channel first",
      400,
    );
  }

  const accessToken = decryptSecret(
    connection.encryptedAccessToken,
  );

  const result = await slackApiRequest<SlackMessageResponse>(
    "chat.postMessage",
    accessToken,
    {
      channel: connection.channelId,
      text: "ReachInbox test notification: Slack integration is working successfully.",
    },
  );

  if (!result.ts) {
    throw new AppError(
      "Slack did not confirm the test message",
      502,
    );
  }

  logger.info(
    {
      userId,
      channelId: connection.channelId,
      messageTimestamp: result.ts,
    },
    "Slack test notification sent",
  );
}
/**
 * Notify the connected user when a sender reaches its hourly email limit.
 *
 * This function must never interrupt email scheduling if Slack is unavailable.
 * Redis deduplicates alerts for the same sender and availability window.
 */
export async function notifySlackHourlyLimitReached(
  userId: string,
  senderId: string,
  senderEmail: string,
  hourlyLimit: number,
  nextAvailableAt: number,
): Promise<void> {
  const notificationKey =
    `reachinbox:slack:hourly-limit-notified:${senderId}:${nextAvailableAt}`;

  let reserved = false;

  try {
    // Reserve this notification atomically to prevent duplicate alerts.
    const reservation = await redisConnection.set(
      notificationKey,
      "1",
      "EX",
      7200,
      "NX",
    );

    if (reservation !== "OK") {
      return;
    }

    reserved = true;

    const connection = await prisma.slackConnection.findUnique({
      where: { userId },
    });

    // Slack notifications are optional.
    if (
      !connection ||
      connection.disconnectedAt !== null ||
      !connection.channelId
    ) {
      logger.info(
        { userId, senderId },
        "Slack hourly-limit notification skipped: no active notification channel",
      );
      return;
    }

    const accessToken = decryptSecret(
      connection.encryptedAccessToken,
    );

    const availableTime = new Date(nextAvailableAt).toISOString();

    const message = [
      ":warning: *ReachInbox hourly email limit reached*",
      "",
      `*Sender:* ${senderEmail}`,
      `*Hourly limit:* ${hourlyLimit} emails`,
      `*Next available time:* ${availableTime}`,
      "",
      "Remaining scheduled emails will stay queued and resume when the rate limit allows.",
    ].join("\n");

    const result = await slackApiRequest<SlackMessageResponse>(
      "chat.postMessage",
      accessToken,
      {
        channel: connection.channelId,
        text: message,
      },
    );

    if (!result.ts) {
      throw new Error(
        "Slack did not confirm the hourly-limit notification",
      );
    }

    logger.info(
      {
        userId,
        senderId,
        channelId: connection.channelId,
        messageTimestamp: result.ts,
      },
      "Slack hourly-limit notification sent",
    );
  } catch (error: unknown) {
    // Slack failures must never stop the email worker.
    logger.error(
      {
        userId,
        senderId,
        err: error,
      },
      "Could not send Slack hourly-limit notification",
    );

    // Permit another attempt if the notification failed.
    if (reserved) {
      try {
        await redisConnection.del(notificationKey);
      } catch (redisError: unknown) {
        logger.error(
          { senderId, err: redisError },
          "Could not release Slack notification deduplication key",
        );
      }
    }
  }
}