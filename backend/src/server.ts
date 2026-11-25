
import type { Server } from "node:http";
import app from "./app.js";
import { env } from "./config/env.js";
import {
  connectDatabase,
  disconnectDatabase,
} from "./config/database.js";
import { logger } from "./utils/logger.js";

let server: Server | undefined;
let shuttingDown = false;

async function startServer(): Promise<void> {
  try {
    // Connect to MySQL before accepting HTTP requests.
    await connectDatabase();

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
      await disconnectDatabase();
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

    await disconnectDatabase();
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
