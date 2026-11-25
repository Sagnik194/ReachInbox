
import { randomUUID } from "node:crypto";
import { Queue, Worker } from "bullmq";

import { redisConnection } from "../config/redis.js";
import { env } from "../config/env.js";

async function main(): Promise<void> {
  const queueName = `reachinbox-concurrency-test-${randomUUID()}`;
  const queue = new Queue(queueName, {
    connection: redisConnection,
  });

  let activeJobs = 0;
  let maximumActiveJobs = 0;
  let completedJobs = 0;

  const expectedJobs = 10;
  const testConcurrency = Math.min(env.WORKER_CONCURRENCY, 3);

  const worker = new Worker(
    queueName,
    async (job) => {
      activeJobs++;
      maximumActiveJobs = Math.max(maximumActiveJobs, activeJobs);

      try {
        await new Promise((resolve) => setTimeout(resolve, 500));
        return { processed: job.id };
      } finally {
        activeJobs--;
      }
    },
    {
      connection: redisConnection,
      concurrency: testConcurrency,
    },
  );

  try {
    console.log("Testing BullMQ worker concurrency...");
    console.log("Configured test concurrency:", testConcurrency);

    await worker.waitUntilReady();

    await queue.addBulk(
      Array.from({ length: expectedJobs }, (_, index) => ({
        name: "concurrency-test",
        data: { index },
      })),
    );

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("Worker concurrency test timed out"));
      }, 15000);

      worker.on("completed", () => {
        completedJobs++;

        if (completedJobs === expectedJobs) {
          clearTimeout(timeout);
          resolve();
        }
      });

      worker.on("failed", (_job, error) => {
        clearTimeout(timeout);
        reject(error);
      });
    });

    console.log("Completed jobs:", completedJobs);
    console.log("Maximum simultaneous jobs:", maximumActiveJobs);

    if (completedJobs !== expectedJobs) {
      throw new Error("Not all jobs completed");
    }

    if (maximumActiveJobs > testConcurrency) {
      throw new Error("Worker exceeded configured concurrency");
    }

    if (maximumActiveJobs < 2 && expectedJobs > 1) {
      throw new Error("Worker did not demonstrate parallel processing");
    }

    console.log("\nWorker concurrency test passed.");
  } finally {
    await worker.close();
    await queue.obliterate({ force: true });
    await queue.close();
    await redisConnection.quit();
  }
}

main().catch((error: unknown) => {
  console.error("Worker concurrency test failed:", error);
  process.exitCode = 1;
});
