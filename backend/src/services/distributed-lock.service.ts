
import { randomUUID } from "node:crypto";

import { prisma } from "../config/database.js";
import { logger } from "../utils/logger.js";

export interface DistributedLockOptions {
  name: string;
  ttlMs?: number;
}

export interface DistributedLock {
  name: string;
  ownerToken: string;
  expiresAt: Date;
}

const DEFAULT_LOCK_TTL_MS = 60_000;
const MAX_LOCK_TTL_MS = 30 * 60 * 1000;

function validateOptions(options: DistributedLockOptions): number {
  if (!options.name.trim() || options.name.length > 100) {
    throw new Error("Lock name must contain 1-100 characters");
  }

  const ttlMs = options.ttlMs ?? DEFAULT_LOCK_TTL_MS;

  if (
    !Number.isInteger(ttlMs) ||
    ttlMs < 1000 ||
    ttlMs > MAX_LOCK_TTL_MS
  ) {
    throw new Error("Invalid distributed lock TTL");
  }

  return ttlMs;
}

/**
 * Acquire a MySQL distributed lock.
 *
 * Uses INSERT IGNORE followed by a conditional UPDATE.
 * Database UTC time is used consistently for expiration.
 */
export async function acquireDistributedLock(
  options: DistributedLockOptions,
): Promise<DistributedLock | null> {
  const ttlMs = validateOptions(options);
  const { name } = options;
  const ownerToken = randomUUID();
  const ttlMicroseconds = ttlMs * 1000;

  // Insert a new lock only when the lock name does not exist.
  await prisma.$executeRaw`
    INSERT IGNORE INTO \`SystemLock\` (
      \`name\`,
      \`lockedBy\`,
      \`expiresAt\`,
      \`createdAt\`,
      \`updatedAt\`
    )
    VALUES (
      ${name},
      ${ownerToken},
      DATE_ADD(
        UTC_TIMESTAMP(3),
        INTERVAL ${ttlMicroseconds} MICROSECOND
      ),
      UTC_TIMESTAMP(3),
      UTC_TIMESTAMP(3)
    )
  `;

  // Take over the lock only if its existing lease has expired.
  // MySQL serializes competing updates to the same row.
  await prisma.$executeRaw`
    UPDATE \`SystemLock\`
    SET
      \`lockedBy\` = ${ownerToken},
      \`expiresAt\` = DATE_ADD(
        UTC_TIMESTAMP(3),
        INTERVAL ${ttlMicroseconds} MICROSECOND
      ),
      \`updatedAt\` = UTC_TIMESTAMP(3)
    WHERE
      \`name\` = ${name}
      AND \`expiresAt\` <= UTC_TIMESTAMP(3)
  `;

  // Verify ownership using the unique token.
  const lock = await prisma.systemLock.findUnique({
    where: { name },
    select: {
      name: true,
      lockedBy: true,
      expiresAt: true,
    },
  });

  if (
    !lock ||
    lock.lockedBy !== ownerToken ||
    lock.expiresAt.getTime() <= Date.now()
  ) {
    logger.debug(
      { lockName: name },
      "Distributed lock unavailable",
    );

    return null;
  }

  logger.info(
    {
      lockName: name,
      expiresAt: lock.expiresAt,
    },
    "Distributed lock acquired",
  );

  return {
    name: lock.name,
    ownerToken,
    expiresAt: lock.expiresAt,
  };
}

/**
 * Renew an active lock owned by the current process.
 */
export async function renewDistributedLock(
  lock: DistributedLock,
  ttlMs: number,
): Promise<boolean> {
  if (
    !Number.isInteger(ttlMs) ||
    ttlMs < 1000 ||
    ttlMs > MAX_LOCK_TTL_MS
  ) {
    throw new Error("Invalid distributed lock TTL");
  }

  const ttlMicroseconds = ttlMs * 1000;

  const result = await prisma.$executeRaw`
    UPDATE \`SystemLock\`
    SET
      \`expiresAt\` = DATE_ADD(
        UTC_TIMESTAMP(3),
        INTERVAL ${ttlMicroseconds} MICROSECOND
      ),
      \`updatedAt\` = UTC_TIMESTAMP(3)
    WHERE
      \`name\` = ${lock.name}
      AND \`lockedBy\` = ${lock.ownerToken}
      AND \`expiresAt\` > UTC_TIMESTAMP(3)
  `;

  if (result !== 1) {
    return false;
  }

  const updatedLock = await prisma.systemLock.findUnique({
    where: { name: lock.name },
    select: {
      lockedBy: true,
      expiresAt: true,
    },
  });

  if (!updatedLock || updatedLock.lockedBy !== lock.ownerToken) {
    return false;
  }

  lock.expiresAt = updatedLock.expiresAt;

  return true;
}

/**
 * Verify that the lock is still owned and unexpired.
 */
export async function isDistributedLockOwned(
  lock: DistributedLock,
): Promise<boolean> {
  const result = await prisma.$queryRaw<Array<{ owned: number }>>`
    SELECT 1 AS owned
    FROM \`SystemLock\`
    WHERE
      \`name\` = ${lock.name}
      AND \`lockedBy\` = ${lock.ownerToken}
      AND \`expiresAt\` > UTC_TIMESTAMP(3)
    LIMIT 1
  `;

  return result.length === 1;
}

/**
 * Release only the lock belonging to this owner.
 */
export async function releaseDistributedLock(
  lock: DistributedLock,
): Promise<boolean> {
  const result = await prisma.systemLock.deleteMany({
    where: {
      name: lock.name,
      lockedBy: lock.ownerToken,
    },
  });

  const released = result.count === 1;

  if (released) {
    logger.info(
      { lockName: lock.name },
      "Distributed lock released",
    );
  } else {
    logger.warn(
      { lockName: lock.name },
      "Lock release skipped because ownership changed",
    );
  }

  return released;
}

/**
 * Execute an operation under a renewable distributed lock.
 *
 * Returns null if another process owns the lock.
 */
export async function withDistributedLock<T>(
  options: DistributedLockOptions,
  operation: (assertLockOwned: () => void) => Promise<T>,
): Promise<T | null> {
  const ttlMs = validateOptions(options);

  const lock = await acquireDistributedLock(options);

  if (!lock) {
    logger.info(
      { lockName: options.name },
      "Distributed lock unavailable; operation skipped",
    );

    return null;
  }

  let lockLost = false;
  let renewalInProgress = false;

  const assertLockOwned = (): void => {
    if (lockLost) {
      throw new Error(
        `Distributed lock ownership lost: ${lock.name}`,
      );
    }
  };

  const renewalInterval = setInterval(() => {
    if (renewalInProgress || lockLost) {
      return;
    }

    renewalInProgress = true;

    void renewDistributedLock(lock, ttlMs)
      .then((renewed) => {
        if (!renewed) {
          lockLost = true;

          logger.error(
            { lockName: lock.name },
            "Distributed lock lease lost",
          );
        }
      })
      .catch((error: unknown) => {
        lockLost = true;

        logger.error(
          { lockName: lock.name, err: error },
          "Distributed lock renewal failed",
        );
      })
      .finally(() => {
        renewalInProgress = false;
      });
  }, Math.max(1000, Math.floor(ttlMs / 3)));

  renewalInterval.unref();

  try {
    assertLockOwned();

    const result = await operation(assertLockOwned);

    assertLockOwned();

    return result;
  } finally {
    clearInterval(renewalInterval);

    while (renewalInProgress) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    try {
      await releaseDistributedLock(lock);
    } catch (error) {
      logger.error(
        { lockName: lock.name, err: error },
        "Failed to release distributed lock",
      );
    }
  }
}
