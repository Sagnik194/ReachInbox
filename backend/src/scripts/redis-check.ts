
import { redisConnection } from "../config/redis.js";

let timeout: NodeJS.Timeout | undefined;

try {
  console.log("Testing Redis Cloud connection...");

  const response = await Promise.race([
    redisConnection.ping(),
    new Promise<never>((_, reject) => {
      timeout = setTimeout(
        () => reject(new Error("Redis connection timed out after 15 seconds")),
        15_000,
      );
    }),
  ]);

  if (response !== "PONG") {
    throw new Error(`Unexpected Redis response: ${response}`);
  }

  console.log("Redis connection successful!");
  console.log("PING response:", response);
} catch (error) {
  console.error("Redis connection failed:");

  if (error instanceof Error) {
    console.error(error.message);
  }

  process.exitCode = 1;
} finally {
  if (timeout) {
    clearTimeout(timeout);
  }

  redisConnection.disconnect();
}
