// Labour cost of a date range: what the plan would cost (every scheduled shift
// priced on its own date with the person's terms) next to what the clock says
// it cost so far (worked spans and sick leave priced by the engine). Employer
// cost = gross + orlof + pension + funds + tryggingagjald (payroll/cost.ts).

import { calculateEmployeePeriod } from "../payroll/calculate";
import { employerCost } from "../payroll/cost";
import { dateRange, summarizeCost, type CostItem, type CostSummary } from "../payroll/plan-cost";
import { withBirthDateFromKennitala } from "../payroll/terms";
import type { Company } from "../types";
import { loadAbsences, toInterval } from "./absences-store";
import { loadPunches } from "./payroll-service";
import { staffCol } from "./refs";
import { estimateShift, loadSchedule } from "./schedule-service";
import { loadTermsByUid } from "./terms-store";

const DAY = 86_400_000;
const HOUR = 3_600_000;

export interface PlanCostView {
  from: string;
  to: string;
  planned: CostSummary;
  actual: CostSummary;
  /** People with planned shifts or work in the range but no priceable terms. */
  unpricedPeople: string[];
  /** Open shifts (nobody on them yet) in the range — not priced, nobody's terms to price with. */
  openShifts: number;
}

export async function planCostRange(company: Company, from: string, to: string, now = Date.now()): Promise<PlanCostView> {
  const dates = dateRange(from, to);
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`) + DAY;
  const businessType = company.businessType ?? "bar";

  const [staffSnap, terms, shifts, punches, absences] = await Promise.all([
    staffCol(company.id).get(),
    loadTermsByUid(company.id),
    loadSchedule(company.id, from, to),
    loadPunches(company.id, fromMs - DAY, toMs + DAY),
    loadAbsences(company.id, fromMs, toMs),
  ]);
  const staff = new Map(staffSnap.docs.map((d) => [d.id, { name: (d.data().name as string) || "", ssn: d.data().ssn as string | undefined }]));
  const termsOf = (uid: string) => withBirthDateFromKennitala(terms.get(uid) ?? [], staff.get(uid)?.ssn);
  const nameOf = (uid: string, fallback = "") => staff.get(uid)?.name || fallback || uid;
  const unpriced = new Set<string>();

  const openShifts = shifts.filter((s) => !s.uid).length;
  const planned: CostItem[] = shifts.filter((s) => s.uid).map((s) => {
    const e = estimateShift(s, termsOf(s.uid), businessType);
    if (e.grossCents === null) unpriced.add(nameOf(s.uid, s.name));
    return { date: s.date, uid: s.uid, name: nameOf(s.uid, s.name), hours: e.hours, grossCents: e.grossCents, costCents: e.costCents };
  });

  const actual: CostItem[] = [];
  const uids = new Set([...punches.keys(), ...absences.keys()]);
  for (const uid of uids) {
    const calc = calculateEmployeePeriod({
      uid, period: { key: `${from}_${to}`, start: fromMs, end: toMs, startDate: from, endDateInclusive: to },
      terms: termsOf(uid), businessType, now, mode: "actual",
      punches: punches.get(uid) ?? [], absences: (absences.get(uid) ?? []).map(toInterval),
      weeklyOvertimeHours: company.weeklyOvertimeHours ?? null,
    });
    for (const l of calc.lines) {
      if (l.durationMs <= 0 && (l.amountCents ?? 0) === 0) continue;
      const priced = l.amountCents !== null;
      if (!priced) unpriced.add(nameOf(uid));
      const cost = priced ? employerCost([{ date: l.date, amountCents: l.amountCents!, orlofEligible: l.orlofEligible, orlofBp: l.orlofBp }], Number(l.date.slice(0, 4))).totalCents : null;
      actual.push({ date: l.date, uid, name: nameOf(uid), hours: l.durationMs / HOUR, grossCents: l.amountCents, costCents: cost });
    }
  }

  return {
    from, to,
    planned: summarizeCost(planned, dates),
    actual: summarizeCost(actual, dates),
    unpricedPeople: [...unpriced].sort((a, b) => a.localeCompare(b, "is")),
    openShifts,
  };
}
