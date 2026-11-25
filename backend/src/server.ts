
import type { Server } from "node:http";
import app from "./app.js";
import { env } from "./config/env.js";
import {
  connectDatabase,
  disconnectDatabase,
} from "./config/database.js";
import { logger } from "./utils/logger.js";
import { redisConnection } from "./config/redis.js";
import { emailQueue } from "./queues/email.queue.js";
import { recoverScheduledEmails } from "./services/queue-recovery.service.js";
import { processEmailDelivery } from "./services/email-delivery.service.js";
import { createEmailWorker } from "./workers/email.worker.js";
import type { Worker } from "bullmq";

let server: Server | undefined;
let emailWorker: Worker | undefined;
let shuttingDown = false;

async function startServer(): Promise<void> {
  try {
    // Connect to MySQL before accepting HTTP requests.
    await connectDatabase();

    // Render's free plan does not offer a separate free background worker.
    // Run queue recovery and delivery in this service so scheduled jobs work
    // whenever the API instance is awake.
    await redisConnection.ping();
    await recoverScheduledEmails();
    emailWorker = createEmailWorker(processEmailDelivery);
    await emailWorker.waitUntilReady();

    server = app.listen(env.PORT, () => {
      logger.info(
        {
          port: env.PORT,
          environment: env.NODE_ENV,
        },
        "ReachInbox API started",
      );
    });

    server.on("error", (error) => {
      logger.fatal({ err: error }, "HTTP server error");
      void shutdown("SERVER_ERROR");
    });
  } catch (error) {
    logger.fatal({ err: error }, "Application startup failed");

    try {
      await emailWorker?.close();
      await emailQueue.close();
      await disconnectDatabase();
      await redisConnection.quit();
    } catch (disconnectError) {
      logger.error(
        { err: disconnectError },
        "Database cleanup failed",
      );
    }

    process.exitCode = 1;
  }
}

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;

  shuttingDown = true;
  logger.info({ signal }, "Shutdown initiated");

  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    }

    await emailWorker?.close();
    await emailQueue.close();
    await disconnectDatabase();
    await redisConnection.quit();
    logger.info("Application shutdown completed");
    process.exitCode = 0;
  } catch (error) {
    logger.error({ err: error }, "Application shutdown failed");
    process.exitCode = 1;
  }
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("uncaughtException", (error) => {
  logger.fatal({ err: error }, "Uncaught exception");
  void shutdown("UNCAUGHT_EXCEPTION");
});

process.on("unhandledRejection", (reason) => {
  logger.fatal({ err: reason }, "Unhandled promise rejection");
  void shutdown("UNHANDLED_REJECTION");
});

void startServer();
