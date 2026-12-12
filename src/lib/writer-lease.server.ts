import type { WriterCoordination } from "./sheets-registry.server";

export type LeaseCandidate = {
  mode: "intelligence";
  owner: string;
  windowId: string;
  notes: string;
};

export type AcquiredLease = WriterCoordination & { acquiredAtMs: number };

const LEASE_TTL_MS = 15 * 60_000;

/** Active when mode is intelligence, expiry is in the future, and owner is non-empty. */
export function leaseIsHeld(coordination: WriterCoordination | null, now: number): boolean {
  if (!coordination) return false;
  if (coordination.mode !== "intelligence") return false;
  if (!coordination.owner) return false;
  return coordination.expiresAtMs > now;
}

export function leaseHeldByOther(coordination: WriterCoordination | null, owner: string, now: number): boolean {
  return leaseIsHeld(coordination, now) && coordination!.owner !== owner;
}

export function proposeLeaseAcquisition(
  prior: WriterCoordination | null,
  candidate: LeaseCandidate,
  now: number,
): WriterCoordination | null {
  if (leaseHeldByOther(prior, candidate.owner, now)) return null;
  const nextFence = (prior?.fence ?? 0) + 1;
  return {
    mode: candidate.mode,
    owner: candidate.owner,
    windowId: candidate.windowId,
    fence: nextFence,
    expiresAtMs: now + LEASE_TTL_MS,
    updatedAt: new Date(now).toISOString(),
    notes: candidate.notes,
  };
}

export function verifyLeaseOwnership(current: WriterCoordination | null, expected: WriterCoordination, now: number): boolean {
  if (!current) return false;
  if (current.mode !== expected.mode) return false;
  if (current.owner !== expected.owner) return false;
  if (current.windowId !== expected.windowId) return false;
  if (current.fence !== expected.fence) return false;
  if (current.expiresAtMs <= now) return false;
  return true;
}

export function releasedLease(priorFence: number, now: number): WriterCoordination {
  return {
    mode: "paused",
    owner: "",
    windowId: "",
    fence: priorFence,
    expiresAtMs: 0,
    updatedAt: new Date(now).toISOString(),
    notes: "Lease released",
  };
}