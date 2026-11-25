
import { prisma } from "../config/database.js";

async function main(): Promise<void> {
  const emailId = "cmwuvxfu00002w3ewdi4msn5g";

  const email = await prisma.scheduledEmail.findUnique({
    where: { id: emailId },
    include: {
      deliveryAttempts: {
        orderBy: { attemptNumber: "asc" },
      },
    },
  });

  if (!email) {
    console.log("Test email not found.");
    return;
  }

  console.log(
    JSON.stringify(
      {
        id: email.id,
        recipient: email.recipientEmail,
        status: email.status,
        attemptCount: email.attemptCount,
        lastError: email.lastError,
        attempts: email.deliveryAttempts.map((attempt) => ({
          number: attempt.attemptNumber,
          status: attempt.status,
          error: attempt.errorMessage,
          providerMessageId: attempt.providerMessageId,
        })),
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error: unknown) => {
    console.error("Diagnostic failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
