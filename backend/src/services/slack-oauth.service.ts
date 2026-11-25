
import { randomBytes } from "node:crypto";

import { prisma } from "../config/database.js";
import { redisConnection } from "../config/redis.js";
import { env } from "../config/env.js";
import { encryptSecret } from "../utils/encryption.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";

const SLACK_AUTHORIZE_URL = "https://slack.com/oauth/v2/authorize";
const SLACK_TOKEN_URL = "https://slack.com/api/oauth.v2.access";

const SLACK_SCOPES = [
  "chat:write",
  "channels:read",
  "groups:read",
].join(",");

const STATE_TTL_SECONDS = 600;
const STATE_KEY_PREFIX = "reachinbox:slack:oauth-state:";

interface SlackOAuthResponse {
  ok: boolean;
  error?: string;
  access_token?: string;
  token_type?: string;
  scope?: string;
  bot_user_id?: string;
  team?: {
    id?: string;
    name?: string;
  };
}

function getStateKey(state: string): string {
  return `${STATE_KEY_PREFIX}${state}`;
}

/**
 * Generate a one-time OAuth state and store the associated user ID.
 */
export async function createSlackAuthorizationUrl(
  userId: string,
): Promise<string> {
  if (!userId) {
    throw new AppError("Authenticated user is required", 401);
  }

  const state = randomBytes(32).toString("base64url");

  const stored = await redisConnection.set(
    getStateKey(state),
    userId,
    "EX",
    STATE_TTL_SECONDS,
    "NX",
  );

  if (stored !== "OK") {
    throw new AppError(
      "Unable to initialize Slack authorization",
      503,
    );
  }

  const authorizationUrl = new URL(SLACK_AUTHORIZE_URL);

  authorizationUrl.searchParams.set("client_id", env.SLACK_CLIENT_ID);
  authorizationUrl.searchParams.set("scope", SLACK_SCOPES);
  authorizationUrl.searchParams.set(
    "redirect_uri",
    env.SLACK_REDIRECT_URI,
  );
  authorizationUrl.searchParams.set("state", state);

  return authorizationUrl.toString();
}

/**
 * Atomically consume OAuth state.
 * A state can be used only once.
 */
async function consumeSlackOAuthState(
  state: string,
): Promise<string> {
  const script = `
    local userId = redis.call("GET", KEYS[1])
    if userId then
      redis.call("DEL", KEYS[1])
    end
    return userId
  `;

  const result = await redisConnection.eval(
    script,
    1,
    getStateKey(state),
  );

  if (typeof result !== "string" || !result) {
    throw new AppError(
      "Invalid, expired, or already used Slack OAuth state",
      400,
    );
  }

  return result;
}

/**
 * Exchange the Slack authorization code and persist the connection.
 */
export async function completeSlackOAuth(
  code: string,
  state: string,
): Promise<{
  userId: string;
  teamId: string;
  teamName: string;
}> {
  if (!code || !state) {
    throw new AppError(
      "Slack authorization code and state are required",
      400,
    );
  }

  // Consume state before exchanging the authorization code.
  const userId = await consumeSlackOAuthState(state);

  const formData = new URLSearchParams({
    client_id: env.SLACK_CLIENT_ID,
    client_secret: env.SLACK_CLIENT_SECRET,
    code,
    redirect_uri: env.SLACK_REDIRECT_URI,
  });

  let slackResponse: SlackOAuthResponse;

  try {
    const response = await fetch(SLACK_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData.toString(),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`Slack returned HTTP ${response.status}`);
    }

    slackResponse =
      (await response.json()) as SlackOAuthResponse;
  } catch (error) {
    logger.error(
      { err: error },
      "Slack OAuth token exchange failed",
    );

    throw new AppError(
      "Unable to communicate with Slack authorization service",
      502,
    );
  }

  if (!slackResponse.ok) {
    logger.warn(
      { slackError: slackResponse.error },
      "Slack rejected OAuth authorization",
    );

    throw new AppError(
      "Slack authorization was rejected",
      400,
    );
  }

  const accessToken = slackResponse.access_token;
  const teamId = slackResponse.team?.id;
  const teamName = slackResponse.team?.name;

  if (
    !accessToken ||
    !accessToken.startsWith("xoxb-") ||
    !teamId ||
    !teamName
  ) {
    throw new AppError(
      "Slack did not return a valid bot token and workspace",
      502,
    );
  }

  // Confirm the user still exists before persisting the connection.
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });

  if (!user) {
    throw new AppError(
      "The account associated with this Slack authorization no longer exists",
      404,
    );
  }

  const encryptedAccessToken = encryptSecret(accessToken);

  await prisma.slackConnection.upsert({
    where: {
      userId,
    },
    create: {
      userId,
      teamId,
      teamName,
      encryptedAccessToken,
      connectedAt: new Date(),
      disconnectedAt: null,
    },
    update: {
      teamId,
      teamName,
      encryptedAccessToken,
      connectedAt: new Date(),
      disconnectedAt: null,
    },
  });

  logger.info(
    {
      userId,
      teamId,
      teamName,
    },
    "Slack workspace connected successfully",
  );

  return {
    userId,
    teamId,
    teamName,
  };
}
