import { Prisma, SenderProvider, SenderStatus } from "@prisma/client";
import type { TokenPayload } from "google-auth-library";

import { prisma } from "../config/database.js";
import { googleMailOAuthClient } from "../config/google-oauth.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";
import { encryptSecret } from "../utils/encryption.js";

function getUserName(payload: TokenPayload, email: string): string {
  const cleanedName = payload.name?.replace(/[\r\n<>]/g, " ").trim();
  return cleanedName || email.split("@")[0] || "Gmail sender";
}

export async function connectGoogleMailAccount(
  userId: string,
  code: string,
): Promise<{ id: string; email: string }> {
  const { tokens } = await googleMailOAuthClient.getToken(code);

  if (!tokens.id_token) {
    throw new AppError("Google did not return the required Gmail authorization", 401);
  }

  const ticket = await googleMailOAuthClient.verifyIdToken({
    idToken: tokens.id_token,
    audience: env.GOOGLE_CLIENT_ID,
  });
  const payload = ticket.getPayload();

  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new AppError("Could not identify the connected Google account", 401);
  }

  const email = payload.email.trim().toLowerCase();
  const existingSender = await prisma.sender.findFirst({
    where: {
      userId,
      OR: [
        { googleAccountId: payload.sub },
        { email },
      ],
    },
  });

  const encryptedGoogleRefreshToken = tokens.refresh_token
    ? encryptSecret(tokens.refresh_token)
    : existingSender?.encryptedGoogleRefreshToken;

  if (!encryptedGoogleRefreshToken) {
    throw new AppError(
      "Google did not return a refresh token. Remove ReachInbox from your Google Account connections, then connect Gmail again and approve access.",
      400,
    );
  }

  const senderData = {
    name: getUserName(payload, email),
    email,
    deliveryProvider: SenderProvider.GMAIL,
    googleAccountId: payload.sub,
    encryptedGoogleRefreshToken,
    status: SenderStatus.ACTIVE,
  };

  try {
    const sender = existingSender
      ? await prisma.sender.update({
          where: { id: existingSender.id },
          data: senderData,
        })
      : await prisma.sender.create({
          data: {
            userId,
            ...senderData,
            smtpHost: "gmail.googleapis.com",
            smtpPort: 443,
            smtpUsername: email,
            encryptedSmtpPassword: encryptSecret("gmail-api-managed"),
            useTls: true,
            minDelayMs: 1000,
            hourlyLimit: 100,
          },
        });

    return { id: sender.id, email: sender.email };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError(
        "This Gmail account is already connected. Refresh Settings and select its sender.",
        409,
      );
    }

    throw error;
  }
}

