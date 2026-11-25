
import { createHash, randomBytes } from "node:crypto";
import { OAuthProvider } from "@prisma/client";
import type { TokenPayload } from "google-auth-library";

import { prisma } from "../config/database.js";
import { googleOAuthClient } from "../config/google-oauth.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

const SESSION_DURATION_MS = 24 * 60 * 60 * 1000;

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  emailVerified: boolean;
}

export interface CreatedSession {
  rawToken: string;
  expiresAt: Date;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function mapUser(user: {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  emailVerified: boolean;
}): AuthenticatedUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    emailVerified: user.emailVerified,
  };
}

async function findOrCreateGoogleUser(
  payload: TokenPayload,
): Promise<AuthenticatedUser> {
  if (!payload.sub || !payload.email) {
    throw new AppError("Google account information is incomplete", 401);
  }

  if (payload.email_verified !== true) {
    throw new AppError("Google email is not verified", 403);
  }

  const providerAccountId = payload.sub;
  const email = payload.email.toLowerCase();

  return prisma.$transaction(async (tx) => {
    const existingAccount = await tx.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider: OAuthProvider.GOOGLE,
          providerAccountId,
        },
      },
      include: { user: true },
    });

    if (existingAccount) {
      const updatedUser = await tx.user.update({
        where: { id: existingAccount.userId },
        data: {
          name: payload.name ?? existingAccount.user.name,
          email,
          avatarUrl: payload.picture ?? existingAccount.user.avatarUrl,
          emailVerified: true,
        },
      });

      return mapUser(updatedUser);
    }

    const existingUser = await tx.user.findUnique({
      where: { email },
    });

    const user = existingUser
      ? await tx.user.update({
          where: { id: existingUser.id },
          data: {
            name: payload.name ?? existingUser.name,
            avatarUrl: payload.picture ?? existingUser.avatarUrl,
            emailVerified: true,
          },
        })
      : await tx.user.create({
          data: {
            name: payload.name ?? email,
            email,
            avatarUrl: payload.picture ?? null,
            emailVerified: true,
          },
        });

    await tx.oAuthAccount.create({
      data: {
        userId: user.id,
        provider: OAuthProvider.GOOGLE,
        providerAccountId,
      },
    });

    return mapUser(user);
  });
}

export async function authenticateGoogleCode(
  code: string,
): Promise<{ user: AuthenticatedUser; session: CreatedSession }> {
  const { tokens } = await googleOAuthClient.getToken(code);

  if (!tokens.id_token) {
    throw new AppError("Google did not return an ID token", 401);
  }

  const ticket = await googleOAuthClient.verifyIdToken({
    idToken: tokens.id_token,
    audience: env.GOOGLE_CLIENT_ID,
  });

  const payload = ticket.getPayload();

  if (!payload) {
    throw new AppError("Unable to verify Google identity", 401);
  }

  const user = await findOrCreateGoogleUser(payload);

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await prisma.authSession.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
    },
  });

  return {
    user,
    session: {
      rawToken,
      expiresAt,
    },
  };
}

export async function getAuthenticatedUser(
  rawToken: string,
): Promise<AuthenticatedUser | null> {
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);

  const session = await prisma.authSession.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (
    !session ||
    session.revokedAt ||
    session.expiresAt.getTime() <= Date.now()
  ) {
    return null;
  }

  return mapUser(session.user);
}

export async function revokeSession(rawToken: string): Promise<void> {
  if (!rawToken) return;

  const tokenHash = hashToken(rawToken);

  await prisma.authSession.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}
