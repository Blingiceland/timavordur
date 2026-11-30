import { describe, it, expect } from "vitest";
import { buildSkriftirCsv, canChangeEntry, isActiveEntry, SKRIFTIR_COLUMNS, totalsByUid, type SkriftEntry } from "./skriftir";

const entry = (over: Partial<SkriftEntry> = {}): SkriftEntry => ({
  id: "e1", uid: "anna", name: "Anna", date: "2026-11-28", item: "Bjór", amountCents: 1_200_00,
  createdBy: "anna", createdAt: "2026-11-28T22:15:00.000Z", replaces: null, supersededBy: null, voidedAt: null, voidedBy: null, ...over,
});
const NOW = Date.parse("2026-11-28T23:30:00Z");

describe("canChangeEntry — who may correct or remove a tab entry", () => {
  it("the person it is about may, on the day it was recorded", () => {
    expect(canChangeEntry(entry(), { uid: "anna", role: "staff" }, NOW)).toBe(true);
    expect(canChangeEntry(entry(), { uid: "anna", role: "staff" }, Date.parse("2026-11-29T00:05:00Z"))).toBe(false);
  });
  it("nobody else below manager may", () => {
    expect(canChangeEntry(entry(), { uid: "bjorn", role: "staff" }, NOW)).toBe(false);
  });
  it("a manager, admin or owner may at any time", () => {
    const later = Date.parse("2026-12-20T12:00:00Z");
    expect(canChangeEntry(entry(), { uid: "mgr", role: "manager" }, later)).toBe(true);
    expect(canChangeEntry(entry(), { uid: "own", role: "owner" }, later)).toBe(true);
  });
  it("an entry that was already corrected or removed cannot be changed again", () => {
    expect(canChangeEntry(entry({ supersededBy: "e2" }), { uid: "own", role: "owner" }, NOW)).toBe(false);
    expect(canChangeEntry(entry({ voidedAt: "2026-11-28T23:00:00Z" }), { uid: "own", role: "owner" }, NOW)).toBe(false);
  });
});

describe("totalsByUid — what the bookkeeper gets", () => {
  it("sums only the entries that still stand, per employee", () => {
    const entries = [
      entry(), entry({ id: "e2", amountCents: 800_00 }),
      entry({ id: "old", amountCents: 5_000_00, supersededBy: "e2" }),
      entry({ id: "gone", amountCents: 9_000_00, voidedAt: "2026-11-28T23:00:00Z" }),
      entry({ id: "b1", uid: "bjorn", name: "Björn", amountCents: 450_00 }),
    ];
    expect(entries.filter(isActiveEntry).map((e) => e.id)).toEqual(["e1", "e2", "b1"]);
    const t = totalsByUid(entries);
    expect(t.get("anna")).toEqual({ name: "Anna", count: 2, amountCents: 2_000_00 });
    expect(t.get("bjorn")).toEqual({ name: "Björn", count: 1, amountCents: 450_00 });
  });
});

describe("buildSkriftirCsv — Excel file for the bookkeeper", () => {
  it("one row per standing entry, a SAMTALS row per employee, BOM, semicolons, decimal comma", () => {
    const csv = buildSkriftirCsv("2026-10", [
      { uid: "anna", name: "=Anna", kennitala: "0101902349", entries: [entry(), entry({ id: "e2", item: "Pizza; stór", amountCents: 2_490_00 }), entry({ id: "gone", voidedAt: "x" })] },
      { uid: "bjorn", name: "Björn", kennitala: "", entries: [] },
    ]);
    expect(csv.startsWith("﻿")).toBe(true);
    const rows = csv.slice(1).trim().split("\r\n");
    expect(rows[0]).toBe(SKRIFTIR_COLUMNS.join(";"));
    expect(rows[1]).toBe("2026-10;'=Anna;0101902349;2026-11-28;Bjór;1200,00;anna");
    expect(rows[2]).toBe('2026-10;\'=Anna;0101902349;2026-11-28;"Pizza; stór";2490,00;anna');
    expect(rows[3]).toBe("2026-10;'=Anna;0101902349;;SAMTALS;3690,00;");
    expect(rows[4]).toBe("2026-10;Björn;;;SAMTALS;0,00;");
    expect(rows).toHaveLength(5);
  });
});
