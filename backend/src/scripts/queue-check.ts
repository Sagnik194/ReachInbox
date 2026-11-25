
import { randomUUID } from "node:crypto";

import { emailQueue } from "../queues/email.queue.js";
import { redisConnection } from "../config/redis.js";

async function main(): Promise<void> {
  const testId = `queue-test-${randomUUID()}`;

  console.log("Testing BullMQ email queue...");

  try {
    await redisConnection.ping();
    console.log("PASS: Redis connection established");

    const jobData = {
      campaignId: "test-campaign",
      scheduledEmailId: testId,
    };

    // Add a job scheduled for 60 seconds in the future.
    const firstJob = await emailQueue.add(
      "deliver-email",
      jobData,
      {
        jobId: testId,
        delay: 60_000,
      },
    );

    console.log("PASS: Delayed job added");

    if (firstJob.id !== testId) {
      throw new Error("Unexpected BullMQ job ID");
    }

    console.log("PASS: Correct unique job ID");

    // Attempt to add the same job again.
    const duplicateJob = await emailQueue.add(
      "deliver-email",
      jobData,
      {
        jobId: testId,
        delay: 60_000,
      },
    );

    if (duplicateJob.id !== firstJob.id) {
      throw new Error("Duplicate job ID mismatch");
    }

    const waitingCount = await emailQueue.getWaitingCount();
    const delayedCount = await emailQueue.getDelayedCount();

    console.log("PASS: Duplicate job ID was reused");
    console.log("Waiting jobs:", waitingCount);
    console.log("Delayed jobs:", delayedCount);

    const storedJob = await emailQueue.getJob(testId);

    if (!storedJob) {
      throw new Error("Job could not be retrieved from Redis");
    }

    console.log("PASS: Job retrieved from Redis");

    const state = await storedJob.getState();

    if (state !== "delayed") {
      throw new Error(`Expected delayed state, received: ${state}`);
    }

    console.log("PASS: Job is in delayed state");

    console.log("\nAll BullMQ queue checks passed.");
  } finally {
    // Remove only this test job.
    const testJob = await emailQueue.getJob(testId);

    if (testJob) {
      const state = await testJob.getState();

      if (state !== "active") {
        await testJob.remove();
      }
    }

    await emailQueue.close();
    await redisConnection.quit();
  }
}

main().catch((error: unknown) => {
  console.error("Queue test failed:", error);
  process.exitCode = 1;
});
