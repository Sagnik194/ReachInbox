
import { prisma } from "../config/database.js";
import { emailQueue } from "../queues/email.queue.js";

async function main(): Promise<void> {
  try {
    const jobs = await emailQueue.getJobs([
      "waiting",
      "delayed",
      "active",
      "failed",
    ]);

    for (const job of jobs) {
      const email = await prisma.scheduledEmail.findUnique({
        where: { id: job.data.scheduledEmailId },
        include: {
          campaign: {
            select: {
              name: true,
              status: true,
            },
          },
        },
      });

      console.log({
        jobId: job.id,
        queueState: await job.getState(),
        recipient: email?.recipientEmail,
        subject: email?.subject,
        scheduledAt: email?.scheduledAt,
        databaseStatus: email?.status,
        campaignName: email?.campaign.name,
        campaignStatus: email?.campaign.status,
      });
    }
  } finally {
    await emailQueue.close();
  }
}

main()
  .catch((error: unknown) => {
    console.error("Queue inspection failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
