
import { Worker, type Job } from "bullmq";

import {
  EMAIL_QUEUE_NAME,
  type EmailDeliveryJobData,
} from "../queues/email.queue.js";

import { redisConnection } from "../config/redis.js";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";

export type EmailJobProcessor = (
  job: Job<EmailDeliveryJobData>,
  token?: string,
) => Promise<unknown>;

export function createEmailWorker(
  processor: EmailJobProcessor,
): Worker<EmailDeliveryJobData> {
  const worker = new Worker<EmailDeliveryJobData>(
    EMAIL_QUEUE_NAME,
    processor,
    {
      connection: redisConnection,
      concurrency: env.WORKER_CONCURRENCY,
    },
  );

  worker.on("ready", () => {
    logger.info(
      { concurrency: env.WORKER_CONCURRENCY },
      "Email worker is ready",
    );
  });

  worker.on("completed", (job) => {
    logger.info(
      { jobId: job.id },
      "Email delivery job completed",
    );
  });

  worker.on("failed", (job, error) => {
    logger.error(
      { jobId: job?.id, err: error },
      "Email delivery job failed",
    );
  });

  worker.on("error", (error) => {
    logger.error({ err: error }, "Email worker error");
  });

  return worker;
}
