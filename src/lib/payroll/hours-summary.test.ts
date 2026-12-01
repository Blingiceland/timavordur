import { describe, it, expect } from "vitest";
import { addSummary, buildHoursSummaryCsv, summarizeByDay, summarizeLines, SUMMARY_COLUMNS } from "./hours-summary";
import type { PayLine } from "./calculate";

const HOUR = 3_600_000;
const line = (sourceId: string, kind: PayLine["kind"], start: string, hours: number, over: Partial<PayLine> = {}): PayLine => ({
  date: start.slice(0, 10), start, end: new Date(Date.parse(start) + hours * HOUR).toISOString(), durationMs: hours * HOUR, kind, overtime: false, pct: 0,
  rateCents: 300_000, amountCents: Math.round(hours * 300_000), labelIs: "", labelEn: "", versionId: "2026-04", versionStatus: "verified", termsId: "t",
  wageClass: 6, step: "start", basis: "minimum", sourceId, punchIds: [`${sourceId}_in`, `${sourceId}_out`], estimate: false, orlofEligible: true, orlofBp: 1017, ...over,
});

// Friday 16:00–03:20 (one shift, three windows) and Saturday 21:00–03:00.
const friday = [line("f", "day", "2026-10-30T16:00:00Z", 1), line("f", "evening", "2026-10-30T17:00:00Z", 7), line("f", "bar_night", "2026-10-31T00:00:00Z", 3 + 20 / 60)];
const saturday = [line("s", "weekend", "2026-10-31T21:00:00Z", 3), line("s", "bar_night", "2026-11-01T00:00:00Z", 3)];

describe("summarizeLines — DV / 33% / 45% / 55% columns", () => {
  it("puts each window in its column and every hour in the total", () => {
    const s = summarizeLines([...friday, ...saturday]);
    expect([s.day, s.p33, s.p45, s.p90, s.overtime]).toEqual([1, 7, 3, 0, 0]);
    expect(s.p55).toBeCloseTo(6 + 20 / 60, 9);
    expect(s.total).toBeCloseTo(17 + 20 / 60, 9);
    expect(s.grossCents).toBe(Math.round((17 + 20 / 60) * 300_000));
  });

  it("counts weekly overtime and day-worker overtime as overtime, not in the window column", () => {
    const s = summarizeLines([line("a", "weekend", "2026-10-31T12:00:00Z", 2, { overtime: true }), line("b", "day_overtime", "2026-11-02T18:00:00Z", 1)]);
    expect([s.p45, s.overtime, s.total]).toEqual([0, 3, 3]);
  });

  it("adds period-level amounts to the pay but not to the hours, and gives no pay once a line is unpriced", () => {
    const salary = line("m", "salary", "2026-10-25T00:00:00Z", 0, { amountCents: 50_000_000 });
    expect(summarizeLines([...friday, salary]).grossCents).toBe(Math.round((11 + 20 / 60) * 300_000) + 50_000_000);
    expect(summarizeLines([...friday, salary]).total).toBeCloseTo(11 + 20 / 60, 9);
    expect(summarizeLines([...friday, line("x", "day", "2026-11-02T10:00:00Z", 1, { amountCents: null, rateCents: null })]).grossCents).toBeNull();
  });

  it("addSummary combines employees into the company row", () => {
    const a = summarizeLines(friday), b = summarizeLines(saturday);
    expect(addSummary(a, b).total).toBeCloseTo(a.total + b.total, 9);
    expect(addSummary(a, { ...b, grossCents: null }).grossCents).toBeNull();
  });
});

describe("sick leave keeps the shift's premium split", () => {
  // A sick Friday 18:00–01:00: evening 6 h at 33 %, bar night 1 h at 55 %.
  const sickShift = [line("absence:a1", "evening", "2026-10-30T18:00:00Z", 6, { absence: "sick" }), line("absence:a1", "bar_night", "2026-10-31T00:00:00Z", 1, { absence: "sick" })];

  it("counts sick hours in their own window columns, in the sick total and in the total — never in the worked window columns", () => {
    const s = summarizeLines([...friday, ...sickShift]);
    expect([s.day, s.p33, s.p45, s.p90, s.overtime]).toEqual([1, 7, 0, 0, 0]);
    expect(s.p55).toBeCloseTo(3 + 20 / 60, 9);
    expect([s.sickDay, s.sick33, s.sick45, s.sick55, s.sick90]).toEqual([0, 6, 0, 1, 0]);
    expect(s.sick).toBe(7);
    expect(s.total).toBeCloseTo(18 + 20 / 60, 9);
  });

  it("a sick weekend afternoon, holiday, day or stórhátíð line lands in the matching sick column", () => {
    const s = summarizeLines([
      line("absence:b", "weekend", "2026-10-31T14:00:00Z", 2, { absence: "sick" }), line("absence:c", "helgidagur", "2026-12-25T14:00:00Z", 3, { absence: "sick" }),
      line("absence:d", "day", "2026-11-02T10:00:00Z", 4, { absence: "sick" }), line("absence:e", "storhatid", "2026-12-24T14:00:00Z", 1, { absence: "sick" }),
    ]);
    expect([s.sickDay, s.sick33, s.sick45, s.sick55, s.sick90, s.sick, s.total, s.p45, s.day]).toEqual([4, 0, 5, 0, 1, 10, 10, 0, 0]);
  });

  it("addSummary carries the sick columns and the CSV writes them after veikindi", () => {
    const a = summarizeLines(sickShift), b = summarizeLines(sickShift);
    expect([addSummary(a, b).sick33, addSummary(a, b).sick55, addSummary(a, b).sick]).toEqual([12, 2, 14]);
    const calc = { lines: sickShift } as unknown as Parameters<typeof buildHoursSummaryCsv>[1][number]["calc"];
    const rows = buildHoursSummaryCsv("2026-10", [{ uid: "u", name: "Anna", kennitala: "0101902349", calc }]).slice(1).trim().split("\r\n");
    expect(SUMMARY_COLUMNS.slice(10, 16)).toEqual(["veikindi", "veikindi_dv", "veikindi_33", "veikindi_45", "veikindi_55", "veikindi_90"]);
    expect(rows[1]).toBe("2026-10;Anna;0101902349;2026-10-30;0,00;0,00;0,00;0,00;0,00;0,00;7,00;0,00;6,00;0,00;1,00;0,00;7,00;21000,00");
  });
});

describe("summarizeByDay — a shift belongs to the day it started", () => {
  it("keeps the night part of Friday's shift under Friday", () => {
    const days = summarizeByDay([...saturday, ...friday, line("m", "salary", "2026-10-25T00:00:00Z", 0)]);
    expect(days.map((d) => [d.date, d.lines.length, d.summary.p55])).toEqual([["2026-10-30", 3, 3 + 20 / 60], ["2026-10-31", 2, 3]]);
  });
});

describe("buildHoursSummaryCsv", () => {
  it("writes a row per shift day and a SAMTALS row per employee", () => {
    const calc = { lines: [...friday, ...saturday] } as unknown as Parameters<typeof buildHoursSummaryCsv>[1][number]["calc"];
    const csv = buildHoursSummaryCsv("2026-10", [{ uid: "u", name: "Anna", kennitala: "0101902349", calc }]);
    const rows = csv.slice(1).trim().split("\r\n");
    expect(rows[0]).toBe(SUMMARY_COLUMNS.join(";"));
    expect(rows[1]).toBe("2026-10;Anna;0101902349;2026-10-30;1,00;7,00;0,00;3,33;0,00;0,00;0,00;0,00;0,00;0,00;0,00;0,00;11,33;34000,00");
    expect(rows[3]).toBe("2026-10;Anna;0101902349;SAMTALS;1,00;7,00;3,00;6,33;0,00;0,00;0,00;0,00;0,00;0,00;0,00;0,00;17,33;52000,00");
    expect(rows).toHaveLength(4);
  });
});
