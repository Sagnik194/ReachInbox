
import { EmailStatus } from "@prisma/client";

import { prisma } from "../config/database.js";
import { redisConnection } from "../config/redis.js";
import { emailQueue } from "../queues/email.queue.js";
import { enqueueScheduledEmail } from "../services/email-queue.service.js";

async function main(): Promise<void> {
  const campaign = await prisma.emailCampaign.findFirst({
    select: { id: true },
  });

  if (!campaign) {
    throw new Error("No campaign exists for this test.");
  }

  const idempotencyKey = `phase10-${Date.now()}`;

  const email = await prisma.scheduledEmail.create({
    data: {
      campaignId: campaign.id,
      recipientEmail: `${idempotencyKey}@example.com`,
      subject: "Phase 10 idempotency test",
      body: "Test only. No email will be sent.",
      scheduledAt: new Date(Date.now() + 60 * 60 * 1000),
      status: EmailStatus.SCHEDULED,
      idempotencyKey,
    },
  });

  try {
    console.log("Test email created:", email.id);

    // First enqueue.
    const firstJobId = await enqueueScheduledEmail(email.id);

    // Repeated enqueue.
    const secondJobId = await enqueueScheduledEmail(email.id);

    // Concurrent enqueue requests.
    const concurrentResults = await Promise.allSettled([
      enqueueScheduledEmail(email.id),
      enqueueScheduledEmail(email.id),
      enqueueScheduledEmail(email.id),
    ]);

    const job = await emailQueue.getJob(email.id);
    const state = job ? await job.getState() : "missing";

    const databaseRecord =
      await prisma.scheduledEmail.findUniqueOrThrow({
        where: { id: email.id },
      });

    const queueJobs = await emailQueue.getJobs(
      ["delayed", "waiting", "active", "completed", "failed"],
      0,
      -1,
    );

    const matchingJobs = queueJobs.filter(
      (item) => item.data.scheduledEmailId === email.id,
    );

    console.log("\nEnqueue results:");
    console.log({
      firstJobId,
      secondJobId,
      concurrentResults: concurrentResults.map((result) =>
        result.status === "fulfilled"
          ? { status: result.status, jobId: result.value }
          : {
              status: result.status,
              reason: String(result.reason),
            },
      ),
    });

    console.log("\nQueue result:");
    console.log({
      matchingJobCount: matchingJobs.length,
      jobState: state,
    });

    console.log("\nDatabase result:");
    console.log({
      status: databaseRecord.status,
      queueJobId: databaseRecord.queueJobId,
      attemptCount: databaseRecord.attemptCount,
    });

    if (
      firstJobId !== secondJobId ||
      matchingJobs.length !== 1 ||
      databaseRecord.status !== EmailStatus.QUEUED ||
      databaseRecord.attemptCount !== 0
    ) {
      throw new Error("Idempotency test failed.");
    }

    console.log("\nPASS: Duplicate enqueue test succeeded.");
  } finally {
    await emailQueue.remove(email.id);

    await prisma.scheduledEmail.delete({
      where: { id: email.id },
    });

    console.log("Test record and queue job cleaned up.");
  }
}

main()
  .catch((error: unknown) => {
    console.error("Idempotency test failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await emailQueue.close();
    await prisma.$disconnect();
    await redisConnection.quit();
  });
