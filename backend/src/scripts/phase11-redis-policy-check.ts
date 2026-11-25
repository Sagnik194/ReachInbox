
import { redisConnection } from "../config/redis.js";

async function checkRedisPolicy(): Promise<void> {
  try {
    const result = await redisConnection.config(
      "GET",
      "maxmemory-policy",
    );

    console.log("Redis maxmemory-policy:", result);

    const policy = result[1];

    if (policy === "noeviction") {
      console.log("PASS: Redis eviction policy is noeviction");
    } else {
      console.warn(
        "WARNING: Redis eviction policy is not noeviction.",
      );
      console.warn(
        "Rate-limit guarantees may be affected by key eviction.",
      );
    }
  } catch (error) {
    console.error(
      "Could not inspect Redis eviction policy:",
      error instanceof Error ? error.message : error,
    );
  } finally {
    await redisConnection.quit();
  }
}

void checkRedisPolicy();
