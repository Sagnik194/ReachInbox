
import { prisma } from "../config/database.js";
import { redisConnection } from "../config/redis.js";
import { createEmailWorker } from "./email.worker.js";
import { recoverScheduledEmails } from "../services/queue-recovery.service.js";
import { processEmailDelivery } from "../services/email-delivery.service.js";
import { logger } from "../utils/logger.js";

async function startWorker(): Promise<void> {
  try {
    await redisConnection.ping();
    await prisma.$connect();

    logger.info("Worker dependencies connected");

    await recoverScheduledEmails();

    const worker = createEmailWorker(processEmailDelivery);

    await worker.waitUntilReady();

    logger.info("ReachInbox email worker started");

    const shutdown = async (signal: string): Promise<void> => {
      logger.info({ signal }, "Worker shutdown requested");

      await worker.close();
      await prisma.$disconnect();
      await redisConnection.quit();

      process.exit(0);
    };

    process.once("SIGINT", () => void shutdown("SIGINT"));
    process.once("SIGTERM", () => void shutdown("SIGTERM"));
  } catch (error) {
    logger.fatal({ err: error }, "Worker startup failed");

    await prisma.$disconnect().catch(() => undefined);
    redisConnection.disconnect();

    process.exit(1);
  }
}

void startWorker();
