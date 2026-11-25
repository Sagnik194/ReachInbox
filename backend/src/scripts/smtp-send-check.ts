
import { prisma } from "../config/database.js";
import { decryptSecret } from "../utils/encryption.js";
import { sendSmtpEmail } from "../services/smtp.service.js";

async function main(): Promise<void> {
  const sender = await prisma.sender.findFirst({
    where: { status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
  });

  if (!sender) {
    throw new Error("No active sender found in the database.");
  }

  const result = await sendSmtpEmail(
    {
      host: sender.smtpHost,
      port: sender.smtpPort,
      username: sender.smtpUsername,
      password: decryptSecret(sender.encryptedSmtpPassword),
      useTls: sender.useTls,
    },
    {
      fromName: sender.name,
      fromEmail: sender.email,
      to: "reachinbox-test@example.com",
      subject: "ReachInbox Phase 9 SMTP Test",
      text: "This is a controlled SMTP delivery test from ReachInbox.",
    },
  );

  console.log("SMTP test completed.");
  console.log("Sender:", sender.email);
  console.log("Accepted recipients:", result.accepted);
  console.log("Rejected recipients:", result.rejected);
  console.log("Message ID:", result.messageId);
  console.log("Ethereal preview URL:", result.previewUrl ?? "Not available");

  if (!result.accepted.includes("reachinbox-test@example.com")) {
    throw new Error("Ethereal did not accept the test recipient.");
  }
}

main()
  .catch((error: unknown) => {
    console.error(
      "SMTP test failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
