import { describe, expect, it } from "vitest";
import { monthsBefore, sickEntitlementOn, sickWindowFrom } from "./sick-entitlement";

const DAY = 86_400_000;
/** Every date from `from` to `to` inclusive whose UTC weekday passes `keep` (0 = Sunday). */
function days(from: string, to: string, keep: (weekday: number) => boolean = () => true): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += DAY) {
    const d = new Date(t);
    if (keep(d.getUTCDay())) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}
const weekdays = (from: string, to: string) => days(from, to, (w) => w >= 1 && w <= 5);
const friSat = (from: string, to: string) => days(from, to, (w) => w === 5 || w === 6);

describe("12-month window", () => {
  it("ends on the day and starts the day after the same date a year earlier", () => {
    expect(monthsBefore("2026-11-15", 12)).toBe("2025-11-15");
    expect(sickWindowFrom("2026-11-15")).toBe("2025-11-16");
    expect(monthsBefore("2028-02-29", 12)).toBe("2027-02-28");
    expect(sickWindowFrom("2028-02-29")).toBe("2027-03-01");
    expect(monthsBefore("2026-01-31", 2)).toBe("2025-11-30");
  });

  it("counts only the sick days inside the window, each day once", () => {
    const r = sickEntitlementOn({
      employerStartDate: "2020-01-01", date: "2026-11-15",
      sickDates: ["2025-11-15", "2025-11-16", "2026-03-03", "2026-03-03", "2026-11-15", "2026-11-16"],
      workDates: days("2025-11-16", "2026-11-15"),
    });
    expect(r.ok && r.usedDates).toEqual(["2025-11-16", "2026-03-03", "2026-11-15"]);
    expect(r.ok && r.usedDays).toBe(3);
  });
});

describe("first year: two days per month worked", () => {
  it("accrues 2 × full months for someone working every weekday", () => {
    // Mon 2.3.2026 → Sun 15.11.2026 is exactly 37 weeks: 185 weekdays → 5,0 days a week.
    const r = sickEntitlementOn({ employerStartDate: "2026-03-02", date: "2026-11-15", sickDates: ["2026-06-10", "2026-06-11", "2026-09-01"], workDates: weekdays("2026-03-02", "2026-11-15") });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tier).toBe("first_year");
    expect(r.companyMonths).toBe(8);
    expect(r.avgDaysPerWeek).toBe(5);
    expect(r.patternFactor).toBe(1);
    expect(r.fullWeekDays).toBe(16);
    expect(r.entitledDays).toBe(16);
    expect(r.fullPayDays).toBe(16);
    expect(r.dayPayDays).toBe(0);
    expect(r.usedDays).toBe(3);
    expect(r.remainingDays).toBe(13);
    expect(r.exhausted).toBe(false);
    expect(r.nextDayBasis).toBe("full");
  });

  it("scales the days to the shifts actually worked: two nights a week → 2/5 (SA's method)", () => {
    const work = friSat("2026-03-02", "2026-11-15");
    const r = sickEntitlementOn({ employerStartDate: "2026-03-02", date: "2026-11-15", sickDates: [], workDates: work });
    expect(r.ok && r.avgDaysPerWeek).toBe(2);
    expect(r.ok && r.patternFactor).toBe(0.4);
    expect(r.ok && r.entitledDays).toBe(6.4);
    const used = sickEntitlementOn({ employerStartDate: "2026-03-02", date: "2026-11-15", sickDates: ["2026-05-01", "2026-05-02", "2026-05-08", "2026-05-09", "2026-10-02", "2026-10-03"], workDates: work });
    expect(used.ok && used.usedDays).toBe(6);
    expect(used.ok && used.remainingDays).toBe(0.4);
    expect(used.ok && used.exhausted).toBe(true);
    expect(used.ok && used.nextDayBasis).toBe("none");
  });

  it("has nothing before the first month is worked, and takes a full week while the history is short", () => {
    const r = sickEntitlementOn({ employerStartDate: "2026-11-01", date: "2026-11-20", sickDates: [], workDates: ["2026-11-06", "2026-11-07"] });
    expect(r.ok && r.companyMonths).toBe(0);
    expect(r.ok && r.avgDaysPerWeek).toBeNull();
    expect(r.ok && r.patternFactor).toBe(1);
    expect(r.ok && r.entitledDays).toBe(0);
    expect(r.ok && r.exhausted).toBe(true);
  });

  it("moves to the one-year tier on the anniversary", () => {
    const work = days("2025-11-15", "2026-11-15");
    const before = sickEntitlementOn({ employerStartDate: "2025-11-15", date: "2026-11-14", sickDates: [], workDates: work });
    const on = sickEntitlementOn({ employerStartDate: "2025-11-15", date: "2026-11-15", sickDates: [], workDates: work });
    expect(before.ok && [before.tier, before.companyMonths, before.fullWeekDays]).toEqual(["first_year", 11, 22]);
    expect(on.ok && [on.tier, on.companyMonths, on.fullWeekDays]).toEqual(["y1", 12, 21.67]);
  });
});

describe("after one, two, three and five years", () => {
  const work = days("2025-11-16", "2026-11-15"); // every day → the factor caps at 1
  const at = (employerStartDate: string, sickDates: string[] = []) => sickEntitlementOn({ employerStartDate, date: "2026-11-15", sickDates, workDates: work });

  it("one month on staðgengilslaun after a year", () => {
    const r = at("2025-06-01");
    expect(r.ok && [r.tier, r.fullPayDays, r.dayPayDays, r.entitledDays]).toEqual(["y1", 21.67, 0, 21.67]);
    expect(r.ok && r.patternFactor).toBe(1);
  });

  it("adds a month on dagvinnulaun after two years; the full-pay month is used first", () => {
    const r = at("2024-06-01");
    expect(r.ok && [r.tier, r.fullPayDays, r.dayPayDays, r.entitledDays]).toEqual(["y2", 21.67, 21.67, 43.34]);
    const used = at("2024-06-01", days("2026-01-05", "2026-01-26")); // 22 sick days
    expect(used.ok && used.usedDays).toBe(22);
    expect(used.ok && used.remainingFullPayDays).toBe(0);
    expect(used.ok && used.remainingDays).toBe(21.34);
    expect(used.ok && used.nextDayBasis).toBe("day");
    expect(used.ok && used.exhausted).toBe(false);
  });

  it("two months on dagvinnulaun after three years, and four months in all after five", () => {
    const y3 = at("2023-06-01");
    expect(y3.ok && [y3.tier, y3.fullPayDays, y3.dayPayDays, y3.entitledDays]).toEqual(["y3", 21.67, 43.34, 65.01]);
    const y5 = at("2021-06-01");
    expect(y5.ok && [y5.tier, y5.fullPayDays, y5.dayPayDays, y5.entitledDays]).toEqual(["y5", 43.34, 43.34, 86.68]);
    expect(y5.ok && y5.tierLabel.is).toBe("eftir 5 ára starf");
  });

  it("ignores sick days older than the window when deducting", () => {
    const r = at("2024-06-01", [...days("2025-10-01", "2025-11-15"), "2026-02-02"]);
    expect(r.ok && r.usedDays).toBe(1);
  });
});

describe("without an employer start date", () => {
  it("cannot say what the right is but still counts the days used", () => {
    const r = sickEntitlementOn({ employerStartDate: null, date: "2026-11-15", sickDates: ["2026-10-01", "2025-01-01"], workDates: [] });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toBe("missing_employer_start_date");
    expect(r.usedDays).toBe(1);
    expect(r.windowFrom).toBe("2025-11-16");
  });
});
