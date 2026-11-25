
import { Queue } from "bullmq";
import { redisConnection } from "../config/redis.js";

export interface EmailDeliveryJobData {
  campaignId: string;
  scheduledEmailId: string;
}

export const EMAIL_QUEUE_NAME = "reachinbox-email-delivery";

export const emailQueue = new Queue<EmailDeliveryJobData>(
  EMAIL_QUEUE_NAME,
  {
    connection: redisConnection,

    defaultJobOptions: {
      attempts: 5,

      backoff: {
        type: "exponential",
        delay: 5000,
      },

      removeOnComplete: {
        age: 7 * 24 * 60 * 60,
        count: 10000,
      },

      removeOnFail: {
        age: 30 * 24 * 60 * 60,
        count: 20000,
      },
    },
  },
);

emailQueue.on("error", (error: Error) => {
  console.error("Email queue error:", error.message);
});
