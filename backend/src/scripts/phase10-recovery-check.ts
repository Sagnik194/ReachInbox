
import { randomUUID } from "node:crypto";
import { EmailStatus } from "@prisma/client";

import { prisma } from "../config/database.js";
import { redisConnection } from "../config/redis.js";
import { recoverScheduledEmails } from "../services/queue-recovery.service.js";

async function main(): Promise<void> {
  const campaign = await prisma.emailCampaign.findFirst({
    select: { id: true },
  });

  if (!campaign) {
    throw new Error("No campaign exists for the recovery test.");
  }

  const testPrefix = `phase10-${randomUUID()}`;

  const expiredEmail = await prisma.scheduledEmail.create({
    data: {
      campaignId: campaign.id,
      recipientEmail: `${testPrefix}-expired@example.com`,
      subject: "Phase 10 expired lease test",
      body: "Test only. No email will be sent.",
      scheduledAt: new Date(),
      status: EmailStatus.PROCESSING,
      idempotencyKey: `${testPrefix}-expired`,
      processingToken: randomUUID(),
      processingStartedAt: new Date(Date.now() - 10 * 60 * 1000),
    },
  });

  const activeEmail = await prisma.scheduledEmail.create({
    data: {
      campaignId: campaign.id,
      recipientEmail: `${testPrefix}-active@example.com`,
      subject: "Phase 10 active lease test",
      body: "Test only. No email will be sent.",
      scheduledAt: new Date(),
      status: EmailStatus.PROCESSING,
      idempotencyKey: `${testPrefix}-active`,
      processingToken: randomUUID(),
      processingStartedAt: new Date(),
    },
  });

  try {
    console.log("Created isolated test records.");

    await recoverScheduledEmails();

    const [expiredResult, activeResult] = await Promise.all([
      prisma.scheduledEmail.findUniqueOrThrow({
        where: { id: expiredEmail.id },
      }),
      prisma.scheduledEmail.findUniqueOrThrow({
        where: { id: activeEmail.id },
      }),
    ]);

    console.log("\nExpired lease result:");
    console.log({
      status: expiredResult.status,
      processingToken: expiredResult.processingToken,
      processingStartedAt: expiredResult.processingStartedAt,
    });

    console.log("\nActive lease result:");
    console.log({
      status: activeResult.status,
      processingTokenPresent: Boolean(activeResult.processingToken),
      processingStartedAt: activeResult.processingStartedAt,
    });

    if (
      expiredResult.status !== EmailStatus.DELIVERY_UNKNOWN ||
      expiredResult.processingToken !== null
    ) {
      throw new Error("FAILED: Expired lease was not safely classified.");
    }

    if (
      activeResult.status !== EmailStatus.PROCESSING ||
      !activeResult.processingToken
    ) {
      throw new Error("FAILED: Active lease was incorrectly modified.");
    }

    console.log("\nPASS: Both processing lease checks succeeded.");
  } finally {
    await prisma.scheduledEmail.deleteMany({
      where: {
        id: {
          in: [expiredEmail.id, activeEmail.id],
        },
      },
    });

    console.log("Test records cleaned up.");
  }
}

main()
  .catch((error: unknown) => {
    console.error("Recovery test failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await redisConnection.quit();
  });
