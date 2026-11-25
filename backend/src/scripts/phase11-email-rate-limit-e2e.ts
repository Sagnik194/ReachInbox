
import { randomUUID } from "node:crypto";
import { Queue, Worker } from "bullmq";

import { prisma } from "../config/database.js";
import { redisConnection } from "../config/redis.js";
import type { EmailDeliveryJobData } from "../queues/email.queue.js";
import { processEmailDelivery } from "../services/email-delivery.service.js";

const TEST_TIMEOUT_MS = 90_000;
const POLL_INTERVAL_MS = 250;

async function waitFor(
  description: string,
  condition: () => Promise<boolean>,
): Promise<void> {
  const deadline = Date.now() + TEST_TIMEOUT_MS;

  while (Date.now() < deadline) {
    if (await condition()) {
      console.log(`PASS: ${description}`);
      return;
    }

    await new Promise((resolve) =>
      setTimeout(resolve, POLL_INTERVAL_MS),
    );
  }

  throw new Error(`Timed out waiting for: ${description}`);
}

async function main(): Promise<void> {
  const testId = randomUUID();
  const queueName = `reachinbox-phase11-e2e-${testId}`;

  let queue: Queue<EmailDeliveryJobData> | undefined;
  let worker: Worker<EmailDeliveryJobData> | undefined;

  let temporarySenderId: string | undefined;
  let campaignId: string | undefined;
  let emailIds: string[] = [];

  try {
    console.log("\nPhase 11: Isolated rate-limit E2E test\n");

    // 1. Find an existing active Ethereal sender.
    const originalSender = await prisma.sender.findFirst({
      where: {
        status: "ACTIVE",
        smtpHost: "smtp.ethereal.email",
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    if (!originalSender) {
      throw new Error("No active Ethereal sender found.");
    }

    console.log("SMTP source sender:", originalSender.email);

    // 2. Create a temporary sender with an independent Redis identity.
    const temporarySender = await prisma.sender.create({
      data: {
        userId: originalSender.userId,
        name: `Phase 11 Test ${testId.slice(0, 8)}`,
        email: `reachinbox-phase11-${testId}@example.com`,
        status: "ACTIVE",
        smtpHost: originalSender.smtpHost,
        smtpPort: originalSender.smtpPort,
        smtpUsername: originalSender.smtpUsername,
        encryptedSmtpPassword:
          originalSender.encryptedSmtpPassword,
        useTls: originalSender.useTls,
        minDelayMs: 0,
        hourlyLimit: 1,
      },
    });

    temporarySenderId = temporarySender.id;

    console.log("Temporary sender created:", temporarySender.id);
    console.log("Temporary hourly limit:", temporarySender.hourlyLimit);

    // 3. Create a campaign containing exactly two test emails.
    const scheduledAt = new Date(Date.now() - 1000);

    const campaign = await prisma.emailCampaign.create({
      data: {
        userId: temporarySender.userId,
        senderId: temporarySender.id,
        name: `Phase 11 Isolated E2E ${testId}`,
        subject: "ReachInbox Phase 11 Rate Limit Test",
        body: "Isolated Ethereal SMTP rate-limit integration test.",
        status: "SCHEDULED",
        scheduledAt,
        recipients: {
          create: [
            {
              recipientEmail: "reachinbox-rate-test-1@example.com",
              subject: "ReachInbox Rate Limit Test 1",
              body: "First controlled test email.",
              scheduledAt,
              idempotencyKey: `phase11-${testId}-1`,
            },
            {
              recipientEmail: "reachinbox-rate-test-2@example.com",
              subject: "ReachInbox Rate Limit Test 2",
              body: "Second controlled test email.",
              scheduledAt,
              idempotencyKey: `phase11-${testId}-2`,
            },
          ],
        },
      },
      include: {
        recipients: true,
      },
    });

    campaignId = campaign.id;

    const [firstEmail, secondEmail] = campaign.recipients;

    if (!firstEmail || !secondEmail) {
      throw new Error("Expected exactly two campaign recipients.");
    }

    emailIds = [firstEmail.id, secondEmail.id];

    console.log("Campaign:", campaign.id);
    console.log("First email:", firstEmail.id);
    console.log("Second email:", secondEmail.id);

    // 4. Create a dedicated queue and worker.
    queue = new Queue<EmailDeliveryJobData>(queueName, {
      connection: redisConnection,
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: "exponential",
          delay: 5000,
        },
        removeOnComplete: false,
        removeOnFail: false,
      },
    });

    worker = new Worker<EmailDeliveryJobData>(
      queueName,
      processEmailDelivery,
      {
        connection: redisConnection,
        concurrency: 1,
      },
    );

    await worker.waitUntilReady();

    console.log("Isolated worker ready.");

    // 5. Add both emails to the isolated queue.
    await queue.add(
      "email-delivery",
      {
        campaignId: campaign.id,
        scheduledEmailId: firstEmail.id,
      },
      {
        jobId: firstEmail.id,
      },
    );

    await queue.add(
      "email-delivery",
      {
        campaignId: campaign.id,
        scheduledEmailId: secondEmail.id,
      },
      {
        jobId: secondEmail.id,
      },
    );

    console.log("Two jobs added.");

    // 6. Verify that the first email is sent.
    await waitFor(
      "First email is SENT in MySQL",
      async () => {
        const current = await prisma.scheduledEmail.findUnique({
          where: { id: firstEmail.id },
        });

        return current?.status === "SENT";
      },
    );

    // 7. Verify that the second email is delayed.
    await waitFor(
      "Second job enters BullMQ delayed state",
      async () => {
        const job = await queue!.getJob(secondEmail.id);

        if (!job) return false;

        return (await job.getState()) === "delayed";
      },
    );

    const delayedEmail = await prisma.scheduledEmail.findUnique({
      where: { id: secondEmail.id },
    });

    if (!delayedEmail) {
      throw new Error("Second email was not found in MySQL.");
    }

    console.log("\nSecond email while rate-limited:");
    console.log("Status:", delayedEmail.status);
    console.log("Attempt count:", delayedEmail.attemptCount);

    if (delayedEmail.status !== "QUEUED") {
      throw new Error(
        `Expected QUEUED, received ${delayedEmail.status}`,
      );
    }

    if (delayedEmail.attemptCount !== 0) {
      throw new Error(
        `Expected attemptCount 0, received ${delayedEmail.attemptCount}`,
      );
    }

    console.log("PASS: Second email remains QUEUED.");
    console.log("PASS: Delaying did not increment attemptCount.");

    // 8. Release only the temporary sender's test reservation.
    const hourlyKey =
      `reachinbox:rate-limit:${temporarySender.id}:hourly`;

    const delayKey =
      `reachinbox:rate-limit:${temporarySender.id}:last-send`;

    await redisConnection.del(hourlyKey, delayKey);

    console.log("Temporary sender's rate-limit state released.");

    // 9. Promote the delayed job for controlled retry.
    const secondJob = await queue.getJob(secondEmail.id);

    if (!secondJob) {
      throw new Error("Second BullMQ job could not be retrieved.");
    }

    await secondJob.promote();

    console.log("Second job promoted.");

    // 10. Verify that the second email is eventually sent.
    await waitFor(
      "Second email is SENT in MySQL",
      async () => {
        const current = await prisma.scheduledEmail.findUnique({
          where: { id: secondEmail.id },
        });

        return current?.status === "SENT";
      },
    );

    const finalFirst = await prisma.scheduledEmail.findUnique({
      where: { id: firstEmail.id },
    });

    const finalSecond = await prisma.scheduledEmail.findUnique({
      where: { id: secondEmail.id },
    });

    console.log("\nFinal results:");

    console.log({
      firstEmail: {
        status: finalFirst?.status,
        attemptCount: finalFirst?.attemptCount,
      },
      secondEmail: {
        status: finalSecond?.status,
        attemptCount: finalSecond?.attemptCount,
      },
    });

    if (
      finalFirst?.status !== "SENT" ||
      finalSecond?.status !== "SENT"
    ) {
      throw new Error("Both emails were not successfully sent.");
    }

    console.log("\nALL PHASE 11 E2E CHECKS PASSED.");
  } finally {
    // Stop the isolated worker before removing its queue.
    if (worker) {
      await worker.close();
    }

    if (queue) {
      await queue.obliterate({ force: true });
      await queue.close();
    }

    // Remove only this test's Redis rate-limit keys.
    if (temporarySenderId) {
      await redisConnection.del(
        `reachinbox:rate-limit:${temporarySenderId}:hourly`,
        `reachinbox:rate-limit:${temporarySenderId}:last-send`,
      );
    }

    // Clean up test database records.
    if (emailIds.length > 0) {
      await prisma.deliveryAttempt.deleteMany({
        where: {
          scheduledEmailId: {
            in: emailIds,
          },
        },
      });

      await prisma.scheduledEmail.deleteMany({
        where: {
          id: {
            in: emailIds,
          },
        },
      });
    }

    if (campaignId) {
      await prisma.emailCampaign.deleteMany({
        where: {
          id: campaignId,
        },
      });
    }

    if (temporarySenderId) {
      await prisma.sender.deleteMany({
        where: {
          id: temporarySenderId,
        },
      });
    }

    console.log("\nTemporary test resources cleaned up.");

    await prisma.$disconnect();
    await redisConnection.quit();
  }
}

main().catch((error: unknown) => {
  console.error("\nPhase 11 E2E test failed:", error);
  process.exitCode = 1;
});
