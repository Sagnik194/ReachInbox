
import { EmailStatus } from "@prisma/client";

import { prisma } from "../config/database.js";
import { enqueueScheduledEmail } from "./email-queue.service.js";
import { withDistributedLock } from "./distributed-lock.service.js";
import { logger } from "../utils/logger.js";

const RECOVERY_LOCK_NAME = "reachinbox-queue-recovery";
const RECOVERY_LOCK_TTL_MS = 5 * 60 * 1000;
const RECOVERY_BATCH_SIZE = 100;

// A PROCESSING record older than this is treated as ambiguous.
// It is never automatically resent.
const PROCESSING_LEASE_TIMEOUT_MS = 5 * 60 * 1000;

export async function recoverScheduledEmails(): Promise<number> {
  const result = await withDistributedLock(
    {
      name: RECOVERY_LOCK_NAME,
      ttlMs: RECOVERY_LOCK_TTL_MS,
    },
    async (assertLockOwned): Promise<number> => {
      let recoveredCount = 0;
      let failedCount = 0;
      let unknownCount = 0;

      let cursor: { id: string; scheduledAt: Date } | undefined;

      logger.info("Starting scheduled email recovery");

      // Pass 1: Recover emails that have not started processing.
      while (true) {
        assertLockOwned();

        const emails = await prisma.scheduledEmail.findMany({
          where: {
            status: {
              in: [
                EmailStatus.SCHEDULED,
                EmailStatus.QUEUED,
              ],
            },
            sentAt: null,
            ...(cursor
              ? {
                  OR: [
                    {
                      scheduledAt: {
                        gt: cursor.scheduledAt,
                      },
                    },
                    {
                      scheduledAt: cursor.scheduledAt,
                      id: {
                        gt: cursor.id,
                      },
                    },
                  ],
                }
              : {}),
          },
          select: {
            id: true,
            scheduledAt: true,
          },
          orderBy: [
            { scheduledAt: "asc" },
            { id: "asc" },
          ],
          take: RECOVERY_BATCH_SIZE,
        });

        if (emails.length === 0) {
          break;
        }

        for (const email of emails) {
          assertLockOwned();

          try {
            await enqueueScheduledEmail(email.id);
            recoveredCount++;
          } catch (error) {
            failedCount++;

            logger.error(
              {
                emailId: email.id,
                err: error,
              },
              "Scheduled email recovery failed",
            );
          }
        }

        const lastEmail = emails[emails.length - 1];

        if (!lastEmail) {
          break;
        }

        cursor = {
          id: lastEmail.id,
          scheduledAt: lastEmail.scheduledAt,
        };
      }

      // Pass 2: Find processing leases that have expired.
      const leaseCutoff = new Date(
        Date.now() - PROCESSING_LEASE_TIMEOUT_MS,
      );

      let processingCursor:
        | { id: string; processingStartedAt: Date }
        | undefined;

      while (true) {
        assertLockOwned();

        const staleEmails = await prisma.scheduledEmail.findMany({
          where: {
            status: EmailStatus.PROCESSING,
            sentAt: null,
            processingToken: {
              not: null,
            },
            processingStartedAt: {
              lt: leaseCutoff,
            },
            ...(processingCursor
              ? {
                  OR: [
                    {
                      processingStartedAt: {
                        gt: processingCursor.processingStartedAt,
                      },
                    },
                    {
                      processingStartedAt:
                        processingCursor.processingStartedAt,
                      id: {
                        gt: processingCursor.id,
                      },
                    },
                  ],
                }
              : {}),
          },
          select: {
            id: true,
            processingToken: true,
            processingStartedAt: true,
          },
          orderBy: [
            { processingStartedAt: "asc" },
            { id: "asc" },
          ],
          take: RECOVERY_BATCH_SIZE,
        });

        if (staleEmails.length === 0) {
          break;
        }

        for (const email of staleEmails) {
          assertLockOwned();

          if (!email.processingToken || !email.processingStartedAt) {
            continue;
          }

          try {
            // Compare the token and timestamp so we cannot modify
            // a record whose processing ownership has changed.
            const update = await prisma.scheduledEmail.updateMany({
              where: {
                id: email.id,
                status: EmailStatus.PROCESSING,
                sentAt: null,
                processingToken: email.processingToken,
                processingStartedAt: email.processingStartedAt,
              },
              data: {
                status: EmailStatus.DELIVERY_UNKNOWN,
                lastError:
                  "Processing lease expired. SMTP delivery outcome is unknown; automatic resend prevented.",
                processingToken: null,
                processingStartedAt: null,
              },
            });

            if (update.count === 1) {
              unknownCount++;

              logger.warn(
                {
                  emailId: email.id,
                  processingStartedAt: email.processingStartedAt,
                },
                "Expired processing lease marked DELIVERY_UNKNOWN; email was not requeued",
              );
            }
          } catch (error) {
            failedCount++;

            logger.error(
              {
                emailId: email.id,
                err: error,
              },
              "Expired processing lease recovery failed",
            );
          }
        }

        const lastEmail = staleEmails[staleEmails.length - 1];

        if (!lastEmail?.processingStartedAt) {
          break;
        }

        processingCursor = {
          id: lastEmail.id,
          processingStartedAt: lastEmail.processingStartedAt,
        };
      }

      assertLockOwned();

      logger.info(
        {
          recoveredCount,
          unknownCount,
          failedCount,
          leaseTimeoutMs: PROCESSING_LEASE_TIMEOUT_MS,
        },
        "Scheduled email recovery completed",
      );

      return recoveredCount;
    },
  );

  return result ?? 0;
}
