
import { prisma } from "../config/database.js";

async function main(): Promise<void> {
  try {
    const campaigns = await prisma.emailCampaign.findMany({
      select: {
        id: true,
        name: true,
        status: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    console.log("\n========== CAMPAIGNS ==========");

    for (const campaign of campaigns) {
      console.log({
        id: JSON.stringify(campaign.id),
        idLength: campaign.id.length,
        name: campaign.name,
        status: campaign.status,
      });
    }

    const emails = await prisma.scheduledEmail.findMany({
      select: {
        id: true,
        campaignId: true,
        recipientEmail: true,
        status: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    console.log("\n========== SCHEDULED EMAILS ==========");

    for (const email of emails) {
      console.log({
        emailId: email.id,
        campaignId: JSON.stringify(email.campaignId),
        campaignIdLength: email.campaignId.length,
        recipient: email.recipientEmail,
        status: email.status,
      });
    }

    console.log("\n========== RELATIONSHIP CHECK ==========");

    for (const email of emails) {
      const matchingCampaign = campaigns.find(
        (campaign) => campaign.id === email.campaignId,
      );

      console.log({
        emailId: email.id,
        campaignId: email.campaignId,
        campaignExists: Boolean(matchingCampaign),
        campaignName: matchingCampaign?.name ?? "NOT FOUND",
      });
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Campaign ID diagnostic failed:", error);
  process.exitCode = 1;
});
