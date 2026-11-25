
import { Redis } from "ioredis";
import { env } from "./env.js";
import { logger } from "../utils/logger.js";

export const redisConnection = new Redis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  username: env.REDIS_USERNAME,
  password: env.REDIS_PASSWORD,

  ...(env.REDIS_TLS ? { tls: {} } : {}),

  // Required by BullMQ
  maxRetriesPerRequest: null,
  enableReadyCheck: true,

  retryStrategy(times: number) {
    return Math.min(times * 500, 5000);
  },

  connectTimeout: 10000,
  keepAlive: 10000,
});

redisConnection.on("connect", () => {
  logger.info("Redis connection established");
});

redisConnection.on("ready", () => {
  logger.info("Redis is ready to accept commands");
});

redisConnection.on("error", (error: Error) => {
  logger.error({ err: error }, "Redis connection error");
});

redisConnection.on("reconnecting", () => {
  logger.warn("Redis reconnecting...");
});
