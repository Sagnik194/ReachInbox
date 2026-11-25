
import { prisma } from "../config/database.js";

async function main(): Promise<void> {
  try {
    const result = await prisma.$queryRaw<
      Array<{ databaseName: string; serverVersion: string }>
    >`
      SELECT
        DATABASE() AS databaseName,
        VERSION() AS serverVersion
    `;

    console.log("Database connection test: PASSED");
    console.log("Database:", result[0]?.databaseName);
    console.log("MySQL version:", result[0]?.serverVersion);
  } catch (error) {
    console.error("Database connection test: FAILED");
    console.error(error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
