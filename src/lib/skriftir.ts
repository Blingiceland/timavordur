// Skriftir: what staff write on their own tab at the bar (an item and its price),
// settled through payroll. Entries are never edited in place: a correction writes
// a new entry that supersedes the old one and a removal voids it, so the owner
// sees every change. The bookkeeper gets the total per pay period.

import { atLeast } from "./staff-policy";
import type { Role } from "./types";
import { csvNumber, csvText } from "./payroll/csv";

export interface SkriftEntry {
  id: string;
  uid: string;
  name: string;
  /** The day it was consumed (YYYY-MM-DD, Icelandic time). */
  date: string;
  item: string;
  amountCents: number;
  createdBy: string;
  /** ISO server time; the person it is about may change the entry until that day ends. */
  createdAt: string;
  /** The entry this one corrected. */
  replaces: string | null;
  /** Set when a later entry corrected this one. */
  supersededBy: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
}

/** An entry that still counts: neither corrected nor removed. */
export const isActiveEntry = (e: SkriftEntry): boolean => !e.supersededBy && !e.voidedAt;

/**
 * Who may correct or remove an entry: a manager (or above) at any time; the person
 * it is about on the day it was recorded. An entry already corrected or removed
 * is history and cannot be changed again.
 */
export function canChangeEntry(e: SkriftEntry, actor: { uid: string; role: Role }, now: number): boolean {
  if (!isActiveEntry(e)) return false;
  if (atLeast(actor.role, "manager")) return true;
  return e.uid === actor.uid && e.createdAt.slice(0, 10) === new Date(now).toISOString().slice(0, 10);
}

/** Standing entries summed per employee. */
export function totalsByUid(entries: SkriftEntry[]): Map<string, { name: string; count: number; amountCents: number }> {
  const out = new Map<string, { name: string; count: number; amountCents: number }>();
  for (const e of entries) {
    if (!isActiveEntry(e)) continue;
    const t = out.get(e.uid) ?? { name: e.name, count: 0, amountCents: 0 };
    t.count += 1;
    t.amountCents += e.amountCents;
    if (e.name) t.name = e.name;
    out.set(e.uid, t);
  }
  return out;
}

export const SKRIFTIR_COLUMNS = ["timabil", "nafn", "kennitala", "dagsetning", "vara", "verd_kr", "skrad_af"] as const;

/**
 * CSV for the bookkeeper: one row per standing entry and a SAMTALS row per
 * employee. Same encoding as the payroll CSV (BOM, ";", CRLF, decimal comma,
 * formula-escaped text).
 */
export function buildSkriftirCsv(periodKey: string, rows: { uid: string; name: string; kennitala: string; entries: SkriftEntry[] }[]): string {
  const lines: string[] = [SKRIFTIR_COLUMNS.join(";")];
  for (const r of rows) {
    const standing = r.entries.filter(isActiveEntry).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
    for (const e of standing) {
      lines.push([csvText(periodKey), csvText(r.name), csvText(r.kennitala), csvText(e.date), csvText(e.item), csvNumber(e.amountCents / 100, 2), csvText(e.createdBy)].join(";"));
    }
    const total = standing.reduce((s, e) => s + e.amountCents, 0);
    lines.push([csvText(periodKey), csvText(r.name), csvText(r.kennitala), "", "SAMTALS", csvNumber(total / 100, 2), ""].join(";"));
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}
