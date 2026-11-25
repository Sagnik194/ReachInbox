import { EmailStatus, Prisma } from "@prisma/client";

import { prisma } from "../config/database.js";

export interface EmailListInput {
  userId: string;
  page: number;
  limit: number;
}

export interface EmailListItem {
  id: string;
  recipientEmail: string;
  subject: string;
  status: EmailStatus;
  scheduledAt: Date;
  sentAt: Date | null;
  attemptCount: number;
  lastError: string | null;
  campaign: {
    id: string;
    name: string;
  };
  sender: {
    id: string;
    name: string;
    email: string;
  };
}

export interface EmailListResult {
  emails: EmailListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

async function listEmails(
  input: EmailListInput,
  statuses: EmailStatus[],
  sortField: "scheduledAt" | "sentAt",
): Promise<EmailListResult> {
  const { userId, page, limit } = input;
  const skip = (page - 1) * limit;

  const where: Prisma.ScheduledEmailWhereInput = {
    status: {
      in: statuses,
    },
    campaign: {
      userId,
    },
  };

  const [emails, total] = await prisma.$transaction([
    prisma.scheduledEmail.findMany({
      where,
      skip,
      take: limit,
      orderBy:
        sortField === "sentAt"
          ? [
              { sentAt: "desc" },
              { scheduledAt: "desc" },
            ]
          : {
              scheduledAt: "asc",
            },
      select: {
        id: true,
        recipientEmail: true,
        subject: true,
        status: true,
        scheduledAt: true,
        sentAt: true,
        attemptCount: true,
        lastError: true,
        campaign: {
          select: {
            id: true,
            name: true,
            sender: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
    }),
    prisma.scheduledEmail.count({ where }),
  ]);

  return {
    emails: emails.map((email) => ({
      id: email.id,
      recipientEmail: email.recipientEmail,
      subject: email.subject,
      status: email.status,
      scheduledAt: email.scheduledAt,
      sentAt: email.sentAt,
      attemptCount: email.attemptCount,
      lastError: email.lastError,
      campaign: {
        id: email.campaign.id,
        name: email.campaign.name,
      },
      sender: {
        id: email.campaign.sender.id,
        name: email.campaign.sender.name,
        email: email.campaign.sender.email,
      },
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function listScheduledEmails(
  input: EmailListInput,
): Promise<EmailListResult> {
  return listEmails(
    input,
    [
      EmailStatus.SCHEDULED,
      EmailStatus.QUEUED,
      EmailStatus.PROCESSING,
      EmailStatus.RETRYING,
    ],
    "scheduledAt",
  );
}

export async function listSentEmails(
  input: EmailListInput,
): Promise<EmailListResult> {
  return listEmails(
    input,
    [
      EmailStatus.SENT,
      EmailStatus.FAILED,
    ],
    "sentAt",
  );
}