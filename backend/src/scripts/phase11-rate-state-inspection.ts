
import { redisConnection } from "../config/redis.js";
import { prisma } from "../config/database.js";

async function main() {
  const sender = await prisma.sender.findUnique({
    where: {
      id: "cmwuozskk0001w33sqh9nsv0w",
    },
    select: {
      id: true,
      email: true,
      hourlyLimit: true,
      minDelayMs: true,
    },
  });

  if (!sender) {
    throw new Error("Test sender not found");
  }

  const hourlyKey =
    `reachinbox:rate-limit:${sender.id}:hourly`;

  const delayKey =
    `reachinbox:rate-limit:${sender.id}:last-send`;

  const reservations = await redisConnection.zrange(
    hourlyKey,
    0,
    -1,
    "WITHSCORES",
  );

  const lastSend = await redisConnection.get(delayKey);

  console.log("\nSender configuration:");
  console.log(sender);

  console.log("\nRedis hourly reservations:");
  console.log(reservations);

  console.log("\nLast send timestamp:");
  console.log(lastSend);

  console.log("\nReservation count:");
  console.log(reservations.length / 2);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await redisConnection.quit();
  });
