
import { randomUUID } from "node:crypto";

import { redisConnection } from "../config/redis.js";
import { reserveSenderSlot } from "../services/rate-limiter.service.js";

async function runChecks(): Promise<void> {
  const testId = randomUUID();
  const senderA = `phase11-test-a-${testId}`;
  const senderB = `phase11-test-b-${testId}`;
  const concurrentSender = `phase11-concurrent-${testId}`;
  const delaySender = `phase11-delay-${testId}`;

  console.log("\nPhase 11: Redis rate limiter checks\n");

  try {
    // Test 1: Hourly limit.
    console.log("Test 1: Hourly quota");

    const first = await reserveSenderSlot({
      senderId: senderA,
      emailId: "email-1",
      hourlyLimit: 2,
      minDelayMs: 0,
    });

    const second = await reserveSenderSlot({
      senderId: senderA,
      emailId: "email-2",
      hourlyLimit: 2,
      minDelayMs: 0,
    });

    const third = await reserveSenderSlot({
      senderId: senderA,
      emailId: "email-3",
      hourlyLimit: 2,
      minDelayMs: 0,
    });

    if (!first.allowed || !second.allowed || third.allowed) {
      throw new Error("Hourly quota test failed");
    }

    console.log("PASS: First two reservations allowed; third denied");

    // Test 2: Sender isolation.
    console.log("\nTest 2: Sender isolation");

    const independent = await reserveSenderSlot({
      senderId: senderB,
      emailId: "email-1",
      hourlyLimit: 2,
      minDelayMs: 0,
    });

    if (!independent.allowed) {
      throw new Error("Sender isolation test failed");
    }

    console.log("PASS: Another sender has an independent quota");

    // Test 3: Minimum delay.
    console.log("\nTest 3: Minimum delay");

    const delayFirst = await reserveSenderSlot({
      senderId: delaySender,
      emailId: "email-1",
      hourlyLimit: 10,
      minDelayMs: 1000,
    });

    const delaySecond = await reserveSenderSlot({
      senderId: delaySender,
      emailId: "email-2",
      hourlyLimit: 10,
      minDelayMs: 1000,
    });

    if (!delayFirst.allowed || delaySecond.allowed) {
      throw new Error("Minimum delay test failed");
    }

    if (delaySecond.nextAvailableAt <= Date.now()) {
      throw new Error("Expected a future eligible timestamp");
    }

    console.log("PASS: Second reservation delayed by minimum interval");

    // Test 4: Same email reservation is not counted twice.
    console.log("\nTest 4: Idempotent reservation");

    const repeatFirst = await reserveSenderSlot({
      senderId: senderB,
      emailId: "same-email",
      hourlyLimit: 2,
      minDelayMs: 0,
    });

    const repeatSecond = await reserveSenderSlot({
      senderId: senderB,
      emailId: "same-email",
      hourlyLimit: 2,
      minDelayMs: 0,
    });

    if (!repeatFirst.allowed || !repeatSecond.allowed) {
      throw new Error("Idempotent reservation test failed");
    }

    if (repeatSecond.currentCount !== repeatFirst.currentCount) {
      throw new Error("Duplicate reservation increased the quota count");
    }

    console.log("PASS: Repeated reservation does not consume another quota slot");

    // Test 5: Concurrent reservations across callers.
    console.log("\nTest 5: Concurrent reservations");

    const concurrentResults = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        reserveSenderSlot({
          senderId: concurrentSender,
          emailId: `concurrent-email-${index}`,
          hourlyLimit: 5,
          minDelayMs: 0,
        }),
      ),
    );

    const allowedCount = concurrentResults.filter(
      (result) => result.allowed,
    ).length;

    const deniedCount = concurrentResults.filter(
      (result) => !result.allowed,
    ).length;

    if (allowedCount !== 5 || deniedCount !== 15) {
      throw new Error(
        `Concurrency test failed: ${allowedCount} allowed, ${deniedCount} denied`,
      );
    }

    console.log(
      `PASS: Exactly ${allowedCount} of 20 concurrent reservations allowed`,
    );

    console.log("\nAll Phase 11 rate limiter checks passed.");
  } finally {
    const keys = [
      `${"reachinbox:rate-limit"}:${senderA}:hourly`,
      `${"reachinbox:rate-limit"}:${senderA}:last-send`,
      `${"reachinbox:rate-limit"}:${senderB}:hourly`,
      `${"reachinbox:rate-limit"}:${senderB}:last-send`,
      `${"reachinbox:rate-limit"}:${concurrentSender}:hourly`,
      `${"reachinbox:rate-limit"}:${concurrentSender}:last-send`,
      `${"reachinbox:rate-limit"}:${delaySender}:hourly`,
      `${"reachinbox:rate-limit"}:${delaySender}:last-send`,
    ];

    await redisConnection.del(...keys);
    await redisConnection.quit();
  }
}

runChecks().catch((error: unknown) => {
  console.error("\nPhase 11 checks failed:", error);
  process.exitCode = 1;
});
