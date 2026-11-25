
import { prisma } from "../config/database.js";

import {
  acquireDistributedLock,
  releaseDistributedLock,
  renewDistributedLock,
} from "../services/distributed-lock.service.js";

async function main(): Promise<void> {
  const lockName = "reachinbox-test-lock";

  let firstLock:
    | Awaited<ReturnType<typeof acquireDistributedLock>>
    = null;

  let thirdLock:
    | Awaited<ReturnType<typeof acquireDistributedLock>>
    = null;

  try {
    console.log("Testing distributed lock...");

    // Remove only an expired lock left by an earlier test.
    await prisma.systemLock.deleteMany({
      where: {
        name: lockName,
        expiresAt: {
          lte: new Date(),
        },
      },
    });

    // TEST 1: First lock acquisition.
    firstLock = await acquireDistributedLock({
      name: lockName,
      ttlMs: 15_000,
    });

    if (!firstLock) {
      throw new Error("First lock acquisition failed");
    }

    console.log("PASS: First process acquired the lock");

    // TEST 2: Second acquisition must be rejected.
    const secondLock = await acquireDistributedLock({
      name: lockName,
      ttlMs: 15_000,
    });

    if (secondLock !== null) {
      throw new Error(
        "Second process acquired an already-held lock",
      );
    }

    console.log("PASS: Second acquisition was rejected");

    // TEST 3: First owner can renew its lease.
    const renewed = await renewDistributedLock(
      firstLock,
      15_000,
    );

    if (!renewed) {
      throw new Error("Lock renewal failed");
    }

    console.log("PASS: Lock renewal successful");

    // TEST 4: First owner can release its lock.
    const released = await releaseDistributedLock(firstLock);

    if (!released) {
      throw new Error("Lock release failed");
    }

    firstLock = null;

    console.log("PASS: Lock released successfully");

    // TEST 5: A new process can acquire the released lock.
    thirdLock = await acquireDistributedLock({
      name: lockName,
      ttlMs: 15_000,
    });

    if (!thirdLock) {
      throw new Error("Lock could not be reacquired");
    }

    console.log("PASS: Lock successfully reacquired");

    console.log("\nAll distributed lock tests passed.");
  } finally {
    // Clean up only locks owned by this test.
    if (thirdLock) {
      await releaseDistributedLock(thirdLock);
    }

    if (firstLock) {
      await releaseDistributedLock(firstLock);
    }

    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("\nDistributed lock test failed:", error);
  process.exitCode = 1;
});
