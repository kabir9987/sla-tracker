import { TicketStatus } from "@prisma/client";
import { Errors } from "../../errors.js";

/**
 * Allowed forward/back transitions. The happy path is linear:
 *   OPEN -> IN_PROGRESS -> RESOLVED -> CLOSED
 *
 * We also allow a ticket to be reopened from RESOLVED or CLOSED back to
 * OPEN — this is the explicit "reopen" the assignment references — after
 * which it must go through IN_PROGRESS again before it can be resolved.
 * A CLOSED ticket can never jump directly back to IN_PROGRESS or RESOLVED;
 * it must be explicitly reopened to OPEN first.
 */
const ALLOWED_TRANSITIONS: Record<TicketStatus, ReadonlySet<TicketStatus>> = {
  OPEN: new Set<TicketStatus>(["IN_PROGRESS"]),
  IN_PROGRESS: new Set<TicketStatus>(["RESOLVED", "OPEN"]),
  RESOLVED: new Set<TicketStatus>(["CLOSED", "OPEN"]),
  CLOSED: new Set<TicketStatus>(["OPEN"]),
};

export function assertValidTransition(from: TicketStatus, to: TicketStatus): void {
  if (from === to) {
    throw Errors.invalidStatusTransition(from, to);
  }
  // TicketStatus is exhaustive and ALLOWED_TRANSITIONS covers every value,
  // so this lookup can never actually be undefined.
  const allowed = ALLOWED_TRANSITIONS[from]!;
  if (!allowed.has(to)) {
    throw Errors.invalidStatusTransition(from, to);
  }
}
