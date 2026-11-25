
import { prisma } from "../config/database.js";

async function main(): Promise<void> {
  const senders = await prisma.sender.findMany({
    where: {
      status: "ACTIVE",
    },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      hourlyLimit: true,
      minDelayMs: true,
      smtpHost: true,
    },
    orderBy: {
      createdAt: "asc",
    },
  });

  if (senders.length === 0) {
    console.log("No active senders found.");
    return;
  }

  console.log("\nActive sender configuration:\n");

  for (const sender of senders) {
    console.log({
      ...sender,
      // SMTP credentials are deliberately excluded.
    });
  }
}

main()
  .catch((error: unknown) => {
    console.error("Sender inspection failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
