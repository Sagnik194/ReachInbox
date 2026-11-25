
import { prisma } from "../config/database.js";
import { emailQueue } from "../queues/email.queue.js";

const campaignId = "cmwuuaaju0003w3982mpqs25b";

async function main(): Promise<void> {
  try {
    console.log("Testing campaign-to-BullMQ integration...");
    console.log("Campaign ID:", campaignId);

    const campaign = await prisma.emailCampaign.findUnique({
      where: { id: campaignId },
      select: {
        id: true,
        name: true,
        status: true,
      },
    });

    if (!campaign) {
      throw new Error("Campaign not found");
    }

    console.log("PASS: Campaign found:", campaign.name);

    const emails = await prisma.scheduledEmail.findMany({
      where: { campaignId },
      orderBy: [
        { scheduledAt: "asc" },
        { id: "asc" },
      ],
    });

    console.log("Database recipient count:", emails.length);

    if (emails.length === 0) {
      throw new Error("No recipient records found");
    }

    let verified = 0;

    for (const email of emails) {
      const job = await emailQueue.getJob(email.id);

      if (!job) {
        console.error("FAIL: Missing BullMQ job:", email.id);
        continue;
      }

      const state = await job.getState();

      const jobIdMatches = String(job.id) === email.id;
      const databaseJobIdMatches = email.queueJobId === email.id;
      const delayed = state === "delayed";

      console.log({
        recipient: email.recipientEmail,
        databaseStatus: email.status,
        queueJobId: job.id,
        queueState: state,
        jobIdMatches,
        databaseJobIdMatches,
      });

      if (
        jobIdMatches &&
        databaseJobIdMatches &&
        delayed
      ) {
        verified++;
        console.log("PASS: Recipient verified");
      } else {
        console.error("FAIL: Recipient verification");
      }
    }

    console.log("\nVerified delayed jobs:", `${verified}/${emails.length}`);

    if (verified !== emails.length) {
      throw new Error("Campaign queue verification failed");
    }

    console.log("\nCampaign-to-BullMQ integration test passed.");
  } finally {
    await emailQueue.close();
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Campaign queue check failed:", error);
  process.exitCode = 1;
});
