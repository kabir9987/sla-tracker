import { describe, expect, it } from "vitest";
import {
  addBusinessMinutes,
  businessMinutesBetween,
  toHolidaySet,
} from "../../src/services/sla/businessHours.js";

const TZ = "Asia/Kolkata"; // UTC+5:30, no DST — deterministic for tests
const NO_HOLIDAYS = new Set<string>();

// Helper: build a UTC instant from IST wall-clock components (UTC+5:30).
function ist(y: number, m: number, d: number, h: number, mi: number): Date {
  return new Date(Date.UTC(y, m - 1, d, h - 5, mi - 30));
}

describe("addBusinessMinutes", () => {
  it("normal weekday calculation within the same day", () => {
    // Tuesday 10:00 + 2h => Tuesday 12:00
    const start = ist(2026, 3, 3, 10, 0); // Tuesday
    const result = addBusinessMinutes(start, 120, TZ, NO_HOLIDAYS);
    expect(result.getTime()).toBe(ist(2026, 3, 3, 12, 0).getTime());
  });

  it("ticket created before business hours starts counting at 09:00", () => {
    // Monday 07:00 + 1h => Monday 10:00 (clock starts at 09:00)
    const start = ist(2026, 3, 2, 7, 0); // Monday
    const result = addBusinessMinutes(start, 60, TZ, NO_HOLIDAYS);
    expect(result.getTime()).toBe(ist(2026, 3, 2, 10, 0).getTime());
  });

  it("ticket created after business hours rolls to next business day 09:00", () => {
    // Monday 20:00 + 1h => Tuesday 10:00
    const start = ist(2026, 3, 2, 20, 0); // Monday
    const result = addBusinessMinutes(start, 60, TZ, NO_HOLIDAYS);
    expect(result.getTime()).toBe(ist(2026, 3, 3, 10, 0).getTime());
  });

  it("friday evening: only one minute counts before the weekend", () => {
    // Friday 17:59 + 2 minutes => 1 minute counts Friday, 1 minute rolls to Monday 09:01
    const start = ist(2026, 3, 6, 17, 59); // Friday
    const result = addBusinessMinutes(start, 2, TZ, NO_HOLIDAYS);
    expect(result.getTime()).toBe(ist(2026, 3, 9, 9, 1).getTime()); // Monday
  });

  it("weekend: ticket created Saturday begins counting Monday", () => {
    const start = ist(2026, 3, 7, 10, 0); // Saturday
    const result = addBusinessMinutes(start, 30, TZ, NO_HOLIDAYS);
    expect(result.getTime()).toBe(ist(2026, 3, 9, 9, 30).getTime()); // Monday
  });

  it("weekend: ticket created Sunday begins counting Monday", () => {
    const start = ist(2026, 3, 8, 23, 0); // Sunday
    const result = addBusinessMinutes(start, 30, TZ, NO_HOLIDAYS);
    expect(result.getTime()).toBe(ist(2026, 3, 9, 9, 30).getTime()); // Monday
  });

  it("holiday: Monday holiday pushes next business period to Tuesday", () => {
    // Friday 17:00 + 4 business hours, Monday configured as a holiday.
    const holidays = toHolidaySet([new Date(Date.UTC(2026, 2, 9))]); // Monday 2026-03-09
    const start = ist(2026, 3, 6, 17, 0); // Friday
    const result = addBusinessMinutes(start, 240, TZ, holidays);
    // Fri 17:00->18:00 = 1h used (3h remain). Sat/Sun/Mon(holiday) = 0.
    // Tue 09:00 -> +3h => Tue 12:00
    expect(result.getTime()).toBe(ist(2026, 3, 10, 12, 0).getTime());
  });

  it("weekend + holiday combination: Friday is a holiday, Mon/Tue are normal", () => {
    const holidays = toHolidaySet([new Date(Date.UTC(2026, 2, 6))]); // Friday 2026-03-06
    const start = ist(2026, 3, 5, 17, 0); // Thursday 17:00
    const result = addBusinessMinutes(start, 240, TZ, holidays);
    // Thu 17:00->18:00 = 1h (3h remain). Fri(holiday)/Sat/Sun = 0.
    // Mon 09:00 -> +3h => Mon 12:00
    expect(result.getTime()).toBe(ist(2026, 3, 9, 12, 0).getTime());
  });

  it("matches the worked example from the spec: HIGH first-response, Friday 17:00", () => {
    // Friday 17:00 + 4 business hours (HIGH first response) => Monday 12:00
    const start = ist(2026, 3, 6, 17, 0); // Friday
    const result = addBusinessMinutes(start, 240, TZ, NO_HOLIDAYS);
    expect(result.getTime()).toBe(ist(2026, 3, 9, 12, 0).getTime());
  });

  it("SLA crossing multiple business days", () => {
    // Monday 09:00 + 20 business hours (9h/day) => Mon(9h) + Tue(9h)=18h, remaining 2h Wed 09:00->11:00
    const start = ist(2026, 3, 2, 9, 0); // Monday
    const result = addBusinessMinutes(start, 20 * 60, TZ, NO_HOLIDAYS);
    expect(result.getTime()).toBe(ist(2026, 3, 4, 11, 0).getTime()); // Wednesday 11:00
  });

  it("exactly at business-day boundary (18:00) rolls to next business day", () => {
    const start = ist(2026, 3, 2, 18, 0); // Monday exactly at close
    const result = addBusinessMinutes(start, 30, TZ, NO_HOLIDAYS);
    expect(result.getTime()).toBe(ist(2026, 3, 3, 9, 30).getTime()); // Tuesday
  });
});

describe("businessMinutesBetween", () => {
  it("returns 0 when end is before start", () => {
    const start = ist(2026, 3, 3, 12, 0);
    const end = ist(2026, 3, 3, 10, 0);
    expect(businessMinutesBetween(start, end, TZ, NO_HOLIDAYS)).toBe(0);
  });

  it("computes same-day elapsed business minutes", () => {
    const start = ist(2026, 3, 3, 10, 0);
    const end = ist(2026, 3, 3, 11, 30);
    expect(businessMinutesBetween(start, end, TZ, NO_HOLIDAYS)).toBe(90);
  });

  it("excludes weekend time between Friday and Monday", () => {
    const start = ist(2026, 3, 6, 17, 0); // Friday 17:00
    const end = ist(2026, 3, 9, 12, 0); // Monday 12:00
    // 1h Friday + 3h Monday = 4h = 240 minutes
    expect(businessMinutesBetween(start, end, TZ, NO_HOLIDAYS)).toBe(240);
  });

  it("returns 0 when both instants fall in the same non-business window", () => {
    const start = ist(2026, 3, 7, 8, 0); // Saturday
    const end = ist(2026, 3, 8, 20, 0); // Sunday
    expect(businessMinutesBetween(start, end, TZ, NO_HOLIDAYS)).toBe(0);
  });

  it("is the exact inverse of addBusinessMinutes for a given budget", () => {
    const start = ist(2026, 3, 2, 9, 0); // Monday
    const budget = 20 * 60;
    const due = addBusinessMinutes(start, budget, TZ, NO_HOLIDAYS);
    expect(businessMinutesBetween(start, due, TZ, NO_HOLIDAYS)).toBe(budget);
  });
});
