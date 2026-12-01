import { describe, expect, it } from "vitest";
import type { PayLine } from "./calculate";
import { issueText, orlofBpOf, payRows, projectPay } from "./pay-summary";

const H = 3_600_000;
const line = (over: Partial<PayLine>): PayLine => ({
  date: "2026-12-04", start: "2026-12-04T19:00:00.000Z", end: "2026-12-04T20:00:00.000Z", durationMs: H, kind: "day", overtime: false, pct: 0,
  rateCents: 300_000, amountCents: 300_000, labelIs: "Dagvinna", labelEn: "Day", versionId: "v1", versionStatus: "verified", termsId: "t1",
  wageClass: 6, step: "1", basis: "minimum", sourceId: "s1", punchIds: [], estimate: false, orlofEligible: true, orlofBp: 1017, absence: null, ...over,
});

describe("payRows — the period folded into payslip rows", () => {
  it("groups by window in payslip order, sick leave apart, and sums hours and kr", () => {
    const rows = payRows([
      line({ kind: "evening", amountCents: 399_000 }),
      line({ kind: "day", durationMs: 2 * H, amountCents: 600_000 }),
      line({ kind: "bar_night", durationMs: H / 2, amountCents: 232_500 }),
      line({ kind: "night", absence: "sick", amountCents: 435_000 }),
      line({ kind: "day", absence: "sick", amountCents: 300_000 }),
      line({ kind: "night", amountCents: 435_000 }),
    ]);
    expect(rows.map((r) => [r.key, r.hours, r.amountCents])).toEqual([
      ["day", 2, 600_000],
      ["p33", 1, 399_000],
      ["p45", 1, 435_000],
      ["p55", 0.5, 232_500],
      ["sick", 2, 735_000],
    ]);
    expect(rows[0]).toMatchObject({ labelIs: "Dagvinna", labelEn: "Day rate" });
  });
  it("keeps salary, additions and adjustments as their own rows and leaves empty rows out", () => {
    const rows = payRows([
      line({ kind: "salary", durationMs: 0, amountCents: 50_000_000, labelIs: "Mánaðarlaun" }),
      line({ kind: "adjustment", durationMs: 0, amountCents: -1_500_000 }),
      line({ kind: "fixed_addition", durationMs: 0, amountCents: 0 }),
    ]);
    expect(rows.map((r) => [r.key, r.amountCents])).toEqual([["salary", 50_000_000], ["adjustment", -1_500_000]]);
  });
  it("turns a row null as soon as one of its lines is unpriced, other rows stay", () => {
    const rows = payRows([line({ kind: "day" }), line({ kind: "day", amountCents: null, rateCents: null }), line({ kind: "evening", amountCents: 399_000 })]);
    expect(rows.map((r) => [r.key, r.hours, r.amountCents])).toEqual([["day", 2, null], ["p33", 1, 399_000]]);
  });
});

describe("projectPay — the planned shifts still ahead", () => {
  it("adds hours and kr, null when any shift is unpriced", () => {
    expect(projectPay([{ hours: 8, grossCents: 4_100_000 }, { hours: 6.5, grossCents: 3_000_000 }])).toEqual({ shifts: 2, hours: 14.5, grossCents: 7_100_000 });
    expect(projectPay([{ hours: 8, grossCents: 4_100_000 }, { hours: 6, grossCents: null }])).toEqual({ shifts: 2, hours: 14, grossCents: null });
    expect(projectPay([])).toEqual({ shifts: 0, hours: 0, grossCents: 0 });
  });
});

describe("orlof rate and issue wording", () => {
  it("reports the orlof rate most of the eligible time was earned at", () => {
    expect(orlofBpOf([line({ orlofBp: 1017 }), line({ orlofBp: 1159, durationMs: 3 * H }), line({ kind: "salary", orlofEligible: false, orlofBp: 0 })])).toBe(1159);
    expect(orlofBpOf([line({ kind: "salary", orlofEligible: false })])).toBeNull();
  });
  it("explains known issues in both languages and falls back to the code", () => {
    expect(issueText("missing_terms", "is")).toContain("vaktstjóra");
    expect(issueText("unverified_rate_version", "en")).toContain("not yet verified");
    expect(issueText("something_new", "is")).toBe("something_new");
  });
});
