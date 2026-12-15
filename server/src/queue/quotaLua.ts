import { redis } from '../config/redis.js';

const RESERVE_SLOT_SCRIPT = `
local quotaKey = KEYS[1]
local slotKey = KEYS[2]

local hourlyLimit = tonumber(ARGV[1])
local minDelayMs = tonumber(ARGV[2])
local nowMs = tonumber(ARGV[3])
local nextHourMs = tonumber(ARGV[4])
local quotaTtlSec = tonumber(ARGV[5])

local currentCount = tonumber(redis.call('GET', quotaKey) or '0')
if currentCount >= hourlyLimit then
  return {3, nextHourMs}
end

local nextAllowedSlot = tonumber(redis.call('GET', slotKey) or '0')
if nowMs < nextAllowedSlot then
  return {2, nextAllowedSlot}
end

local updatedCount = redis.call('INCR', quotaKey)
if updatedCount == 1 then
  redis.call('EXPIRE', quotaKey, quotaTtlSec)
end

redis.call('SET', slotKey, tostring(nowMs + minDelayMs), 'PX', math.max(minDelayMs * 4, 60000))
return {1, 0}
`;

export type SlotDecision =
  | { outcome: 'ALLOW' }
  | { outcome: 'PACING_WAIT'; delayUntilMs: number }
  | { outcome: 'QUOTA_EXCEEDED'; delayUntilMs: number; hourBucket: string };

export function computeUtcHourBucket(nowMs: number): { bucket: string; nextHourStartMs: number } {
  const d = new Date(nowMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');

  const nextHour = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours() + 1, 0, 0, 0));
  return {
    bucket: `${yyyy}${mm}${dd}${hh}`,
    nextHourStartMs: nextHour.getTime(),
  };
}

export async function acquireSendSlot(
  senderId: string,
  hourlyLimit: number,
  minDelayMs: number
): Promise<SlotDecision> {
  const nowMs = Date.now();
  const { bucket, nextHourStartMs } = computeUtcHourBucket(nowMs);

  const quotaKey = `quota:sender:${senderId}:${bucket}`;
  const slotKey = `sender:next_slot:${senderId}`;

  const raw = (await redis.eval(
    RESERVE_SLOT_SCRIPT,
    2,
    quotaKey,
    slotKey,
    String(hourlyLimit),
    String(minDelayMs),
    String(nowMs),
    String(nextHourStartMs),
    '3700'
  )) as [number, number];

  const code = Number(raw[0]);
  const targetMs = Number(raw[1]);

  if (code === 1) {
    return { outcome: 'ALLOW' };
  }
  if (code === 2) {
    return { outcome: 'PACING_WAIT', delayUntilMs: targetMs };
  }

  const jitterMs = 150 + Math.floor(Math.random() * 1350);
  return {
    outcome: 'QUOTA_EXCEEDED',
    delayUntilMs: targetMs + jitterMs,
    hourBucket: bucket,
  };
}