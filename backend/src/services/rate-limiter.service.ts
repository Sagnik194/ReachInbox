
import { redisConnection } from "../config/redis.js";

const WINDOW_MS = 60 * 60 * 1000;
const KEY_PREFIX = "reachinbox:rate-limit";

const RESERVE_SLOT_SCRIPT = `
local hourlyKey = KEYS[1]
local delayKey = KEYS[2]

local now = tonumber(ARGV[1])
local hourlyLimit = tonumber(ARGV[2])
local minDelayMs = tonumber(ARGV[3])
local reservationId = ARGV[4]
local windowMs = tonumber(ARGV[5])

-- Remove reservations outside the rolling hourly window.
local cutoff = now - windowMs

redis.call(
  "ZREMRANGEBYSCORE",
  hourlyKey,
  "-inf",
  cutoff
)

-- Check whether this exact email attempt already owns a reservation.
local existingReservation = redis.call(
  "ZSCORE",
  hourlyKey,
  reservationId
)

local currentCount = redis.call(
  "ZCARD",
  hourlyKey
)

-- An existing reservation is already authorized.
-- Do not consume another slot or apply minimum delay again.
if existingReservation then
  return {
    1,
    now,
    currentCount,
    "RESERVED"
  }
end

-- Calculate when the hourly quota becomes available.
local hourlyAvailableAt = now

if currentCount >= hourlyLimit then
  local oldest = redis.call(
    "ZRANGE",
    hourlyKey,
    0,
    0,
    "WITHSCORES"
  )

  if oldest[2] then
    hourlyAvailableAt = tonumber(oldest[2]) + windowMs
  end
end

-- Calculate when the minimum delay becomes available.
local delayAvailableAt = now

if minDelayMs > 0 then
  local lastSend = redis.call(
    "GET",
    delayKey
  )

  if lastSend then
    delayAvailableAt = tonumber(lastSend) + minDelayMs
  end
end

-- Both restrictions must be satisfied.
local nextAvailableAt = math.max(
  hourlyAvailableAt,
  delayAvailableAt
)

-- Do not reserve a slot if either restriction is active.
if nextAvailableAt > now then
  return {
    0,
    nextAvailableAt,
    currentCount,
    "RATE_LIMITED"
  }
end

-- Reserve this email attempt exactly once.
redis.call(
  "ZADD",
  hourlyKey,
  now,
  reservationId
)

-- Record the latest permitted reservation timestamp.
redis.call(
  "SET",
  delayKey,
  now,
  "PX",
  math.max(windowMs, minDelayMs * 2, 60000)
)

-- Keep hourly state for twice the rolling window.
redis.call(
  "PEXPIRE",
  hourlyKey,
  windowMs * 2
)

return {
  1,
  now,
  currentCount + 1,
  "RESERVED"
}
`;

export interface RateLimitConfig {
  senderId: string;
  emailId: string;
  hourlyLimit: number;
  minDelayMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  nextAvailableAt: number;
  currentCount: number;
  reason: "RESERVED" | "RATE_LIMITED";
}

export async function reserveSenderSlot(
  config: RateLimitConfig,
): Promise<RateLimitResult> {
  const {
    senderId,
    emailId,
    hourlyLimit,
    minDelayMs,
  } = config;

  if (!senderId || !emailId) {
    throw new Error("Sender ID and email ID are required");
  }

  if (
    !Number.isInteger(hourlyLimit) ||
    hourlyLimit < 1
  ) {
    throw new Error(
      "Hourly limit must be a positive integer",
    );
  }

  if (
    !Number.isInteger(minDelayMs) ||
    minDelayMs < 0
  ) {
    throw new Error(
      "Minimum delay must be a non-negative integer",
    );
  }

  const hourlyKey =
    `${KEY_PREFIX}:${senderId}:hourly`;

  const delayKey =
    `${KEY_PREFIX}:${senderId}:last-send`;

  const now = Date.now();

  const result = (await redisConnection.eval(
    RESERVE_SLOT_SCRIPT,
    2,
    hourlyKey,
    delayKey,
    String(now),
    String(hourlyLimit),
    String(minDelayMs),
    emailId,
    String(WINDOW_MS),
  )) as [number, number, number, string];

  const [
    allowed,
    nextAvailableAt,
    currentCount,
    reason,
  ] = result;

  return {
    allowed: allowed === 1,
    nextAvailableAt,
    currentCount,
    reason: reason as RateLimitResult["reason"],
  };
}
