
import { prisma } from "../config/database.js";
import { emailQueue } from "../queues/email.queue.js";
import { enqueueScheduledEmail } from "../services/email-queue.service.js";

async function main(): Promise<void> {
  try {
    const sender = await prisma.sender.findFirst({
      where: { status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
    });

    if (!sender) {
      throw new Error("No active SMTP sender found.");
    }

    const subject = "ReachInbox Phase 9 Worker Test";
    const body =
      "This email was processed through the ReachInbox BullMQ worker and Ethereal SMTP.";

    const scheduledAt = new Date(Date.now() + 10_000);

    const campaign = await prisma.emailCampaign.create({
      data: {
        userId: sender.userId,
        senderId: sender.id,
        name: `Phase 9 Worker Test ${Date.now()}`,
        subject,
        body,
        status: "SCHEDULED",
        scheduledAt,
        recipients: {
          create: {
            recipientEmail: "reachinbox-worker-test@example.com",
            subject,
            body,
            scheduledAt,
            idempotencyKey: `phase9-worker-${Date.now()}`,
          },
        },
      },
      include: {
        recipients: true,
      },
    });

    const email = campaign.recipients[0];

    if (!email) {
      throw new Error("Test email record was not created.");
    }

    await enqueueScheduledEmail(email.id);

    console.log("\nPhase 9 test job created successfully.");
    console.log("Campaign ID:", campaign.id);
    console.log("Email ID:", email.id);
    console.log("Recipient:", email.recipientEmail);
    console.log("Scheduled at:", scheduledAt.toISOString());
    console.log("Database status: QUEUED");
    console.log("Queue job ID:", email.id);
  } finally {
    await emailQueue.close();
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Test setup failed:", error);
  process.exitCode = 1;
});
