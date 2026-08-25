/**
 * Business-hours engine.
 *
 * Pure, dependency-free (beyond Intl) timezone-aware business-hour arithmetic.
 * Business hours are Monday–Friday, 09:00–18:00 in a single configured IANA
 * timezone. Weekends and configured holidays contribute zero business minutes.
 *
 * This module has no knowledge of Prisma, GraphQL, or tickets — it only knows
 * how to move a UTC instant forward by N business minutes, and how to measure
 * elapsed business minutes between two UTC instants. Everything SLA-specific
 * lives in slaEngine.ts.
 */

export const BUSINESS_START_MINUTES = 9 * 60; // 09:00
export const BUSINESS_END_MINUTES = 18 * 60; // 18:00
export const BUSINESS_MINUTES_PER_DAY = BUSINESS_END_MINUTES - BUSINESS_START_MINUTES; // 540 (9h)

const MAX_DAY_ADVANCES = 3650; // safety bound (~10 years) to guarantee termination

export interface ZonedDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number;
  second: number;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/** 'YYYY-MM-DD' key used for holiday-set lookups, independent of time-of-day. */
export function dateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Returns the wall-clock components of `instant` as observed in `timeZone`.
 */
export function getZonedParts(instant: Date, timeZone: string): ZonedDateParts {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = dtf.formatToParts(instant);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second ?? "0"),
  };
}

/** Offset in minutes such that `localTime = instant + offsetMinutes`. */
function getOffsetMinutes(instant: Date, timeZone: string): number {
  const p = getZonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - instant.getTime()) / 60000);
}

/**
 * Converts wall-clock components in `timeZone` to the corresponding UTC instant.
 * Uses a two-pass fixed-point resolution so it is correct across DST
 * transitions as well as fixed-offset zones (e.g. Asia/Kolkata).
 */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const offset1 = getOffsetMinutes(guess, timeZone);
  const candidate1 = new Date(guess.getTime() - offset1 * 60000);
  const offset2 = getOffsetMinutes(candidate1, timeZone);
  if (offset2 === offset1) return candidate1;
  return new Date(guess.getTime() - offset2 * 60000);
}

/** Day-of-week for a calendar date (Y/M/D), independent of timezone/DST: 0=Sun..6=Sat. */
function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Adds `n` calendar days to a Y/M/D triple (pure calendar arithmetic). */
function addCalendarDays(
  year: number,
  month: number,
  day: number,
  n: number,
): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(year, month - 1, day) + n * 86_400_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function isBusinessDay(
  year: number,
  month: number,
  day: number,
  holidays: ReadonlySet<string>,
): boolean {
  const wd = weekdayOf(year, month, day);
  const isWeekday = wd >= 1 && wd <= 5; // Mon..Fri
  if (!isWeekday) return false;
  return !holidays.has(dateKey(year, month, day));
}

interface CalendarCursor {
  year: number;
  month: number;
  day: number;
}

function nextBusinessDay(cursor: CalendarCursor, holidays: ReadonlySet<string>): CalendarCursor {
  let { year, month, day } = cursor;
  let advances = 0;
  do {
    ({ year, month, day } = addCalendarDays(year, month, day, 1));
    advances++;
    if (advances > MAX_DAY_ADVANCES) {
      throw new Error("nextBusinessDay: exceeded safety bound — check holiday configuration");
    }
  } while (!isBusinessDay(year, month, day, holidays));
  return { year, month, day };
}

interface ClampedCursor extends CalendarCursor {
  minutesOfDay: number; // minutes since local midnight, always within [BUSINESS_START, BUSINESS_END) after clamping
}

/**
 * Moves an arbitrary zoned instant forward to the start of the next open
 * business period. If the instant already falls inside business hours on a
 * business day, it is returned unchanged (as minutesOfDay).
 */
function clampToBusinessStart(parts: ZonedDateParts, holidays: ReadonlySet<string>): ClampedCursor {
  const { year, month, day } = parts;
  const minutesOfDay = parts.hour * 60 + parts.minute;

  if (!isBusinessDay(year, month, day, holidays)) {
    const next = nextBusinessDay({ year, month, day }, holidays);
    return { ...next, minutesOfDay: BUSINESS_START_MINUTES };
  }

  if (minutesOfDay < BUSINESS_START_MINUTES) {
    return { year, month, day, minutesOfDay: BUSINESS_START_MINUTES };
  }

  if (minutesOfDay >= BUSINESS_END_MINUTES) {
    const next = nextBusinessDay({ year, month, day }, holidays);
    return { ...next, minutesOfDay: BUSINESS_START_MINUTES };
  }

  return { year, month, day, minutesOfDay };
}

/**
 * Adds `minutesToAdd` *business* minutes to `startInstant` and returns the
 * resulting UTC instant. Nights, weekends, and configured holidays are
 * skipped entirely and contribute zero elapsed minutes.
 *
 * `minutesToAdd` must be >= 0.
 */
export function addBusinessMinutes(
  startInstant: Date,
  minutesToAdd: number,
  timeZone: string,
  holidays: ReadonlySet<string>,
): Date {
  if (minutesToAdd < 0) {
    throw new Error("addBusinessMinutes: minutesToAdd must be non-negative");
  }

  const zoned = getZonedParts(startInstant, timeZone);
  let cursor = clampToBusinessStart(zoned, holidays);
  let remaining = minutesToAdd;
  let advances = 0;

  for (;;) {
    const availableToday = BUSINESS_END_MINUTES - cursor.minutesOfDay;

    if (remaining <= availableToday) {
      const finalMinutesOfDay = cursor.minutesOfDay + remaining;
      const hour = Math.floor(finalMinutesOfDay / 60);
      const minute = finalMinutesOfDay % 60;
      return zonedTimeToUtc(cursor.year, cursor.month, cursor.day, hour, minute, 0, timeZone);
    }

    remaining -= availableToday;
    const next = nextBusinessDay(cursor, holidays);
    cursor = { ...next, minutesOfDay: BUSINESS_START_MINUTES };

    advances++;
    if (advances > MAX_DAY_ADVANCES) {
      throw new Error("addBusinessMinutes: exceeded safety bound — check holiday configuration");
    }
  }
}

/**
 * Measures elapsed *business* minutes between two UTC instants. Returns 0 if
 * `endInstant <= startInstant`. Time outside business hours (nights,
 * weekends, holidays) between the two instants does not count.
 */
export function businessMinutesBetween(
  startInstant: Date,
  endInstant: Date,
  timeZone: string,
  holidays: ReadonlySet<string>,
): number {
  if (endInstant.getTime() <= startInstant.getTime()) return 0;

  const zonedStart = getZonedParts(startInstant, timeZone);
  let cursor = clampToBusinessStart(zonedStart, holidays);
  let total = 0;
  let advances = 0;

  for (;;) {
    const cursorUtc = zonedTimeToUtc(
      cursor.year,
      cursor.month,
      cursor.day,
      Math.floor(cursor.minutesOfDay / 60),
      cursor.minutesOfDay % 60,
      0,
      timeZone,
    );
    if (cursorUtc.getTime() >= endInstant.getTime()) {
      return total;
    }

    const dayEndUtc = zonedTimeToUtc(cursor.year, cursor.month, cursor.day, 18, 0, 0, timeZone);

    if (endInstant.getTime() < dayEndUtc.getTime()) {
      total += Math.round((endInstant.getTime() - cursorUtc.getTime()) / 60000);
      return total;
    }

    total += Math.round((dayEndUtc.getTime() - cursorUtc.getTime()) / 60000);
    const next = nextBusinessDay(cursor, holidays);
    cursor = { ...next, minutesOfDay: BUSINESS_START_MINUTES };

    advances++;
    if (advances > MAX_DAY_ADVANCES) {
      throw new Error("businessMinutesBetween: exceeded safety bound — check holiday configuration");
    }
  }
}

/**
 * Builds a Set of 'YYYY-MM-DD' keys from holiday dates.
 *
 * Holidays are stored as plain calendar dates (Prisma `@db.Date`), which
 * Postgres/Prisma represent as a Date at UTC midnight. We deliberately read
 * the UTC Y/M/D components directly (NOT re-interpreted through the business
 * timezone) because a holiday is a calendar date, not an instant — shifting
 * it through a timezone offset could roll it onto the adjacent day.
 */
export function toHolidaySet(holidayDates: Date[]): Set<string> {
  const set = new Set<string>();
  for (const d of holidayDates) {
    set.add(dateKey(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()));
  }
  return set;
}
