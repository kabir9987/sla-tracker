import type { Priority } from "@prisma/client";
import { addBusinessMinutes, businessMinutesBetween } from "./businessHours.js";
import { AT_RISK_THRESHOLD, DEFAULT_SLA_POLICIES, type SlaPolicy } from "./policies.js";

export type SlaState = "ON_TRACK" | "AT_RISK" | "BREACHED";

export interface SlaClockInput {
  /** When the clock started counting (ticket creation, for both clocks in this design). */
  startedAt: Date;
  /** Budget for this clock, in business minutes. */
  budgetMinutes: number;
  /** When the underlying event actually happened (firstResponseAt / resolvedAt), if it has. */
  completedAt: Date | null;
}

export interface SlaClockResult {
  dueAt: Date;
  state: SlaState;
  remainingMinutes: number;
}

export interface TicketSlaInput {
  priority: Priority;
  createdAt: Date;
  firstResponseAt: Date | null;
  resolvedAt: Date | null;
}

export interface TicketSlaResult {
  firstResponseDueAt: Date;
  resolutionDueAt: Date;
  firstResponseState: SlaState;
  resolutionState: SlaState;
  firstResponseRemainingMinutes: number;
  resolutionRemainingMinutes: number;
}

export interface SlaEngineConfig {
  timeZone: string;
  holidays: ReadonlySet<string>;
  policies?: Record<Priority, SlaPolicy>;
  /** Injectable clock, primarily for deterministic tests. Defaults to `new Date()`. */
  now?: () => Date;
}

/**
 * Computes the due date for a single SLA clock, given when it started and its
 * budget in business minutes. This is what gets persisted as
 * `firstResponseDueAt` / `resolutionDueAt` at ticket-creation time.
 */
export function computeDueAt(
  startedAt: Date,
  budgetMinutes: number,
  timeZone: string,
  holidays: ReadonlySet<string>,
): Date {
  return addBusinessMinutes(startedAt, budgetMinutes, timeZone, holidays);
}

/**
 * Resolves the live state of a single SLA clock.
 *
 * Clock-freezing rule: once `completedAt` is set, the clock is evaluated
 * exactly once, at the moment it completed, and that result is final — it is
 * never re-derived against "now", so a ticket that sits resolved/responded-to
 * for days afterward can never drift into BREACHED.
 */
export function computeClockState(input: SlaClockInput, config: SlaEngineConfig): SlaClockResult {
  const { timeZone, holidays } = config;
  const now = config.now ? config.now() : new Date();
  const dueAt = computeDueAt(input.startedAt, input.budgetMinutes, timeZone, holidays);

  if (input.completedAt) {
    // Frozen: judge against the instant it actually completed.
    if (input.completedAt.getTime() > dueAt.getTime()) {
      return { dueAt, state: "BREACHED", remainingMinutes: 0 };
    }
    const elapsed = businessMinutesBetween(input.startedAt, input.completedAt, timeZone, holidays);
    const consumedFraction = input.budgetMinutes === 0 ? 1 : elapsed / input.budgetMinutes;
    const state: SlaState = consumedFraction > AT_RISK_THRESHOLD ? "AT_RISK" : "ON_TRACK";
    return { dueAt, state, remainingMinutes: 0 };
  }

  // Still active: judge against "now".
  if (now.getTime() >= dueAt.getTime()) {
    return { dueAt, state: "BREACHED", remainingMinutes: 0 };
  }

  const elapsed = businessMinutesBetween(input.startedAt, now, timeZone, holidays);
  const consumedFraction = input.budgetMinutes === 0 ? 1 : elapsed / input.budgetMinutes;
  const state: SlaState = consumedFraction > AT_RISK_THRESHOLD ? "AT_RISK" : "ON_TRACK";
  const remainingMinutes = businessMinutesBetween(now, dueAt, timeZone, holidays);

  return { dueAt, state, remainingMinutes };
}

/**
 * Computes the full SLA picture for a ticket: both clocks, their due dates,
 * states, and remaining business minutes. This is the single entry point
 * resolvers/services should call — it is the only place that knows how the
 * two clocks (first response, resolution) relate to a ticket's fields.
 */
export function computeTicketSla(input: TicketSlaInput, config: SlaEngineConfig): TicketSlaResult {
  const policies = config.policies ?? DEFAULT_SLA_POLICIES;
  // Priority is an exhaustive enum and `policies` is typed as
  // Record<Priority, SlaPolicy>, so this lookup can never actually be
  // undefined — the non-null assertion just satisfies noUncheckedIndexedAccess.
  const policy = policies[input.priority]!;

  const firstResponse = computeClockState(
    {
      startedAt: input.createdAt,
      budgetMinutes: policy.firstResponseMinutes,
      completedAt: input.firstResponseAt,
    },
    config,
  );

  const resolution = computeClockState(
    {
      startedAt: input.createdAt,
      budgetMinutes: policy.resolutionMinutes,
      completedAt: input.resolvedAt,
    },
    config,
  );

  return {
    firstResponseDueAt: firstResponse.dueAt,
    resolutionDueAt: resolution.dueAt,
    firstResponseState: firstResponse.state,
    resolutionState: resolution.state,
    firstResponseRemainingMinutes: firstResponse.remainingMinutes,
    resolutionRemainingMinutes: resolution.remainingMinutes,
  };
}
