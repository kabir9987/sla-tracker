import type { Priority } from "@prisma/client";

export interface SlaPolicy {
  firstResponseMinutes: number;
  resolutionMinutes: number;
}

/**
 * Default SLA policies, expressed in business minutes. These are the values
 * from the assignment spec. In a real system these could be moved to the
 * database / an admin UI; keeping them as a typed constant here keeps the
 * SLA engine pure and trivially testable.
 */
export const DEFAULT_SLA_POLICIES: Record<Priority, SlaPolicy> = {
  URGENT: { firstResponseMinutes: 1 * 60, resolutionMinutes: 4 * 60 },
  HIGH: { firstResponseMinutes: 4 * 60, resolutionMinutes: 24 * 60 },
  MEDIUM: { firstResponseMinutes: 8 * 60, resolutionMinutes: 48 * 60 },
  LOW: { firstResponseMinutes: 24 * 60, resolutionMinutes: 72 * 60 },
};

/** Fraction of an SLA budget consumed before a clock flips from ON_TRACK to AT_RISK. */
export const AT_RISK_THRESHOLD = 0.75;
