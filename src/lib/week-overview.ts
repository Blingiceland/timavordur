// The week overview (vikuyfirlit) — one row per employee, one cell per day, with
// the planned shift, what was clocked and any sick shift side by side, the way
// MyTimePlan's planning view shows it. Pure: the schedule page feeds it the plan
// (schedule API), the recorded shifts and sick leave (attendance API) and today.

import { absenceSpan } from "./payroll/absences";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface PlannedShiftLite {
  id: string;
  uid: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  source: "single" | "template";
  notes?: string;
}

export interface ActualShiftLite {
  uid: string;
  name: string;
  /** The day the shift started. */
  date: string;
  start: string; // ISO
  end: string; // ISO (now, while the shift is open)
  open: boolean;
  punchIds: string[];
}

export interface SickShiftLite {
  id: string;
  uid: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  start: string; // ISO
  end: string; // ISO
  /** The planned shift the sick day was recorded for, when it came from the plan. */
  shiftId: string | null;
  beyondEntitlement: boolean;
}

/**
 * - empty: nothing that day
 * - planned: a shift in the plan that has not ended yet, nothing recorded
 * - worked: hours clocked on a day with a planned shift
 * - unplanned: hours clocked on a day without a planned shift
 * - sick: a sick shift recorded (whatever else the day holds)
 * - missed: the planned shift is over and nothing was clocked or recorded
 */
export type CellStatus = "empty" | "planned" | "worked" | "unplanned" | "sick" | "missed";

export interface WeekCell {
  date: string;
  planned: PlannedShiftLite[];
  actual: ActualShiftLite[];
  sick: SickShiftLite[];
  status: CellStatus;
}

export interface WeekRow {
  uid: string;
  name: string;
  cells: WeekCell[];
  totals: { planned: number; actual: number; sick: number };
}

/** A day's cell spans 00:00 to 06:00 the next morning, so a bar night shift stays whole on the evening it began. */
export const AXIS_HOURS = 30;

export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** The seven dates of the week starting on `monday`. */
export const weekDates = (monday: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

/** Where a span sits on the day's axis, in percent; null when none of it is on the axis. */
export function barGeometry(startMs: number, endMs: number, date: string): { left: number; width: number } | null {
  const axisStart = Date.parse(`${date}T00:00:00Z`);
  const axisEnd = axisStart + AXIS_HOURS * HOUR;
  const s = Math.max(startMs, axisStart);
  const e = Math.min(endMs, axisEnd);
  if (e <= s) return null;
  return { left: ((s - axisStart) / (AXIS_HOURS * HOUR)) * 100, width: ((e - s) / (AXIS_HOURS * HOUR)) * 100 };
}

export const plannedSpan = (s: { date: string; startTime: string; endTime: string }) => absenceSpan(s.date, s.startTime, s.endTime);
export const hoursOf = (startMs: number, endMs: number) => Math.max(0, endMs - startMs) / HOUR;

function cellStatus(cell: Omit<WeekCell, "status">, now: number): CellStatus {
  if (cell.sick.length) return "sick";
  if (cell.actual.length) return cell.planned.length ? "worked" : "unplanned";
  if (!cell.planned.length) return "empty";
  const over = cell.planned.every((p) => plannedSpan(p).end <= now);
  return over ? "missed" : "planned";
}

export function buildWeekOverview(input: {
  dates: string[];
  staff: { uid: string; name: string }[];
  planned: PlannedShiftLite[];
  actual: ActualShiftLite[];
  sick: SickShiftLite[];
  now: number;
}): WeekRow[] {
  const names = new Map<string, string>();
  for (const s of input.staff) names.set(s.uid, s.name);
  for (const x of [...input.planned, ...input.actual, ...input.sick]) if (!names.has(x.uid)) names.set(x.uid, x.name);

  const rows: WeekRow[] = [];
  for (const [uid, name] of names) {
    const cells: WeekCell[] = input.dates.map((date) => {
      const base = {
        date,
        planned: input.planned.filter((p) => p.uid === uid && p.date === date),
        actual: input.actual.filter((a) => a.uid === uid && a.date === date),
        sick: input.sick.filter((s) => s.uid === uid && s.date === date),
      };
      return { ...base, status: cellStatus(base, input.now) };
    });
    const totals = cells.reduce(
      (t, c) => ({
        planned: t.planned + c.planned.reduce((h, p) => { const sp = plannedSpan(p); return h + hoursOf(sp.start, sp.end); }, 0),
        actual: t.actual + c.actual.reduce((h, a) => h + hoursOf(Date.parse(a.start), Date.parse(a.end)), 0),
        sick: t.sick + c.sick.reduce((h, s) => h + hoursOf(Date.parse(s.start), Date.parse(s.end)), 0),
      }),
      { planned: 0, actual: 0, sick: 0 },
    );
    rows.push({ uid, name, cells, totals });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "is"));
}
