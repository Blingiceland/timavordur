// The employee's own view of their pay: the period's lines folded into a few
// rows a person recognises from the payslip (dagvinna, álag, yfirvinna,
// veikindi…), the projection from the planned shifts still ahead, and the
// engine's issues in plain words. Pure; the API fills it from the engine.

import type { PayLine } from "./calculate";
import { windowOf, type WindowColumn } from "./hours-summary";

const HOUR = 3_600_000;

export type PayRowKey = WindowColumn | "sick" | "salary" | "fixed_addition" | "adjustment" | "other";

export interface PayRow {
  key: PayRowKey;
  labelIs: string;
  labelEn: string;
  hours: number;
  /** null as soon as one line in the row could not be priced. */
  amountCents: number | null;
}

const ROW_ORDER: PayRowKey[] = ["salary", "day", "p33", "p45", "p55", "p90", "overtime", "sick", "fixed_addition", "adjustment", "other"];

const LABELS: Record<PayRowKey, [string, string]> = {
  salary: ["Mánaðarlaun", "Monthly salary"],
  day: ["Dagvinna", "Day rate"],
  p33: ["33% álag", "33% premium"],
  p45: ["45% álag", "45% premium"],
  p55: ["55% álag", "55% premium"],
  p90: ["90% álag", "90% premium"],
  overtime: ["Yfirvinna", "Overtime"],
  sick: ["Veikindi", "Sick leave"],
  fixed_addition: ["Föst viðbót", "Fixed addition"],
  adjustment: ["Leiðrétting", "Adjustment"],
  other: ["Annað", "Other"],
};

function rowKey(l: PayLine): PayRowKey {
  if (l.absence) return "sick";
  if (l.kind === "salary" || l.kind === "fixed_addition" || l.kind === "adjustment") return l.kind;
  return windowOf(l) ?? "other";
}

/** Fold the period's lines into payslip rows, in payslip order; empty rows are left out. */
export function payRows(lines: PayLine[]): PayRow[] {
  const rows = new Map<PayRowKey, PayRow>();
  for (const l of lines) {
    const key = rowKey(l);
    const row = rows.get(key) ?? { key, labelIs: LABELS[key][0], labelEn: LABELS[key][1], hours: 0, amountCents: 0 };
    row.hours += l.durationMs / HOUR;
    row.amountCents = row.amountCents === null || l.amountCents === null ? null : row.amountCents + l.amountCents;
    rows.set(key, row);
  }
  return ROW_ORDER.filter((k) => rows.has(k)).map((k) => {
    const r = rows.get(k)!;
    return { ...r, hours: Math.round(r.hours * 100) / 100 };
  }).filter((r) => r.hours > 0 || (r.amountCents ?? 0) !== 0);
}

export interface ProjectedPay {
  shifts: number;
  hours: number;
  /** null when any shift could not be priced. */
  grossCents: number | null;
}

/** What the planned shifts still ahead would add, if worked as planned. */
export function projectPay(estimates: { hours: number; grossCents: number | null }[]): ProjectedPay {
  let hours = 0;
  let gross: number | null = 0;
  for (const e of estimates) {
    hours += e.hours;
    gross = gross === null || e.grossCents === null ? null : gross + e.grossCents;
  }
  return { shifts: estimates.length, hours: Math.round(hours * 100) / 100, grossCents: gross };
}

/** The orlof rate the period's lines carry (the most common one), in basis points; null without eligible lines. */
export function orlofBpOf(lines: PayLine[]): number | null {
  const counts = new Map<number, number>();
  for (const l of lines) if (l.orlofEligible) counts.set(l.orlofBp, (counts.get(l.orlofBp) ?? 0) + l.durationMs);
  let best: number | null = null, bestMs = -1;
  for (const [bp, ms] of counts) if (ms > bestMs) { best = bp; bestMs = ms; }
  return best;
}

/** Engine issues in the employee's words. Unknown codes fall back to the code itself. */
export const ISSUE_TEXT: Record<string, [string, string]> = {
  missing_terms: ["Kjörin þín hafa ekki verið skráð — talaðu við vaktstjóra.", "Your terms have not been recorded yet — talk to your manager."],
  terms_needs_review: ["Kjörin þín bíða yfirferðar.", "Your terms are awaiting review."],
  missing_wage_class: ["Launaflokk vantar í kjörin þín.", "Your terms are missing a wage class."],
  missing_working_arrangement: ["Vinnufyrirkomulag vantar í kjörin þín.", "Your terms are missing the working arrangement."],
  missing_birth_date: ["Fæðingardag vantar — aldurstengdur taxti óviss.", "Birth date missing — the age-based rate is uncertain."],
  missing_employer_start_date: ["Upphafsdag starfs vantar — starfsaldursþrep óvisst.", "Start date missing — the seniority step is uncertain."],
  no_rate_version: ["Engin taxtaskrá fyrir þetta tímabil.", "No rate table for this period."],
  unverified_rate_version: ["Taxtarnir eru enn óstaðfestir, talan getur breyst.", "The rates are not yet verified; the figure may change."],
  unverified_cost_rates: ["Orlofs- og gjaldahlutföll ársins eru óstaðfest.", "This year's holiday-pay and levy rates are unverified."],
  personal_below_minimum: ["Persónulegur taxti er undir lágmarki — lágmarkið gildir.", "Personal rate is below the minimum — the minimum applies."],
  short_rest: ["Hvíld undir 11 klst milli vakta — frítökuréttur getur átt við.", "Less than 11 h rest between shifts — compensatory rest may apply."],
  monthly_missing_salary: ["Mánaðarlaun vantar í kjörin þín.", "Monthly salary missing from your terms."],
  monthly_partial_period: ["Mánaðarlaun hlutfölluð fyrir hluta tímabils.", "Monthly salary prorated for part of the period."],
  unsupported_pay_type: ["Launaform ekki stutt enn.", "Pay type not supported yet."],
  unsupported_agreement: ["Kjarasamningur ekki studdur enn.", "Collective agreement not supported yet."],
  day_arrangement_storhatid: ["Stórhátíðarvinna dagvinnufólks þarf staðfestingu.", "Public-holiday work for day staff needs confirmation."],
  override_below_entitlement: ["Skráð þrep er undir rétti — rétturinn gildir.", "Recorded step is below entitlement — the entitlement applies."],
};

export function issueText(code: string, lang: "is" | "en"): string {
  const t = ISSUE_TEXT[code];
  return t ? (lang === "en" ? t[1] : t[0]) : code;
}
