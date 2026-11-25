
import { randomUUID } from "node:crypto";
import {
  DelayedError,
  Queue,
  Worker,
} from "bullmq";

import { redisConnection } from "../config/redis.js";

interface TestJobData {
  testId: string;
}

async function runCheck(): Promise<void> {
  const testId = randomUUID();
  const queueName = `reachinbox-phase11-delay-${testId}`;
  const jobId = `delay-test-${testId}`;

  const queue = new Queue<TestJobData>(queueName, {
    connection: redisConnection,
    defaultJobOptions: {
      removeOnComplete: false,
      removeOnFail: false,
    },
  });

  let processorRuns = 0;
  let resolveDelayed!: (timestamp: number) => void;

  const delayedPromise = new Promise<number>((resolve) => {
    resolveDelayed = resolve;
  });

  let worker: Worker<TestJobData> | undefined;

  try {
    console.log("\nPhase 11: BullMQ delayed-job integration test\n");

    worker = new Worker<TestJobData>(
      queueName,
      async (job, token) => {
        processorRuns++;

        console.log(`Worker execution: ${processorRuns}`);

        if (processorRuns === 1) {
          if (!token) {
            throw new Error("BullMQ lock token is missing");
          }

          const delayUntil = Date.now() + 8000;

          await job.moveToDelayed(delayUntil, token);

          console.log("Job moved to delayed state");

          resolveDelayed(delayUntil);

          throw new DelayedError();
        }

        console.log("Delayed job executed again successfully");

        return {
          success: true,
          execution: processorRuns,
        };
      },
      {
        connection: redisConnection,
        concurrency: 1,
      },
    );

    await worker.waitUntilReady();

    await queue.add(
      "phase11-delay-test",
      { testId },
      { jobId },
    );

    console.log("Test job added to Redis queue");

    // Wait until the worker moves the job to delayed state.
    const delayUntil = await Promise.race([
      delayedPromise,
      new Promise<never>((_, reject) => {
        setTimeout(
          () => reject(new Error("Job was not delayed in time")),
          10000,
        );
      }),
    ]);

    const job = await queue.getJob(jobId);

    if (!job) {
      throw new Error("Test job could not be retrieved");
    }

    const delayedState = await job.getState();

    console.log("Job state after first execution:", delayedState);
    console.log(
      "Scheduled retry timestamp:",
      new Date(delayUntil).toISOString(),
    );

    if (delayedState !== "delayed") {
      throw new Error(
        `Expected delayed state, received: ${delayedState}`,
      );
    }

    console.log("PASS: Active job successfully moved to delayed state");

    // Wait for BullMQ to execute the delayed job again.
    const deadline = Date.now() + 20000;

    while (Date.now() < deadline) {
      const currentJob = await queue.getJob(jobId);

      if (currentJob) {
        const state = await currentJob.getState();

        if (state === "completed") {
          break;
        }

        if (state === "failed") {
          throw new Error("Delayed test job failed");
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    const finalJob = await queue.getJob(jobId);

    if (!finalJob) {
      throw new Error("Test job disappeared from the queue");
    }

    const finalState = await finalJob.getState();

    console.log("Final job state:", finalState);
    console.log("Total worker executions:", processorRuns);

    if (finalState !== "completed") {
      throw new Error(
        `Expected completed state, received: ${finalState}`,
      );
    }

    if (processorRuns !== 2) {
      throw new Error(
        `Expected 2 executions, received: ${processorRuns}`,
      );
    }

    console.log("\nPASS: BullMQ delayed-job integration verified");
  } finally {
    if (worker) {
      await worker.close();
    }

    await queue.obliterate({ force: true });
    await queue.close();
    await redisConnection.quit();
  }
}

runCheck().catch((error: unknown) => {
  console.error("\nBullMQ delay test failed:", error);
  process.exitCode = 1;
});
