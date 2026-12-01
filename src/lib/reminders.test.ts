import { describe, expect, it } from "vitest";
import { dueReminders, type PlannedLite, type PunchStateLite } from "./reminders";

const at = (s: string) => Date.parse(`${s}:00Z`);
const shift: PlannedLite = { id: "tmpl_abc_2026-12-04", uid: "u1", name: "Anna", date: "2026-12-04", startTime: "19:00", endTime: "03:00" };
const none: PunchStateLite[] = [];
const state = (over: Partial<PunchStateLite>): PunchStateLite => ({ uid: "u1", open: false, lastAt: null, openSince: null, ...over });

describe("shift_start — before a planned shift the person has not clocked in for", () => {
  it("falls due inside the 10-minute lead, not before and not after the start", () => {
    expect(dueReminders({ now: at("2026-12-04T18:49"), shifts: [shift], states: none })).toEqual([]);
    const due = dueReminders({ now: at("2026-12-04T18:51"), shifts: [shift], states: none });
    expect(due.map((d) => [d.id, d.kind, d.uid])).toEqual([["start_tmpl_abc_2026-12-04", "shift_start", "u1"]]);
    expect(due[0].shift).toMatchObject({ id: shift.id, startAt: at("2026-12-04T19:00"), endAt: at("2026-12-05T03:00") });
    expect(dueReminders({ now: at("2026-12-04T19:00"), shifts: [shift], states: none })).toEqual([]);
  });
  it("is not sent when the person already clocked in (any punch within 3 h before the start)", () => {
    const now = at("2026-12-04T18:55");
    expect(dueReminders({ now, shifts: [shift], states: [state({ open: true, lastAt: at("2026-12-04T18:50"), openSince: at("2026-12-04T18:50") })] })).toEqual([]);
    // An old punch (a shift earlier in the day) does not count.
    expect(dueReminders({ now, shifts: [shift], states: [state({ lastAt: at("2026-12-04T14:00") })] }).map((d) => d.kind)).toEqual(["shift_start"]);
  });
  it("is never sent for a shift the person is off sick from", () => {
    const now = at("2026-12-04T18:55");
    expect(dueReminders({ now, shifts: [shift], states: none, sick: [{ uid: "u1", start: at("2026-12-04T19:00"), end: at("2026-12-05T03:00"), shiftId: shift.id }] })).toEqual([]);
    // Recorded by hand with overlapping times, no shiftId.
    expect(dueReminders({ now, shifts: [shift], states: none, sick: [{ uid: "u1", start: at("2026-12-04T20:00"), end: at("2026-12-04T23:00") }] })).toEqual([]);
    // Another person being sick changes nothing.
    expect(dueReminders({ now, shifts: [shift], states: none, sick: [{ uid: "u2", start: at("2026-12-04T19:00"), end: at("2026-12-05T03:00") }] }).length).toBe(1);
  });
  it("is sent once: an id already delivered is skipped", () => {
    expect(dueReminders({ now: at("2026-12-04T18:55"), shifts: [shift], states: none, sent: new Set(["start_tmpl_abc_2026-12-04"]) })).toEqual([]);
  });
});

describe("no_show — to the managers when nobody clocked in after the start", () => {
  it("falls due 15 minutes after the start and goes stale after 90", () => {
    expect(dueReminders({ now: at("2026-12-04T19:14"), shifts: [shift], states: none })).toEqual([]);
    expect(dueReminders({ now: at("2026-12-04T19:15"), shifts: [shift], states: none }).map((d) => [d.id, d.kind])).toEqual([["noshow_tmpl_abc_2026-12-04", "no_show"]]);
    expect(dueReminders({ now: at("2026-12-04T20:30"), shifts: [shift], states: none })).toEqual([]);
  });
  it("is not sent when the person clocked in, even late", () => {
    expect(dueReminders({ now: at("2026-12-04T19:20"), shifts: [shift], states: [state({ open: true, lastAt: at("2026-12-04T19:12"), openSince: at("2026-12-04T19:12") })] })).toEqual([]);
  });
  it("handles a shift planned yesterday that crosses midnight", () => {
    const late: PlannedLite = { ...shift, id: "s9", date: "2026-12-04", startTime: "23:00", endTime: "04:00" };
    expect(dueReminders({ now: at("2026-12-05T00:10"), shifts: [late], states: none }).map((d) => d.kind)).toEqual(["no_show"]);
  });
});

describe("forgot_out — still clocked in long after the shift", () => {
  const open = state({ open: true, lastAt: at("2026-12-04T18:55"), openSince: at("2026-12-04T18:55") });
  it("falls due 30 minutes after the planned end of the shift the punch-in belongs to", () => {
    expect(dueReminders({ now: at("2026-12-05T03:29"), shifts: [shift], states: [open] })).toEqual([]);
    const due = dueReminders({ now: at("2026-12-05T03:30"), shifts: [shift], states: [open] });
    expect(due.map((d) => [d.id, d.kind, d.openSince])).toEqual([[`out_u1_${at("2026-12-04T18:55")}`, "forgot_out", at("2026-12-04T18:55")]]);
    expect(due[0].shift?.id).toBe(shift.id);
    expect(due[0].name).toBe("Anna");
  });
  it("without a planned shift it falls due after 12 hours", () => {
    const noPlan = state({ open: true, lastAt: at("2026-12-04T10:00"), openSince: at("2026-12-04T10:00") });
    expect(dueReminders({ now: at("2026-12-04T21:59"), shifts: [], states: [noPlan] })).toEqual([]);
    const due = dueReminders({ now: at("2026-12-04T22:00"), shifts: [], states: [noPlan] });
    expect(due.map((d) => [d.kind, d.shift])).toEqual([["forgot_out", null]]);
  });
  it("a closed state or a delivered id never fires", () => {
    expect(dueReminders({ now: at("2026-12-05T05:00"), shifts: [shift], states: [state({ lastAt: at("2026-12-05T03:05") })] })).toEqual([]);
    expect(dueReminders({ now: at("2026-12-05T05:00"), shifts: [shift], states: [open], sent: new Set([`out_u1_${at("2026-12-04T18:55")}`]) })).toEqual([]);
  });
});
