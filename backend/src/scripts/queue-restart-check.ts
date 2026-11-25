
import { randomUUID } from "node:crypto";
import { Queue } from "bullmq";
import { Redis } from "ioredis";

import { env } from "../config/env.js";

function createRedisConnection(): Redis {
  return new Redis({
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    username: env.REDIS_USERNAME,
    password: env.REDIS_PASSWORD,
    ...(env.REDIS_TLS ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    connectTimeout: 10000,
  });
}

async function main(): Promise<void> {
  const queueName = `reachinbox-restart-test-${randomUUID()}`;
  const jobId = `restart-job-${randomUUID()}`;

  let firstRedis: Redis | undefined;
  let secondRedis: Redis | undefined;
  let firstQueue: Queue | undefined;
  let secondQueue: Queue | undefined;

  console.log("Testing BullMQ connection restart...");

  try {
    // First application connection.
    firstRedis = createRedisConnection();
    await firstRedis.ping();

    firstQueue = new Queue(queueName, {
      connection: firstRedis,
    });

    await firstQueue.add(
      "restart-test",
      { message: "Persistence test" },
      {
        jobId,
        delay: 5 * 60 * 1000,
      },
    );

    console.log("PASS: Delayed job created");

    // Simulate application process shutdown.
    await firstQueue.close();
    firstQueue = undefined;

    await firstRedis.quit();
    firstRedis = undefined;

    console.log("PASS: First application connection closed");

    // Simulate a fresh application process.
    secondRedis = createRedisConnection();
    await secondRedis.ping();

    secondQueue = new Queue(queueName, {
      connection: secondRedis,
    });

    const recoveredJob = await secondQueue.getJob(jobId);

    if (!recoveredJob) {
      throw new Error("Delayed job was not found after reconnecting");
    }

    console.log("PASS: Job retrieved after reconnecting");

    const state = await recoveredJob.getState();

    if (state !== "delayed") {
      throw new Error(`Expected delayed state, received: ${state}`);
    }

    console.log("PASS: Delayed state preserved");

    if (recoveredJob.data.message !== "Persistence test") {
      throw new Error("Job data changed after reconnecting");
    }

    console.log("PASS: Job data preserved");

    console.log("\nBullMQ connection restart test passed.");
  } finally {
    if (secondQueue) {
      await secondQueue.obliterate({ force: true }).catch(() => undefined);
      await secondQueue.close().catch(() => undefined);
    }

    if (firstQueue) {
      await firstQueue.close().catch(() => undefined);
    }

    if (secondRedis && secondRedis.status !== "end") {
      await secondRedis.quit().catch(() => undefined);
    }

    if (firstRedis && firstRedis.status !== "end") {
      await firstRedis.quit().catch(() => undefined);
    }
  }
}

main().catch((error: unknown) => {
  console.error("Queue restart test failed:", error);
  process.exitCode = 1;
});
