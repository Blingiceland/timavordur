import { describe, expect, it } from "vitest";
import { absenceSpan, spansOverlap } from "./absences";

describe("absenceSpan", () => {
  it("reads a same-day shift", () => {
    const s = absenceSpan("2026-10-03", "11:00", "17:30");
    expect(new Date(s.start).toISOString()).toBe("2026-10-03T11:00:00.000Z");
    expect(new Date(s.end).toISOString()).toBe("2026-10-03T17:30:00.000Z");
  });

  it("ends a night shift the next morning", () => {
    const s = absenceSpan("2026-10-03", "20:00", "03:00"); // Nomina's sick shift, 3.10.2026
    expect(new Date(s.end).toISOString()).toBe("2026-10-04T03:00:00.000Z");
    expect((s.end - s.start) / 3_600_000).toBe(7);
  });

  it("treats an end equal to the start as a full day", () => {
    const s = absenceSpan("2026-10-03", "08:00", "08:00");
    expect((s.end - s.start) / 3_600_000).toBe(24);
  });
});

describe("spansOverlap", () => {
  const a = absenceSpan("2026-10-03", "20:00", "03:00");
  it("touching spans do not overlap, crossing ones do", () => {
    expect(spansOverlap(a, absenceSpan("2026-10-04", "03:00", "09:00"))).toBe(false);
    expect(spansOverlap(a, absenceSpan("2026-10-03", "16:00", "20:00"))).toBe(false);
    expect(spansOverlap(a, absenceSpan("2026-10-04", "02:59", "09:00"))).toBe(true);
    expect(spansOverlap(a, absenceSpan("2026-10-03", "21:00", "22:00"))).toBe(true);
  });
});
