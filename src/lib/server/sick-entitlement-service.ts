// Veikindaréttur for one employee on one day: gathers the dates the pure
// calculation needs — the employer start date from the terms, the paid sick days
// and the worked shift days of the 12 months ending on that day.

import { Timestamp } from "firebase-admin/firestore";
import { pairPunches, type PunchLite } from "../payroll/punches";
import { sickEntitlementOn, sickWindowFrom, type SickEntitlementInput, type SickEntitlementResult } from "../payroll/sick-entitlement";
import { termsForDate, type EmploymentTerms } from "../payroll/terms";
import { loadAbsences } from "./absences-store";
import { punchCol } from "./refs";
import { loadTermsByUid } from "./terms-store";

const DAY = 24 * 3_600_000;
const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The employer start date that counts on `date`: from the terms in force, else the latest recorded. */
function startDateFrom(records: EmploymentTerms[], date: string): string | null {
  const live = records.filter((r) => r.status !== "void");
  const latest = [...live].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.recordedAt.localeCompare(a.recordedAt))[0] ?? null;
  return (termsForDate(live, date) ?? latest)?.employerStartDate ?? null;
}

/** One employee's live punches in [from, to) — by uid, so a year costs only that employee's records. */
async function loadOwnPunches(companyId: string, uid: string, from: number, to: number): Promise<PunchLite[]> {
  const snap = await punchCol(companyId)
    .where("uid", "==", uid)
    .where("timestamp", ">=", Timestamp.fromMillis(from))
    .where("timestamp", "<", Timestamp.fromMillis(to))
    .orderBy("timestamp", "asc")
    .get();
  const out: PunchLite[] = [];
  for (const d of snap.docs) {
    const p = d.data();
    if ((p.type !== "in" && p.type !== "out") || p.supersededBy) continue;
    out.push({ id: d.id, type: p.type, at: p.timestamp.toMillis() });
  }
  return out;
}

export async function sickEntitlementFor(companyId: string, uid: string, date: string): Promise<{ entitlement: SickEntitlementResult; input: SickEntitlementInput }> {
  const from = Date.parse(`${sickWindowFrom(date)}T00:00:00Z`);
  const to = Date.parse(`${date}T00:00:00Z`) + DAY;
  const [terms, absences, punches] = await Promise.all([
    loadTermsByUid(companyId, [uid]),
    loadAbsences(companyId, from, to, [uid]),
    loadOwnPunches(companyId, uid, from - DAY, to), // a day's margin for a night shift that began before the window
  ]);
  const input: SickEntitlementInput = {
    employerStartDate: startDateFrom(terms.get(uid) ?? [], date),
    date,
    sickDates: (absences.get(uid) ?? []).map((a) => a.date),
    workDates: pairPunches(punches, Date.now()).shifts.map((s) => dateOf(s.start)),
  };
  return { entitlement: sickEntitlementOn(input), input };
}
