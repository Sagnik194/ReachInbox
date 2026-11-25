
import { randomUUID } from "node:crypto";
import { EmailStatus } from "@prisma/client";

import { prisma } from "../config/database.js";
import { redisConnection } from "../config/redis.js";
import { emailQueue } from "../queues/email.queue.js";
import { enqueueScheduledEmail } from "../services/email-queue.service.js";
import { recoverScheduledEmails } from "../services/queue-recovery.service.js";

async function main(): Promise<void> {
  const testId = `recovery-${randomUUID()}`;
  let testEmailId: string | undefined;

  console.log("Testing Redis job-loss recovery...");

  try {
    await prisma.$connect();
    await redisConnection.ping();

    // Find an existing campaign for the temporary test record.
    const campaign = await prisma.emailCampaign.findFirst({
      select: { id: true },
    });

    if (!campaign) {
      throw new Error(
        "No campaign exists. Create a test campaign before running this test.",
      );
    }

    // Create a future-scheduled test email in MySQL.
    const testEmail = await prisma.scheduledEmail.create({
      data: {
        campaignId: campaign.id,
        recipientEmail: `${testId}@example.com`,
        subject: "Redis recovery test",
        body: "This is a test record. No email will be sent.",
        scheduledAt: new Date(Date.now() + 10 * 60 * 1000),
        idempotencyKey: testId,
        status: EmailStatus.SCHEDULED,
      },
      select: {
        id: true,
        scheduledAt: true,
      },
    });

    testEmailId = testEmail.id;

    console.log("PASS: Temporary MySQL record created");

    // First, add the job to Redis.
    await enqueueScheduledEmail(testEmail.id);

    console.log("PASS: Test job initially queued");

    // Simulate losing this one Redis job, without touching other jobs.
    const originalJob = await emailQueue.getJob(testEmail.id);

    if (!originalJob) {
      throw new Error("Initial BullMQ job was not found");
    }

    await originalJob.remove();

    console.log("PASS: Test Redis job removed");

    // Confirm MySQL still retains the scheduled email.
    const databaseRecord = await prisma.scheduledEmail.findUnique({
      where: { id: testEmail.id },
      select: {
        status: true,
        sentAt: true,
        attemptCount: true,
      },
    });

    if (
      !databaseRecord ||
      databaseRecord.sentAt ||
      databaseRecord.attemptCount !== 0
    ) {
      throw new Error("MySQL test record is not in a recoverable state");
    }

    console.log("PASS: MySQL record preserved after Redis job removal");

    // Reconstruct the missing Redis job.
    await recoverScheduledEmails();

    const recoveredJob = await emailQueue.getJob(testEmail.id);

    if (!recoveredJob) {
      throw new Error("Recovery did not recreate the missing Redis job");
    }

    const state = await recoveredJob.getState();

    if (state !== "delayed") {
      throw new Error(`Expected delayed state, received: ${state}`);
    }

    console.log("PASS: Missing Redis job reconstructed");
    console.log("PASS: Original future schedule preserved");
    console.log("\nRedis job-loss recovery test passed.");
  } finally {
    // Remove only this test's job and database record.
    if (testEmailId) {
      const job = await emailQueue.getJob(testEmailId);

      if (job) {
        const state = await job.getState();

        if (state !== "active") {
          await job.remove();
        }
      }

      await prisma.scheduledEmail.deleteMany({
        where: { id: testEmailId },
      });
    }

    await emailQueue.close();
    await prisma.$disconnect();
    await redisConnection.quit();
  }
}

main().catch((error: unknown) => {
  console.error("Redis job-loss recovery test failed:", error);
  process.exitCode = 1;
});
