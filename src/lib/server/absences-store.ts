// Absences paid as if worked (tv_companies/{id}/absences): sick shifts recorded by
// a manager. Append-only in spirit — a removal marks the record void and keeps it.

import { Timestamp } from "firebase-admin/firestore";
import type { AbsenceInterval, AbsenceKind } from "../payroll/absences";
import { absencesCol } from "./refs";

export interface AbsenceRecord {
  id: string;
  uid: string;
  name: string;
  kind: AbsenceKind;
  /** The day the shift would have started. */
  date: string;
  startTime: string;
  endTime: string;
  startAt: number;
  endAt: number;
  note: string;
  /** Recorded although the sick-leave entitlement was already used up (the manager confirmed). */
  beyondEntitlement: boolean;
  /** The planned shift (schedule id) the sick day stands in for, when it was recorded from the plan. */
  shiftId: string | null;
  status: "active" | "void";
  createdBy: string;
  createdAt: string;
  voidedBy: string | null;
  voidedAt: string | null;
  voidReason: string | null;
}

const iso = (v: unknown) => (typeof v === "string" ? v : (v as { toDate?: () => Date })?.toDate?.().toISOString() ?? "");

export function absenceFromDoc(id: string, d: FirebaseFirestore.DocumentData): AbsenceRecord {
  return {
    id, uid: d.uid, name: d.name ?? "", kind: d.kind === "sick" ? "sick" : "sick", date: d.date, startTime: d.startTime, endTime: d.endTime,
    startAt: d.startAt?.toMillis?.() ?? Date.parse(d.startAt), endAt: d.endAt?.toMillis?.() ?? Date.parse(d.endAt),
    note: d.note ?? "", beyondEntitlement: d.beyondEntitlement === true, shiftId: typeof d.shiftId === "string" ? d.shiftId : null, status: d.status === "void" ? "void" : "active",
    createdBy: d.createdBy ?? "", createdAt: iso(d.createdAt), voidedBy: d.voidedBy ?? null, voidedAt: d.voidedAt ? iso(d.voidedAt) : null, voidReason: d.voidReason ?? null,
  };
}

export const toInterval = (a: AbsenceRecord): AbsenceInterval => ({ id: a.id, kind: a.kind, start: a.startAt, end: a.endAt });

/** Active absences that start in [from, to), by employee. A shift is at most 16 h, so a day's margin before `from` covers the stragglers. */
export async function loadAbsences(companyId: string, from: number, to: number, uids?: string[]): Promise<Map<string, AbsenceRecord[]>> {
  const snap = await absencesCol(companyId)
    .where("startAt", ">=", Timestamp.fromMillis(from - 24 * 3_600_000))
    .where("startAt", "<", Timestamp.fromMillis(to))
    .orderBy("startAt", "asc")
    .get();
  const out = new Map<string, AbsenceRecord[]>();
  for (const d of snap.docs) {
    const a = absenceFromDoc(d.id, d.data());
    if (a.status !== "active" || a.endAt <= from) continue;
    if (uids && !uids.includes(a.uid)) continue;
    if (!out.has(a.uid)) out.set(a.uid, []);
    out.get(a.uid)!.push(a);
  }
  return out;
}
