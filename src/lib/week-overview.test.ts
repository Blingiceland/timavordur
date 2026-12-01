import { describe, it, expect } from "vitest";
import { AXIS_HOURS, barGeometry, buildWeekOverview, weekDates, type ActualShiftLite, type PlannedShiftLite, type SickShiftLite } from "./week-overview";

const HOUR = 3_600_000;
const iso = (date: string, hhmm: string, plusDays = 0) => new Date(Date.parse(`${date}T${hhmm}:00Z`) + plusDays * 24 * HOUR).toISOString();

// Week of Monday 30 Nov 2026.
const dates = weekDates("2026-11-30");
const staff = [{ uid: "u2", name: "Birna" }, { uid: "u1", name: "Anna" }, { uid: "u3", name: "Dagur" }];
const planned: PlannedShiftLite[] = [
  { id: "p1", uid: "u1", name: "Anna", date: "2026-12-04", startTime: "20:00", endTime: "03:30", source: "template" },
  { id: "p2", uid: "u1", name: "Anna", date: "2026-12-05", startTime: "20:00", endTime: "03:30", source: "single" },
  { id: "p3", uid: "u2", name: "Birna", date: "2026-12-01", startTime: "16:00", endTime: "23:00", source: "single" },
  { id: "p4", uid: "u2", name: "Birna", date: "2026-12-02", startTime: "16:00", endTime: "23:00", source: "single" },
];
const actual: ActualShiftLite[] = [
  { uid: "u1", name: "Anna", date: "2026-12-04", start: iso("2026-12-04", "19:52"), end: iso("2026-12-05", "03:41"), open: false, punchIds: ["a", "b"] },
  { uid: "u4", name: "Eva", date: "2026-12-03", start: iso("2026-12-03", "10:00"), end: iso("2026-12-03", "14:00"), open: false, punchIds: ["c", "d"] },
];
const sick: SickShiftLite[] = [
  { id: "s1", uid: "u2", name: "Birna", date: "2026-12-01", startTime: "16:00", endTime: "23:00", start: iso("2026-12-01", "16:00"), end: iso("2026-12-01", "23:00"), shiftId: "p3", beyondEntitlement: false },
];
const now = Date.parse("2026-12-03T12:00:00Z"); // Thursday noon: Tue/Wed are over, Fri/Sat ahead

describe("weekDates", () => {
  it("lists the seven days from the Monday given", () => {
    expect(dates).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  });
});

describe("barGeometry — a day's axis runs 00:00 to 06:00 the next morning", () => {
  it("places a night shift whole on the day it started", () => {
    expect(AXIS_HOURS).toBe(30);
    const g = barGeometry(Date.parse("2026-12-04T20:00:00Z"), Date.parse("2026-12-05T03:30:00Z"), "2026-12-04")!;
    expect(g.left).toBeCloseTo((20 / 30) * 100, 6);
    expect(g.width).toBeCloseTo((7.5 / 30) * 100, 6);
  });
  it("clips what runs past 06:00 the next morning and what began before midnight", () => {
    const late = barGeometry(Date.parse("2026-12-04T22:00:00Z"), Date.parse("2026-12-05T12:00:00Z"), "2026-12-04")!;
    expect(late.left + late.width).toBeCloseTo(100, 6);
    const early = barGeometry(Date.parse("2026-12-03T23:00:00Z"), Date.parse("2026-12-04T02:00:00Z"), "2026-12-04")!;
    expect([early.left, early.width]).toEqual([0, (2 / 30) * 100]);
  });
  it("is null when nothing of the shift falls on the axis", () => {
    expect(barGeometry(Date.parse("2026-12-03T10:00:00Z"), Date.parse("2026-12-03T14:00:00Z"), "2026-12-04")).toBeNull();
    expect(barGeometry(Date.parse("2026-12-05T08:00:00Z"), Date.parse("2026-12-05T10:00:00Z"), "2026-12-04")).toBeNull();
  });
});

describe("buildWeekOverview", () => {
  const rows = buildWeekOverview({ dates, staff, planned, actual, sick, now });

  it("has a row for everyone on the staff list and for anyone with data, in name order", () => {
    expect(rows.map((r) => r.name)).toEqual(["Anna", "Birna", "Dagur", "Eva"]);
    expect(rows[2].cells.every((c) => c.status === "empty")).toBe(true);
  });

  it("puts planned, actual and sick shifts in the cell of the day they belong to", () => {
    const anna = rows[0];
    expect(anna.cells[4].planned.map((p) => p.id)).toEqual(["p1"]);
    expect(anna.cells[4].actual.map((a) => a.punchIds)).toEqual([["a", "b"]]);
    expect(anna.cells[5].planned.map((p) => p.id)).toEqual(["p2"]);
    expect(rows[1].cells[1].sick.map((s) => s.id)).toEqual(["s1"]);
  });

  it("tells a worked, sick, missed, planned and unplanned day apart", () => {
    const [anna, birna, , eva] = rows;
    expect(anna.cells[4].status).toBe("worked"); // planned and clocked
    expect(anna.cells[5].status).toBe("planned"); // Saturday still ahead
    expect(birna.cells[1].status).toBe("sick"); // Tuesday: sick for the planned shift
    expect(birna.cells[2].status).toBe("missed"); // Wednesday: planned, over, nothing recorded
    expect(eva.cells[3].status).toBe("unplanned"); // worked without a plan
    expect(anna.cells[0].status).toBe("empty");
  });

  it("sums planned, worked and sick hours per row", () => {
    const [anna, birna] = rows;
    expect(anna.totals.planned).toBe(15);
    expect(anna.totals.actual).toBeCloseTo(7 + 49 / 60, 9);
    expect(anna.totals.sick).toBe(0);
    expect([birna.totals.planned, birna.totals.actual, birna.totals.sick]).toEqual([14, 0, 7]);
  });

  it("counts a planned shift that is still running as planned, not missed", () => {
    const running = buildWeekOverview({ dates, staff: [], planned: [planned[2]], actual: [], sick: [], now: Date.parse("2026-12-01T18:00:00Z") });
    expect(running[0].cells[1].status).toBe("planned");
  });
});
