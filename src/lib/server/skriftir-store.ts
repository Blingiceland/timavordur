// Reading skriftir (staff bar-tab entries) from Firestore. The rules are in lib/skriftir.ts.

import { periodFromKey } from "../payroll/punches";
import type { SkriftEntry } from "../skriftir";
import { skriftirCol } from "./refs";

export function entryFromDoc(id: string, d: FirebaseFirestore.DocumentData): SkriftEntry {
  return {
    id, uid: d.uid, name: d.name ?? "", date: d.date, item: d.item ?? "", amountCents: d.amountCents ?? 0,
    createdBy: d.createdBy ?? "", createdAt: typeof d.createdAt === "string" ? d.createdAt : (d.createdAt?.toDate?.().toISOString() ?? ""),
    replaces: d.replaces ?? null, supersededBy: d.supersededBy ?? null, voidedAt: d.voidedAt ?? null, voidedBy: d.voidedBy ?? null,
  };
}

/** Standing and past entries of a pay period, by day then time of entry. */
export async function loadPeriodEntries(companyId: string, key: string): Promise<SkriftEntry[]> {
  const period = periodFromKey(key);
  const snap = await skriftirCol(companyId).where("date", ">=", period.startDate).where("date", "<=", period.endDateInclusive).get();
  return snap.docs.map((d) => entryFromDoc(d.id, d.data())).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}
