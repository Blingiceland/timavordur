import { describe, expect, it } from "vitest";
import { dateRange, labourShareBp, summarizeCost, type CostItem } from "./plan-cost";

const item = (over: Partial<CostItem>): CostItem => ({ date: "2026-12-07", uid: "u1", name: "Anna", hours: 8, grossCents: 4_000_000, costCents: 5_200_000, ...over });

describe("summarizeCost — a week's labour cost per day and per person", () => {
  const days = dateRange("2026-12-07", "2026-12-13");
  it("fills every date, sums hours, gross and cost, and sorts people by name", () => {
    const s = summarizeCost([
      item({}),
      item({ date: "2026-12-07", uid: "u2", name: "Jón", hours: 6, grossCents: 3_000_000, costCents: 3_900_000 }),
      item({ date: "2026-12-12", hours: 8.25, grossCents: 4_600_000, costCents: 5_980_000 }),
    ], days);
    expect(s.total).toEqual({ items: 3, hours: 22.25, grossCents: 11_600_000, costCents: 15_080_000, unpriced: 0 });
    expect(s.byDay.length).toBe(7);
    expect(s.byDay[0]).toEqual({ date: "2026-12-07", items: 2, hours: 14, grossCents: 7_000_000, costCents: 9_100_000, unpriced: 0 });
    expect(s.byDay[1]).toEqual({ date: "2026-12-08", items: 0, hours: 0, grossCents: 0, costCents: 0, unpriced: 0 });
    expect(s.byDay[5]).toMatchObject({ date: "2026-12-12", items: 1, hours: 8.25, costCents: 5_980_000 });
    expect(s.byPerson.map((p) => [p.name, p.items, p.hours, p.costCents])).toEqual([["Anna", 2, 16.25, 11_180_000], ["Jón", 1, 6, 3_900_000]]);
  });
  it("an unpriced item makes its buckets null and is counted, other buckets stay priced", () => {
    const s = summarizeCost([item({}), item({ date: "2026-12-08", uid: "u3", name: "Nýr", grossCents: null, costCents: null })], days);
    expect(s.total).toMatchObject({ items: 2, hours: 16, grossCents: null, costCents: null, unpriced: 1 });
    expect(s.byDay[0]).toMatchObject({ costCents: 5_200_000, unpriced: 0 });
    expect(s.byDay[1]).toMatchObject({ costCents: null, unpriced: 1 });
    expect(s.byPerson.find((p) => p.uid === "u3")).toMatchObject({ costCents: null, unpriced: 1 });
    expect(s.byPerson.find((p) => p.uid === "u1")).toMatchObject({ costCents: 5_200_000 });
  });
  it("items outside the dates count in the totals and per person but have no day", () => {
    const s = summarizeCost([item({ date: "2026-12-01" })], days);
    expect(s.total.items).toBe(1);
    expect(s.byDay.every((d) => d.items === 0)).toBe(true);
  });
});

describe("labourShareBp and dateRange", () => {
  it("cost over sales in basis points, null without sales", () => {
    expect(labourShareBp(1_508_000_00, 4_800_000_00)).toBe(3142);
    expect(labourShareBp(null, 4_800_000_00)).toBeNull();
    expect(labourShareBp(1_000, 0)).toBeNull();
    expect(labourShareBp(1_000, null)).toBeNull();
  });
  it("lists the dates inclusive, across a month end", () => {
    expect(dateRange("2026-11-29", "2026-12-02")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(dateRange("2026-12-07", "2026-12-07")).toEqual(["2026-12-07"]);
  });
});
