
import { EmailStatus } from "@prisma/client";

import { prisma } from "../config/database.js";
import { redisConnection } from "../config/redis.js";
import { emailQueue } from "../queues/email.queue.js";
import { recoverScheduledEmails } from "../services/queue-recovery.service.js";

async function main(): Promise<void> {
  console.log("Testing database-to-queue recovery...");

  try {
    await prisma.$connect();
    await redisConnection.ping();

    const beforeCount = await prisma.scheduledEmail.count({
      where: {
        status: {
          in: [EmailStatus.SCHEDULED, EmailStatus.QUEUED],
        },
        sentAt: null,
      },
    });

    console.log("Pending database emails:", beforeCount);

    const recoveredCount = await recoverScheduledEmails();

    console.log("Recovery processed:", recoveredCount);

    const pendingEmails = await prisma.scheduledEmail.findMany({
      where: {
        status: {
          in: [EmailStatus.SCHEDULED, EmailStatus.QUEUED],
        },
        sentAt: null,
      },
      select: {
        id: true,
        status: true,
      },
    });

    let missingJobs = 0;

    for (const email of pendingEmails) {
      const job = await emailQueue.getJob(email.id);

      if (!job) {
        missingJobs++;
        console.error("Missing queue job:", email.id);
      }
    }

    console.log("Remaining pending emails:", pendingEmails.length);
    console.log("Missing BullMQ jobs:", missingJobs);

    if (missingJobs > 0) {
      throw new Error("Some pending emails have no corresponding queue job");
    }

    console.log("\nDatabase-to-queue recovery test passed.");
  } finally {
    await emailQueue.close();
    await prisma.$disconnect();
    await redisConnection.quit();
  }
}

main().catch((error: unknown) => {
  console.error("Recovery test failed:", error);
  process.exitCode = 1;
});
