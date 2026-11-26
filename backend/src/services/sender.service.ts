
import { Prisma, SenderProvider, SenderStatus } from "@prisma/client";

import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { encryptSecret, decryptSecret } from "../utils/encryption.js";
import { AppError } from "../utils/app-error.js";
import {
  verifySmtpConnection,
  type SmtpConfig,
} from "./smtp.service.js";
import { revokeGmailAccess } from "./gmail-api.service.js";

export interface CreateSenderInput {
  name: string;
  email: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUsername?: string;
  smtpPassword?: string;
  useTls: boolean;
  minDelayMs?: number;
  hourlyLimit?: number;
}

export interface UpdateSenderInput {
  name?: string;
  email?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUsername?: string;
  smtpPassword?: string;
  useTls?: boolean;
  minDelayMs?: number;
  hourlyLimit?: number;
}

export interface SenderResponse {
  id: string;
  name: string;
  email: string;
  status: SenderStatus;
  deliveryProvider: SenderProvider;
  smtpHost: string;
  smtpPort: number;
  smtpUsername: string;
  useTls: boolean;
  minDelayMs: number;
  hourlyLimit: number;
  createdAt: Date;
  updatedAt: Date;
}

type SenderRecord = Prisma.SenderGetPayload<object>;

function toSenderResponse(sender: SenderRecord): SenderResponse {
  return {
    id: sender.id,
    name: sender.name,
    email: sender.email,
    status: sender.status,
    deliveryProvider:
      sender.deliveryProvider ??
      (env.EMAIL_DELIVERY_PROVIDER === "resend"
        ? SenderProvider.RESEND
        : SenderProvider.SMTP),
    smtpHost: sender.smtpHost,
    smtpPort: sender.smtpPort,
    smtpUsername: sender.smtpUsername,
    useTls: sender.useTls,
    minDelayMs: sender.minDelayMs,
    hourlyLimit: sender.hourlyLimit,
    createdAt: sender.createdAt,
    updatedAt: sender.updatedAt,
  };
}

function handlePrismaError(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    throw new AppError(
      "A sender with this email address already exists",
      409,
    );
  }

  throw error;
}

function buildSmtpConfig(
  input: CreateSenderInput,
): SmtpConfig {
  if (!input.smtpHost || !input.smtpPort || !input.smtpUsername || !input.smtpPassword) {
    throw new AppError("SMTP host, port, username, and password are required", 400);
  }

  return {
    host: input.smtpHost,
    port: input.smtpPort,
    username: input.smtpUsername,
    password: input.smtpPassword,
    useTls: input.useTls,
  };
}

export async function createSender(
  userId: string,
  input: CreateSenderInput,
): Promise<SenderResponse> {
  const email = input.email.trim().toLowerCase();

  const existingSender = await prisma.sender.findUnique({
    where: {
      userId_email: {
        userId,
        email,
      },
    },
  });

  if (existingSender) {
    throw new AppError(
      "A sender with this email address already exists",
      409,
    );
  }

  if (env.EMAIL_DELIVERY_PROVIDER === "smtp") {
    const verification = await verifySmtpConnection(
      buildSmtpConfig(input),
    );

    if (!verification.success) {
      throw new AppError(verification.message, 400);
    }
  }

  try {
    const sender = await prisma.sender.create({
      data: {
        userId,
        name: input.name.trim(),
        email,
        deliveryProvider:
          env.EMAIL_DELIVERY_PROVIDER === "resend"
            ? SenderProvider.RESEND
            : SenderProvider.SMTP,
        // Resend is used on hosted deployments, so these compatibility
        // columns are populated without collecting unused SMTP credentials.
        smtpHost: input.smtpHost?.trim() ?? "resend.invalid",
        smtpPort: input.smtpPort ?? 465,
        smtpUsername: input.smtpUsername?.trim() ?? email,
        encryptedSmtpPassword: encryptSecret(input.smtpPassword ?? "resend-managed"),
        googleAccountId: null,
        encryptedGoogleRefreshToken: null,
        useTls: input.useTls,
        minDelayMs: input.minDelayMs ?? 1000,
        hourlyLimit: input.hourlyLimit ?? 100,
        status: SenderStatus.ACTIVE,
      },
    });

    return toSenderResponse(sender);
  } catch (error) {
    handlePrismaError(error);
  }
}

export async function listSenders(
  userId: string,
): Promise<SenderResponse[]> {
  const senders = await prisma.sender.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });

  return senders.map(toSenderResponse);
}

export async function getSender(
  userId: string,
  senderId: string,
): Promise<SenderResponse> {
  const sender = await prisma.sender.findFirst({
    where: {
      id: senderId,
      userId,
    },
  });

  if (!sender) {
    throw new AppError("Sender not found", 404);
  }

  return toSenderResponse(sender);
}

export async function updateSender(
  userId: string,
  senderId: string,
  input: UpdateSenderInput,
): Promise<SenderResponse> {
  const existingSender = await prisma.sender.findFirst({
    where: {
      id: senderId,
      userId,
    },
  });

  if (!existingSender) {
    throw new AppError("Sender not found", 404);
  }

  const nextPassword =
    input.smtpPassword ??
    decryptSecret(existingSender.encryptedSmtpPassword);

  const nextSmtpConfig: SmtpConfig = {
    host: input.smtpHost ?? existingSender.smtpHost,
    port: input.smtpPort ?? existingSender.smtpPort,
    username: input.smtpUsername ?? existingSender.smtpUsername,
    password: nextPassword,
    useTls: input.useTls ?? existingSender.useTls,
  };

  const smtpSettingsChanged =
    input.smtpHost !== undefined ||
    input.smtpPort !== undefined ||
    input.smtpUsername !== undefined ||
    input.smtpPassword !== undefined ||
    input.useTls !== undefined;

  if (
    smtpSettingsChanged &&
    env.EMAIL_DELIVERY_PROVIDER === "smtp"
  ) {
    const verification = await verifySmtpConnection(nextSmtpConfig);

    if (!verification.success) {
      throw new AppError(verification.message, 400);
    }
  }

  const nextEmail =
    input.email?.trim().toLowerCase() ?? existingSender.email;

  try {
    const updatedSender = await prisma.sender.update({
      where: { id: existingSender.id },
      data: {
        ...(input.name !== undefined && {
          name: input.name.trim(),
        }),
        email: nextEmail,
        ...(input.smtpHost !== undefined && {
          smtpHost: input.smtpHost.trim(),
        }),
        ...(input.smtpPort !== undefined && {
          smtpPort: input.smtpPort,
        }),
        ...(input.smtpUsername !== undefined && {
          smtpUsername: input.smtpUsername.trim(),
        }),
        ...(input.smtpPassword !== undefined && {
          encryptedSmtpPassword: encryptSecret(input.smtpPassword),
        }),
        ...(input.useTls !== undefined && {
          useTls: input.useTls,
        }),
        ...(input.minDelayMs !== undefined && {
          minDelayMs: input.minDelayMs,
        }),
        ...(input.hourlyLimit !== undefined && {
          hourlyLimit: input.hourlyLimit,
        }),
        ...(smtpSettingsChanged && {
          status: SenderStatus.ACTIVE,
        }),
      },
    });

    return toSenderResponse(updatedSender);
  } catch (error) {
    handlePrismaError(error);
  }
}

export async function disconnectSender(
  userId: string,
  senderId: string,
): Promise<SenderResponse> {
  const existingSender = await prisma.sender.findFirst({
    where: {
      id: senderId,
      userId,
    },
  });

  if (!existingSender) {
    throw new AppError("Sender not found", 404);
  }

  const updatedSender = await prisma.sender.update({
    where: { id: existingSender.id },
    data: {
      status: SenderStatus.DISCONNECTED,
      ...(existingSender.deliveryProvider === SenderProvider.GMAIL && {
        encryptedGoogleRefreshToken: null,
      }),
    },
  });

  if (
    existingSender.deliveryProvider === SenderProvider.GMAIL &&
    existingSender.encryptedGoogleRefreshToken
  ) {
    await revokeGmailAccess(
      existingSender.id,
      decryptSecret(existingSender.encryptedGoogleRefreshToken),
    );
  }

  return toSenderResponse(updatedSender);
}
