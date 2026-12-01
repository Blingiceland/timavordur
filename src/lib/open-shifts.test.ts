import { describe, expect, it } from "vitest";
import { canClaim, isOpenShift, type ShiftLite } from "./open-shifts";

const at = (s: string) => Date.parse(`${s}:00Z`);
const open: ShiftLite = { id: "o1", uid: "", date: "2026-12-11", startTime: "19:00", endTime: "03:00", status: "open" };
const mine = (over: Partial<ShiftLite>): ShiftLite => ({ id: "m1", uid: "u1", date: "2026-12-11", startTime: "11:00", endTime: "15:00", status: "scheduled", ...over });
const now = at("2026-12-10T12:00");

describe("canClaim — taking an open shift", () => {
  it("allows a free evening, with a proper break or proper rest around it", () => {
    expect(canClaim({ shift: open, mine: [], now })).toEqual({ ok: true });
    // 15:00–19:00 is a 4 h gap: a break inside one working day.
    expect(canClaim({ shift: open, mine: [mine({})], now })).toEqual({ ok: true });
    // Next shift the following evening: 16 h rest.
    expect(canClaim({ shift: open, mine: [mine({ date: "2026-12-12", startTime: "19:00", endTime: "23:00" })], now })).toEqual({ ok: true });
  });
  it("refuses a shift that is not open, already started, or overlapping one of mine", () => {
    expect(canClaim({ shift: { ...open, uid: "u9", status: "scheduled" }, mine: [], now })).toEqual({ ok: false, error: "shift_not_open" });
    expect(canClaim({ shift: { ...open, status: "cancelled" }, mine: [], now })).toEqual({ ok: false, error: "shift_not_open" });
    expect(canClaim({ shift: open, mine: [], now: at("2026-12-11T19:00") })).toEqual({ ok: false, error: "shift_started" });
    expect(canClaim({ shift: open, mine: [mine({ startTime: "22:00", endTime: "02:00" })], now })).toMatchObject({ ok: false, error: "overlaps_own_shift", detail: "2026-12-11 22:00–02:00" });
  });
  it("refuses when the gap to a neighbouring shift is more than a break but less than 11 hours of rest", () => {
    // Ends 13:00, open starts 19:00: 6 h — neither a break nor rest.
    expect(canClaim({ shift: open, mine: [mine({ startTime: "09:00", endTime: "13:00" })], now })).toMatchObject({ ok: false, error: "short_rest" });
    // Open ends 03:00, next starts 09:00: 6 h.
    expect(canClaim({ shift: open, mine: [mine({ date: "2026-12-12", startTime: "09:00", endTime: "13:00" })], now })).toMatchObject({ ok: false, error: "short_rest", detail: "2026-12-12 09:00–13:00" });
    // Cancelled shifts and the open shift itself do not count.
    expect(canClaim({ shift: open, mine: [mine({ startTime: "09:00", endTime: "13:00", status: "cancelled" }), { ...open }], now })).toEqual({ ok: true });
  });
  it("isOpenShift reads either the empty uid or the status", () => {
    expect(isOpenShift({ uid: "", status: "scheduled" })).toBe(true);
    expect(isOpenShift({ uid: "u1", status: "open" })).toBe(true);
    expect(isOpenShift({ uid: "u1", status: "scheduled" })).toBe(false);
  });
});
