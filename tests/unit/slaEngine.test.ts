import { describe, expect, it } from "vitest";
import { computeClockState, computeTicketSla } from "../../src/services/sla/slaEngine.js";

const TZ = "Asia/Kolkata";
const NO_HOLIDAYS = new Set<string>();

function ist(y: number, m: number, d: number, h: number, mi: number): Date {
  return new Date(Date.UTC(y, m - 1, d, h - 5, mi - 30));
}

describe("computeClockState — active (not yet completed)", () => {
  it("is ON_TRACK when little of the budget is consumed", () => {
    const startedAt = ist(2026, 3, 3, 9, 0); // Tuesday 09:00
    const now = ist(2026, 3, 3, 10, 0); // 1h later, budget 4h => 25% consumed
    const result = computeClockState(
      { startedAt, budgetMinutes: 240, completedAt: null },
      { timeZone: TZ, holidays: NO_HOLIDAYS, now: () => now },
    );
    expect(result.state).toBe("ON_TRACK");
    expect(result.remainingMinutes).toBe(180);
  });

  it("is AT_RISK once more than 75% of the budget is consumed", () => {
    const startedAt = ist(2026, 3, 3, 9, 0);
    const now = ist(2026, 3, 3, 12, 31); // 3h31m of 4h budget => >75%
    const result = computeClockState(
      { startedAt, budgetMinutes: 240, completedAt: null },
      { timeZone: TZ, holidays: NO_HOLIDAYS, now: () => now },
    );
    expect(result.state).toBe("AT_RISK");
  });

  it("is exactly ON_TRACK at precisely 75% consumed (boundary is inclusive for ON_TRACK)", () => {
    const startedAt = ist(2026, 3, 3, 9, 0);
    const now = ist(2026, 3, 3, 12, 0); // exactly 3h of 4h budget = 75%
    const result = computeClockState(
      { startedAt, budgetMinutes: 240, completedAt: null },
      { timeZone: TZ, holidays: NO_HOLIDAYS, now: () => now },
    );
    expect(result.state).toBe("ON_TRACK");
  });

  it("is BREACHED once now is past the due date", () => {
    const startedAt = ist(2026, 3, 3, 9, 0);
    const now = ist(2026, 3, 3, 13, 1); // 1 min past 4h due date
    const result = computeClockState(
      { startedAt, budgetMinutes: 240, completedAt: null },
      { timeZone: TZ, holidays: NO_HOLIDAYS, now: () => now },
    );
    expect(result.state).toBe("BREACHED");
    expect(result.remainingMinutes).toBe(0);
  });
});

describe("computeClockState — completed (frozen)", () => {
  it("freezes ON_TRACK when completed comfortably within budget", () => {
    const startedAt = ist(2026, 3, 3, 9, 0);
    const completedAt = ist(2026, 3, 3, 10, 0); // 1h of 4h
    const farFuture = ist(2026, 3, 10, 9, 0); // "now" is many days later
    const result = computeClockState(
      { startedAt, budgetMinutes: 240, completedAt },
      { timeZone: TZ, holidays: NO_HOLIDAYS, now: () => farFuture },
    );
    expect(result.state).toBe("ON_TRACK");
    expect(result.remainingMinutes).toBe(0);
  });

  it("a completed SLA never later becomes BREACHED, even if now is far past the due date", () => {
    // Ticket created Monday 09:00, first response due 13:00 (4h budget), agent
    // responds at 11:00 (on time). Ticket then stays open for a week.
    const startedAt = ist(2026, 3, 2, 9, 0); // Monday
    const completedAt = ist(2026, 3, 2, 11, 0); // responded within budget
    const muchLater = ist(2026, 3, 9, 18, 0); // a week later
    const result = computeClockState(
      { startedAt, budgetMinutes: 240, completedAt },
      { timeZone: TZ, holidays: NO_HOLIDAYS, now: () => muchLater },
    );
    expect(result.state).not.toBe("BREACHED");
    expect(result.remainingMinutes).toBe(0);
  });

  it("freezes as BREACHED if the event happened after the due date had already passed", () => {
    const startedAt = ist(2026, 3, 3, 9, 0);
    const completedAt = ist(2026, 3, 3, 14, 0); // 5h later, budget was 4h
    const result = computeClockState(
      { startedAt, budgetMinutes: 240, completedAt },
      { timeZone: TZ, holidays: NO_HOLIDAYS, now: () => ist(2026, 3, 10, 9, 0) },
    );
    expect(result.state).toBe("BREACHED");
  });
});

describe("computeTicketSla", () => {
  it("computes both clocks together from ticket fields", () => {
    const result = computeTicketSla(
      {
        priority: "URGENT",
        createdAt: ist(2026, 3, 3, 9, 0),
        firstResponseAt: null,
        resolvedAt: null,
      },
      { timeZone: TZ, holidays: NO_HOLIDAYS, now: () => ist(2026, 3, 3, 9, 30) },
    );
    // URGENT: 1h first response, 4h resolution
    expect(result.firstResponseDueAt.getTime()).toBe(ist(2026, 3, 3, 10, 0).getTime());
    expect(result.resolutionDueAt.getTime()).toBe(ist(2026, 3, 3, 13, 0).getTime());
    expect(result.firstResponseState).toBe("ON_TRACK"); // 30 of 60 min = 50% consumed
  });

  it("first-response clock freezes independently of the resolution clock", () => {
    const createdAt = ist(2026, 3, 3, 9, 0);
    const firstResponseAt = ist(2026, 3, 3, 9, 30); // responded quickly
    const result = computeTicketSla(
      { priority: "URGENT", createdAt, firstResponseAt, resolvedAt: null },
      { timeZone: TZ, holidays: NO_HOLIDAYS, now: () => ist(2026, 3, 3, 14, 0) }, // well past resolution due
    );
    expect(result.firstResponseState).toBe("ON_TRACK");
    expect(result.firstResponseRemainingMinutes).toBe(0);
    expect(result.resolutionState).toBe("BREACHED"); // resolution clock is independent and still active
  });
});
