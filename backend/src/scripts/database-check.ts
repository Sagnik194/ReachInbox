import { prisma } from "../config/database.js";

async function main(): Promise<void> {
  try {
    const result = await prisma.$queryRaw<
      Array<{ databaseName: string }>
    >`SELECT DATABASE() AS databaseName`;

    console.log("Prisma connected database:", result[0]?.databaseName);

    const campaignCount = await prisma.emailCampaign.count();
    const emailCount = await prisma.scheduledEmail.count();

    console.log("Campaign count:", campaignCount);
    console.log("Scheduled email count:", emailCount);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});